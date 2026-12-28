import { Query, QueryReturnType } from '../query';
import { QueryLogObject } from '../basic-features/log/log';
import {
  _runAfterCommitHooks,
  AsyncTransactionState,
  getAfterCommitScope,
} from '../basic-features/transaction/transaction';
import { startAfterCommitRun } from '../../testTransaction';
import { processComputedResult } from '../extra-features/computed/computed';
import { Column, ColumnsShape } from '../../columns';
import { HookPurpose } from '../extra-features/hooks/hooks.sql';
import { HookAction } from '../extra-features/hooks/hooks';
import { TableHook } from '../basic-features/select/hook-select';
import {
  Adapter,
  AfterCommitHook,
  generateSavepointName,
  getDriverErrorCode,
  HackySavepointState,
  QueryResult,
  SqlSessionState,
  TransactionAdapter,
} from '../../adapters/adapter';
import {
  sqlSessionContextGetStateFromAsyncState,
  sqlSessionContextHasState,
} from '../../adapters/features/sql-session-context';
import {
  commitSql,
  concatOptionalArrays,
  emptyArray,
  MaybePromise,
  RecordUnknown,
  ShallowSimplify,
} from '../../utils';
import {
  ColumnParser,
  ColumnsParsers,
  getQueryParsers,
  getValueParser,
} from '../query-columns/query-column-parsers';
import { _clone } from '../basic-features/clone/clone';
import { NotFoundError, QueryError, TransactionEndedError } from '../errors';
import { SingleSql, SingleSqlItem, Sql } from '../sql/sql';
import { countSelect } from '../expressions/raw-sql';
import { applyTransforms } from '../extra-features/data-transform/transform';
import { HandleResult, QueryAfterHook, QueryBeforeHook } from '../query-data';
import {
  callBeforeHooks,
  toSqlWithHookSets,
} from '../extra-features/hooks/hook-sets';
import { PickQueryReturnType } from '../pick-query-types';
import {
  AsyncState,
  buildSqlWithDefaultSchema,
} from '../basic-features/storage/storage';
import {
  checkIfNeedResultAllForMutativeQueriesSelectRelations,
  checkIfShouldReleaseSavepointForMutativeQueriesSelectRelations,
  loadMutativeQueriesSelectRelations,
} from '../internal-features/mutative-queries-select-relation/mutative-queries-select-relations.result-handler';
import { isWhereEmptyIn } from '../basic-features/where/empty-in';
import { noneMethods } from '../extra-features/none/none';

// This is a standard Promise['then'] method
// copied from TS standard library because the original `then` is not decoupled from the Promise
export interface QueryThen<T> {
  <TResult1 = T, TResult2 = never>(
    onfulfilled?: (value: T) => TResult1 | PromiseLike<TResult1>,
    // oxlint-disable-next-line typescript/no-explicit-any
    onrejected?: (reason: any) => TResult2 | PromiseLike<TResult2>,
  ): Promise<TResult1 | TResult2>;
} // This is a standard Promise['catch'] method

export type QueryThenShallowSimplify<T> = QueryThen<ShallowSimplify<T>>;

export type QueryThenShallowSimplifyArr<T> = QueryThen<ShallowSimplify<T>[]>;

export type QueryThenShallowSimplifyOptional<T> = QueryThen<
  ShallowSimplify<T> | undefined
>;

export type QueryThenByQuery<
  T extends PickQueryReturnType,
  Result extends Column.QueryColumns,
> = T['returnType'] extends undefined | 'all'
  ? QueryThenShallowSimplifyArr<ColumnsShape.Output<Result>>
  : T['returnType'] extends 'one'
    ? QueryThenShallowSimplifyOptional<ColumnsShape.Output<Result>>
    : T['returnType'] extends 'oneOrThrow'
      ? QueryThenShallowSimplify<ColumnsShape.Output<Result>>
      : T['returnType'] extends 'value'
        ? QueryThen<Result['value']['__outputType'] | undefined>
        : T['returnType'] extends 'valueOrThrow'
          ? QueryThen<Result['value']['__outputType']>
          : T['returnType'] extends 'rows'
            ? QueryThen<ColumnsShape.Output<Result>[keyof Result][][]>
            : T['returnType'] extends 'pluck'
              ? QueryThen<Result['pluck']['__outputType'][]>
              : QueryThen<void>;

export type QueryThenByReturnType<
  T extends QueryReturnType,
  Result extends Column.QueryColumns,
> = T extends undefined | 'all'
  ? QueryThenShallowSimplifyArr<ColumnsShape.Output<Result>>
  : T extends 'one'
    ? QueryThenShallowSimplifyOptional<ColumnsShape.Output<Result>>
    : T extends 'oneOrThrow'
      ? QueryThenShallowSimplify<ColumnsShape.Output<Result>>
      : T extends 'value'
        ? QueryThen<Result['value']['__outputType'] | undefined>
        : T extends 'valueOrThrow'
          ? QueryThen<Result['value']['__outputType']>
          : T extends 'rows'
            ? QueryThen<ColumnsShape.Output<Result>[keyof Result][][]>
            : T extends 'pluck'
              ? QueryThen<Result['pluck']['__outputType'][]>
              : QueryThen<void>;

