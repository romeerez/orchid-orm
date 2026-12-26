import { pushWhereStatementSql } from '../where/where.sql';
import { SelectAsValue, SelectItem, selectToSql } from '../select/select.sql';
import { ToSQLCtx, ToSQLQuery } from '../../sql/to-sql';
import { pushQueryValueImmutable, QueryData } from '../../query-data';
import { Db } from '../../db';
import { RawSql } from '../../expressions/raw-sql';
import { MAX_BINDING_PARAMS } from '../../sql/sql-constants';
import {
  composeCteSingleSql,
  getTopCteSize,
  moveMutativeQueryToCte,
  setTopCteSize,
} from '../cte/cte.sql';
import { Column } from '../../../columns/column';
import {
  addTableHook,
  HookPurpose,
} from '../../extra-features/hooks/hooks.sql';
import { SubQueryForSql } from '../../internal-features/sub-query/sub-query-for-sql';
import { moveQueryToCte } from '../cte/move-mutative-query-to-cte-base.sql';
import { isRelationQuery } from '../../relations';
import {
  getQueryRelationAliasForAs,
  quoteTableWithSchema,
  SingleSqlItem,
  Sql,
} from '../../sql/sql';
import {
  addValue,
  emptyArray,
  pushOrNewArray,
  RecordUnknown,
  stripTableName,
  toArray,
} from '../../../utils';
import { OrchidOrmInternalError } from '../../errors';
import { Expression, isExpression } from '../../expressions/expression';
import { HookSelect } from '../select/hook-select';
import { getPrimaryKeys } from '../../query-columns/primary-keys';
import { _clone } from '../clone/clone';
import { Query } from '../../query';
import {
  getShouldWrapMainQueryInCte,
  wrapMainQueryInCte,
} from '../../sql/wrap-main-query-in-cte';
import {
  MutativeQueriesSelectRelationsSqlState,
  newMutativeQueriesSelectRelationsSqlState,
  handleInsertAndUpdateSelectRelationsSqlState,
} from '../../internal-features/mutative-queries-select-relation/mutative-queries-select-relations.sql';
import { ColumnsShape } from '../../../columns';

export type OnConflictTarget =
  | string
  | string[]
  | Expression
  | { constraint: string };

export type OnConflictSet = RecordUnknown;

export type OnConflictMerge = string | string[] | { except: string | string[] };

interface InsertSqlState {
  ctx: ToSQLCtx;
  q: ToSQLQuery;
  query: QueryData;
  quotedAs: string;
  returningQuotedAs: string;
  isSubSql?: boolean;
  relationSelectState?: MutativeQueriesSelectRelationsSqlState;
  returningPos: number;
  insertSql: string;
  selectFromSql?: string;
}

interface InsertValuesSqlState extends InsertSqlState {
  valuesPrepend: string;
  valuesSql: string[];
  valuesAppend: string;
}

