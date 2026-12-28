import { RawSql } from '../../expressions/raw-sql';
import {
  columnToSql,
  simpleColumnToSQL,
  tableColumnToSql,
} from '../../sql/column-to-sql';
import { ToSQLCtx, ToSQLQuery } from '../../sql/to-sql';
import { QueryData, SelectAllColumn } from '../../query-data';
import { _queryGetOptional } from '../get/get.utils';
import { queryJson } from '../json/json.utils';
import { queryWrap } from '../wrap/wrap';
import {
  getNoneAggregateValue,
  isQueryNone,
} from '../../extra-features/none/none';
import { anyShape } from '../../../columns/any-shape';
import { Column } from '../../../columns/column';
import {
  hasDirectWriteWithHooks,
  moveMutativeQueryToCte,
} from '../cte/cte.sql';
import { SelectItemExpression } from '../../expressions/select-item-expression';
import { HookSelect, HookSelectValue } from './hook-select';
import { getHookDataNullSql } from '../../extra-features/hooks/hooks.sql';
import { getShapeFromSelect } from './select.utils';
import {
  addValue,
  isObjectEmpty,
  RecordString,
  RecordUnknown,
  quoteIdentifier,
  setFreeAlias,
} from '../../../utils';
import { ColumnsParsers } from '../../query-columns/query-column-parsers';
import { SubQueryForSql } from '../../internal-features/sub-query/sub-query-for-sql';
import {
  Expression,
  isExpression,
  SelectableOrExpression,
} from '../../expressions/expression';
import { isRelationQuery } from '../../relations';
import { OrchidOrmInternalError, UnhandledTypeError } from '../../errors';
import { Query } from '../../query';
import { getSelectedColumnData, makeRowToJson } from '../../sql/sql';
import {
  MutativeQueriesSelectRelationsSqlState,
  setMutativeQueriesSelectRelationsSqlState,
} from '../../internal-features/mutative-queries-select-relation/mutative-queries-select-relations.sql';

export type SelectItem = string | SelectAs | Expression | undefined;

export interface SelectAs {
  selectAs: SelectAsValue;
}

export interface SelectAsValue {
  [K: string]: string | Query | Expression | undefined;
}

export const setSqlCtxSelectList = (
  ctx: ToSQLCtx,
  table: ToSQLQuery,
  query: {
    selectShape: Column.QueryColumns;
    hookSelect?: HookSelect;
    selectCache?: QueryData['selectCache'];
    returnType?: QueryData['returnType'];
  },
  quotedAs?: string,
  isSubSql?: boolean,
  aliases?: string[],
): void => {
  if (query.selectCache) {
    if (aliases) aliases.push(...query.selectCache.aliases);
    ctx.selectList = [query.selectCache.sql];
  } else {
    ctx.selectList = selectToSqlList(
      ctx,
      table,
      query,
      quotedAs,
      query.hookSelect,
      isSubSql,
      aliases,
      undefined,
      undefined,
    );

    if (!isSubSql && ctx.topCtx.cteHooks?.hasSelect) {
      ctx.selectList.push(getHookDataNullSql(ctx.q));
      ctx.topCtx.cteHookTopNull =
        ctx.topCtx.cteHooks.hasDirectSelect && hasDirectWriteWithHooks(ctx.q)
          ? 'repeat'
          : 'added';
    }
  }
};

/**
 * Calls `visit` for every column that hooks and runtime computed columns need,
 * with the `name` that it has in SQL: a free one, such as `column2`, if the name
 * is already taken.
 * `reuse` is set when an item that is already in SELECT is used for it.
 *
 * It doesn't render SQL. The outer SELECT needs the names before its joins are
 * rendered, and must not run `selectSql` or `onAs`.
 */