// copied from TS standard library because the original `catch` is not decoupled from the Promise
export interface QueryCatch {
  <Q, TResult = never>(
    // oxlint-disable-next-line typescript/no-explicit-any
    this: { then: (onfulfilled?: (value: Q) => any) => any },
    // oxlint-disable-next-line typescript/no-explicit-any
    onrejected?: (reason: any) => TResult | PromiseLike<TResult>,
  ): Promise<Q | TResult>;
}

export const queryMethodByReturnType: {
  [K in string]: 'query' | 'arrays';
} = {
  undefined: 'query',
  all: 'query',
  rows: 'arrays',
  pluck: 'arrays',
  one: 'query',
  oneOrThrow: 'query',
  value: 'arrays',
  valueOrThrow: 'arrays',
  void: 'arrays',
};

type Resolve = // oxlint-disable-next-line typescript/no-explicit-any
  (result: any) => any;
type Reject = // oxlint-disable-next-line typescript/no-explicit-any
  (error: any) => any;

export interface QueryCatchers {
  catchUniqueError<ThenResult, CatchResult>(
    // oxlint-disable-next-line typescript/no-explicit-any
    this: { then: (onfulfilled?: (value: ThenResult) => any) => any },
    fn: (reason: QueryError) => CatchResult,
  ): Promise<ThenResult | CatchResult>;
}

export class Then implements QueryCatchers {
  catch(
    this: Query,
    // oxlint-disable-next-line typescript/no-explicit-any
    fn: (reason: any) => unknown,
  ) {
    const q = _clone(this as unknown as Query);
    q.q.catch = true;
    return q.then(undefined, fn);
  }

  catchUniqueError(fn: (reason: QueryError) => unknown) {
    const q = _clone(this as unknown as Query);
    q.q.catch = true;
    return q.then(undefined, (err) => {
      if (err instanceof QueryError && err.isUnique) {
        return fn(err);
      } else {
        throw err;
      }
    }) as never;
  }
}

// For storing error with the stacktrace leading to the code which calls `await query`,
// using it later when catching query error.
let queryError: Error = undefined as unknown as Error;

// `query.then` getter: it must be a getter to store the error with stacktrace prior to executing `await`.
export const getThen = function (): (
  this: Query,
  resolve?: Resolve,
  reject?: Reject,
) => Promise<unknown> {
  queryError = new Error();
  return maybeWrappedThen;
};

Object.defineProperty(Then.prototype, 'then', {
  configurable: true,
  get: getThen,
  set(value) {
    Object.defineProperty(this, 'then', {
      value,
    });
  },
});

export function maybeWrappedThen(
  this: Query,
  resolve?: Resolve,
  reject?: Reject,
  parentSavepoint?: ThenSavepointState,
): Promise<unknown> {
  const { q } = this;

  // an empty `whereIn` list leaves no records to find, update, or delete,
  // unless a CTE writes or a union adds records,
  // and a relation load must release the savepoint it inherits from its mutation
  if (
    q.type !== 'insert' &&
    q.type !== 'upsert' &&
    !q.with &&
    !q.union &&
    !parentSavepoint &&
    isWhereEmptyIn(q)
  ) {
    return noneMethods.then.call(this, resolve, reject);
  }

  const shouldCatch = q.catch;

  let beforeActionHooks: QueryBeforeHook[] | undefined;
  let afterHooks: QueryAfterHook[] | undefined;
  let afterSaveHooks: QueryAfterHook[] | undefined;
  let afterCommitHooks: QueryAfterHook[] | undefined;
  let afterSaveCommitHooks: QueryAfterHook[] | undefined;
  if (q.type) {
    if (q.type === 'insert') {
      beforeActionHooks = q.beforeCreate;
      afterHooks = q.afterCreate;
      afterSaveHooks = q.afterSave;
      afterCommitHooks = q.afterCreateCommit;
      afterSaveCommitHooks = q.afterSaveCommit;
    } else if (q.type === 'update') {
      beforeActionHooks = q.beforeUpdate;
      afterHooks = q.afterUpdate;
      afterSaveHooks = q.afterSave;
      afterCommitHooks = q.afterUpdateCommit;
      afterSaveCommitHooks = q.afterSaveCommit;
    } else if (q.type === 'upsert') {
      if (q.upsertSecond) {
        beforeActionHooks = concatOptionalArrays(
          q.upsertCreateBefore,
          q.beforeCreate,
        );
      } else if (q.upsertUpdate && q.updateData) {
        beforeActionHooks = q.beforeUpdate;
        afterHooks = q.afterUpdate;
        afterSaveHooks = q.afterSave;
        afterCommitHooks = q.afterUpdateCommit;
        afterSaveCommitHooks = q.afterSaveCommit;
      }
    } else if (q.type === 'delete') {
      beforeActionHooks = q.beforeDelete;
      afterHooks = q.afterDelete;
      afterCommitHooks = q.afterDeleteCommit;
    }
  }

  const beforeHooks = concatOptionalArrays(q.before, beforeActionHooks);

  const state = this.internal.asyncStorage.getStore();
  if (
    (q.wrapInTransaction || (q.selectRelation && q.type) || afterHooks) &&
    !state?.transactionAdapter
  ) {
    return this.transaction(
      () =>
        new Promise((resolve, reject) => {
          const state =
            this.internal.asyncStorage.getStore() as AsyncTransactionState;
          return then(
            this,
            state.transactionAdapter,
            state,
            beforeHooks,
            afterHooks,
            afterSaveHooks,
            afterCommitHooks,
            afterSaveCommitHooks,
            resolve,
            reject,
            shouldCatch,
            parentSavepoint,
          );
        }),
    ).then(resolve, reject);
  } else {
    return then(
      this,
      state?.transactionAdapter || this.q.adapter,
      state,
      beforeHooks,
      afterHooks,
      afterSaveHooks,
      afterCommitHooks,
      afterSaveCommitHooks,
      resolve,
      reject,
      shouldCatch,
      parentSavepoint,
    );
  }
}