export const makeInsertSql = (
  ctx: ToSQLCtx,
  q: ToSQLQuery,
  query: QueryData,
  quotedAs: string,
  isSubSql?: boolean,
): Sql => {
  let { columns } = query;
  const shape = q.shape as ColumnsShape;
  const { hookCreateSet } = query;
  const QueryClass = ctx.qb.constructor as unknown as Db;

  let { insertFrom, queryColumnsCount, values } = query;

  let hookSetSql: string | undefined;
  if (hookCreateSet) {
    ({ hookSetSql, columns, insertFrom, queryColumnsCount, values } =
      processHookSet(
        ctx,
        q,
        values,
        hookCreateSet,
        columns,
        QueryClass,
        quotedAs,
      ));
  }

  const quotedColumns = columns.map(
    (column) => `"${shape[column]?.data.name || column}"`,
  );

  let runtimeDefaults: (() => unknown)[] | undefined;
  let runtimeDefaultColumns: string[] | undefined;
  if (q.internal.runtimeDefaultColumns) {
    runtimeDefaults = [];
    runtimeDefaultColumns = [];
    for (const key of q.internal.runtimeDefaultColumns) {
      if (!columns.includes(key)) {
        const column = shape[key];
        quotedColumns.push(`"${column.data.name || key}"`);
        runtimeDefaults.push(column.data.runtimeDefault as () => unknown);
        runtimeDefaultColumns.push(key);
      }
    }
    // Don't change `columns` of the query, because it can run again.
    if (runtimeDefaultColumns.length) {
      columns = columns.concat(runtimeDefaultColumns);
    }
  }

  if (quotedColumns.length === 0) {
    const key = Object.keys(q.shape)[0];
    if (key) {
      const column = q.shape[key] as unknown as Column.Pick.Data;
      quotedColumns[0] = `"${column?.data.name || key}"`;

      // for `create({})` case: `{}` is transformed into `[[]]`,
      // we replace it with `[[undefined]]`, and it generates SQL `VALUES (DEFAULT)`
      if (Array.isArray(values) && Array.isArray(values[0])) {
        values = values.map(() => [undefined]);
      }
    }
  }

  // `insertWith` queries are applied only once, need to ignore if `ctx.hasNonSelect` is changed below.
  const hasNonSelect = ctx.hasNonSelect;
  const returningQuotedAs = query.as ? `"${query.as}"` : quotedAs;
  const insertAlias = getQueryRelationAliasForAs(q, query.as);
  quotedAs = insertAlias || quotedAs;

  const sqlState: InsertSqlState = {
    ctx,
    q,
    query,
    quotedAs,
    returningQuotedAs,
    isSubSql,
    returningPos: 0,
    insertSql: `INSERT INTO ${quoteTableWithSchema(q)}${
      insertAlias ? ` AS ${insertAlias}` : ''
    }${quotedColumns.length ? '(' + quotedColumns.join(', ') + ')' : ''}`,
  };
  ctx.sql.push(null as never, null as never);

  const hasOnConflictWhere = pushOnConflictSql(
    ctx,
    q,
    query,
    quotedAs,
    columns,
    quotedColumns,
    runtimeDefaultColumns,
  );

  const upsert = query.type === 'upsert';

  if (upsert || (insertFrom && !isRelationQuery(q)) || hasOnConflictWhere) {
    pushWhereStatementSql(ctx, q, query, quotedAs);
  }

  sqlState.relationSelectState = newMutativeQueriesSelectRelationsSqlState(q);

  sqlState.returningPos = ctx.sql.length;

  let insertManyFromValuesAs: string | undefined;
  if (insertFrom) {
    if (values.length < 2) {
      const q = insertFrom.clone();

      if (values[0]?.length) {
        pushQueryValueImmutable(
          q,
          'select',
          new RawSql(
            encodeRow(
              ctx,
              ctx.values,
              QueryClass,
              values[0],
              runtimeDefaults,
              quotedAs,
            ),
          ),
        );
      }

      ctx.sql[1] = moveMutativeQueryToCte(ctx, q);
    } else {
      const { as, makeSelectList } = moveQueryToCte(
        ctx,
        insertFrom,
        insertFrom.q.type,
      );

      const selectList = makeSelectList(true);

      insertManyFromValuesAs = query.insertValuesAs;
      selectList.push(
        ...columns.slice(queryColumnsCount || 0).map((key) => {
          const column = shape[key];
          return column
            ? `${insertManyFromValuesAs}."${column.data.name || key}"::${
                column.dataType
              }`
            : `${insertManyFromValuesAs}."${key}"`;
        }),
      );

      sqlState.selectFromSql = ` SELECT ${selectList.join(', ')} FROM "${as}",`;
    }
  }

  if (!insertFrom || insertManyFromValuesAs) {
    const valuesSqlState = sqlState as InsertValuesSqlState;
    valuesSqlState.valuesSql = [];
    valuesSqlState.valuesPrepend =
      (insertManyFromValuesAs ? '(' : '') + (upsert ? 'SELECT ' : 'VALUES ');
    valuesSqlState.valuesAppend = insertManyFromValuesAs
      ? `) ${insertManyFromValuesAs}(${quotedColumns
          .slice(queryColumnsCount || 0)
          .join(', ')})`
      : '';

    let ctxValues = ctx.values;
    const restValuesLen = ctxValues.length;
    let currentValuesLen = restValuesLen;
    let batch: SingleSqlItem[] | undefined;
    const { skipBatchCheck } = ctx;

    for (let i = 0; i < values.length; i++) {
      const topCteSize = getTopCteSize(ctx);

      ctx.skipBatchCheck = true;

      let encodedRow = encodeRow(
        ctx,
        ctxValues,
        QueryClass,
        values[i],
        runtimeDefaults,
        quotedAs,
        hookSetSql,
      );
      ctx.skipBatchCheck = skipBatchCheck;

      if (!upsert) encodedRow = '(' + encodedRow + ')';

      if (ctxValues.length > MAX_BINDING_PARAMS) {
        if (ctxValues.length - currentValuesLen > MAX_BINDING_PARAMS) {
          throw new Error(
            `Too many parameters for a single insert row, max is ${MAX_BINDING_PARAMS}`,
          );
        }

        if (!skipBatchCheck) {
          setTopCteSize(ctx, topCteSize);

          // save current batch
          applySqlState(sqlState);

          ctxValues.length = currentValuesLen;

          batch = pushOrNewArray(batch, composeCteSingleSql(ctx));

          // reset sql and values for the next batch, repeat the last cycle
          ctx.topCtx.topCTE = undefined;
          ctxValues = ctx.values = [];
          valuesSqlState.valuesSql.length = 0;
          i--;
          continue;
        }
      }

      currentValuesLen = ctxValues.length;
      valuesSqlState.valuesSql.push(encodedRow);
    }

    if (batch) {
      if (hasNonSelect) {
        throw new OrchidOrmInternalError(
          q,
          `Cannot insert many records when having a non-select sub-query`,
        );
      }

      applySqlState(sqlState);

      batch.push(composeCteSingleSql(ctx));

      handleInsertAndUpdateSelectRelationsSqlState(
        ctx,
        sqlState.relationSelectState,
      );

      return {
        batch,
      };
    }
  }

  applySqlState(sqlState);

  handleInsertAndUpdateSelectRelationsSqlState(
    ctx,
    sqlState.relationSelectState,
  );

  return {
    text: ctx.sql.join(' '),
    values: ctx.values,
  };
};

