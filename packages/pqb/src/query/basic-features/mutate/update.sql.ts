import { makeReturningSql } from './insert.sql';
import {
  ConditionSql,
  conditionToSql,
  joinConditions,
  pushWhereStatementSql,
  whereToSql,
} from '../where/where.sql';
import { ToSQLCtx, ToSQLQuery } from '../../sql/to-sql';
import {
  QueryData,
  UpdateManyQueryData,
  UpdateQueryDataItem,
  UpdateQueryDataObject,
} from '../../query-data';
import { Db } from '../../db';
import { selectToSql } from '../select/select.sql';
import { countSelect } from '../../expressions/raw-sql';
import { Query } from '../../query';
import { JoinItemArgs, processJoinItem, pushJoinSql } from '../join/join.sql';
import { moveMutativeQueryToCte, setFreeTopCteAs } from '../cte/cte.sql';
import { SubQueryForSql } from '../../internal-features/sub-query/sub-query-for-sql';
import { pushLimitSQL } from '../limit-offset/limit-offset.sql';
import {
  getQueryRelationAliasForAs,
  makeSql,
  quoteTableWithSchema,
  Sql,
} from '../../sql/sql';
import {
  addValue,
  emptyObject,
  pushOrNewArray,
  RecordUnknown,
} from '../../../utils';
import { Expression, isExpression } from '../../expressions/expression';
import { throwOnReadOnlyUpdate } from '../../query.utils';
import { OrchidOrmInternalError } from '../../errors';
import { ensureCTECount } from '../../extra-features/hooks/hooks.sql';
import { wrapRootValueSql } from '../../internal-features/sub-query/root-query-value';
import {
  MutativeQueriesSelectRelationsSqlState,
  newMutativeQueriesSelectRelationsSqlState,
  handleInsertAndUpdateSelectRelationsSqlState,
} from '../../internal-features/mutative-queries-select-relation/mutative-queries-select-relations.sql';
import { ColumnsShape } from 'pqb/index';
import { getColumnCastType } from '../../../columns/column.utils';

export const pushUpdateSql = (
  ctx: ToSQLCtx,
  query: ToSQLQuery,
  q: QueryData,
  quotedAs: string,
  isSubSql?: boolean,
): Sql => {
  // An earlier run with an empty set leaves `count(*)` in the query.
  if (q.select === countSelect) q.select = undefined;

  const from = quoteTableWithSchema(query);
  const alias = getQueryRelationAliasForAs(query, q.as);
  quotedAs = alias || quotedAs;

  const set: string[] = [];

  const hookSet = q.hookUpdateSet
    ? Object.fromEntries(
        q.hookUpdateSet.flatMap((item) => Object.entries(item)),
      )
    : emptyObject;

  const relationSelectState = newMutativeQueriesSelectRelationsSqlState(query);

  // User can use `set({ key: 'value' })` multiple times,
  // `usedSetKeys` is here to track what keys were already added to SQL to not add them twice.
  const usedSetKeys = new Set<string>();

  // Applies `hookSet`: key-values that should be set by the update hooks.
  // Adds SQL key-value pairs into `set` array.
  // Must be applied before other `set` data: the earlier one takes precedence.
  if (q.hookUpdateSet) {
    applySet(ctx, query, set, hookSet, emptyObject, usedSetKeys, quotedAs);
  }

  // updateData is array of update sets that's coming from `set`, `updateMany`, also `timestamps` logic are adding to it,
  // `processData` processes it into `set` array of SQL strings for key-value pairs.
  if (q.updateData) {
    processData(ctx, query, set, q.updateData, hookSet, usedSetKeys, quotedAs);
  }

  let updateManyValuesSql;
  if (q.updateMany) {
    for (const key of q.updateMany.primaryKeys) {
      usedSetKeys.add(key);
    }

    updateManyValuesSql = makeUpdateManyValuesSql(
      ctx,
      query,
      q.updateMany,
      set,
      usedSetKeys,
      quotedAs,
    );
  }

  // If nothing to set, make a SELECT query
  if (!set.length) {
    pushSelectForEmptySet(
      ctx,
      query,
      q,
      quotedAs,
      from,
      isSubSql,
      updateManyValuesSql,
      relationSelectState,
    );
  } else {
    ctx.sql.push(`UPDATE ${from}`);

    if (alias) {
      ctx.sql.push(alias);
    }

    ctx.sql.push('SET', set.join(', '));

    let fromWhereSql;

    if (updateManyValuesSql) {
      if (q.updateMany?.strict) {
        addUpdateManyCteForStrict(ctx, q.updateMany);
      }

      ctx.sql.push('FROM', updateManyValuesSql);
    } else if (q.updateFrom) {
      fromWhereSql = pushUpdateFromSql(ctx, query, q, quotedAs, q.updateFrom);
    }

    pushUpdateWhereSql(
      ctx,
      query,
      q,
      quotedAs,
      updateManyValuesSql || q.updateFrom,
      fromWhereSql,
    );

    pushUpdateReturning(
      ctx,
      query,
      q,
      quotedAs,
      'RETURNING',
      relationSelectState,
      isSubSql,
    );
  }

  handleInsertAndUpdateSelectRelationsSqlState(ctx, relationSelectState);

  return makeSql(ctx, 'update', isSubSql);
};