const callAfterHook = function (
  this: [result: unknown[], q: Query],
  cb: QueryAfterHook,
): Promise<unknown> | unknown {
  return cb(this[0], this[1]);
};

type AfterHookKey = `after${HookAction}${'' | 'Commit'}`;

// Records for `after` hooks of the sub-queries that write to the same table.
type CteHookRecords = {
  [K in AfterHookKey]?: Map<QueryAfterHook, unknown[]>;
};

const addCteHookRecords = (
  hookRecords: CteHookRecords,
  tableHook: TableHook,
  purpose: HookAction,
  data: unknown[],
): void => {
  for (const key of [`after${purpose}`, `after${purpose}Commit`] as const) {
    const hooks = tableHook[key];
    if (!hooks) continue;

    const records = (hookRecords[key] ??= new Map());
    // `Set` is for a hook that is added to the same sub-query twice
    for (const fn of hooks.length === 1 ? hooks : new Set(hooks)) {
      const existing = records.get(fn);
      records.set(fn, existing ? [...existing, ...data] : data);
    }
  }
};

const takeCteHooks = (
  list: (() => unknown)[] | undefined,
  hookRecords: CteHookRecords,
  tableHook: TableHook,
  key: AfterHookKey,
  q: Query,
): (() => unknown)[] | undefined => {
  const hooks = tableHook[key];
  const records = hookRecords[key];
  if (!hooks || !records) return list;

  for (const fn of hooks) {
    const data = records.get(fn);
    if (data) {
      records.delete(fn);
      (list ??= []).push(() => fn(data, q));
    }
  }

  return list;
};

const beginSql: SingleSqlItem = { text: 'BEGIN' };

