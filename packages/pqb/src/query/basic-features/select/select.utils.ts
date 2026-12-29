import {
  addParserForRawExpression,
  BatchParser,
  BatchParserPathEntry,
  getQueryParsers,
  getValueParser,
  setParserToQuery,
} from '../../query-columns/query-column-parsers';
import { parseRecord } from '../../then/then';
import {
  RecordString,
  RecordUnknown,
  setObjectValueImmutable,
  spreadObjectValues,
} from '../../../utils';
import {
  Column,
  internalSchemaConfig,
  JSONTextColumn,
  setColumnData,
  UnknownColumn,
} from '../../../columns';
import { processComputedBatches } from '../../extra-features/computed/computed';
import { isQueryNone } from '../../extra-features/none/none';
import { cloneQueryBaseUnscoped } from '../wrap/wrap';
import { prepareSubQueryForSql } from '../../internal-features/sub-query/sub-query-for-sql';
import { RawSql } from '../../expressions/raw-sql';
import { SelectArg, SelectAsArg, SelectSelf } from './select';
import { _joinLateral } from '../join/join';
import {
  PickQueryQ,
  PickQueryQAndInternal,
  PickQuerySelectable,
} from '../../pick-query-types';
import {
  Expression,
  isExpression,
  SelectableOrExpression,
} from '../../expressions/expression';
import { getFullColumnTable, pushQueryArrayImmutable } from '../../query.utils';
import { IsQuery, Query, QueryReturnType } from '../../query';
import { NotFoundError } from '../../errors';
import { finalizeNestedHookSelect } from '../../extra-features/hooks/hooks';
import { applyBatchTransforms } from '../../extra-features/data-transform/transform';
import { resolveSubQueryCallback } from '../../internal-features/sub-query/sub-query';
import { isRelationQuery } from '../../relations';
import { _copyQueryAliasToQuery } from '../as/as';
import { _addToHookSelect, _addToHookSelectWithTable } from './hook-select';
import { SelectAsValue, SelectItem } from './select.sql';
import { pushQueryValueImmutable, QueryData } from '../../query-data';
import { ToSQLQuery } from '../../sql/to-sql';
import { setSelectRelation } from '../../internal-features/mutative-queries-select-relation/mutative-queries-select-relations.qb';
import { getSelectedColumnData } from '../../sql/sql';
import { _getSelectableColumn } from '../get/get.utils';
import { parseValueArrayText } from '../get/value-array';

// Add parsers when selecting a full joined table by name or alias.
// It always selects a single record, not array, it's documented.
const addParsersForSelectJoinedWildcard = (
  q: PickQueryQ,
  arg: string,
  as: string = arg,
) => {
  const parsers = q.q.joinedParsers?.[arg];
  if (parsers) {
    setParserToQuery(q.q, as, (row) => parseRecord(parsers, row));
  }

  const batchParsers = q.q.joinedBatchParsers?.[arg];
  if (batchParsers) {
    pushQueryArrayImmutable(
      q,
      'batchParsers',
      batchParsers.map((x) => ({
        path: [{ key: as as string, returnType: 'one' }, ...x.path],
        fn: x.fn,
      })),
    );
  }
};

// batch parser path of a single-value query selected under `key`:
// the query's batch parsers are rooted at its value, which is the `key` itself,
// or its first element when the value is wrapped into an array
const getNestedValueBatchParserPath = (
  key: string,
  q: QueryData,
  path: BatchParserPathEntry[],
): BatchParserPathEntry[] => {
  const { returnType } = path[0];
  return (q.getColumn as Column.Pick.Data | undefined)?.data.valueToArray
    ? [
        { key, returnType: q.returnType },
        { key: '0', returnType },
        ...path.slice(1),
      ]
    : [{ key, returnType }, ...path.slice(1)];
};

export interface QueryBatchResult {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  parent: any;
  key: PropertyKey;
}

