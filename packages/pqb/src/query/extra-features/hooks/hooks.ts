import {
  IsQuery,
  Query,
  QueryOrExpression,
  QueryReturnType,
} from '../../query';
import { AfterCommitErrorHandler } from '../../basic-features/transaction/transaction';
import { Column } from '../../../columns';
import {
  PickQueryInputType,
  PickQueryQ,
  PickQueryShape,
} from '../../pick-query-types';
import { _clone } from '../../basic-features/clone/clone';
import { emptyArray, RecordString, RecordUnknown } from '../../../utils';
import { QueryBatchResult } from '../../basic-features/select/select.utils';
import {
  pushQueryValueImmutable,
  QueryAfterHook,
  QueryBeforeActionHook,
  QueryBeforeHook,
} from '../../query-data';
import { getCurrentHookSets, HookSet } from './hook-sets';

// A function type for after-hook. Constructs type of data argument based on selected columns.
export type AfterHook<
  Select extends PropertyKey[],
  Shape extends Column.QueryColumns,
> = QueryAfterHook<
  {
    [K in Select[number]]: K extends keyof Shape
      ? Shape[K]['__outputType']
      : never;
  }[]
>;

// Hook argument for selecting columns: array of column names of the table.
export type HookSelectArg<T extends PickQueryShape> = (keyof T['shape'] &
  string)[];

// Possible action types to attach hook for.
export type HookAction = 'Create' | 'Update' | 'Save' | 'Delete';

// Save `before` hook into the query.
const before = <T>(q: T, key: HookAction, cb: QueryBeforeHook): T =>
  pushQueryValueImmutable(q as IsQuery, `before${key}`, cb) as never;

// Save `after` hook into the query: this saves the function and the hook selection into the query data.
const after = <T extends PickQueryShape, S extends HookSelectArg<T>>(
  query: T,
  key: HookAction,
  select: S,
  cb: AfterHook<S, T['shape']>,
  commit?: boolean,
): T => {
  const q = query as unknown as PickQueryQ;
  pushQueryValueImmutable(
    q as never,
    `after${key}${commit ? 'Commit' : ''}`,
    cb,
  );

  if (key === 'Save') {
    addSelect(q, 'Create', select);
    addSelect(q, 'Update', select);
  } else {
    addSelect(q, key, select);
  }

  return query;
};

const addSelect = (
  q: PickQueryQ,
  key: 'Create' | 'Update' | 'Delete',
  select: string[],
) => {
  const prop = `after${key}Select` as const;
  const set = (q.q[prop] = new Set(q.q[prop]));
  for (const column of select) {
    set.add(column);
  }
};

export const _queryHookBeforeQuery = <T extends PickQueryShape>(
  q: T,
  cb: QueryBeforeHook,
): T => {
  return pushQueryValueImmutable(q as never, 'before', cb);
};

export const _queryHookAfterQuery = <T extends PickQueryShape>(
  q: T,
  cb: QueryAfterHook,
): T => {
  return pushQueryValueImmutable(q as never, 'after', cb);
};

export const _hookSelectColumns = (
  query: Query,
  columns: string[],
  asFn: (as: string[]) => void,
) => {
  const hookSelect = (query.q.hookSelect = new Map(
    query.q.hookSelect && [...query.q.hookSelect],
  ));

  const aliases: string[] = [];
  const addAlias = (as: string) => {
    aliases.push(as);
    if (aliases.length === columns.length) {
      asFn(aliases);
    }
  };

  for (const column of columns) {
    const item = hookSelect.get(column);
    hookSelect.set(column, {
      ...item,
      select: column,
      onAs: [...(item?.onAs || emptyArray), addAlias],
    });
  }
};

export class QueryHookUtils<T extends PickQueryInputType> {
  constructor(
    public query: IsQuery,
    public columns: string[],
    private key: HookSet['key'],
    private hookSets = getCurrentHookSets(),
  ) {}

  set = (data: {
    [K in keyof T['__inputType']]?:
      | T['__inputType'][K]
      | (() => QueryOrExpression<T['__inputType'][K]>);
  }) => {
    const set: RecordUnknown = {};
    for (const key in data) {
      if (data[key] !== undefined) {
        set[key] = data[key];
      }
    }
    this.hookSets.push({
      q: (this.query as unknown as PickQueryQ).q,
      key: this.key,
      set,
    });
  };
}