const then = async (
  q: Query,
  adapter: Adapter,
  state?: AsyncState,
  beforeHooks?: QueryBeforeHook[],
  afterHooks?: QueryAfterHook[],
  afterSaveHooks?: QueryAfterHook[],
  afterCommitHooks?: QueryAfterHook[],
  afterSaveCommitHooks?: QueryAfterHook[],
  resolve?: // oxlint-disable-next-line typescript/no-explicit-any
  (result: any) => any,
  reject?: // oxlint-disable-next-line typescript/no-explicit-any
  (error: any) => any,
  shouldCatch?: boolean,
  parentSavepoint?: ThenSavepointState,
): Promise<unknown> => {
  const { q: query } = q;

  let sql: Sql | undefined;
  let logData: unknown | undefined;
  let startingSavepoint: ThenSavepointState | undefined;
  const log = state?.log ?? query.log;
  // Get it before the hooks: the function can return another schema after them.
  const schema =
    typeof state?.schema === 'function' ? state.schema() : state?.schema;

  // save error to a local variable before async operations
  const localError = queryError;

  try {
    let hookSets = query.firstQueryHookSets;
    // only for this run
    if (hookSets) query.firstQueryHookSets = undefined;
    if (beforeHooks) {
      hookSets ??= [];
      await Promise.all(callBeforeHooks(q, beforeHooks, hookSets));
    }

    const localSql = (sql = buildSqlWithDefaultSchema(schema, () =>
      toSqlWithHookSets(q, hookSets),
    ));
    // The next run of an empty update can remove `count(*)` from the query before this result is handled.
    const resultQuery = query.select === countSelect ? _clone(q) : q;

    if (q.q.dynamicBefore) {
      let promises: Promise<unknown>[] | undefined;

      for (const data of q.q.dynamicBefore) {
        if (data.before) {
          // SQL is already built, so the values from these hooks aren't used
          for (const promise of callBeforeHooks(q, data.before, [])) {
            if (promise) (promises ??= []).push(promise);
          }
        }
      }

      if (promises) await Promise.all(promises);
    }

    const { tableHook, cteHooks } = sql;
    const { returnType = 'all' } = query;
    const tempReturnType =
      tableHook?.select ||
      cteHooks?.hasSelect ||
      q.q.batchParsers ||
      adapter.driverAdapter.noFieldsForArrays ||
      checkIfNeedResultAllForMutativeQueriesSelectRelations(sql)
        ? 'all'
        : returnType;

    let result: unknown;
    let queryResult: QueryResult;
    let cteData: Record<string, unknown[]> | undefined;

    startingSavepoint = setCatchingSavepoint(
      !parentSavepoint && shouldCatch && state,
    );

    const releasingSavepoint =
      checkIfShouldReleaseSavepointForMutativeQueriesSelectRelations(sql)
        ? undefined
        : parentSavepoint || startingSavepoint;

    // Get it before the query: its transaction can end while `after` hooks are running.
    const afterCommitScope =
      afterCommitHooks || afterSaveCommitHooks || cteHooks
        ? getAfterCommitScope(q.internal.asyncStorage)
        : undefined;

    if ('text' in sql) {
      if (query.autoPreparedStatements) {
        sql.prepare = true;
      }

      if (log) {
        logData = log.beforeQuery(sql);
      }

      const method = queryMethodByReturnType[tempReturnType];
      queryResult = await execQuery(
        adapter,
        method,
        sql,
        log,
        startingSavepoint,
        releasingSavepoint,
        sqlSessionContextGetStateFromAsyncState(state),
      );
      const { runAfterQuery } = sql;

      if (log) {
        log.afterQuery(sql, logData);
        // set sql to be undefined to prevent logging on error in case if afterHooks throws
        sql = undefined;
      }

      if (localSql.cteHooks?.hasSelect) {
        const lastRowI = queryResult.rows.length - 1;
        const lastFieldI = queryResult.fields.length - 1;

        const fieldName =
          method === 'query' ? queryResult.fields[lastFieldI].name : lastFieldI;
        cteData = queryResult.rows[lastRowI][fieldName];
        // don't mutate `fields`: postgres.js reuses the array
        // to decode the next results of a prepared statement
        queryResult.fields = queryResult.fields.slice(0, lastFieldI);
        queryResult.rowCount--;
        queryResult.rows.length = lastRowI;

        if (method === 'query') {
          for (const row of queryResult.rows) {
            delete row[fieldName];
          }
        } else {
          for (const row of queryResult.rows) {
            row.length = lastFieldI;
          }
        }
      }

      // must go after removing the CTE hook row, because it checks `rowCount`
      if (runAfterQuery) {
        const r = await runAfterQuery(queryResult, hookSets);
        if (r) {
          return resolve ? resolve(r.result) : r.result;
        }
      }

      result = query.handleResult(
        resultQuery,
        tempReturnType,
        queryResult,
        localSql,
      );
    } else {
      // autoPreparedStatements in batch doesn't seem to make sense

      const queryMethod = queryMethodByReturnType[tempReturnType] as 'query';

      const queryBatch = async (batch: SingleSql[]) => {
        const last = batch.length - 1;
        for (let i = 0; i <= last; i++) {
          sql = batch[i];

          if (log) {
            logData = log.beforeQuery(sql);
          }

          const result = await execQuery(
            adapter,
            queryMethod,
            sql,
            log,
            i === 0 ? startingSavepoint : undefined,
            i === last ? releasingSavepoint : undefined,
            sqlSessionContextGetStateFromAsyncState(state),
          );

          if (queryResult) {
            queryResult.rowCount += result.rowCount;
            queryResult.rows.push(...result.rows);
          } else {
            queryResult = result;
          }

          if (log) {
            log.afterQuery(sql, logData);
          }
        }

        // set sql to be undefined to prevent logging on error in case if afterHooks throws
        sql = undefined;
      };

      if (state) {
        await queryBatch(sql.batch);
      } else {
        const { batch } = sql;

        if (log) logData = log.beforeQuery(beginSql);
        await adapter.transaction(undefined, undefined, async () => {
          if (log) log.afterQuery(beginSql, logData);
          const res = await queryBatch(batch);
          if (log) logData = log.beforeQuery(commitSql);
          return res;
        });
        if (log) log.afterQuery(commitSql, logData);
      }

      // runAfterQuery is not called because it's only for upsert,
      // while this batch branch is for batch insert

      result = query.handleResult(q, tempReturnType, queryResult!, localSql);
    }

    // TODO: move computeds after parsing
    let tempColumns: Set<string> | undefined;
    // `Map` preserves the insertion order even for numeric column names
    let renames: Map<string, string> | undefined;
    if (tableHook?.select) {
      for (const [
        column,
        { as, temp, notLoaded },
      ] of tableHook.select.entries()) {
        if (notLoaded) continue;

        if (as) {
          renames ??= new Map();
          renames.set(column, as);

          // When the value is loaded under the name of another renamed column,
          // it must be moved away before that column takes its name back.
          const next = renames.get(as);
          if (next) {
            renames.delete(as);
            renames.set(as, next);
          }
        }

        if (temp) {
          (tempColumns ??= new Set())?.add(temp);
        }
      }

      if (renames) {
        const entries = [...renames];
        for (const record of result as RecordUnknown[]) {
          for (const [column, as] of entries) {
            const value = record[as];
            record[as] = record[column];
            record[column] = value;
          }
        }
      }

      if (query.selectedComputeds) {
        const promise = processComputedResult(query, result, renames);
        if (promise) await promise;
      }
    }

    let cteAfterHooks: (() => unknown)[] | undefined;
    let cteAfterCommitHooks: (() => unknown)[] | undefined;
    if (localSql.cteHooks) {
      const recordsPerTable = new Map<string, CteHookRecords>();

      for (const cteName in localSql.cteHooks.tableHooks) {
        const hook = localSql.cteHooks.tableHooks[cteName];

        const data = cteData?.[cteName];
        if (!data && hook.throwOnNotFound) {
          throw new NotFoundError(q, `Record for cte ${cteName} is not found`);
        }

        const purpose = hook.tableHook.hookPurpose as HookPurpose | undefined;
        if (!purpose) continue;

        if (data) {
          let records = recordsPerTable.get(hook.table);
          if (!records) {
            recordsPerTable.set(hook.table, (records = {}));
          }

          addCteHookRecords(records, hook.tableHook, purpose, data);
          if (purpose !== 'Delete') {
            addCteHookRecords(records, hook.tableHook, 'Save', data);
          }

          let hasParsers: boolean | undefined;
          const parsers: ColumnsParsers = {};
          for (const key in hook.shape) {
            if ((hook.shape[key] as Column)._parse) {
              hasParsers = true;
              parsers[key] = (hook.shape[key] as Column)._parse;
            }
          }

          if (hasParsers) {
            for (const row of data) {
              parseRecord(parsers, row);
            }
          }
        }
      }

      // Within each phase, hooks are called in the order of the sub-queries that have them,
      // even when the first of these sub-queries has no records for the hook.
      for (const cteName in localSql.cteHooks.tableHooks) {
        const hook = localSql.cteHooks.tableHooks[cteName];
        const records = recordsPerTable.get(hook.table);
        if (!hook.tableHook.hookPurpose || !records) continue;

        for (const purpose of ['Create', 'Update', 'Delete', 'Save'] as const) {
          cteAfterHooks = takeCteHooks(
            cteAfterHooks,
            records,
            hook.tableHook,
            `after${purpose}`,
            q,
          );
          cteAfterCommitHooks = takeCteHooks(
            cteAfterCommitHooks,
            records,
            hook.tableHook,
            `after${purpose}Commit`,
            q,
          );
        }
      }
    }

    const queryAfter = query.after;
    const hasAfterHook =
      afterHooks ||
      afterSaveHooks ||
      afterCommitHooks ||
      afterSaveCommitHooks ||
      queryAfter ||
      cteAfterHooks ||
      cteAfterCommitHooks;
    if (hasAfterHook) {
      // An empty SET produces a SELECT with no hook purpose.
      // It changes no rows, even when it returns some.
      if (
        !queryResult!.rowCount ||
        (query.type === 'update' && !tableHook?.hookPurpose)
      ) {
        afterHooks =
          afterSaveHooks =
          afterCommitHooks =
          afterSaveCommitHooks =
            undefined;
      }

      if (afterHooks || afterSaveHooks || queryAfter || cteAfterHooks) {
        const args = [result, q];
        await Promise.all(
          [
            ...(afterHooks || emptyArray),
            ...(afterSaveHooks || emptyArray),
            ...(queryAfter || emptyArray),
            ...(cteAfterHooks || emptyArray),
          ].map(callAfterHook, args),
        );
      }

      // afterCommitHooks are executed later after transaction commit,
      // or, if we don't have transaction, they are executed intentionally after other after hooks
      if (afterCommitHooks || afterSaveCommitHooks || cteAfterCommitHooks) {
        const afterActionAndSaveCommit = (afterCommitHooks ||
          afterSaveCommitHooks) && [
          ...(afterCommitHooks || emptyArray),
          ...(afterSaveCommitHooks || emptyArray),
        ];

        if (afterCommitScope) {
          if (afterActionAndSaveCommit) {
            afterCommitScope.hooks.push({
              scope: afterCommitScope,
              result: result as unknown[],
              q,
              hooks: afterActionAndSaveCommit,
            });
          }

          if (cteAfterCommitHooks) {
            afterCommitScope.hooks.push({
              scope: afterCommitScope,
              result: result as unknown[],
              q,
              hooks: cteAfterCommitHooks,
            });
          }
        } else {
          // result can be transformed later, reference the current form to use it in hook.
          const localResult = result as unknown[];
          // to suppress throws of sync afterCommit hooks.
          queueMicrotask(async () => {
            const end = startAfterCommitRun(q.q.adapter);
            const promises: (unknown | Promise<unknown>)[] = [];
            if (afterActionAndSaveCommit) {
              for (const fn of afterActionAndSaveCommit) {
                try {
                  promises.push(
                    (fn as unknown as AfterCommitHook)(localResult, q),
                  );
                } catch (err) {
                  promises.push(Promise.reject(err));
                }
              }
            }

            if (cteAfterCommitHooks) {
              for (const fn of cteAfterCommitHooks) {
                try {
                  promises.push(fn());
                } catch (err) {
                  promises.push(Promise.reject(err));
                }
              }
            }

            await _runAfterCommitHooks(
              localResult,
              promises,
              () =>
                [
                  ...(afterCommitHooks || emptyArray),
                  ...(cteAfterCommitHooks || emptyArray),
                ].map((h) => h.name),
              q.q.catchAfterCommitErrors,
              end,
            );
          });
        }
      }
    }

    const promise =
      loadMutativeQueriesSelectRelations(
        localSql,
        result,
        startingSavepoint,
        renames,
        hookSets,
      ) ||
      /**
       * In case when we have MutativeQueriesSelectRelations, the first query does insert/update/delete,
       * it must not run batchParsers because it doesn't have the data yet.
       * The second query loads data and performs batchParsers.
       */
      //
      parseBatch(q, queryResult!, renames);

    if (promise) {
      await promise;
    }

    // can be set by hooks or by computed columns
    if (tableHook?.select || tempReturnType !== returnType) {
      if (renames) {
        // names can overlap, so restore them in the reverse order
        const entries = [...renames].reverse();

        // to not mutate the original result because it's passed to hooks
        const renamedResult = Array.from({
          length: (result as RecordUnknown[]).length,
        });

        for (
          let i = 0, len = (result as RecordUnknown[]).length;
          i < len;
          ++i
        ) {
          const record = (result as RecordUnknown[])[i];
          const renamedRecord = (renamedResult[i] = { ...record });
          for (const [column, as] of entries) {
            // TODO: no need to assign if the one or another is in `tempColumns`
            renamedRecord[column] = record[as];
            renamedRecord[as] = record[column];
          }
        }

        result = renamedResult;
      }

      result = filterResult(
        resultQuery,
        returnType,
        //
        queryResult!,
        result,
        tempColumns,
        hasAfterHook,
      );
    }

    if (query.transform) {
      result = applyTransforms(query, returnType, query.transform, result);
    }

    return resolve ? resolve(result) : result;
  } catch (err) {
    // a savepoint held open for the following queries is released only by the last of them
    await startingSavepoint?.activeSavepoint?.rollback(err);

    let error;
    if (err instanceof adapter.errorClass) {
      // errno for Bun SQL, code for others
      const code = getDriverErrorCode(err);
      // A special not found error thrown by the CTE count check.
      const notFound = err.message.match(/"(.*):not-found:(\d+):(\d+)"$/);
      if (code === '22P02' && notFound) {
        const [, message, expected, actual] = notFound;
        error =
          Number(expected) === 1 && !message
            ? new NotFoundError(q)
            : new NotFoundError(
                q,
                `Expected to find at least ${expected} record(s)${
                  message ? ` ${message}` : ''
                }, but found ${actual}`,
              );
      } else {
        error = new (q.error as unknown as new () => QueryError)();
        adapter.assignError(error, err);
      }
      error.cause = localError;
    } else {
      error = err;
      if (error instanceof Error) {
        error.cause = localError;
      }
    }

    // shift stack by one to point to the calling code
    const stack = localError.stack;
    if (stack) {
      const from = stack.indexOf('\n');
      if (from !== -1) {
        const to = stack.indexOf('\n', from + 1);
        if (to !== -1) {
          localError.stack = stack.slice(0, from) + stack.slice(to);
        }
      }
    }

    if (log && sql) {
      log.onError(error as Error, sql as SingleSqlItem, logData);
    }

    if (reject) return reject(error);

    throw error;
  }
};