const pushOnConflictSql = (
  ctx: ToSQLCtx,
  q: ToSQLQuery,
  query: QueryData,
  quotedAs: string,
  columns: string[],
  quotedColumns: string[],
  runtimeDefaultColumns?: string[],
): boolean => {
  if (!query.onConflict) return false;

  const shape = q.shape as ColumnsShape;

  ctx.sql.push('ON CONFLICT');

  const { target } = query.onConflict;
  if (target) {
    if (typeof target === 'string') {
      ctx.sql.push(`("${shape[target]?.data.name || target}")`);
    } else if (Array.isArray(target)) {
      ctx.sql.push(
        `(${target.reduce(
          (sql, item, i) =>
            sql + (i ? ', ' : '') + `"${shape[item]?.data.name || item}"`,
          '',
        )})`,
      );
    } else if ('toSQL' in target) {
      ctx.sql.push(target.toSQL(ctx, quotedAs));
    } else {
      ctx.sql.push(`ON CONSTRAINT "${target.constraint}"`);
    }
  }

  // merge: undefined should also be handled by this `if`
  if ('merge' in query.onConflict) {
    let sql: string;

    const { merge } = query.onConflict;
    if (merge) {
      if (typeof merge === 'string') {
        const name = shape[merge]?.data.name || merge;
        sql = `DO UPDATE SET "${name}" = excluded."${name}"`;
      } else if ('except' in merge) {
        sql = mergeColumnsSql(columns, quotedColumns, target, [
          ...toArray(merge.except),
          ...(runtimeDefaultColumns || emptyArray),
        ]);
      } else {
        sql = `DO UPDATE SET ${merge.reduce((sql, item, i) => {
          const name = shape[item]?.data.name || item;
          return sql + (i ? ', ' : '') + `"${name}" = excluded."${name}"`;
        }, '')}`;
      }
    } else {
      sql = mergeColumnsSql(
        columns,
        quotedColumns,
        target,
        runtimeDefaultColumns,
      );
    }

    ctx.sql.push(sql);
    return true;
  } else if (query.onConflict.set) {
    const { set } = query.onConflict;
    const arr: string[] = [];
    for (const key in set) {
      const val = set[key];
      const value = isExpression(val)
        ? val.toSQL(ctx, quotedAs)
        : addValue(ctx.values, val);

      arr.push(`"${shape[key]?.data.name || key}" = ${value}`);
    }

    ctx.sql.push('DO UPDATE SET', arr.join(', '));
    return true;
  } else {
    ctx.sql.push('DO NOTHING');
    return false;
  }
};