// add parser for a single key-value pair of selected object
export const addParserForSelectItem = <T extends PickQuerySelectable>(
  query: T,
  as: string | undefined,
  key: string,
  arg: SelectableOrExpression<T> | Query,
  columnAlias?: string,
  joinQuery?: boolean,
): string | Expression | Query | undefined => {
  if (typeof arg === 'object') {
    const { q } = arg as Query;

    if (q.batchParsers) {
      const isValue =
        q.returnType === 'value' || q.returnType === 'valueOrThrow';

      pushQueryArrayImmutable(
        query as unknown as Query,
        'batchParsers',
        q.batchParsers.map((bp) => ({
          path: isValue
            ? getNestedValueBatchParserPath(key, q, bp.path)
            : [{ key, returnType: q.returnType }, ...bp.path],
          fn: bp.fn,
        })),
      );
    }

    const parsers = isExpression(arg)
      ? undefined
      : getQueryParsers(arg as Query);

    if (
      parsers ||
      q.hookSelect ||
      q.transform ||
      q.returnType === 'oneOrThrow' ||
      q.returnType === 'valueOrThrow' ||
      q.returnType === 'one' ||
      q.returnType === 'value'
    ) {
      pushQueryValueImmutable(query as unknown as Query, 'batchParsers', {
        path: [{ key, returnType: q.returnType }],
        fn: (path, queryResult) => {
          const { rows } = queryResult;
          const originalReturnType = q.returnType || 'all';
          let returnType = originalReturnType;
          const { hookSelect } = q;
          const batches: QueryBatchResult[] = [];

          if (returnType === 'value' || returnType === 'valueOrThrow') {
            if (hookSelect) {
              batches.push = (item) => {
                // if the item has no key, it means value return was implicitly turned into 'one' return,
                // happens when getting a computed column
                if (!(key in item)) {
                  returnType = returnType === 'value' ? 'one' : 'oneOrThrow';
                }
                batches.push = Array.prototype.push;
                return batches.push(item);
              };
            }
          }

          collectNestedSelectBatches(batches, rows, path);

          switch (returnType) {
            case 'all': {
              if (parsers) {
                for (const { data } of batches) {
                  for (const one of data) {
                    parseRecord(parsers, one);
                  }
                }
              }
              break;
            }
            case 'one':
            case 'oneOrThrow': {
              if (parsers) {
                if (returnType === 'one') {
                  for (const batch of batches) {
                    if (batch.data) parseRecord(parsers, batch.data);
                    else batch.parent[batch.key] = batch.data = undefined; // null to undefined
                  }
                } else {
                  for (const { data } of batches) {
                    if (!data) throw new NotFoundError(arg as Query);
                    parseRecord(parsers, data);
                  }
                }
              } else if (returnType === 'one') {
                for (const batch of batches) {
                  if (!batch.data)
                    batch.parent[batch.key] = batch.data = undefined; // null to undefined
                }
              } else {
                for (const { data } of batches) {
                  if (!data) throw new NotFoundError(arg as Query);
                }
              }

              if (hookSelect) {
                for (const batch of batches) {
                  batch.data = [batch.data];
                }
              }

              break;
            }
            case 'pluck': {
              const parse = parsers?.pluck;
              if (parse) {
                for (const { data } of batches) {
                  for (let i = 0; i < data.length; i++) {
                    (data as unknown as RecordUnknown)[i] = parse(data[i]);
                  }
                }
              }

              // not transforming data for hookSelect because it's set to load 'all' elsewhere for this case

              break;
            }
            case 'value':
            case 'valueOrThrow': {
              const data = (q.getColumn as Column.Pick.Data | undefined)?.data;
              const notNullable = !data?.isNullable;
              const valueToArray = data?.valueToArray;
              if (valueToArray) parseValueArrayBatches(batches);

              const parse = getValueParser(parsers);
              if (parse) {
                if (returnType === 'value') {
                  if (valueToArray) {
                    for (const item of batches) {
                      item.parent[item.key] = item.data = item.data
                        ? item.data[0] === null
                          ? null
                          : parse(item.data[0])
                        : q.notFoundDefault;
                    }
                  } else {
                    for (const item of batches) {
                      item.parent[item.key] = item.data =
                        item.data === null
                          ? q.notFoundDefault
                          : parse(item.data);
                    }
                  }
                } else {
                  if (valueToArray) {
                    for (const item of batches) {
                      if (!item.data) {
                        throw new NotFoundError(arg as Query);
                      }

                      item.parent[item.key] = item.data =
                        item.data[0] === null ? null : parse(item.data[0]);
                    }
                  } else {
                    for (const item of batches) {
                      if (notNullable && item.data === null) {
                        throw new NotFoundError(arg as Query);
                      }

                      item.parent[item.key] = item.data = parse(item.data);
                    }
                  }
                }
              } else if (returnType === 'value') {
                if (valueToArray) {
                  for (const item of batches) {
                    item.parent[item.key] = item.data = item.data
                      ? item.data[0]
                      : q.notFoundDefault;
                  }
                } else {
                  for (const item of batches) {
                    if (item.data === undefined) {
                      item.parent[item.key] = item.data = q.notFoundDefault;
                    }
                  }
                }
              } else if (valueToArray) {
                for (const item of batches) {
                  if (!item.data) {
                    throw new NotFoundError(arg as Query);
                  }
                  item.parent[item.key] = item.data = item.data[0];
                }
              } else if (notNullable) {
                for (const { data } of batches) {
                  if (data === null) {
                    throw new NotFoundError(arg as Query);
                  }
                }
              }

              if (hookSelect) {
                for (const batch of batches) {
                  batch.data = [batch.data];
                }
              }

              break;
            }
          }

          if (hookSelect) {
            let tempColumns: Set<string> | undefined;
            let renames: RecordString | undefined;
            for (const column of hookSelect.keys()) {
              const select = hookSelect!.get(column)!;

              if (select.as) (renames ??= {})[column] = select.as;

              if (select.temp) {
                (tempColumns ??= new Set())?.add(select.as || column);
              }
            }

            if (renames) {
              for (const { data } of batches) {
                for (const record of data) {
                  if (record) {
                    for (const a in renames) {
                      const value = record[renames[a]];
                      record[renames[a]] = record[a];
                      record[a] = value;
                    }
                  }
                }
              }
            }

            if (q.selectedComputeds) {
              const maybePromise = processComputedBatches(
                q,
                batches,
                originalReturnType,
                returnType,
                tempColumns,
                renames,
                key,
              );
              if (maybePromise) return maybePromise;
            }

            finalizeNestedHookSelect(
              batches,
              originalReturnType,
              tempColumns,
              renames,
              key,
            );
          }

          applyBatchTransforms(q, batches);
          return;
        },
      } as BatchParser);
    }

    if (!joinQuery && (arg as Query).q?.subQuery && arg.q.expr) {
      arg = arg.q.expr;
    }

    if (isExpression(arg)) {
      addParserForRawExpression(query as never, key, arg);
      return arg;
    }

    return arg;
  }

  return setParserForSelectedString(
    query as never,
    arg as string,
    as,
    key,
    columnAlias,
  );
};