export const forEachHookSelect = (
  table: ToSQLQuery,
  query: {
    select?: SelectItem[];
    selectAllShape?: RecordUnknown;
    selectedComputeds?: QueryData['selectedComputeds'];
  },
  quotedAs: string | undefined,
  hookSelect: HookSelect,
  visit: (
    column: string,
    item: HookSelectValue,
    columnName: string,
    name: string,
    reuse?: 'column' | 'alias',
  ) => void,
) => {
  let selected: RecordUnknown | undefined;
  let selectedAs: RecordString | undefined;
  if (query.select) {
    for (const item of query.select) {
      if (typeof item === 'string') {
        selected ??= {};
        selectedAs ??= {};
        if (item === '*') {
          for (const key in query.selectAllShape) {
            selected[key] = quotedAs;
            selectedAs[key] = key;
          }
        } else {
          const index = item.indexOf('.');
          if (index === -1) {
            selected[item] = quotedAs;
            selectedAs[item] = item;
          } else {
            const tableName = item.slice(0, index);
            const key = item.slice(index + 1);
            const as = key === '*' ? tableName : key;
            // A whole record takes the name, but isn't a column.
            selected[as] = key === '*' || `"${tableName}"`;
            selectedAs[as] = as;
          }
        }
      } else if (item && 'selectAs' in item) {
        for (const as in item.selectAs) {
          (selected ??= {})[as] = true;
          const value = item.selectAs[as];
          if (typeof value === 'string' && value) {
            (selectedAs ??= {})[value] = as;
          }
        }
      } else if (
        item instanceof SelectItemExpression &&
        typeof item.item === 'string' &&
        item.item !== '*'
      ) {
        const i = item.item.indexOf('.');
        if (i === -1 || item.item.slice(0, i) === table.table) {
          const key = item.item.slice(i + 1);
          if (key) {
            const column = (item.q as QueryData).selectShape[key];
            (selectedAs ??= {})[key] = column?.data.name || key;
          }
        }
      }
    }
  }

  let takenNames: RecordUnknown | undefined;
  for (const column of hookSelect.keys()) {
    const item = hookSelect.get(column) as HookSelectValue;
    const { select } = item;
    const index = typeof select === 'string' ? select.indexOf('.') : -1;
    const columnName =
      typeof select === 'string' ? select.slice(index + 1) : column;
    const quotedTable =
      typeof select === 'string'
        ? index === -1
          ? quotedAs
          : `"${select.slice(0, index)}"`
        : undefined;
    const selectedTable = selected?.[columnName];
    if (selectedTable && selectedTable === quotedTable) {
      visit(column, item, columnName, columnName, 'column');
    } else if (selectedTable) {
      takenNames ??= {
        ...selected,
        ...query.selectedComputeds,
        ...Object.fromEntries(hookSelect),
      };
      visit(column, item, columnName, setFreeAlias(takenNames, column, true));
    } else {
      const as = selectedAs?.[columnName];
      visit(
        column,
        item,
        columnName,
        as || columnName,
        as ? 'alias' : undefined,
      );
    }
  }
};