const pushSelectForEmptySet = (
  ctx: ToSQLCtx,
  query: ToSQLQuery,
  q: QueryData,
  quotedAs: string,
  from: string,
  isSubSql?: boolean,
  updateManyValuesSql?: string,
  relationSelectState?: MutativeQueriesSelectRelationsSqlState,
) => {
  // Nested mutations need one row of keys per matching parent.
  // The result handler counts those rows.
  if (!q.select && !q.hookSelect?.size) {
    q.select = countSelect;
  }

  pushUpdateReturning(
    ctx,
    query,
    q,
    quotedAs,
    'SELECT',
    relationSelectState,
    isSubSql,
  );

  let fromSql = `FROM ${from}`;

  const alias = getQueryRelationAliasForAs(query, q.as);
  if (alias) {
    fromSql += ` ${alias}`;
  }

  if (updateManyValuesSql) {
    fromSql += `, ${updateManyValuesSql}`;
  }

  ctx.sql.push(fromSql);
  if (q.appendQueries) {
    // The selected parents still determine which related rows can be changed.
    const hasJoins = q.updateFrom || q.join?.length;
    if (hasJoins) {
      // Join against the current parent so multiple matches still count once.
      ctx.sql.push(
        `WHERE EXISTS (SELECT 1 FROM (SELECT ${quotedAs}.*) ${quotedAs}`,
      );
      pushJoinSql(ctx, query, quotedAs, true);
    }

    pushUpdateWhereSql(
      ctx,
      query,
      q,
      quotedAs,
      updateManyValuesSql || q.updateFrom,
    );
    if (hasJoins) ctx.sql.push(')');
  } else {
    pushWhereStatementSql(ctx, query, q, quotedAs);
  }
  pushLimitSQL(ctx.sql, ctx.values, q);
};

// For strict variants, set up CTE infrastructure
const addUpdateManyCteForStrict = (
  ctx: ToSQLCtx,
  updateMany: UpdateManyQueryData,
) => {
  const wrapAs = setFreeTopCteAs(ctx);
  ctx.wrapAs = wrapAs;
  ensureCTECount(ctx, wrapAs, { count: updateMany.data.length });
};