// All batches have the same column type: stop at the first array already parsed by the driver.
const parseValueArrayBatches = (batches: QueryBatchResult[]) => {
  for (const batch of batches) {
    if (!batch.data) continue;
    if (typeof batch.data !== 'string') return;
    batch.data = parseValueArrayText(batch.data);
  }
};

const collectNestedSelectBatches = (
  batches: QueryBatchResult[],
  rows: unknown[],
  path: BatchParserPathEntry[],
) => {
  const last = path.length - 1;
  const { key, returnType } = path[0];

  for (const row of rows) {
    processNestedSelectPathEntry(batches, path, key, returnType, 0, last, row);
  }
};

const processNestedSelectPathEntry = (
  batches: QueryBatchResult[],
  path: BatchParserPathEntry[],
  thisKey: string,
  thisReturnType: QueryReturnType,
  i: number,
  last: number,
  parent: unknown,
) => {
  let data = (parent as RecordUnknown)[thisKey];
  if (i === last) {
    batches.push({
      data,
      parent,
      key: thisKey,
    });
  } else {
    // Optional single relations can be null, don't descend into nested paths.
    if (!data) return;

    const { key, returnType } = path[++i];
    if (!thisReturnType || thisReturnType === 'all') {
      for (const row of data as unknown[]) {
        processNestedSelectPathEntry(
          batches,
          path,
          key,
          returnType,
          i,
          last,
          row,
        );
      }
    } else {
      // replace the text in the parent so that subsequent parsers can read the array
      if (typeof data === 'string') {
        data = (parent as RecordUnknown)[thisKey] = parseValueArrayText(data);
      }

      processNestedSelectPathEntry(
        batches,
        path,
        key,
        returnType,
        i,
        last,
        data,
      );
    }
  }
};