export const selectToSqlList = (
  ctx: ToSQLCtx,
  table: ToSQLQuery,
  query: {
    select?: QueryData['select'];
    selectAllColumns?: SelectAllColumn[];
    selectAllShape?: RecordUnknown;
    join?: QueryData['join'];
    hookSelect?: HookSelect;
    selectedComputeds?: QueryData['selectedComputeds'];
    selectShape: Column.QueryColumns;
    parsers?: ColumnsParsers;
    joinedShapes?: QueryData['joinedShapes'];
    returnType?: QueryData['returnType'];
    getColumn?: Column;
  },
  quotedAs: string | undefined,
  hookSelect: HookSelect | undefined = query.hookSelect,
  isSubSql?: boolean,
  aliases?: string[],
  jsonList?: { [K: string]: Column.Pick.Data | undefined },
  delayedRelationSelect?: MutativeQueriesSelectRelationsSqlState,
): string[] => {
  let list: string[] = [];

  // Restore the outer query after json renders a nested SELECT list.
  const { selectOf, keepRecordDeps } = ctx;
  // The JSON wrapper renders its source with the same ctx.q. Only the
  // shared join's own SELECT can omit different keys for each value.
  // An expression in `where` has its own `query`: the value isn't returned, so
  // keep the original record.
  const owner =
    query !== table.q || (keepRecordDeps && keepRecordDeps !== table.q)
      ? undefined
      : table.q;
  const sharedBy = owner?.sharedBy;
  ctx.selectOf = owner;

  ctx.selectedCount = 0;
  ctx.selectedAllOf = undefined;

  if (query.select) {
    for (const item of query.select) {
      if (typeof item === 'string') {
        let sql;
        if (item === '*') {
          sql = internalSelectAllSql(ctx, query, quotedAs, jsonList).join(', ');
        } else {
          ctx.selectedCount++;

          const index = item.indexOf('.');
          if (index !== -1) {
            const tableName = item.slice(0, index);
            const key = item.slice(index + 1);
            const as = key === '*' ? tableName : key;

            sql = tableColumnToSql(
              ctx,
              query,
              query.selectShape,
              tableName,
              key,
              quotedAs,
              true,
              as,
              jsonList,
            );
          } else {
            sql = simpleColumnToSQL(
              ctx,
              query,
              query.selectShape,
              item,
              query.selectShape[item],
              quotedAs,
              true,
              item,
              jsonList,
            );
          }
        }

        list.push(sql);
        aliases?.push('');
      } else if (item) {
        if ('selectAs' in item) {
          const obj = item.selectAs as {
            [K: string]: SelectableOrExpression | SubQueryForSql;
          };
          for (const as in obj) {
            ctx.selectedCount++;
            if (sharedBy) ctx.selectOf = as in sharedBy ? sharedBy[as] : owner;

            const value = obj[as];
            if (typeof value === 'object') {
              if (isExpression(value)) {
                let sql = value.toSQL(ctx, quotedAs);
                if (value.q.getColumn?.data.valueToArray) {
                  sql = `array[${sql}]`;
                }

                list.push(`${sql} "${as}"`);

                if (jsonList) {
                  jsonList[as] = value.result
                    .value as unknown as Column.Pick.Data;
                }

                aliases?.push(as);
              } else if (delayedRelationSelect && isRelationQuery(value)) {
                // delayed relations aren't physically selected: do not count that as a column.
                // except for when deleting a relation - in that case it's selected in the same query.
                if (
                  (delayedRelationSelect.query as Query).q.type !== 'delete'
                ) {
                  ctx.selectedCount--;
                }

                setMutativeQueriesSelectRelationsSqlState(
                  delayedRelationSelect,
                  as,
                  value,
                );
              } else {
                pushSubQuerySql(ctx, query, value, as, list, quotedAs, aliases);
                if (jsonList) {
                  jsonList[as] =
                    value.q.returnType === 'value' ||
                    value.q.returnType === 'valueOrThrow'
                      ? ((value.q.expr?.result.value ||
                          value.result?.value) as unknown as Column.Pick.Data)
                      : undefined;
                }
              }
            } else if (value) {
              list.push(
                columnToSql(
                  ctx,
                  table.q,
                  table.q.selectShape,
                  value as string,
                  quotedAs,
                  true,
                  as,
                  jsonList,
                ),
              );
              aliases?.push(as);
            }
          }
        } else {
          // selecting a single value from expression
          ctx.selectedCount++;
          let sql = item.toSQL(ctx, quotedAs);

          if (item.q.getColumn?.data.valueToArray) {
            sql = `array[${sql}]`;
          }

          list.push(ctx.aliasValue ? `${sql} ${quotedAs}` : sql);
          aliases?.push('');
        }
      }
    }
  }

  if (hookSelect) {
    forEachHookSelect(
      table,
      query,
      quotedAs,
      hookSelect,
      (column, item, columnName, name, reuse) => {
        if (reuse) {
          if (reuse === 'column') {
            if (!isSubSql) hookSelect.delete(column);
          } else {
            item.as = name;
            item.temp = columnName;
          }
          item.onAs?.forEach((fn) => fn(name));
          return;
        }

        const { select } = item;
        let selectQuotedAs;
        let col;
        if (typeof select === 'string') {
          const index = select.indexOf('.');
          if (index !== -1) {
            col = table.q.joinedShapes?.[select.slice(0, index)]?.[
              columnName
            ] as Column | undefined;
          } else {
            selectQuotedAs = quotedAs;
            col = table.shape[select] as Column | undefined;
          }
        }

        // must go after the checks above: `selectSql` can add values to the query
        let sql =
          typeof select === 'string'
            ? columnToSql(
                ctx,
                table.q,
                table.shape,
                select,
                selectQuotedAs,
                true,
                undefined,
                undefined,
                undefined,
                true,
              )
            : select.sql;

        if (name !== columnName) {
          item.as = name;
          item.temp = name;
          sql += ` ${quoteIdentifier(name)}`;
          item.onAs?.forEach((fn) => fn(name));
        } else {
          if (
            col?.data.name ||
            col?.data.selectSql ||
            typeof select === 'object'
          ) {
            sql += ` ${quoteIdentifier(columnName)}`;
          }
          item.temp = columnName;
          item.onAs?.forEach((fn) => fn(column));
        }

        if (jsonList) jsonList[name] = col;

        ctx.selectedCount++;
        list.push(sql);
      },
    );
  }

  if (!list.length && !query.select && query.returnType !== 'void') {
    list = internalSelectAllSql(ctx, query, quotedAs, jsonList);
  }

  ctx.selectOf = selectOf;
  return list;
};