const applySqlState = (
  sqlState: InsertSqlState | InsertValuesSqlState,
): void => {
  const { ctx } = sqlState;

  const insertSql = sqlState.selectFromSql
    ? sqlState.insertSql + sqlState.selectFromSql
    : sqlState.insertSql;

  const wrapInCte = getShouldWrapMainQueryInCte(
    ctx,
    sqlState.query,
    'insert',
    sqlState.isSubSql,
  );

  if ('valuesSql' in sqlState) {
    ctx.sql[1] =
      sqlState.valuesPrepend +
      sqlState.valuesSql.join(', ') +
      sqlState.valuesAppend;
  }

  const returning = makeReturningSql(
    ctx,
    sqlState.q,
    sqlState.query,
    sqlState.returningQuotedAs,
    sqlState.relationSelectState,
    'Create',
    undefined,
    sqlState.isSubSql || !!ctx.topCtx.cteHooks,
  );

  if (returning) {
    ctx.sql[sqlState.returningPos] = 'RETURNING ' + returning;
  }

  ctx.sql[0] = insertSql;

  if (wrapInCte) {
    wrapMainQueryInCte(ctx, sqlState.query);
  }
};

const processHookSet = (
  ctx: ToSQLCtx,
  q: ToSQLQuery,
  values: unknown[][],
  hookCreateSet: RecordUnknown[],
  columns: string[],
  QueryClass: Db,
  quotedAs: string,
): {
  hookSetSql?: string | undefined;
  columns: string[];
  insertFrom?: SubQueryForSql;
  queryColumnsCount?: number;
  values: unknown[][];
} => {
  const hookSet: RecordUnknown = {};
  for (const item of hookCreateSet) {
    Object.assign(hookSet, item);
  }

  const addHookSetColumns = Object.keys(hookSet).filter(
    (key) => !columns.includes(key),
  );

  let insertFrom = q.q.insertFrom;
  if (insertFrom) {
    const newColumns = new Set<string>();
    const originalSelect = insertFrom.q.select;
    if (originalSelect) {
      insertFrom = _clone(insertFrom) as unknown as SubQueryForSql;
      const select: SelectItem[] = [];
      for (const s of originalSelect) {
        if (typeof s === 'string') {
          const key = stripTableName(s);
          if (!(key in hookSet)) {
            select.push(s);
            newColumns.add(key);
          }
        } else if (typeof s === 'object' && 'selectAs' in s) {
          const filtered: SelectAsValue = {};
          for (const key in s.selectAs) {
            if (!(key in hookSet)) {
              filtered[key] = s.selectAs[key];
              newColumns.add(key);
            }
          }
          select.push({ selectAs: filtered });
        }
      }
      insertFrom.q.select = select;
    }
    // a single `selectAs` item can select several columns
    const queryColumnsCount = newColumns.size;

    if (values.length) {
      const newValues: unknown[][] = [];

      const valuesColumnsSet = new Set<string>();
      values.forEach((originalRow, i) => {
        const valuesColumns = columns.slice(-originalRow.length);
        const row: unknown[] = [];
        newValues[i] = row;
        valuesColumns.forEach((c, i) => {
          if (!(c in hookSet) && !newColumns.has(c)) {
            valuesColumnsSet.add(c);
            row.push(originalRow[i]);
          }
        });
      });

      for (const valueColumn of valuesColumnsSet) {
        newColumns.add(valueColumn);
      }

      values = newValues;
    } else {
      values = [[]];
    }

    columns.forEach((column) => {
      if (column in hookSet) {
        newColumns.add(column);

        const fromHook = {
          fromHook: encodeValue(
            ctx,
            ctx.values,
            QueryClass,
            hookSet[column],
            quotedAs,
          ),
        };

        for (const row of values) {
          row.push(fromHook);
        }
      }
    });

    if (addHookSetColumns) {
      for (const key of addHookSetColumns) {
        for (const row of values) {
          row.push({
            fromHook: encodeValue(
              ctx,
              ctx.values,
              QueryClass,
              hookSet[key],
              quotedAs,
            ),
          });
        }
      }

      return {
        columns: [...newColumns, ...addHookSetColumns],
        insertFrom,
        queryColumnsCount,
        values,
      };
    }

    return { columns: [...newColumns], insertFrom, queryColumnsCount, values };
  }

  let rows: unknown[][] | undefined;
  columns.forEach((column, i) => {
    if (column in hookSet) {
      const fromHook = {
        fromHook: encodeValue(
          ctx,
          ctx.values,
          QueryClass,
          hookSet[column],
          quotedAs,
        ),
      };
      // Keep the original rows intact for subsequent runs.
      rows ??= values.map((row) => row.slice());
      for (const row of rows) {
        row[i] = fromHook;
      }
    }
  });

  const hookSetSql = addHookSetColumns
    .map((key) =>
      encodeValue(
        ctx,
        ctx.values,
        QueryClass,
        (hookSet as RecordUnknown)[key],
        quotedAs,
      ),
    )
    .join(', ');

  return {
    hookSetSql,
    columns: addHookSetColumns ? [...columns, ...addHookSetColumns] : columns,
    values: rows ?? values,
  };
};

