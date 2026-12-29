import { AsyncLocalStorage } from 'node:async_hooks';
import { logParamToLogObject, QueryLogObject } from '../log/log';
import {
  AdapterTransactionOptions,
  AfterCommitScope,
  TransactionAdapter,
} from '../../../adapters/adapter';
import {
  sqlSessionContextMergeStorageState,
  sqlSessionContextSetStorageOptions,
} from '../../../adapters/features/sql-session-context';
import type {
  SqlSessionScope,
  SqlSessionState,
} from '../../../adapters/features/sql-session-context';
import { PickQueryQ, PickQueryQAndInternal } from '../../pick-query-types';
import { QuerySchema } from '../schema/schema';
import type { Query } from '../../query';
import type { Sql } from '../../sql/sql';

export type { SqlSessionState } from '../../../adapters/features/sql-session-context';

export interface AsyncState extends SqlSessionScope {
  // Database adapter that is connected to a currently running transaction.
  transactionAdapter?: TransactionAdapter;
  // Number of transaction nesting.
  // Top transaction has id = 0, transaction inside of transaction will have id = 1, and so on.
  transactionId?: number;
  // To log all the queries after inside the storage scope
  log?: QueryLogObject;
  // number of test transaction wrapping the current one
  testTransactionCount?: number;
  // a db schema to use by default
  schema?: QuerySchema;
  // Effective transaction role for transaction-scoped SQL session context.
  transactionRole?: SqlSessionState['role'];
  // Effective transaction set_config map for transaction-scoped SQL session context.
  transactionSetConfig?: SqlSessionState['setConfig'];
}

/**
 * Async local storage of the query state that falls back to a state set for code running outside of its `run` callbacks.
 *
 * It wraps `AsyncLocalStorage` instead of extending it, because Node.js `run` restores the previous state read with `getStore`,
 * and an overridden `getStore` would leave the fallback state in the caller's context.
 */
export class AsyncStateStorage {
  /**
   * State of the innermost test transaction, for code running outside of `run` callbacks.
   */
  fallback?: AsyncState;

  /**
   * The transaction whose callback is running, to add after-commit hooks to it.
   * It is not a part of the state, because a nested transaction shares the state of its parent, and `withOptions` copies it.
   */
  readonly afterCommitScope = new AsyncLocalStorage<AfterCommitScope>();

  private storage = new AsyncLocalStorage<AsyncState>();

  getStore(): AsyncState | undefined {
    return this.storage.getStore() ?? this.fallback;
  }

  run<Result>(state: AsyncState, cb: () => Result): Result {
    return this.storage.run(state, cb);
  }
}

export interface StorageOptions extends SqlSessionState {
  log?: boolean;
  schema?: QuerySchema;
}

export interface ProcessedStorageOptions extends SqlSessionState {
  log?: QueryLogObject;
  schema?: QuerySchema;
}

export const processStorageOptions = (
  query: PickQueryQ,
  state: AsyncState | undefined,
  { log: enableLog, ...options }: StorageOptions,
): AdapterTransactionOptions | undefined => {
  const log =
    enableLog === undefined
      ? query.q.log
      : logParamToLogObject(query.q.logger, enableLog);

  const result = options as ProcessedStorageOptions;

  if (log) result.log = log;
  if ('schema' in options) result.schema = options.schema;

  sqlSessionContextSetStorageOptions(query, state, options, result);

  return result;
};

// Set only while SQL is being built.
let currentDefaultSchema: QuerySchema | undefined;

/**
 * Builds SQL with the given default schema.
 *
 * All queries share the current schema, so `build` must be synchronous,
 * and the previous schema is restored for the SQL that this one is nested in.
 *
 * A schema function is called once, when the first table needs the default schema.
 */
export const buildSqlWithDefaultSchema = <Result>(
  schema: QuerySchema | undefined,
  build: () => Result,
): Result => {
  const previous = currentDefaultSchema;
  currentDefaultSchema = schema;
  try {
    return build();
  } finally {
    currentDefaultSchema = previous;
  }
};

/**
 * Replaces `toSQL` of the query with a function that builds other SQL,
 * and sets the default schema for it.
 */
export const setToSqlWithDefaultSchema = (
  query: Query,
  build: () => Sql,
): void => {
  // `then` sets the default schema on its own.
  // Compare with `true`, because `toSQL` can be called with an object.
  query.toSQL = (callFromThen) =>
    callFromThen === true
      ? build()
      : buildSqlWithDefaultSchema(
          query.internal.asyncStorage.getStore()?.schema,
          build,
        );
};

/** Returns the default schema for the SQL that is being built. */
const getDefaultSchema = (): string | undefined => {
  if (typeof currentDefaultSchema === 'function') {
    currentDefaultSchema = currentDefaultSchema();
  }
  return currentDefaultSchema;
};

/** Checks if there is a default schema without calling its function, which can return an empty string. */
export const hasStaticDefaultSchema = (): boolean =>
  typeof currentDefaultSchema === 'string' && currentDefaultSchema !== '';

export const getQuerySchema = ({
  q: { schema },
}: PickQueryQ): QuerySchema | undefined => schema || getDefaultSchema();

export class QueryStorage {
  async withOptions<Result>(
    this: PickQueryQAndInternal,
    options: StorageOptions,
    cb: () => Promise<Result>,
  ): Promise<Result> {
    const state = this.internal.asyncStorage.getStore();
    const opts = processStorageOptions(this, state, options);
    const sqlSessionState = sqlSessionContextMergeStorageState(state, opts);

    // Build new state if options were processed
    const newState: AsyncState = opts
      ? {
          ...state,
          log: opts.log ?? state?.log,
          schema: opts.schema ?? state?.schema,
          ...sqlSessionState,
        }
      : (undefined as unknown as AsyncState);

    // If no options were processed, run with the existing state or directly if no state
    return !opts
      ? state
        ? this.internal.asyncStorage.run(state, cb)
        : cb()
      : this.internal.asyncStorage.run(newState, cb);
  }
}