export const selectToSql = (
  ctx: ToSQLCtx,
  table: ToSQLQuery,
  query: {
    select?: QueryData['select'];
    selectAllColumns?: SelectAllColumn[];
    selectAllShape?: RecordUnknown;
    join?: QueryData['join'];
    hookSelect?: HookSelect;
    selectedComputeds?: QueryData['selectedComputeds'];
    selectShape: Column.QueryColumns;
    parsers?: ColumnsParsers;
    joinedShapes?: QueryData['joinedShapes'];
    returnType?: QueryData['returnType'];
  },
  quotedAs: string | undefined,
  hookSelect: HookSelect | undefined = query.hookSelect,
  isSubSql?: boolean,
  aliases?: string[],
  jsonList?: { [K: string]: Column.Pick.Data | undefined },
  delayedRelationSelect?: MutativeQueriesSelectRelationsSqlState,
): string => {
  const list = selectToSqlList(
    ctx,
    table,
    query,
    quotedAs,
    hookSelect,
    isSubSql,
    aliases,
    jsonList,
    delayedRelationSelect,
  );

  return list.join(', ');
};

export interface SelectedAllOf {
  from?: QueryData['from'];
  withShapes?: QueryData['withShapes'];
  selectAllShape?: RecordUnknown;
}

// `selectShape` isn't counted: it also has values that are selected under new names
export const countAllColumns = ({
  from,
  withShapes,
  selectAllShape,
}: SelectedAllOf): number => {
  let count = 0;
  if (Array.isArray(from)) {
    for (const item of from) {
      const shape =
        typeof item === 'string'
          ? withShapes?.[item]?.shape
          : getShapeFromSelect(item as SubQueryForSql, true);
      for (const _ in shape) count++;
    }
  } else {
    for (const key in selectAllShape) {
      const column = selectAllShape[key] as Column.Pick.Data;
      if (!column.data.explicitSelect) count++;
    }
  }
  return count;
};

const internalSelectAllSql = (
  ctx: ToSQLCtx,
  query: {
    from?: QueryData['from'];
    with?: QueryData['with'];
    withShapes?: QueryData['withShapes'];
    updateFrom?: unknown;
    updateMany?: unknown;
    join?: QueryData['join'];
    selectAllColumns?: SelectAllColumn[];
    selectAllShape?: RecordUnknown;
    selectShape: Column.QueryColumns;
  },
  quotedAs?: string,
  jsonList?: { [K: string]: Column.Pick.Data | undefined },
): string[] => {
  if (jsonList) {
    for (const key in query.selectAllShape) {
      const column = query.selectAllShape[key] as Column.Pick.Data;
      jsonList[key] = getSelectedColumnData(column);
    }
  }

  let columnsCount: number | undefined;
  if (query.selectShape !== anyShape) {
    columnsCount = 0;
    for (const key in query.selectShape) {
      if (!(query.selectShape[key] as Column).data.explicitSelect) {
        columnsCount++;
      }
    }
  }

  if (!query.selectAllColumns) ctx.selectedAll = true;

  if (hasDirectWriteWithHooks(query)) {
    ctx.selectedCount += columnsCount || 0;
  } else if (query.selectAllColumns) {
    ctx.selectedCount += query.selectAllColumns.length;
  } else if (ctx.selectedAllOf) {
    // `*` is selected again
    ctx.selectedCount += countAllColumns(query);
  } else {
    ctx.selectedAllOf = query;
  }

  return selectAllSql(query, quotedAs, columnsCount, ctx);
};

export const selectAllSql = (
  q: {
    updateFrom?: unknown;
    updateMany?: unknown;
    join?: QueryData['join'];
    selectAllColumns?: SelectAllColumn[];
    selectAllShape?: RecordUnknown;
    selectShape: Column.QueryColumns;
  },
  quotedAs?: string,
  columnsCount?: number,
  ctx?: ToSQLCtx,
): string[] => {
  return q.join?.length || q.updateFrom || q.updateMany
    ? q.selectAllColumns?.map((item) =>
        selectAllColumnToSql(item, ctx, quotedAs, true),
      ) || (isEmptySelect(q.selectShape, columnsCount) ? [] : [`${quotedAs}.*`])
    : q.selectAllColumns
      ? q.selectAllColumns.map((item) =>
          selectAllColumnToSql(item, ctx, quotedAs),
        )
      : isEmptySelect(q.selectShape, columnsCount)
        ? []
        : ['*'];
};

const selectAllColumnToSql = (
  item: SelectAllColumn,
  ctx: ToSQLCtx | undefined,
  quotedAs: string | undefined,
  prefix?: true,
): string => {
  if (typeof item !== 'string') {
    return item(ctx as ToSQLCtx, quotedAs);
  }

  return prefix ? `${quotedAs}.${item}` : item;
};