export const finalizeNestedHookSelect = (
  batches: QueryBatchResult[],
  returnType: QueryReturnType,
  tempColumns: Set<string> | undefined,
  renames: RecordString | undefined,
  key: string,
) => {
  if (renames) {
    for (const { data } of batches) {
      for (const record of data) {
        if (record) {
          for (const a in renames) {
            record[a] = record[renames[a]];
          }
        }
      }
    }
  }

  if (tempColumns?.size) {
    for (const { data } of batches) {
      for (const record of data) {
        if (record) {
          for (const key of tempColumns) {
            delete record[key];
          }
        }
      }
    }
  }

  if (returnType === 'one' || returnType === 'oneOrThrow') {
    for (const batch of batches) {
      batch.data = batch.data[0];
    }
  } else if (returnType === 'pluck') {
    for (const { data } of batches) {
      for (let i = 0; i < data.length; i++) {
        data[i] = data[i][key];
      }
    }
  } else if (returnType === 'value' || returnType === 'valueOrThrow') {
    for (const item of batches) {
      item.parent[item.key] = item.data[0]?.[key];
    }
  }
};

export const _queryHookBeforeCreate = <T extends PickQueryShape>(
  q: T,
  cb: QueryBeforeActionHook,
): T => {
  return before(q, 'Create', (q) =>
    cb(new QueryHookUtils(q, q.q.columns, 'hookCreateSet')),
  );
};

export const _queryHookAfterCreate = (
  q: PickQueryShape,
  select: HookSelectArg<PickQueryShape>,
  cb: AfterHook<HookSelectArg<PickQueryShape>, Column.QueryColumns>,
): PickQueryShape => {
  return after(q, 'Create', select, cb);
};

export const _queryHookAfterCreateCommit = (
  q: PickQueryShape,
  select: HookSelectArg<PickQueryShape>,
  cb: AfterHook<HookSelectArg<PickQueryShape>, PickQueryShape['shape']>,
): PickQueryShape => {
  return after(q, 'Create', select, cb, true);
};

export const _queryHookBeforeUpdate = <T extends PickQueryShape>(
  q: T,
  cb: QueryBeforeActionHook,
): T => {
  return before(q, 'Update', (q) => {
    const columns = new Set<string>();

    if (q.q.updateData) {
      for (const item of q.q.updateData) {
        if (typeof item === 'object') {
          for (const key in item) {
            columns.add(key);
          }
        }
      }
    }

    if (q.q.updateMany) {
      for (const key of q.q.updateMany.setColumns) {
        columns.add(key);
      }
    }

    return cb(new QueryHookUtils(q, [...columns], 'hookUpdateSet'));
  });
};

export const _queryHookAfterUpdate = (
  q: PickQueryShape,
  select: HookSelectArg<PickQueryShape>,
  cb: AfterHook<HookSelectArg<PickQueryShape>, PickQueryShape['shape']>,
): PickQueryShape => {
  return after(q, 'Update', select, cb);
};

export const _queryHookAfterUpdateCommit = (
  q: PickQueryShape,
  select: HookSelectArg<PickQueryShape>,
  cb: AfterHook<HookSelectArg<PickQueryShape>, PickQueryShape['shape']>,
): PickQueryShape => {
  return after(q, 'Update', select, cb, true);
};

export const _queryHookBeforeSave = (
  q: PickQueryShape,
  cb: QueryBeforeActionHook,
): PickQueryShape => {
  return _queryHookBeforeUpdate(_queryHookBeforeCreate(q, cb), cb);
};

export const _queryHookAfterSave = (
  q: PickQueryShape,
  select: HookSelectArg<PickQueryShape>,
  cb: AfterHook<HookSelectArg<PickQueryShape>, PickQueryShape['shape']>,
): PickQueryShape => {
  return after(q, 'Save', select, cb);
};

export const _queryAfterSaveCommit = (
  q: PickQueryShape,
  select: HookSelectArg<PickQueryShape>,
  cb: AfterHook<HookSelectArg<PickQueryShape>, PickQueryShape['shape']>,
): PickQueryShape => {
  return after(q, 'Save', select, cb, true);
};

export const _queryHookBeforeDelete = (
  q: PickQueryShape,
  cb: QueryBeforeHook,
): PickQueryShape => {
  return before(q, 'Delete', cb);
};