export interface ThenSavepointState extends HackySavepointState {
  transactionAdapter: TransactionAdapter;
}

const setCatchingSavepoint = (
  catchTrx: AsyncState | false | undefined,
): ThenSavepointState | undefined => {
  return catchTrx && catchTrx.transactionAdapter
    ? {
        transactionAdapter: catchTrx.transactionAdapter,
        name: generateSavepointName('s'),
      }
    : undefined;
};

const sendQuery = (
  adapter: Adapter,
  method: 'query' | 'arrays',
  sql: SingleSql,
  sqlSessionState: SqlSessionState | undefined,
): Promise<QueryResult> =>
  sql.prepare
    ? adapter[method as 'query'](
        sql.text,
        sql.values,
        sqlSessionState,
        sql.prepare,
      )
    : adapter[method as 'query'](sql.text, sql.values, sqlSessionState);

/**
 * Executes a query and in the case there are rows, but nothing was selected,
 * it populates the response with empty objects,
 * because user might expect empty objects to be returned for an empty select.
 */
const execQuery = (
  adapter: Adapter,
  method: 'query' | 'arrays',
  sql: SingleSql,
  log: QueryLogObject | undefined,
  startingSavepoint: ThenSavepointState | undefined,
  releasingSavepoint: ThenSavepointState | undefined,
  sqlSessionState: SqlSessionState | undefined,
) => {
  const send = () => sendQuery(adapter, method, sql, sqlSessionState);

  let promise: Promise<QueryResult>;
  if (startingSavepoint) {
    const { transactionAdapter } = startingSavepoint;
    if (releasingSavepoint) {
      promise = transactionAdapter.savepoint(startingSavepoint.name, log, send);
    } else if (sqlSessionContextHasState(sqlSessionState)) {
      // `hackySavepoint` runs a single statement and can't set the role and config for it
      promise = transactionAdapter
        .hackySavepoint(
          startingSavepoint,
          'SELECT 1',
          undefined,
          undefined,
          undefined,
          log,
        )
        .then(send);
    } else {
      promise = transactionAdapter.hackySavepoint(
        startingSavepoint,
        sql.text,
        sql.values,
        method === 'arrays',
        sql.prepare,
        log,
      );
    }

    promise = promise.catch((err) => {
      // starting the savepoint rejects without the SQL of the query
      if (err instanceof TransactionEndedError) err.sql = sql.text;
      throw err;
    });
  } else {
    promise = send();
  }

  if (!startingSavepoint && releasingSavepoint) {
    promise = promise.then(async (res) => {
      await releasingSavepoint.activeSavepoint?.release();
      return res;
    });
  }

  return promise.then((result) => {
    if (result.rowCount && !result.rows.length) {
      result.rows.length = result.rowCount;
      result.rows.fill({});
    }

    return result;
  });
};