// reuse SQL for empty array for JSON agg expressions
const emptyArrSQL = new RawSql("'[]'");

// process select argument: add parsers, join relations when needed
export const processSelectArg = <T extends SelectSelf>(
  q: T,
  as: string | undefined,
  arg: SelectArg<T>,
  columnAs?: string,
): SelectItem | undefined | false => {
  const query = q as unknown as Query;
  if (typeof arg === 'string') {
    return setParserForSelectedString(query, arg, as, columnAs);
  }

  const selectAs: SelectAsValue = {};
  const fromShape = (query.q.fromShape ??= query.q.selectShape);
  const selectShape = (query.q.selectShape = { ...query.q.selectShape });

  for (const key in arg as unknown as SelectAsArg<T>) {
    const item = processSelectAsArg(
      q,
      selectAs,
      as,
      key,
      (arg as unknown as SelectAsArg<T>)[key],
      key,
    );
    if (item) {
      // keep a source column for conditions, joins, and relation loading
      if (!fromShape[key]) selectShape[key] = item;
    } else if (item === false) {
      // propagate `none` state of a joined sub-query
      return false;
    }

    // conditions keep referring to a source column when a relation is joined under its key
    if (query.q.valuesJoinedAs?.[key] && fromShape[key]) {
      setObjectValueImmutable(
        query.q,
        'valuesJoinedUnderColumns',
        key,
        item || UnknownColumn.instance,
      );
    }
  }

  return { selectAs };
};

