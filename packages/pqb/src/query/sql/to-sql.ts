import { IsQuery, Query } from '../query';
import { QueryData, QueryType } from '../query-data';
import { QueryBuilder } from '../db';
import {
  addWithToSql,
  ctesToSql,
  setFreeTopCteAs,
  TopCTE,
} from '../basic-features/cte/cte.sql';
import { CteNameCheck } from '../basic-features/cte/cte-names';
import { SubQueryForSql } from '../internal-features/sub-query/sub-query-for-sql';
import { makeInsertSql } from '../basic-features/mutate/insert.sql';
import { pushUpdateSql } from '../basic-features/mutate/update.sql';
import { pushDeleteSql } from '../basic-features/mutate/delete.sql';
import { _clone } from '../basic-features/clone/clone';
import { _queryInsert } from '../basic-features/mutate/create';
import { buildJsonObjectSql, makeRowToJson, makeSql } from '../sql/sql';
import { MoreThanOneRowError } from '../errors';
import { QueryInternal } from '../query-internal';
import { RawSql } from '../expressions/raw-sql';
import { setMutativeQueriesSelectRelationsStateOnSql } from '../internal-features/mutative-queries-select-relation/mutative-queries-select-relations.sql';
import { Sql } from '../sql/sql';
import { moveMutativeQueryToCteBase } from '../basic-features/cte/move-mutative-query-to-cte-base.sql';
import { pushDistinctSql } from '../basic-features/distinct/distinct.sql';
import {
  countAllColumns,
  SelectedAllOf,
  setSqlCtxSelectList,
} from '../basic-features/select/select.sql';
import { pushFromAndAs } from '../basic-features/from/fromAndAs.sql';
import { pushJoinSql } from '../basic-features/join/join.sql';
import { pushWhereStatementSql } from '../basic-features/where/where.sql';
import { columnToSqlNotSelect } from './column-to-sql';
import { pushHavingSql } from '../basic-features/having/having.sql';
import { windowToSql } from '../basic-features/window/window.sql';
import { pushOrderBySql } from '../basic-features/order/order.sql';
import { pushLimitOffsetSql } from '../basic-features/limit-offset/limit-offset.sql';
import { addTableHook } from '../extra-features/hooks/hooks.sql';
import { RunAfterQuery } from './sql';
import { HasCteHooks, TableHook } from '../basic-features/select/hook-select';
import { isExpression } from '../expressions/expression';
import { pushUnionSql } from '../basic-features/union/union.sql';
import { pushForSql } from '../basic-features/for/for.sql';
import { buildSqlWithDefaultSchema } from '../basic-features/storage/storage';
import { MutativeQueriesSelectRelationsSqlState } from '../internal-features/mutative-queries-select-relation/mutative-queries-select-relations.sql';
import { emptyArray } from '../../utils';
import { isQueryNoneUpsert } from '../extra-features/none/none';

interface ToSqlOptionsInternal {
  hasNonSelect?: boolean;
  // selected value in JOIN LATERAL will have an alias to reference it from SELECT
  aliasValue?: true;
  // for insert batching logic: skip a batch check when is inside a WITH subquery
  skipBatchCheck?: true;
  // Joins with the same name are valid only when their SQL is the same: it must
  // not depend on which columns are dependencies, so records inside keep them.
  // For a join shared by several queries it's the data of the joined query:
  // everything inside is common, except for its own SELECT list.
  keepRecordDeps?: boolean | QueryData;
  selectedCount?: number;
  selectList?: string[];
  // Names in SQL of the CTEs of the source of `EXISTS`, while this `EXISTS` is being built: they are moved out of it.
  cteNames?: Map<string, string>;
  // Checks for sources of `EXISTS` that can see CTEs in `WITH` of this query.
  cteNameChecks?: CteNameCheck[];
}

export interface ToSqlValues {
  values: unknown[];
}

export interface TopToSqlCtx
  extends ToSqlOptionsInternal, HasCteHooks, ToSqlValues {
  topCtx: TopToSqlCtx;
  // is not set for a raw SQL expression
  q?: QueryData;
  topCTE?: TopCTE;
  // the main query collects CTEs from its direct sub-queries
  collectsSubQueryCtes?: true;
  tableHook?: TableHook;
  mutativeQueriesSelectRelationsSqlState?: MutativeQueriesSelectRelationsSqlState;
  // `NULL` for the data of hooks is in the select list of the main query.
  // 'repeat': the next direct write with a hook adds it again, as the wrong count of columns requires (#1184, #1197)
  cteHookTopNull?: 'added' | 'repeat';
}