const pushUpdateFromSql = (
  ctx: ToSQLCtx,
  query: ToSQLQuery,
  q: QueryData,
  quotedAs: string,
  updateFrom: JoinItemArgs,
): ConditionSql | undefined => {
  const { target, on } = processJoinItem(ctx, query, q, updateFrom, quotedAs);

  ctx.sql.push(`FROM ${target}`);

  let fromWhereSql = on;

  if (q.join) {
    const joinSet = q.join.length > 1 ? new Set<string>() : null;

    for (const item of q.join) {
      const { target, on } = processJoinItem(
        ctx,
        query,
        q,
        item.args,
        quotedAs,
      );

      if (joinSet) {
        const key = `${item.type}${target}${on && conditionToSql(on)}`;
        if (joinSet.has(key)) continue;
        joinSet.add(key);
      }

      ctx.sql.push(`${item.type} ${target} ON true`);

      fromWhereSql = joinConditions(fromWhereSql, on);
    }
  }

  return fromWhereSql;
};

const pushUpdateWhereSql = (
  ctx: ToSQLCtx,
  query: ToSQLQuery,
  q: QueryData,
  quotedAs: string,
  from?: unknown,
  fromWhereSql?: ConditionSql,
): void => {
  const checkIfHasExplicitWhere: { value?: true } | undefined =
    q.all || from ? undefined : {};
  const mainWhereSql = whereToSql(
    ctx,
    query,
    q,
    quotedAs,
    undefined,
    checkIfHasExplicitWhere,
  );

  if (checkIfHasExplicitWhere && !checkIfHasExplicitWhere.value) {
    throw new OrchidOrmInternalError(
      query as Query,
      `Dangerous update without conditions`,
    );
  }

  const whereSql = joinConditions(mainWhereSql, fromWhereSql);
  if (whereSql) {
    ctx.sql.push('WHERE', conditionToSql(whereSql));
  }
};

const pushUpdateReturning = (
  ctx: ToSQLCtx,
  query: ToSQLQuery,
  q: QueryData,
  quotedAs: string,
  keyword: 'SELECT' | 'RETURNING',
  relationSelectState: MutativeQueriesSelectRelationsSqlState | undefined,
  isSubSql?: boolean,
) => {
  const returning = makeReturningSql(
    ctx,
    query,
    q,
    quotedAs,
    relationSelectState,
    keyword === 'RETURNING' ? 'Update' : undefined,
    undefined,
    isSubSql,
  );

  if (returning) ctx.sql.push(keyword, returning);
};

const processData = (
  ctx: ToSQLCtx,
  query: ToSQLQuery,
  set: string[],
  data: UpdateQueryDataItem[],
  hookSet: RecordUnknown,
  usedSetKeys: Set<string>,
  quotedAs?: string,
) => {
  let append: UpdateQueryDataItem[] | undefined;

  for (let i = data.length - 1; i >= 0; i--) {
    const item = data[i];
    if (typeof item === 'function') {
      const result = item(data);
      if (result) append = pushOrNewArray(append, result);
    } else {
      applySet(ctx, query, set, item, hookSet, usedSetKeys, quotedAs);
    }
  }

  if (append) {
    processData(ctx, query, set, append, hookSet, usedSetKeys, quotedAs);
  }
};

const applySet = (
  ctx: ToSQLCtx,
  query: ToSQLQuery,
  set: string[],
  item: UpdateQueryDataObject,
  skipColumns: RecordUnknown,
  usedSetKeys: Set<string>,
  quotedAs?: string,
) => {
  const QueryClass = ctx.qb.constructor as unknown as Db;
  const shape = query.shape as ColumnsShape;

  for (const key in item) {
    if (usedSetKeys.has(key)) {
      continue;
    }

    usedSetKeys.add(key);

    const value = item[key];
    if (value === undefined || key in skipColumns) continue;

    set.push(
      `"${shape[key].data.name || key}" = ${processValue(
        ctx,
        query,
        QueryClass,
        key,
        value,
        quotedAs,
      )}`,
    );
  }
};