export const processSelectAsArg = <T extends SelectSelf>(
  q: T,
  selectAs: SelectAsValue,
  as: string | undefined,
  key: string,
  arg: SelectAsArg<T>[string],
  columnAlias?: string,
  outerReturnType?: QueryReturnType,
): Column | undefined | false => {
  const query = q as unknown as Query;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let value = arg as any;
  let joinQuery: boolean | undefined;
  let column: Column | undefined;

  if (typeof value === 'function') {
    value = resolveSubQueryCallback(q as unknown as ToSQLQuery, value) as Query;

    if (isQueryNone(value)) {
      if (value.q.innerJoinLateral) {
        return false;
      }
    }

    if (isExpression(value)) {
      column = value.result.value as Column;
    } else {
      // subQuery is undefined when doing `select({ x: () => db.someTable })`, returning unrelated query
      // subQuery is 1 when doing `select({ x: (q) => q })`, returning a self query
      const isSelfReferencingQuery = value.q.subQuery === 1;
      // subQuery is > 1 when doing `select({ x: (q) => q.relation })`, returning a relation
      const isSelectingRelation = value.q.subQuery && value.q.subQuery > 1;

      if (isRelationQuery(value) && isSelectingRelation) {
        joinQuery = true;
        setSelectRelation(query.q);

        value = value.joinQuery(value, q as unknown as IsQuery);

        let subQuery;
        const { returnType, innerJoinLateral } = value.q;
        if (!returnType || returnType === 'all') {
          subQuery = value.json(false);

          // no need to coalesce in case of inner lateral join.
          if (!innerJoinLateral) {
            value.q.coalesceValue = emptyArrSQL;
          }
        } else if (returnType === 'pluck') {
          // no select in case of plucking a computed
          subQuery = value.q.select
            ? value
                .wrap(cloneQueryBaseUnscoped(value))
                .jsonAgg(value.q.select[0])
            : value.json(false);

          value.q.coalesceValue = emptyArrSQL;
        } else {
          if (returnType === 'value' || returnType === 'valueOrThrow') {
            if (value.q.select) {
              // todo: investigate what is this for
              if (typeof value.q.select[0] === 'string') {
                value.q.select[0] = {
                  selectAs: { r: value.q.select[0] },
                };
              }

              subQuery = value;
            } else {
              subQuery = value.json(false);
            }
          } else {
            subQuery = value;
          }
        }

        const joinLateral =
          innerJoinLateral || query.q.returnType === 'valueOrThrow';

        const as = _joinLateral(
          q,
          joinLateral ? 'JOIN' : 'LEFT JOIN',
          subQuery,
          key,
          // no need for `ON p.r IS NOT NULL` check when joining a single record,
          // `JOIN` will handle it on itself.
          innerJoinLateral &&
            returnType !== 'one' &&
            returnType !== 'oneOrThrow',
        );

        if (as) {
          value.q.joinedForSelect = _copyQueryAliasToQuery(
            value,
            q as unknown as Query,
            as,
          );
          value.q.joinedForSelectShape = query.q.joinedShapes?.[key];
        }
      }

      if (value.q.getColumn?.data.skipValueToArray) {
        value.q.notFoundDefault ??= null;
      } else if (
        !value.q.type &&
        (value.q.returnType === 'value' ||
          value.q.returnType === 'valueOrThrow') &&
        !isSelfReferencingQuery
      ) {
        const column = Object.create(
          value.q.getColumn || UnknownColumn.instance,
        );
        column.data = { ...column.data, valueToArray: true };

        if (joinQuery) {
          // `name: undefined` for the case when the select implicitly joins, aliases the selected columns,
          // `where` uses the joined columns in conditions, and in this case `where` needs to use joined columns aliases - not their real db names.
          column.data.name = undefined;
        }

        value.q.getColumn = column;
        if (value.q.expr) {
          value.q.expr.q.getColumn = column;
        }
      }

      if (
        (outerReturnType === 'value' || isSelfReferencingQuery) &&
        value.q.returnType === 'valueOrThrow'
      ) {
        value.q.returnType = 'value';
      }

      column = value.q.getColumn;

      value = prepareSubQueryForSql(q as never, value);
    }
  } else if (typeof value === 'string') {
    const joinedAs = query.q.valuesJoinedAs?.[value];

    column = (
      joinedAs
        ? query.q.joinedShapes?.[joinedAs]?.value
        : _getSelectableColumn(query as never, value)
    ) as Column | undefined;
  } else {
    column = value.result.value;
  }

  selectAs[key] = addParserForSelectItem(
    query as never,
    as,
    key,
    value as SelectableOrExpression<T> | Query,
    columnAlias,
    joinQuery,
  );

  return column;
};

// process string select arg
// adds a column parser for a column
// when table.* string is provided, sets a parser for a joined table
export const setParserForSelectedString = (
  query: PickQueryQAndInternal,
  arg: string,
  as: string | undefined,
  columnAs?: string,
  columnAlias?: string,
): string | undefined => {
  const { q } = query;
  const joinedAs = q.valuesJoinedAs?.[arg];
  if (joinedAs) {
    const parser = q.joinedParsers?.[joinedAs]?.v;
    if (parser) setParserToQuery(q, columnAs || arg, parser);
    return joinedAs + '.' + arg;
  }

  const index = arg.indexOf('.');
  if (index === -1) {
    return selectColumn(query, q, arg, columnAs, columnAlias);
  }

  const table = getFullColumnTable(query as unknown as IsQuery, arg, index, as);
  const column = arg.slice(index + 1);

  // 'table.*' is selecting a full joined record (without computeds)
  if (column === '*') {
    addParsersForSelectJoinedWildcard(query, table, columnAs);
    return table === as ? column : arg;
  }

  if (table === as) {
    return selectColumn(query, q, column, columnAs, columnAlias);
  }

  const parser = q.joinedParsers?.[table]?.[column];
  if (parser) setParserToQuery(q, columnAs || column, parser);

  const batchParsers = q.joinedBatchParsers?.[table];
  if (batchParsers) {
    let cloned = false;
    for (const bp of batchParsers) {
      if (bp.path[0].key === column) {
        if (!cloned) {
          q.batchParsers = [...(q.batchParsers || [])];
          cloned = true;
        }
        q.batchParsers!.push(bp);
      }
    }
  }

  const computeds = q.joinedComputeds?.[table];
  if (computeds?.[column]) {
    const computed = computeds[column];
    _addToHookSelectWithTable(query, computed.deps, table);

    setObjectValueImmutable(q, 'selectedComputeds', column, computed);
    return;
  }

  return arg;
};