export const _queryHookAfterDelete = (
  q: PickQueryShape,
  select: HookSelectArg<PickQueryShape>,
  cb: AfterHook<HookSelectArg<PickQueryShape>, PickQueryShape['shape']>,
): PickQueryShape => {
  return after(q, 'Delete', select, cb);
};

export const _queryHookAfterDeleteCommit = (
  q: PickQueryShape,
  select: HookSelectArg<PickQueryShape>,
  cb: AfterHook<HookSelectArg<PickQueryShape>, PickQueryShape['shape']>,
): PickQueryShape => {
  return after(q, 'Delete', select, cb, true);
};

export abstract class QueryHooks {
  /**
   * Run the function before any kind of query.
   *
   * @param cb - function to call, first argument is a query object
   */
  beforeQuery<T>(this: T, cb: QueryBeforeHook): T {
    return _queryHookBeforeQuery(_clone(this), cb) as T;
  }

  /**
   * Run the function after any kind of query.
   * Enforces wrapping the query into a transaction.
   * The function will run after the query is succeeded, but before the transaction commit.
   *
   * @param cb - function to call, first argument is the query result of type `unknown`, second argument is a query object
   */
  afterQuery<T>(this: T, cb: QueryAfterHook): T {
    return _queryHookAfterQuery(_clone(this), cb) as T;
  }

  /**
   * Run the function before a `create` kind of query.
   *
   * @param cb - function to call, first argument is a query object
   */
  beforeCreate<T>(this: T, cb: QueryBeforeActionHook): T {
    return _queryHookBeforeCreate(_clone(this), cb) as T;
  }

  /**
   * Run the function after a `create` kind of query.
   * Enforces wrapping the query into a transaction.
   * The function will run after the query is succeeded, but before the transaction commit.
   * Queries inside the function will run in the same transaction as the target query.
   *
   * @param select - list of columns to select for the hook
   * @param cb - function to call, first argument is the query result with selected columns, second argument is a query object
   */
  afterCreate<T extends PickQueryShape, S extends HookSelectArg<T>>(
    this: T,
    select: S,
    cb: AfterHook<S, T['shape']>,
  ): T {
    return _queryHookAfterCreate(_clone(this), select, cb) as never;
  }

  /**
   * Run the function after transaction for a `create` kind of query will be committed.
   * If the query wasn't wrapped in a transaction, will run after the query.
   *
   * @param select - list of columns to select for the hook
   * @param cb - function to call, first argument is the query result with selected columns, second argument is a query object
   */
  afterCreateCommit<T extends PickQueryShape, S extends HookSelectArg<T>>(
    this: T,
    select: S,
    cb: AfterHook<S, T['shape']>,
  ): T {
    return _queryHookAfterCreateCommit(_clone(this), select, cb) as never;
  }

  /**
   * Run the function before an `update` kind of query.
   *
   * @param cb - function to call, first argument is a query object
   */
  beforeUpdate<T>(this: T, cb: QueryBeforeActionHook): T {
    return _queryHookBeforeUpdate(_clone(this), cb) as T;
  }

  /**
   * Run the function after an `update` kind of query.
   * Enforces wrapping the query into a transaction.
   * The function will run after the query is succeeded, but before the transaction commit.
   * Queries inside the function will run in the same transaction as the target query.
   * If no records were updated, the hook *won't* run.
   *
   * @param select - list of columns to select for the hook
   * @param cb - function to call, first argument is the query result with selected columns, second argument is a query object
   */
  afterUpdate<T extends PickQueryShape, S extends HookSelectArg<T>>(
    this: T,
    select: S,
    cb: AfterHook<S, T['shape']>,
  ): T {
    return _queryHookAfterUpdate(_clone(this), select, cb) as never;
  }

  /**
   * Run the function after transaction for an `update` kind of query will be committed.
   * If the query wasn't wrapped in a transaction, will run after the query.
   * If no records were updated, the hook *won't* run.
   *
   * @param select - list of columns to select for the hook
   * @param cb - function to call, first argument is the query result with selected columns, second argument is a query object
   */
  afterUpdateCommit<T extends PickQueryShape, S extends HookSelectArg<T>>(
    this: T,
    select: S,
    cb: AfterHook<S, T['shape']>,
  ): T {
    return _queryHookAfterUpdateCommit(_clone(this), select, cb) as never;
  }