export interface ToSQLCtx extends ToSqlOptionsInternal, ToSqlValues {
  topCtx: TopToSqlCtx;
  qb: QueryBuilder;
  q: QueryData;
  topCTE?: TopCTE;
  // CTEs of the source of `EXISTS` are being built
  isExistsSource?: true;
  sql: string[];
  selectedCount: number;
  // The query whose SELECT list is being rendered. A get expression retains the query data from when it was created.
  selectOf?: QueryData;
  // the query selects `*`: its columns aren't in `selectedCount`, they are counted only when needed
  selectedAllOf?: SelectedAllOf;
  cteName?: string;
  wrapAs?: string;
  // the query selects `*`: the number of columns in the db can differ from `selectedCount`
  selectedAll?: boolean;
  // CTE that the main query selects `*` from, set when `selectedAll` is true
  selectedAllFrom?: string;
}

export interface ToSQLQuery extends IsQuery {
  __isQuery: Query['__isQuery'];
  q: Query['q'];
  qb: Query['qb'];
  table?: Query['table'];
  internal: QueryInternal;
  relations: Query['relations'];
  withData: Query['withData'];
  clone: Query['clone'];
  baseQuery: Query['baseQuery'];
  returnType: Query['returnType'];
  result: Query['result'];
  shape: Query['shape'];
}

export interface ToSql {
  (
    table: ToSQLQuery,
    type: QueryType,
    topCtx?: TopToSqlCtx,
    isSubSql?: boolean,
    cteName?: string,
    calledByThen?: boolean,
    dontAddTableHook?: boolean,
  ): Sql;
}

export const newToSqlCtx = (query: ToSQLQuery): ToSQLCtx => {
  const ctx = {
    topCtx: undefined as unknown as TopToSqlCtx,
    qb: query.qb,
    q: query.q,
    sql: [],
    values: [],
    selectedCount: 0,
  };

  ctx.topCtx = ctx;

  return ctx;
};