export const handleResult: HandleResult = (
  q,
  returnType,
  result,
  sql,
  isSubQuery,
) => {
  let parsers = getQueryParsers(q, sql.tableHook?.select);

  switch (returnType) {
    case 'all': {
      if (q.q.throwOnNotFound && result.rows.length === 0)
        throw new NotFoundError(q);

      const { rows } = result;

      if (q.q.returnType === 'value' || q.q.returnType === 'valueOrThrow') {
        if (!rows.length) {
          if (!q.q.select) {
            return rows;
          } else {
            if (q.q.returnType === 'valueOrThrow') {
              throw new NotFoundError(q);
            }
            return [{ value: q.q.notFoundDefault }];
          }
        }

        if (parsers) {
          const parser = getValueParser(parsers);
          if (parser) {
            const hookSelect = sql.tableHook?.select;
            for (const row of rows) {
              for (const key in row) {
                const hookColumn = hookSelect?.get(key);
                // `as` is the key when the hook requires the selected column itself
                const parse = hookColumn
                  ? hookColumn.as === key && q.q.defaultParsers?.[key]
                  : parser;
                if (parse) {
                  row[key] = parse(row[key]);
                }
              }
            }
          }
        }
      } else {
        if (q.q.returnType === 'pluck') {
          // the parser of `pluck` isn't stored by the column name, but records are parsed by names
          const column = q.q.select?.[0];
          const parse =
            typeof column === 'string' &&
            !parsers?.[column] &&
            q.q.defaultParsers?.[column];
          if (parse) {
            for (const row of rows) {
              if (column in row) row[column] = parse(row[column]);
            }
          }
        }

        if (parsers) {
          for (const row of rows) {
            parseRecord(parsers, row);
          }
        }
      }

      return rows;
    }
    case 'one': {
      const { rows } = result;
      if (!rows.length) return;

      if (parsers) parseRecord(parsers, rows[0]);

      return rows[0];
    }
    case 'oneOrThrow': {
      const { rows } = result;
      if (!rows.length) throw new NotFoundError(q);

      if (parsers) parseRecord(parsers, rows[0]);

      return rows[0];
    }
    case 'rows': {
      const { rows } = result;

      if (parsers) {
        parseRows(parsers, result.fields, rows);
      }

      return rows;
    }
    case 'pluck': {
      const { rows } = result;

      parsePluck(q, parsers, isSubQuery, rows);

      return rows;
    }
    case 'value': {
      const { rows } = result;

      return rows[0]?.[0] !== undefined
        ? parseValue(rows[0][0], parsers)
        : q.q.notFoundDefault;
    }
    case 'valueOrThrow': {
      if (q.q.returning) {
        if (q.q.throwOnNotFound && result.rowCount === 0) {
          throw new NotFoundError(q);
        }
        return result.rowCount;
      }

      const { rows } = result;

      if (rows[0]?.[0] === undefined) throw new NotFoundError(q);
      return parseValue(rows[0][0], parsers);
    }
    case 'void': {
      return;
    }
  }
};