const isEmptySelect = (shape: Column.QueryColumns, columnsCount?: number) =>
  columnsCount === undefined
    ? shape === anyShape
      ? false
      : isObjectEmpty(shape)
    : !columnsCount;

const pushSubQuerySql = (
  ctx: ToSQLCtx,
  mainQuery: {
    returnType?: QueryData['returnType'];
    getColumn?: Column;
  },
  query: SubQueryForSql,
  as: string,
  list: string[],
  quotedAs?: string,
  aliases?: string[],
) => {
  const { returnType = 'all' } = query.q;

  if (isQueryNone(query)) {
    let sql: string;
    switch (returnType) {
      case 'one':
      case 'oneOrThrow':
      case 'void':
        return;
      case 'value':
      case 'valueOrThrow': {
        const value = query.q.returning ? 0 : getNoneAggregateValue(query.q);
        if (value === undefined) return;

        sql = String(value);
        break;
      }
      case 'all':
      case 'pluck':
      case 'rows':
        sql = `'[]'::json`;
        break;
      default:
        throw new UnhandledTypeError(query, returnType);
    }
    list.push(`${wrapSubQueryValueToArray(mainQuery, sql)} "${as}"`);
    aliases?.push(as);
    return;
  }

  if (query.q.joinedForSelect) {
    let sql;
    switch (returnType) {
      case 'one':
      case 'oneOrThrow': {
        const table = query.q.joinedForSelect;
        const shape = query.q
          .joinedForSelectShape as unknown as Column.Shape.Data;
        sql = makeRowToJson(ctx, table, shape, false);
        break;
      }
      case 'all':
      case 'value':
      case 'pluck':
      case 'rows':
        sql = `"${query.q.joinedForSelect}"."${as}"`;
        break;
      case 'valueOrThrow':
        if (query.q.returning) return;
        sql = `"${query.q.joinedForSelect}"."${as}"`;
        break;
      case 'void':
        return;
      default:
        throw new UnhandledTypeError(query, returnType);
    }

    if (sql) {
      list.push(
        `${wrapSubQueryValueToArray(
          mainQuery,
          coalesce(ctx, query, sql, quotedAs),
        )} "${as}"`,
      );
      aliases?.push(as);
    }
    return;
  }

  switch (returnType) {
    case 'all':
    case 'one':
    case 'oneOrThrow':
      query = queryJson(query) as unknown as typeof query;
      break;
    case 'pluck': {
      const { select } = query.q;
      const first = select?.[0];
      if (!first && query.q.runtimeComputeds?.[as]) {
        query = queryJson(query) as unknown as typeof query;
      } else if (!first) {
        throw new OrchidOrmInternalError(
          query,
          `Nothing was selected for pluck`,
        );
      } else {
        const cloned = query.clone();
        cloned.q.select = [{ selectAs: { c: first } }] as SelectItem[];
        query = queryWrap(
          cloned,
          cloned.baseQuery.clone(),
        ) as unknown as SubQueryForSql;
        _queryGetOptional(
          query as never,
          new RawSql(`COALESCE(json_agg("c"), '[]')`),
        );
      }
      break;
    }
    case 'value':
    case 'valueOrThrow':
      if (!query.q.returning && query.q.runtimeComputeds?.[as]) {
        query = queryJson(query) as unknown as typeof query;
      }
      break;
    case 'rows':
    case 'void':
      break;
    default:
      throw new UnhandledTypeError(query, returnType);
  }

  list.push(
    `${wrapSubQueryValueToArray(
      mainQuery,
      coalesce(ctx, query, `(${moveMutativeQueryToCte(ctx, query)})`, quotedAs),
    )} "${as}"`,
  );
};

// a nested single-value query wraps its selected sub-query like it wraps an expression
const wrapSubQueryValueToArray = (
  mainQuery: {
    returnType?: QueryData['returnType'];
    getColumn?: Column;
  },
  sql: string,
) =>
  (mainQuery.returnType === 'value' ||
    mainQuery.returnType === 'valueOrThrow') &&
  mainQuery.getColumn?.data.valueToArray
    ? `array[${sql}]`
    : sql;

const coalesce = (
  ctx: ToSQLCtx,
  query: ToSQLQuery,
  sql: string,
  quotedAs?: string,
) => {
  const { coalesceValue } = query.q;
  if (coalesceValue !== undefined) {
    const value = isExpression(coalesceValue)
      ? coalesceValue.toSQL(ctx, quotedAs)
      : addValue(ctx.values, coalesceValue);
    return `COALESCE(${sql}, ${value})`;
  }

  return sql;
};