const selectColumn = (
  query: PickQueryQAndInternal,
  q: QueryData,
  key: string,
  columnAs?: string,
  columnAlias?: string,
) => {
  if (key === '*') {
    const { defaultParsers } = query.q;
    if (defaultParsers) {
      spreadObjectValues(query.q, 'parsers', defaultParsers);
    }
  } else {
    const parser = query.q.defaultParsers?.[key];
    if (parser) setObjectValueImmutable(q, 'parsers', columnAs || key, parser);

    if (q.runtimeComputeds?.[key]) {
      const computed = q.runtimeComputeds[key];
      _addToHookSelect(query, computed.deps);

      query.q.selectedComputeds = {
        ...query.q.selectedComputeds,
        [columnAlias || key]: computed,
      };
      return;
    }
  }

  return key;
};

// is mapping the result of a query into a columns shape
// in this way, the result of a sub query becomes available outside of it for using in WHERE and other methods
//
// when isSubQuery is true, it will remove data.name of columns,
// so that outside of the sub-query the columns are named with app-side names,
// while db column names are encapsulated inside the sub-query
//
// `isLateral` is for `joinLateral` and for selected relations, see `getLateralShape`.
// Other joins don't set it, even if they generate `JOIN LATERAL`.
export const getShapeFromSelect = (
  q: IsQuery,
  isSubQuery?: boolean,
  isLateral?: boolean,
): Column.QueryColumns => {
  const query = (q as Query).q;
  // a select with a union outputs the columns of its first query,
  // a mutation outputs its own returning columns.
  if (query.union && !query.type) {
    return getOutputShape(query.union.b, isLateral);
  }

  const { selectShape } = query;
  let select: SelectItem[] | undefined;

  if (query.selectedComputeds) {
    select = query.select ? [...query.select] : [];
    for (const key in query.selectedComputeds) {
      select.push(...query.selectedComputeds[key].deps);
    }
  } else {
    select = query.select;
  }

  let result: Column.QueryColumns;
  if (!select) {
    if (query.type) {
      // mutative queries with no select are returning nothing
      result = {};
    } else if (isSubQuery) {
      // when no select, and it is a sub-query, return the table shape with unnamed columns
      result = {};
      for (const key in selectShape) {
        const column = selectShape[key];
        if (!column.data.explicitSelect) {
          result[key] = column.data.name
            ? setColumnData(column, 'name', undefined)
            : column;
        }
      }
    } else {
      result = selectShape;
    }
  } else {
    result = {};
    for (const item of select) {
      if (typeof item === 'string') {
        addColumnToShapeFromSelect(
          q,
          item,
          selectShape,
          query,
          result,
          isSubQuery,
          undefined,
          isLateral,
        );
      } else if (isExpression(item)) {
        result.value = item.result.value;
      } else if (item && 'selectAs' in item) {
        for (const key in item.selectAs) {
          const it = item.selectAs[key];
          if (typeof it === 'string') {
            addColumnToShapeFromSelect(
              q,
              it,
              selectShape,
              query,
              result,
              isSubQuery,
              key,
              isLateral,
            );
          } else if (isExpression(it)) {
            result[key] = it.result.value || UnknownColumn.instance;
          } else if (it) {
            const { returnType } = it.q;
            if (returnType === 'value' || returnType === 'valueOrThrow') {
              const type = it.q.getColumn;
              result[key] = type
                ? mapSubSelectColumn(
                    type as unknown as Column.Pick.Data,
                    isSubQuery,
                  )
                : UnknownColumn.instance;
            } else {
              result[key] = new JSONTextColumn(internalSchemaConfig, undefined);
            }
          }
        }
      }
    }
  }

  return result;
};