const parseBatch = (
  q: Query,
  queryResult: QueryResult,
  renames: Map<string, string> | undefined,
): MaybePromise<void> => {
  let promises: Promise<void>[] | undefined;

  if (q.q.batchParsers) {
    for (const parser of q.q.batchParsers) {
      let { path } = parser;

      // the value is moved to another name while the hooks have the column under this one
      const as = renames?.get(path[0].key);
      if (as) path = [{ ...path[0], key: as }, ...path.slice(1)];

      const res = parser.fn(path, queryResult);
      if (res) (promises ??= []).push(res);
    }
  }

  return promises && (Promise.all(promises) as never);
};

export const parseRecord = (
  parsers: ColumnsParsers, // oxlint-disable-next-line typescript/no-explicit-any
  row: any,
): unknown => {
  for (const key in parsers) {
    if (key in row) {
      row[key] = (parsers[key] as ColumnParser)(row[key]);
    }
  }
  return row;
};

const parseRows = (
  parsers: ColumnsParsers,
  fields: { name: string }[],
  rows: // oxlint-disable-next-line typescript/no-explicit-any
  any[],
): void => {
  for (let i = fields.length - 1; i >= 0; i--) {
    const parser = parsers[fields[i].name];
    if (parser) {
      for (const row of rows) {
        row[i] = parser(row[i]);
      }
    }
  }
};