const mergeColumnsSql = (
  columns: string[],
  quotedColumns: string[],
  target: OnConflictTarget | undefined,
  except?: string[],
): string => {
  const notExcluded: string[] = [];

  const exclude =
    typeof target === 'string'
      ? [target]
      : Array.isArray(target)
        ? [...target]
        : [];

  if (except) {
    if (typeof except === 'string') {
      exclude.push(except);
    } else {
      exclude.push(...except);
    }
  }

  for (let i = 0; i < columns.length; i++) {
    if (!exclude.includes(columns[i])) {
      notExcluded.push(quotedColumns[i]);
    }
  }

  return notExcluded.length
    ? `DO UPDATE SET ${notExcluded
        .map((column) => `${column} = excluded.${column}`)
        .join(', ')}`
    : // update whatever is the first column because DO NOTHING prevents RETURNING,
      // and we might want to return data from the insert
      `DO UPDATE SET ${quotedColumns[0]} = excluded.${quotedColumns[0]}`;
};

const encodeRow = (
  ctx: ToSQLCtx,
  values: unknown[],
  QueryClass: Db,
  row: unknown[],
  runtimeDefaults?: (() => unknown)[],
  quotedAs?: string,
  hookSetSql?: string,
) => {
  const arr = row.map((value) =>
    encodeValue(ctx, values, QueryClass, value, quotedAs),
  );

  // must follow the order of columns: runtime defaults go last
  if (hookSetSql) arr.push(hookSetSql);

  if (runtimeDefaults) {
    for (const fn of runtimeDefaults) {
      arr.push(addValue(values, fn()));
    }
  }

  return arr.join(', ');
};