// Describes a column that a sub-query has already selected under a key:
// outside of the sub-query it is read by that key, and its SQL must not be applied again.
const toSelectedColumn = (column: Column.Pick.Data): Column => {
  const cloned = Object.create(column);
  cloned.data = {
    ...column.data,
    // a column selected by an expression still has its name and `explicitSelect`
    name: undefined,
    explicitSelect: undefined,
    // a computed column stores its SQL in `selectSql` as well
    computed: undefined,
    selectSql: undefined,
    // `selectSql` can change the type of the value
    jsonCast: getSelectedColumnData(column).data.jsonCast,
  };
  return cloned;
};

// Returns the shape of a query joined with `JOIN LATERAL`:
// it outputs every column under a key, with SQL of the column applied.
export const getLateralShape = (q: IsQuery): Column.QueryColumns => {
  const shape = getShapeFromSelect(q, true, true);

  for (const key in shape) {
    // a selected column has no description when it is a value of raw SQL without a type
    const column = shape[key] as unknown as Column.Pick.Data | undefined;
    if (column?.data.selectSql || column?.data.computed) {
      shape[key] = toSelectedColumn(column);
    }
  }

  return shape;
};

// returns the shape of a query for reading it from outside:
// a SQL computed column that the query outputs under a key is computed inside of the query,
// outside it is a plain column that is read by that key
export const getOutputShape = (
  q: IsQuery,
  isLateral?: boolean,
): Column.QueryColumns => {
  const { union, type, select } = (q as Query).q;
  // a select with a union outputs the columns of its first query
  if (union && !type) return getOutputShape(union.b, isLateral);

  const shape = getShapeFromSelect(q, true, isLateral);

  // a value selected without a key, such as the value of `get`, has no alias in SQL,
  // so outside it cannot be read by a key
  let unaliasedValue: unknown;
  if (select) {
    for (const item of select) {
      if (isExpression(item)) unaliasedValue = item.result.value;
    }
  }

  for (const key in shape) {
    // a selected column has no description when it is a value of raw SQL without a type
    const column = shape[key] as unknown as Column.Pick.Data | undefined;
    if (column?.data.computed && column !== unaliasedValue) {
      shape[key] = toSelectedColumn(column);
    }
  }

  return shape;
};

// converts selected items into a shape of columns
// when `isSubQuery` is true, it un-names named columns
const addColumnToShapeFromSelect = (
  q: IsQuery,
  arg: string,
  shape: Column.QueryColumns,
  query: QueryData,
  result: Column.QueryColumns,
  isSubQuery?: boolean,
  key?: string,
  isLateral?: boolean,
) => {
  const index = arg.indexOf('.');
  if (index !== -1) {
    const as = (q as Query).q.as || (q as Query).table;
    const table = getFullColumnTable(q, arg, index, as);
    const column = arg.slice(index + 1);
    if (table === as) {
      result[key || column] = shape[column];
    } else if (isLateral && column === '*') {
      result[key || table] = new JSONTextColumn(
        internalSchemaConfig,
        undefined,
      );
    } else {
      const it = query.joinedShapes?.[table]?.[column];
      if (it)
        result[key || column] = mapSubSelectColumn(
          it as unknown as Column.Pick.Data,
          isSubQuery,
        );
    }
  } else if (arg === '*') {
    for (const key in shape) {
      if (!(shape[key] as unknown as Column.Pick.Data).data.explicitSelect) {
        result[key] = mapSubSelectColumn(
          shape[key] as unknown as Column.Pick.Data,
          isSubQuery,
        );
      }
    }
  } else if (!isLateral || shape[arg] || !result[key || arg]) {
    // a dependency of a computed column of another table is not in the shape,
    // it must not replace the column that is also selected from that table
    result[key || arg] = mapSubSelectColumn(
      shape[arg] as unknown as Column.Pick.Data,
      isSubQuery,
    );
  }
};

// un-name a column if `isSubQuery` is true
const mapSubSelectColumn = (column: Column.Pick.Data, isSubQuery?: boolean) => {
  // `!column` is needed for case when wrong column is passed to subquery (see issue #236)
  if (
    !isSubQuery ||
    !column ||
    (!column.data.name && !column.data.explicitSelect)
  ) {
    return column;
  }

  const cloned = Object.create(column);
  cloned.data = { ...column.data, name: undefined, explicitSelect: undefined };
  return cloned;
};