export const toSql: ToSql = (
  table,
  type,
  topCtx,
  isSubSql,
  cteName,
  calledByThen,
  dontAddTableHook,
) => {
  // `then` sets the default schema on its own.
  // Compare with `true`, because `toSQL` can be called with an object.
  if (!topCtx && calledByThen !== true) {
    return buildSqlWithDefaultSchema(
      table.internal.asyncStorage.getStore()?.schema,
      () =>
        toSql(table, type, topCtx, isSubSql, cteName, true, dontAddTableHook),
    );
  }

  const query = table.q;
  const sql: string[] = [];
  const values = topCtx?.values || [];
  const ctx: ToSQLCtx = {
    topCtx: topCtx!,
    qb: table.qb,
    q: query,
    sql,
    values,
    aliasValue: topCtx?.aliasValue,
    skipBatchCheck: topCtx?.skipBatchCheck,
    keepRecordDeps: topCtx?.keepRecordDeps || query.keepRecordDeps,
    hasNonSelect: topCtx?.hasNonSelect,
    selectedCount: 0,
    cteName,
  };

  if (topCtx) {
    if (type) topCtx.hasNonSelect = true;
  } else {
    ctx.topCtx = ctx as TopToSqlCtx;
    ctx.topCtx.collectsSubQueryCtes = true;
  }

  ctesToSql(ctx, query.with);

  let result: Sql;

  let selectSqlPos: number | undefined;

  let fromQuery: SubQueryForSql | undefined;

  if (query.asFns) {
    let as;
    if (isSubSql) {
      as = cteName || setFreeTopCteAs(ctx);
    } else {
      as = ctx.wrapAs = setFreeTopCteAs(ctx);
    }
    for (const fn of query.asFns) {
      fn(as);
    }
  }

  if (type && type !== 'upsert') {
    const tableName = table.table ?? query.as;
    if (!tableName) throw new Error(`Table is missing for ${type}`);

    if (type === 'insert') {
      result = makeInsertSql(ctx, table, query, `"${tableName}"`, isSubSql);
    } else {
      const quotedAs = `"${query.as || tableName}"`;

      if (type === 'update') {
        result = pushUpdateSql(ctx, table, query, quotedAs, isSubSql);
      } else if (type === 'delete') {
        result = pushDeleteSql(ctx, table, query, quotedAs, isSubSql);
      } else {
        throw new Error(`Unsupported query type ${type}`);
      }
    }
  } else {
    let runAfterQuery: RunAfterQuery | undefined;
    let skipSelect: boolean | undefined;
    if (type === 'upsert') {
      const upsertUpdate = query.upsertUpdate && query.updateData;
      if (isSubSql || query.upsertSecond) {
        skipSelect = true;

        const upsertOrCreate = _clone(table as Query);

        // a `none` query finds nothing, whatever filters it has
        if (isQueryNoneUpsert(table)) {
          upsertOrCreate.q.and = [new RawSql('false')];
          upsertOrCreate.q.or = undefined;
        }

        // it expected for update to not find records, do not throw if not found
        if (upsertOrCreate.q.returnType === 'oneOrThrow') {
          upsertOrCreate.q.returnType = 'one';
        } else if (upsertOrCreate.q.returnType === 'valueOrThrow') {
          upsertOrCreate.q.returnType = 'value';
        }

        const { as, makeSql: makeFirstSql } = moveMutativeQueryToCteBase(
          toSql,
          ctx,
          upsertOrCreate as unknown as SubQueryForSql,
          upsertUpdate ? 'update' : null,
        );
        query.upsertUpdateAsFns?.forEach((fn) => fn(as));

        upsertOrCreate.q.or = upsertOrCreate.q.scopes = undefined;

        upsertOrCreate.q.and = [
          // use raw SQL rather than _queryWhereNotExists to avoid soft delete being appended
          new RawSql(`NOT EXISTS (SELECT 1 FROM "${as}")`),
        ];

        if (query.upsertInsert) {
          const insertData = query.upsertInsert();
          _queryInsert(upsertOrCreate as never, insertData as never);
          upsertOrCreate.q.type = 'upsert';
        }

        upsertOrCreate.q.with = query.upsertCreateWith;
        upsertOrCreate.q.appendQueries = query.upsertCreateAppendQueries;
        upsertOrCreate.q.asFns = query.upsertCreateAsFns;

        const { makeSql: makeSecondSql } = moveMutativeQueryToCteBase(
          toSql,
          ctx,
          upsertOrCreate as unknown as SubQueryForSql,
          'insert',
        );

        sql.push(makeFirstSql(isSubSql), 'UNION ALL', makeSecondSql(isSubSql));
      } else {
        const second = _clone(table);
        second.q.upsertSecond = true;
        // let's call before hooks only once for upsert
        second.q.before = undefined;
        runAfterQuery = (queryResult, hookSets) => {
          if (queryResult.rowCount) {
            if (queryResult.rowCount > 1) {
              throw new MoreThanOneRowError(
                table as Query,
                `Only one row was expected to find, found ${queryResult.rowCount} rows.`,
              );
            }
            return;
          }

          // clone, because runs of a prepared query share `second`
          const run = _clone(second);
          run.q.firstQueryHookSets = hookSets;
          return run
            .then((result) => ({ result }))
            .finally(() => {
              // hooks get `run` and can run it again later, as a whole upsert
              run.q.upsertSecond = run.q.hookUpdateSet = undefined;
            });
        };

        if (upsertUpdate) {
          const result = toSql(table, 'update', topCtx, isSubSql);
          if ('text' in result) {
            result.runAfterQuery = runAfterQuery;
          }
          return result;
        }
      }
    }

    const quotedAs =
      (query.as || table.table) && `"${query.as || table.table}"`;

    if (query.union) {
      pushUnionSql(ctx, query.union, quotedAs);
    } else if (!skipSelect) {
      sql.push('SELECT');

      if (query.distinct) {
        pushDistinctSql(ctx, table, query.distinct, quotedAs);
      }

      selectSqlPos = sql.length - 1;

      const aliases = query.group ? [] : undefined;
      setSqlCtxSelectList(ctx, table, query, quotedAs, isSubSql, aliases);

      fromQuery =
        ((table.table || query.from) &&
          pushFromAndAs(ctx, table, query, quotedAs)) ||
        undefined;

      if (query.join) {
        pushJoinSql(ctx, table, quotedAs);
      }

      if (query.and || query.or || query.scopes) {
        pushWhereStatementSql(ctx, table, query, quotedAs);
      }

      if (query.group) {
        const group = query.group.map((item) => {
          if (isExpression(item)) {
            return item.toSQL(ctx, quotedAs);
          } else {
            const i = (aliases as string[]).indexOf(item as string);
            return i !== -1
              ? i + 1
              : columnToSqlNotSelect(
                  ctx,
                  table.q,
                  query.selectShape,
                  item as string,
                  quotedAs,
                );
          }
        });
        sql.push(`GROUP BY ${group.join(', ')}`);
      }

      if (query.having) pushHavingSql(ctx, query, quotedAs);

      if (query.window) {
        const window: string[] = [];
        for (const item of query.window) {
          for (const key in item) {
            window.push(
              `"${key}" AS ${windowToSql(ctx, query, item[key], quotedAs)}`,
            );
          }
        }
        sql.push(`WINDOW ${window.join(', ')}`);
      }
    }

    if (query.order) {
      // unlike windows and aggregates,
      // the query's ORDER BY can refer to selected values by their aliases
      pushOrderBySql(ctx, query, quotedAs, query.order, true);
    }

    pushLimitOffsetSql(ctx, query, fromQuery);

    pushForSql(ctx, query, type, quotedAs);

    addTableHook(
      ctx,
      table,
      query,
      query.hookSelect,
      undefined,
      dontAddTableHook,
    );

    // compose select in the last moment because NULL for CTE selects
    // can be added by sub queries added in where or in other places
    if (selectSqlPos !== undefined && ctx.selectList?.length) {
      sql[selectSqlPos] += ' ' + ctx.selectList.join(', ');
    }

    result = makeSql(ctx, type, isSubSql, runAfterQuery);
  }

  if (!ctx.cteName) {
    result.tableHook = ctx.topCtx.tableHook;
    if (!topCtx) {
      setMutativeQueriesSelectRelationsStateOnSql(ctx, result);
    }
  }

  if (!isSubSql) {
    if (ctx.topCtx.cteHooks && 'text' in result) {
      result.cteHooks = ctx.topCtx.cteHooks;

      if (ctx.topCtx.cteHooks.hasSelect) {
        if (selectSqlPos !== undefined) {
          result.text = `(${result.text})`;
        }

        const { cteHooks } = ctx.topCtx;
        const { tableHooks } = cteHooks;
        if (
          (query.union && !type) ||
          ((type || ctx.hasNonSelect) && ctx.topCTE?.hasSubQueryWith)
        ) {
          // the query must fail in the db to not save its writes
          for (const cteName in tableHooks) {
            if (tableHooks[cteName].throwOnNotFound) {
              (cteHooks.ensureCount ??= {})[cteName] ??= { count: 1 };
            }
          }
        }
        const { ensureCount } = cteHooks;

        const keyValues = [
          ...(tableHooks
            ? Object.entries(tableHooks).map(
                ([cteName, data]) =>
                  `'${cteName}', (SELECT json_agg(${makeRowToJson(
                    ctx,
                    cteName,
                    data.shape,
                    false,
                    true,
                  )}) FROM "${cteName}")`,
              )
            : emptyArray),
          ...(ensureCount
            ? Object.entries(ensureCount).map(([cteName, item]) => {
                const expected = 'count' in item ? item.count : 1;
                const message = (item.message || '').replace(/'/g, "''");
                const notFound =
                  'count' in item && item.count > 1
                    ? `(SELECT '${message}:not-found:${expected}:' || (SELECT count(*) FROM "${cteName}"))::int`
                    : `(SELECT '${message}:not-found:${expected}:0')::int`;

                return `'#${cteName}', CASE WHEN ${
                  'count' in item
                    ? `(SELECT count(*) FROM "${cteName}") < ${item.count}`
                    : `(SELECT "${cteName}"."${item.jsonNotNull}" FROM "${cteName}") IS NULL`
                } THEN ${notFound} END`;
              })
            : emptyArray),
        ];

        const hookData = buildJsonObjectSql(keyValues);
        result.text += ctx.selectedAllFrom
          ? // `NULL` for every column of the CTE, including columns that aren't defined in the table
            ` UNION ALL SELECT ${ctx.selectedAllFrom}.*, ${hookData} FROM (SELECT) h LEFT JOIN ${ctx.selectedAllFrom} ON false`
          : ` UNION ALL SELECT ${'NULL, '.repeat(
              ctx.selectedCount +
                (ctx.selectedAllOf ? countAllColumns(ctx.selectedAllOf) : 0),
            )}${hookData}`;
      }
    }
  }

  if ('text' in result) addWithToSql(ctx, result, isSubSql);

  return result;
};