const encodeValue = (
  ctx: ToSQLCtx,
  values: unknown[],
  QueryClass: Db,
  value: unknown,
  quotedAs?: string,
) => {
  if (value && typeof value === 'object') {
    if (isExpression(value)) {
      return value.toSQL(ctx, quotedAs);
    } else if (value instanceof (QueryClass as never)) {
      return `(${moveMutativeQueryToCte(ctx, value as SubQueryForSql)})`;
    } else if ('fromHook' in value) {
      return value.fromHook as string;
    }
  }

  return value === undefined ? 'DEFAULT' : addValue(values, value);
};

export const makeReturningSql = (
  ctx: ToSQLCtx,
  q: ToSQLQuery,
  data: QueryData,
  quotedAs: string,
  relationSelectState: MutativeQueriesSelectRelationsSqlState | undefined,
  hookPurpose?: HookPurpose,
  addHookPurpose?: HookPurpose,
  isSubSql?: boolean,
): string | undefined => {
  const hookSelect = hookPurpose && data[`after${hookPurpose}Select`];

  const { select } = data;
  if (!q.q.hookSelect && !hookSelect?.size && !select?.length && !hookPurpose) {
    const select = hookSelect && new Map();

    addTableHook(ctx, q, q.q, select);

    ctx.selectedCount = 1;
    return returnSqlOrNull(ctx, q, isSubSql);
  }

  const otherCTEHookSelect =
    addHookPurpose && data[`after${addHookPurpose}Select`];

  let tempSelect: HookSelect | undefined;
  if (
    q.q.hookSelect ||
    hookSelect ||
    otherCTEHookSelect ||
    q.q.selectRelation
  ) {
    tempSelect = new Map(q.q.hookSelect);

    if (hookPurpose === 'Delete') {
      // Building SQL saves names of loaded columns to these objects.
      // Clones of the query, such as the CTE that loads relations, share them, and can use other names.
      for (const [column, { select, onAs }] of tempSelect) {
        tempSelect.set(column, { select, onAs });
      }
    }

    if (hookSelect) {
      for (const column of hookSelect) {
        if (!tempSelect.has(column)) {
          tempSelect.set(column, { select: column });
        }
      }
    }

    if (otherCTEHookSelect) {
      for (const column of otherCTEHookSelect) {
        if (!tempSelect.has(column)) {
          tempSelect.set(column, { select: column });
        }
      }
    }

    // delete loads relations in a CTE
    if (q.q.selectRelation && hookPurpose !== 'Delete') {
      for (const column of getPrimaryKeys(q as Query)) {
        if (!tempSelect.has(column)) {
          tempSelect.set(column, { select: column });
        }
      }
    }
  }

  let sql: string | undefined;
  if (tempSelect?.size || select?.length) {
    sql = selectToSql(
      ctx,
      q,
      data,
      quotedAs,
      tempSelect,
      isSubSql,
      undefined,
      undefined,
      relationSelectState,
    );
  }

  addTableHook(ctx, q, data, tempSelect, hookPurpose);

  if (!sql) ctx.selectedCount = 1;

  return returnSqlOrNull(ctx, q, isSubSql, sql);
};

const returnSqlOrNull = (
  ctx: ToSQLCtx,
  q: ToSQLQuery,
  isSubSql?: boolean,
  sql?: string,
): string | undefined => {
  return (
    sql ||
    (isSubSql || ctx.topCtx.cteHooks || q.q.appendQueries ? 'NULL' : undefined)
  );
};