const parsePluck = (
  query: Query,
  parsers: ColumnsParsers | undefined,
  isSubQuery: true | undefined,
  rows: unknown[],
): void => {
  const valueToArray = (query.q.getColumn as Column.Pick.Data | undefined)?.data
    ?.valueToArray;

  const parse = parsers?.pluck;
  if (parse) {
    if (valueToArray) {
      for (let i = 0; i < rows.length; i++) {
        const value = (
          isSubQuery ? rows[i] : (rows[i] as RecordUnknown)[0]
        ) as unknown[];
        rows[i] =
          value === null
            ? undefined
            : value[0] === null
              ? null
              : parse(value[0]);
      }
    } else {
      for (let i = 0; i < rows.length; i++) {
        const value = isSubQuery ? rows[i] : (rows[i] as RecordUnknown)[0];
        rows[i] = value === null ? value : parse(value);
      }
    }
  } else if (valueToArray) {
    for (let i = 0; i < rows.length; i++) {
      const value = (
        isSubQuery ? rows[i] : (rows[i] as RecordUnknown)[0]
      ) as unknown[];
      rows[i] = value === null ? undefined : value[0];
    }
  } else if (!isSubQuery) {
    for (let i = 0; i < rows.length; i++) {
      rows[i] = (rows[i] as RecordUnknown)[0];
    }
  }
};

const parseValue = (value: unknown, parsers?: ColumnsParsers): unknown => {
  const parse = getValueParser(parsers);
  return parse ? parse(value) : value;
};

export const filterResult = (
  q: Query,
  returnType: QueryReturnType,
  queryResult: QueryResult,
  result: unknown,
  tempColumns: Set<string> | undefined,
  // result should not be mutated when having hooks, because hook may want to access the data later
  hasAfterHook?: unknown,
): unknown => {
  if (returnType === 'all') {
    return filterAllResult(result, tempColumns, hasAfterHook);
  }

  if (returnType === 'oneOrThrow' || returnType === 'one') {
    let row = (result as RecordUnknown[])[0];
    if (!row) {
      if (returnType === 'oneOrThrow') throw new NotFoundError(q);
      return undefined;
    } else if (!tempColumns?.size) {
      return row;
    } else {
      if (hasAfterHook) row = { ...row };

      for (const column of tempColumns) {
        delete row[column];
      }

      return row;
    }
  }

  if (returnType === 'value') {
    return (result as RecordUnknown[])[0]?.[
      getFirstResultKey(q, queryResult) as string
    ];
  }

  if (returnType === 'valueOrThrow') {
    if (q.q.returning) {
      return queryResult.rowCount;
    }

    const row = (result as RecordUnknown[])[0];
    if (!row) throw new NotFoundError(q);

    return row[getFirstResultKey(q, queryResult) as string];
  }

  if (returnType === 'pluck') {
    const key = getFirstResultKey(q, queryResult) as string;
    return (result as RecordUnknown[]).map((row) => row[key]);
  }

  if (returnType === 'rows') {
    result = filterAllResult(result, tempColumns, hasAfterHook);
    return (result as RecordUnknown[]).map((record) => Object.values(record));
  }

  return;
};

const getFirstResultKey = (
  q: Query,
  queryResult: QueryResult,
): string | undefined => {
  if (q.q.select) {
    return queryResult.fields[0] ? queryResult.fields[0].name : 'value';
  } else {
    for (const key in q.q.selectedComputeds) {
      return key;
    }
  }
  return;
};

const filterAllResult = (
  result: unknown,
  tempColumns: Set<string> | undefined,
  hasAfterHook: unknown,
) => {
  if (tempColumns?.size) {
    if (hasAfterHook) {
      return (result as RecordUnknown[]).map((data) => {
        const record = { ...data };
        for (const key of tempColumns) {
          delete record[key];
        }
        return record;
      });
    } else {
      for (const record of result as RecordUnknown[]) {
        for (const key of tempColumns) {
          delete record[key];
        }
      }
    }
  }
  return result;
};