const processValue = (
  ctx: ToSQLCtx,
  query: ToSQLQuery,
  QueryClass: Db,
  key: string,
  value: UpdateQueryDataObject[string],
  quotedAs?: string,
) => {
  if (value && typeof value === 'object') {
    if (isExpression(value)) {
      return value.toSQL(ctx, quotedAs);
    } else if (value instanceof (QueryClass as never)) {
      const subQuery = value as Query;
      if (subQuery.q.subQuery === 1) {
        return wrapRootValueSql(
          ctx,
          subQuery,
          selectToSql(ctx, query, subQuery.q, quotedAs),
          quotedAs,
        );
      }

      return `(${moveMutativeQueryToCte(
        ctx,
        subQuery as unknown as SubQueryForSql,
      )})`;
    } else if ('op' in value && 'arg' in value) {
      return `"${(query.shape as ColumnsShape)[key].data.name || key}" ${
        (value as { op: string }).op
      } ${addValue(ctx.values, (value as { arg: unknown }).arg)}`;
    }
  }

  return addValue(ctx.values, value);
};

// Build FROM (VALUES ...) "v"("col1", "col2")
const makeUpdateManyValuesSql = (
  ctx: ToSQLCtx,
  query: ToSQLQuery,
  updateMany: UpdateManyQueryData,
  set: string[],
  usedSetKeys: Set<string>,
  quotedAs: string,
) => {
  const shape = query.shape as ColumnsShape;

  // Positions of the columns in `VALUES`, taken from the first row:
  // other rows can have a different order of keys.
  const keyIndexes = new Map<string, number>();
  const casts: string[] = [];
  // Reused for all rows: every row sets all cells, or throws.
  const cells: unknown[] = [];
  // Check for SQL expressions before encoding,
  // so that results of `encode` stay bound parameters.
  const isSqlCell: boolean[] = [];
  const valueRows: string[] = [];
  const quotedColumnNames: string[] = [];
  const { data } = updateMany;

  for (let i = 0; i < data.length; i++) {
    const row = data[i];
    let keysInRow = 0;

    for (const key in row) {
      let value = row[key];
      if (value === undefined) {
        continue;
      }

      const column = shape[key];
      const columnName = column.data.name || key;

      if (column.data.virtual) continue;
      throwOnReadOnlyUpdate(query, column, key);

      const isSql = isExpression(value);
      if (!isSql && column.data.encode && value !== null) {
        value = column.data.encode(value);
      }

      let index: number | undefined = keysInRow++;

      // Cast the first VALUES row so Postgres can infer column types,
      // and collect the alias column names once.
      if (i === 0) {
        keyIndexes.set(key, index);
        casts.push(`::${getColumnCastType(column)}`);
        quotedColumnNames.push(`"${columnName}"`);

        if (!usedSetKeys.has(key)) {
          set.push(`"${shape[key].data.name || key}" = "v"."${columnName}"`);
        }
      } else {
        index = keyIndexes.get(key);
        if (index === undefined) {
          return throwOnDifferentColumns(query, keyIndexes, row, i);
        }
      }

      cells[index] = value;
      isSqlCell[index] = isSql;
    }

    if (keysInRow < keyIndexes.size) {
      throwOnDifferentColumns(query, keyIndexes, row, i);
    }

    // Number parameters in the column order of the first row,
    // so that a different order of keys in later rows keeps the SQL the same.
    for (let c = 0; c < cells.length; c++) {
      const value = cells[c];
      const cell = isSqlCell[c]
        ? (value as Expression).toSQL(ctx, quotedAs)
        : addValue(ctx.values, value);

      cells[c] = i === 0 ? cell + casts[c] : cell;
    }

    valueRows.push(`(${cells.join(', ')})`);
  }

  return `(VALUES ${valueRows.join(', ')}) "v"(${quotedColumnNames.join(
    ', ',
  )})`;
};

const throwOnDifferentColumns = (
  query: ToSQLQuery,
  keyIndexes: Map<string, number>,
  row: RecordUnknown,
  i: number,
) => {
  throw new OrchidOrmInternalError(
    query,
    `Row ${i} has different columns than row 0. Expected: [${[
      ...keyIndexes.keys(),
    ].join(', ')}], got: [${Object.keys(row).join(', ')}]`,
  );
};