  /**
   * Run the function before a `create` or an `update` kind of query.
   *
   * @param cb - function to call, first argument is a query object
   */
  beforeSave<T>(this: T, cb: QueryBeforeActionHook): T {
    return _queryHookBeforeSave(_clone(this), cb) as T;
  }

  /**
   * Run the function after a `create` or an `update` kind of query.
   * Enforces wrapping the query into a transaction.
   * The function will run after the query is succeeded, but before the transaction commit.
   * Queries inside the function will run in the same transaction as the target query.
   * For the `update` query, if no records were updated, the hook *won't* run.
   *
   * @param select - list of columns to select for the hook
   * @param cb - function to call, first argument is the query result with selected columns, second argument is a query object
   */
  afterSave<T extends PickQueryShape, S extends HookSelectArg<T>>(
    this: T,
    select: S,
    cb: AfterHook<S, T['shape']>,
  ): T {
    return _queryHookAfterSave(_clone(this), select, cb) as never;
  }

  /**
   * Run the function after transaction for a `create` or an `update` kind of query will be committed.
   * If the query wasn't wrapped in a transaction, will run after the query.
   * For the `update` query, if no records were updated, the hook *won't* run.
   *
   * @param select - list of columns to select for the hook
   * @param cb - function to call, first argument is the query result with selected columns, second argument is a query object
   */
  afterSaveCommit<T extends PickQueryShape, S extends HookSelectArg<T>>(
    this: T,
    select: S,
    cb: AfterHook<S, T['shape']>,
  ): T {
    return _queryAfterSaveCommit(_clone(this), select, cb) as never;
  }

  /**
   * Run the function before a `delete` kind of query.
   *
   * @param cb - function to call, first argument is a query object
   */
  beforeDelete<T>(this: T, cb: QueryBeforeHook): T {
    return _queryHookBeforeDelete(_clone(this), cb) as T;
  }

  /**
   * Run the function after a `delete` kind of query.
   * Enforces wrapping the query into a transaction.
   * The function will run after the query is succeeded, but before the transaction commit.
   * Queries inside the function will run in the same transaction as the target query.
   * If no records were deleted, the hook *won't* run.
   *
   * @param select - list of columns to select for the hook
   * @param cb - function to call, first argument is the query result with selected columns, second argument is a query object
   */
  afterDelete<T extends PickQueryShape, S extends HookSelectArg<T>>(
    this: T,
    select: S,
    cb: AfterHook<S, T['shape']>,
  ): T {
    return _queryHookAfterDelete(_clone(this), select, cb) as never;
  }

  /**
   * Run the function after transaction for a `delete` kind of query will be committed.
   * If the query wasn't wrapped in a transaction, will run after the query.
   * If no records were deleted, the hook *won't* run.
   *
   * @param select - list of columns to select for the hook
   * @param cb - function to call, first argument is the query result with selected columns, second argument is a query object
   */
  afterDeleteCommit<T extends PickQueryShape, S extends HookSelectArg<T>>(
    this: T,
    select: S,
    cb: AfterHook<S, T['shape']>,
  ): T {
    return _queryHookAfterDeleteCommit(_clone(this), select, cb) as never;
  }

  /**
   * Add `catchAfterCommitError` to the query to catch possible errors that are coming from after commit hooks.
   *
   * The query and its transaction return their results even if a hook fails.
   * Without `catchAfterCommitError`, a failed hook causes `unhandledRejection` with [AfterCommitError](#aftercommiterror).
   *
   * In a transaction, it catches errors of all after-commit hooks of the transaction, but only if a hook of its own query runs.
   *
   * ```ts
   * const result = await db.table
   *   // the table has after-commit hooks
   *   .create(data)
   *   .catchAfterCommitError((err) => {
   *     // err is an instance of AfterCommitError (see below)
   *   })
   *   // can be added multiple times, all catchers will be executed
   *   .catchAfterCommitError((err) => {});
   *
   * // result is available even if an after commit hook has failed
   * result.id;
   * ```
   */
  catchAfterCommitError<T>(this: T, fn: AfterCommitErrorHandler): T {
    const q = _clone(this);
    pushQueryValueImmutable(q, 'catchAfterCommitErrors', fn);
    return q as T;
  }
}
