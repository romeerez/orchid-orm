import {
  commitSql,
  emptyArray,
  emptyObject,
  noop,
  RecordString,
  RecordUnknown,
  rollbackSql,
} from '../utils';
import { setTimeout } from 'node:timers/promises';
import { QueryError, TransactionEndedError } from '../query/errors';
import {
  AfterCommitErrorHandler,
  IsolationLevel,
  Query,
  QueryLogObject,
  QuerySchema,
  SingleSqlItem,
} from '../query';
import {
  AsyncState,
  AsyncStateStorage,
  ProcessedStorageOptions,
} from '../query/basic-features/storage/storage';
import {
  sqlSessionContextComputeSetup,
  sqlSessionContextExecute,
  sqlSessionContextExecuteInTransaction,
  SqlSessionContextSetupResult,
  SqlSessionScope,
  SqlSessionState,
} from './features/sql-session-context';
import {
  getResetRoleSql,
  getResetSetConfigSql,
  getSetConfigSql,
  getSetRoleSql,
} from './adapter.utils';
import {
  _runAfterCommitHooks,
  getAfterCommitScope,
} from '../query/basic-features/transaction/transaction';
import { PostgresInterval } from './driver-adapter-shared';
import { Rollback, startAfterCommitRun } from '../testTransaction';

export type { SqlSessionState } from './features/sql-session-context';

/**
 * Generic result returning from query methods.
 */
export interface QueryResultRow {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [K: string]: any;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface QueryResult<T = any> {
  rowCount: number;
  rows: T[];
  /**
   * node-postgres and postgres-js: fields are present even for empty results.
   * Bun doesn't implement fields in the same way, fields are empty if no rows returned.
   */
  fields: {
    name: string;
  }[];
}

const logSavepointRollback = (
  log: QueryLogObject,
  error: Error | undefined,
  rollbackSql: { text: string },
  rollbackLogData: unknown,
): void => {
  if (error instanceof Rollback) {
    log.afterQuery(rollbackSql, rollbackLogData);
  } else if (error) {
    log.onError(error, rollbackSql, rollbackLogData);
  }
};

export interface AdapterConfigBase {
  databaseURL?: string;
  database?: string;
  user?: string;
  password?: string | (() => string | Promise<string>);
  searchPath?: string;
  // oxlint-disable-next-line typescript/no-explicit-any - different drivers support different configs for this
  ssl?: any;
  /**
   * Postgres settings to apply when driver connections are configured.
   *
   * `searchPath` is normalized to `search_path` in this map.
   */
  setConfig?: RecordString;
  schema?: QuerySchema;
  host?: string;
  /**
   * This option may be useful in CI when database container has started, CI starts performing next steps,
   * migrations begin to apply though database may be not fully ready for connections yet.
   *
   * Set `connectRetry: true` for the default backoff strategy. It performs 10 attempts starting with 50ms delay and increases delay exponentially according to this formula:
   *
   * ```
   * (factor, defaults to 1.5) ** (currentAttempt - 1) * (delay, defaults to 50)
   * ```
   *
   * So the 2nd attempt will happen in 50ms from start, 3rd attempt in 125ms, 3rd in 237ms, and so on.
   *
   * You can customize max attempts to be made, `factor` multiplier and the starting delay by passing:
   *
   * ```ts
   * const options = {
   *   databaseURL: process.env.DATABASE_URL,
   *   connectRetry: {
   *     attempts: 15, // max attempts
   *     strategy: {
   *       delay: 100, // initial delay
   *       factor: 2, // multiplier for the formula above
   *     }
   *   }
   * };
   *
   * rakeDb(options, { ... });
   * ```
   *
   * You can pass a custom function to `strategy` to customize delay behavior:
   *
   * ```ts
   * import { setTimeout } from 'timers/promises';
   *
   * const options = {
   *   databaseURL: process.env.DATABASE_URL,
   *   connectRetry: {
   *     attempts: 5,
   *     strategy(currentAttempt: number, maxAttempts: number) {
   *       // linear: wait 100ms after 1st attempt, then 200m after 2nd, and so on.
   *       return setTimeout(currentAttempt * 100);
   *     },
   *   },
   * };
   * ```
   */
  connectRetry?: AdapterConfigConnectRetryParam | true;
}

interface AdapterConfigConnectRetryParam {
  attempts?: number;
  strategy?:
    | AdapterConfigConnectRetryStrategyParam
    | AdapterConfigConnectRetryStrategy;
}

interface AdapterConfigConnectRetryStrategyParam {
  delay?: number;
  factor?: number;
}

export interface AdapterConfigConnectRetry {
  attempts: number;
  strategy: AdapterConfigConnectRetryStrategy;
}

interface AdapterConfigConnectRetryStrategy {
  (attempt: number, attempts: number): Promise<void> | void;
}

export interface AdapterTransactionOptions extends ProcessedStorageOptions {
  level?: IsolationLevel;
  readOnly?: boolean;
  deferrable?: boolean;
}

// Interface of a database adapter to use for different databases.
// This is the full interface exposed to users, including metadata methods and clone.
export interface Adapter {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  errorClass: new (...args: any[]) => Error;
  searchPath?: string;
  driverAdapter: DriverAdapter;

  // Connection state
  isInTransaction(this: Adapter): this is TransactionAdapter;

  // Error handling
  assignError(to: QueryError, from: Error): void;

  // make a query to get rows as objects
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
    // SQL session state (role and setConfig) from async storage
    sqlSessionState?: SqlSessionState,
    prepare?: true,
  ): Promise<QueryResult<T>>;

  // make a query to get rows as array of column values.
  // Selecting fields of the same names works fine with node-postgres and postgres-js,
  // but not for Bun SQL until it supports parsing fields info from Postgres response.
  arrays<
    // oxlint-disable-next-line @typescript-eslint/no-explicit-any
    R extends any[] = any[],
  >(
    text: string,
    values?: unknown[],
    // SQL session state (role and setConfig) from async storage
    sqlSessionState?: SqlSessionState,
    prepare?: true,
  ): Promise<QueryResult<R>>;

  /**
   * Run a transaction
   *
   * `options` can be `undefined`.
   */
  transaction<T>(
    asyncStorage: AsyncStateStorage | undefined,
    options: AdapterTransactionOptions | undefined,
    cb: (adapter: TransactionAdapter) => PromiseLike<T>,
  ): Promise<T>;

  // close connection
  close(): Promise<void>;

  // Metadata methods
  getDatabase(): string;
  getUser(): string;
  getSearchPath(): string | undefined;
  getHost(): string;
  getSchema(): QuerySchema | undefined;

  // Clone method
  clone(params?: AdapterConfigBase): Adapter;
}

/**
 * Adapter interface for transaction contexts.
 */
export interface TransactionAdapter extends Adapter {
  isInTransaction(this: Adapter): this is TransactionAdapter;
  savepoint<T>(
    name: string,
    log: QueryLogObject | undefined,
    cb: () => Promise<T>,
  ): Promise<T>;

  /**
   * This is a workaround for postgres-js savepoint limitations.
   * Postgres-js dictates this:
   * - must use its `savepoint` method over manual `SAVEPOINT` because when doing it manually there is no way to prevent transaction from being rolled back when a query in a savepoint fails.
   * - must use its `sql` client from inside the `savepoint` method for the lifetime of the savepoint because of the reason above.
   */
  hackySavepoint<T extends QueryResultRow = QueryResultRow>(
    state: HackySavepointState,
    text: string,
    values?: unknown[],
    arraysMode?: boolean,
    prepare?: true,
    log?: QueryLogObject,
  ): Promise<QueryResult<T>>;
}

// oxlint-disable-next-line @typescript-eslint/no-explicit-any
type Pool = any;
// oxlint-disable-next-line @typescript-eslint/no-explicit-any
type Client = any;

export interface AdapterSchemaConfigOptions {
  // true by default, node-postgres has false
  jsonEncodedByDriver?: boolean;
  // false by default, Bun has true
  dateParsedByDriver?: boolean;
  // Bun requires wrapping arrays in `sql.array`
  arrayEncode?(input: unknown): unknown;
  // node-postgres does that out of the box, postgres-js does it with default parsers, Bun provides this function
  intervalParse?(input: string): PostgresInterval;
}

/**
 * Adapter class used by runtime orchestrator to create driver-specific adapters.
 */
export interface DriverAdapter {
  noFieldsForArrays?: boolean;
  schemaConfig?: AdapterSchemaConfigOptions;
  // oxlint-disable-next-line @typescript-eslint/no-explicit-any
  errorClass: new (...args: any[]) => Error;
  /**
   * Driver error property names by `QueryError` property names.
   * An array lists fallback names in priority order.
   */
  errorFields: { [K: string]: string | readonly string[] };
  configure(config: AdapterConfigBase): Pool;
  manualPool: boolean;
  borrow(pool: Pool): Client;
  release(client: Client): void;
  queryClient<T = QueryResultRow>(
    client: Client,
    text: string,
    values?: unknown[],
    arraysMode?: boolean,
    prepare?: true,
  ): Promise<QueryResult<T>>;
  begin<DriverClient, Result>(
    pool: Pool,
    cb: (client: DriverClient) => Promise<Result>,
    options?: string,
  ): Promise<Result>;
  savepoint<T>(
    client: Client,
    setClient: (client: Client) => void,
    name: string,
    cb: () => Promise<T>,
    onSavepoint?: SavepointCallback,
    beforeRelease?: SavepointCallback,
    onRelease?: SavepointCallback,
    beforeRollback?: SavepointCallback,
    onRollback?: SavepointCallback,
  ): Promise<T>;
  hackySavepoint<T extends QueryResultRow>(
    client: Client,
    setClient: (client: Client) => void,
    state: HackySavepointState,
    text: string,
    values?: unknown[],
    arraysMode?: boolean,
    prepare?: true,
    onSavepoint?: SavepointCallback,
    beforeRelease?: SavepointCallback,
    onRelease?: SavepointCallback,
    beforeRollback?: SavepointCallback,
    onRollback?: SavepointCallback,
  ): Promise<QueryResult<T>>;
  close(pool: Pool): Promise<void>;
}

export type SavepointCallback = () => void;

/**
 * Constructor params for the shared runtime adapter orchestrator.
 */
export interface AdapterParams {
  /**
   * Driver-specific adapter class implementing `DriverAdapter`.
   */
  driverAdapter: DriverAdapter;
  /**
   * Base config saved by runtime and used for clone recreation.
   */
  config: AdapterConfigBase;
}

/**
 * Shared runtime adapter orchestrator over a driver-specific adapter implementation.
 */
export class AdapterClass implements Adapter {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  errorClass: new (...args: any[]) => Error;
  driverAdapter: DriverAdapter;
  private pool: Pool;
  private readonly config: AdapterConfigBase;
  private readonly connectionState: AdapterConnectionState;

  constructor(private readonly params: AdapterParams) {
    this.config = { ...params.config };

    if (this.config.connectRetry) {
      const connectRetryConfig = makeConnectRetryConfig(
        this.config.connectRetry === true
          ? emptyObject
          : this.config.connectRetry,
      );
      if (connectRetryConfig) {
        this.query = wrapAdapterFnWithConnectRetry(
          connectRetryConfig,
          this.query,
        );
        this.arrays = wrapAdapterFnWithConnectRetry(
          connectRetryConfig,
          this.arrays,
        );
      }
    }
    this.connectionState = createAdapterConnectionState(this.config);
    this.config = createDriverAdapterConfig(this.config, this.connectionState);
    this.driverAdapter = params.driverAdapter;
    this.pool = this.driverAdapter.configure(this.config);
    this.errorClass = this.driverAdapter.errorClass;
  }

  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
    // SQL session state (role and setConfig) from async storage
    sqlSessionState?: SqlSessionState,
    prepare?: true,
  ): Promise<QueryResult<T>> {
    return runQueryHandlePool<QueryResult<T>>(
      this.pool,
      this.driverAdapter,
      text,
      values,
      sqlSessionState,
      undefined,
      prepare,
    );
  }

  // make a query to get rows as array of column values
  arrays<
    // oxlint-disable-next-line @typescript-eslint/no-explicit-any
    R extends any[] = any[],
  >(
    text: string,
    values?: unknown[],
    // SQL session state (role and setConfig) from async storage
    sqlSessionState?: SqlSessionState,
    prepare?: true,
  ): Promise<QueryResult<R>> {
    return runQueryHandlePool<QueryResult<R>>(
      this.pool,
      this.driverAdapter,
      text,
      values,
      sqlSessionState,
      true,
      prepare,
    );
  }

  clone(params?: AdapterConfigBase): Adapter {
    return new AdapterClass({
      driverAdapter: this.params.driverAdapter,
      config: cloneAdapterConfig(this.config, params),
    });
  }

  isInTransaction(this: Adapter): this is TransactionAdapter {
    return false;
  }

  getDatabase(): string {
    return this.connectionState.database as string;
  }

  getUser(): string {
    return this.connectionState.user as string;
  }

  getSearchPath(): string | undefined {
    return this.connectionState.searchPath;
  }

  getHost(): string {
    return this.connectionState.host as string;
  }

  getSchema(): QuerySchema | undefined {
    return this.connectionState.schema;
  }

  transaction<T>(
    asyncStorage: AsyncStateStorage | undefined,
    options: AdapterTransactionOptions | undefined,
    cb: (adapter: TransactionAdapter) => PromiseLike<T>,
  ): Promise<T> {
    return transaction(
      asyncStorage,
      this,
      this.driverAdapter,
      this.pool,
      options,
      cb,
    );
  }

  close = async (): Promise<void> => {
    const { pool } = this;
    this.pool = this.driverAdapter.configure(this.config);
    await this.driverAdapter.close(pool);
  };

  assignError(to: QueryError, from: Error): void {
    const { errorFields } = this.driverAdapter;
    const source = from as unknown as RecordUnknown;
    for (const key in errorFields) {
      const field = errorFields[key];
      const name =
        typeof field === 'string'
          ? field
          : field.find((item) => source[item] !== undefined);
      (to as unknown as RecordUnknown)[key] = name && source[name];
    }
  }
}

export interface HackySavepointStateActiveSavepoint {
  release(): Promise<void>;
  rollback(err: unknown): Promise<void>;
}

export interface HackySavepointState {
  name: string;
  activeSavepoint?: HackySavepointStateActiveSavepoint;
}

/**
 * Shared runtime transaction adapter orchestrator over a driver-specific transaction adapter.
 */
export class TransactionAdapterClass implements TransactionAdapter {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  errorClass: new (...args: any[]) => Error;

  driverAdapter: DriverAdapter;

  /**
   * Whether the transaction has ended, so its connection may already run queries of other code.
   */
  ended?: boolean;

  constructor(
    private adapter: Adapter,
    private client: Client,
  ) {
    this.driverAdapter = adapter.driverAdapter;
    this.errorClass = this.adapter.errorClass;
  }

  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
    // SQL session state (role and setConfig) from async storage
    sqlSessionState?: SqlSessionState,
    prepare?: true,
  ): Promise<QueryResult<T>> {
    return this.runQuery(text, values, sqlSessionState, undefined, prepare);
  }

  // make a query to get rows as array of column values
  arrays<
    // oxlint-disable-next-line @typescript-eslint/no-explicit-any
    R extends any[] = any[],
  >(
    text: string,
    values?: unknown[],
    // SQL session state (role and setConfig) from async storage
    sqlSessionState?: SqlSessionState,
    prepare?: true,
  ): Promise<QueryResult<R>> {
    return this.runQuery(text, values, sqlSessionState, true, prepare);
  }

  private runQuery<T>(
    text: string,
    values: unknown[] | undefined,
    sqlSessionState: SqlSessionState | undefined,
    arraysMode: boolean | undefined,
    prepare: true | undefined,
  ): Promise<QueryResult<T>> {
    if (this.ended) return Promise.reject(new TransactionEndedError(text));

    const { driverAdapter, client } = this;
    const mainQuery = () =>
      driverAdapter.queryClient<T>(client, text, values, arraysMode, prepare);

    return sqlSessionState
      ? sqlSessionContextExecuteInTransaction(
          (text) => driverAdapter.queryClient(client, text),
          sqlSessionState,
          mainQuery,
        )
      : mainQuery();
  }

  clone(params?: AdapterConfigBase): Adapter {
    return this.adapter.clone(params);
  }

  isInTransaction(this: Adapter): this is TransactionAdapter {
    return true;
  }

  getDatabase(): string {
    return this.adapter.getDatabase();
  }

  getUser(): string {
    return this.adapter.getUser();
  }

  getSearchPath(): string | undefined {
    return this.adapter.getSearchPath();
  }

  getHost(): string {
    return this.adapter.getHost();
  }

  getSchema(): QuerySchema | undefined {
    return this.adapter.getSchema();
  }

  async transaction<T>(
    asyncStorage: AsyncStateStorage | undefined,
    options: AdapterTransactionOptions | undefined,
    cb: (adapter: TransactionAdapter) => PromiseLike<T>,
  ): Promise<T> {
    return transaction(
      asyncStorage,
      this.adapter,
      this.driverAdapter,
      this.client,
      options,
      cb,
      this,
    );
  }

  savepoint<T>(
    name: string,
    log: QueryLogObject | undefined,
    cb: () => Promise<T>,
  ): Promise<T> {
    if (this.ended) return Promise.reject(new TransactionEndedError());

    return new Promise((resolve, reject) => {
      this.runSavepoint(name, log, () =>
        cb().catch((err) => {
          // `testTransaction` relies on the error of a late `ROLLBACK TO`
          if (!this.ended || err instanceof Rollback) throw err;

          // Don't let the driver send `ROLLBACK TO`:
          // it would abort a transaction of other code that has taken the connection.
          reject(err);
          return new Promise<never>(noop);
        }),
      ).then(resolve, reject);
    });
  }

  private async runSavepoint<T>(
    name: string,
    log: QueryLogObject | undefined,
    cb: () => Promise<T>,
  ): Promise<T> {
    if (!log) {
      return this.driverAdapter.savepoint(
        this.client,
        (client) => {
          this.client = client;
        },
        name,
        cb,
      );
    }

    const savepointSql = { text: `SAVEPOINT "${name}"` };
    const savepointLogData = log.beforeQuery(savepointSql);
    let releaseSql!: typeof savepointSql;
    let releaseLogData: unknown;
    let rollbackSql!: typeof savepointSql;
    let rollbackLogData: unknown;
    let error: Error | undefined;

    return this.driverAdapter.savepoint(
      this.client,
      (client) => {
        this.client = client;
      },
      name,
      async () => {
        try {
          return await cb();
        } catch (err) {
          error = err as Error;
          throw err;
        }
      },
      () => log.afterQuery(savepointSql, savepointLogData),
      () => {
        releaseSql = { text: `RELEASE SAVEPOINT "${name}"` };
        releaseLogData = log.beforeQuery(releaseSql);
      },
      () => log.afterQuery(releaseSql, releaseLogData),
      () => {
        rollbackSql = { text: `ROLLBACK TO SAVEPOINT "${name}"` };
        rollbackLogData = log.beforeQuery(rollbackSql);
      },
      () => {
        logSavepointRollback(log, error, rollbackSql, rollbackLogData);
      },
    );
  }

  hackySavepoint<T extends QueryResultRow = QueryResultRow>(
    state: HackySavepointState,
    text: string,
    values?: unknown[],
    arraysMode?: boolean,
    prepare?: true,
    log?: QueryLogObject,
  ): Promise<QueryResult<T>> {
    if (this.ended) return Promise.reject(new TransactionEndedError(text));

    const result = this.runHackySavepoint<T>(
      state,
      text,
      values,
      arraysMode,
      prepare,
      log,
    );

    const { activeSavepoint } = state;
    if (activeSavepoint) {
      const { rollback } = activeSavepoint;
      // for the same reason as in `savepoint`
      activeSavepoint.rollback = async (err) => {
        if (!this.ended) await rollback.call(activeSavepoint, err);
      };
    }

    return result;
  }

  private runHackySavepoint<T extends QueryResultRow = QueryResultRow>(
    state: HackySavepointState,
    text: string,
    values?: unknown[],
    arraysMode?: boolean,
    prepare?: true,
    log?: QueryLogObject,
  ): Promise<QueryResult<T>> {
    if (!log) {
      return this.driverAdapter.hackySavepoint<T>(
        this.client,
        (client) => {
          this.client = client;
        },
        state,
        text,
        values,
        arraysMode,
        prepare,
      );
    }

    const savepointSql = { text: `SAVEPOINT "${state.name}"` };
    const savepointLogData = log.beforeQuery(savepointSql);
    let releaseSql!: typeof savepointSql;
    let releaseLogData: unknown;
    let rollbackSql!: typeof savepointSql;
    let rollbackLogData: unknown;
    let error: Error | undefined;

    const result = this.driverAdapter.hackySavepoint<T>(
      this.client,
      (client) => {
        this.client = client;
      },
      state,
      text,
      values,
      arraysMode,
      prepare,
      () => log.afterQuery(savepointSql, savepointLogData),
      () => {
        releaseSql = { text: `RELEASE SAVEPOINT "${state.name}"` };
        releaseLogData = log.beforeQuery(releaseSql);
      },
      () => log.afterQuery(releaseSql, releaseLogData),
      () => {
        rollbackSql = { text: `ROLLBACK TO SAVEPOINT "${state.name}"` };
        rollbackLogData = log.beforeQuery(rollbackSql);
      },
      () => {
        logSavepointRollback(log, error, rollbackSql, rollbackLogData);
      },
    );

    const activeSavepoint = state.activeSavepoint;
    if (activeSavepoint) {
      const rollback = activeSavepoint.rollback;
      activeSavepoint.rollback = async (err) => {
        error = err as Error;
        return rollback.call(activeSavepoint, err);
      };
    }

    return result;
  }

  close(): Promise<void> {
    return this.adapter.close();
  }

  assignError(to: QueryError, from: Error): void {
    return this.adapter.assignError(to, from);
  }
}

interface TransactionCtx {
  state?: AsyncState;
  afterCommitScope?: AfterCommitScope;
  logData: unknown;
}

const transaction = <T>(
  asyncStorage: AsyncStateStorage | undefined,
  adapter: Adapter,
  driverAdapter: DriverAdapter,
  poolOrClient: Pool | Client,
  options: AdapterTransactionOptions | undefined,
  cb: (adapter: TransactionAdapter) => PromiseLike<T>,
  transactionAdapter?: TransactionAdapter,
): Promise<T> => {
  const sql = {
    values: emptyArray,
  } as unknown as SingleSqlItem;

  const log = options?.log;

  const state = asyncStorage?.getStore();

  const ctx: TransactionCtx = { state, logData: undefined };

  if (asyncStorage) {
    const parent = getAfterCommitScope(asyncStorage);
    const scope: AfterCommitScope = {
      parent,
      hooks: parent?.hooks ?? [],
    };
    ctx.afterCommitScope = scope;

    const callback = cb;
    cb = (adapter) =>
      asyncStorage.afterCommitScope.run(scope, () => callback(adapter));
  }

  const transactionId =
    state?.transactionId !== undefined ? state.transactionId + 1 : 0;

  const fn = async (transactionAdapter: TransactionAdapter) => {
    if (log && sql.text) log.afterQuery(sql, ctx.logData);
    if (log) ctx.logData = log.beforeQuery(commitSql);

    // Resolve lazy queries inside the storage scope, where their then runs.
    const runCallback = () => Promise.resolve(cb(transactionAdapter));

    if (state?.transactionAdapter || !asyncStorage) {
      const parentTransactionId = state?.transactionId;
      const parentTransactionRole = state?.transactionRole;
      const parentTransactionSetConfig = state?.transactionSetConfig;

      if (state) {
        state.transactionId = transactionId;
        if (options) {
          if (options.role) state.transactionRole = options.role;
          if (options.setConfig)
            state.transactionSetConfig = {
              ...state.transactionSetConfig,
              ...options.setConfig,
            };
        }
      }

      try {
        return await (nestedSqlSession
          ? (asyncStorage as AsyncStateStorage).run(
              { ...state, nestedSqlSession },
              runCallback,
            )
          : cb(transactionAdapter));
      } finally {
        if (state) {
          state.transactionId = parentTransactionId;
          state.transactionRole = parentTransactionRole;
          state.transactionSetConfig = parentTransactionSetConfig;
        }
      }
    }

    // The state of `withOptions` is shared by its parallel queries and transactions, so the transaction gets its own.
    ctx.state = {
      ...state,
      // Keep the log of `withOptions` even when it is undefined: `options.log` may come from the config of the instance.
      log: state ? state.log : log,
      schema: options?.schema ?? state?.schema,
      transactionAdapter,
      transactionId,
      transactionRole: options?.role,
      transactionSetConfig: options?.setConfig,
    };

    return asyncStorage.run(ctx.state, runCallback);
  };

  let nestedSqlSession: SqlSessionScope | undefined;
  if (!transactionAdapter && state?.transactionAdapter) {
    transactionAdapter = state.transactionAdapter;

    if (options?.role || options?.setConfig) {
      // Setting `role` and `setConfig` for the savepoint would affect parallel queries of the parent on the same connection,
      // so each query of the nested transaction applies them by itself.
      nestedSqlSession = {
        // an empty role is ignored, as in a top-level transaction
        role: options.role || undefined,
        setConfig: options.setConfig,
        nestedSqlSession: state.nestedSqlSession,
      };
      options = { ...options, role: undefined, setConfig: undefined };
    }
  }

  if (transactionAdapter) {
    return nestedTransaction(
      adapter,
      driverAdapter,
      transactionAdapter,
      poolOrClient,
      options,
      fn,
      ctx,
    );
  } else {
    return realTransaction(
      adapter,
      driverAdapter,
      poolOrClient,
      options,
      fn,
      ctx,
      sql,
      log,
    );
  }
};

const realTransaction = async <T>(
  adapter: Adapter,
  driverAdapter: DriverAdapter,
  pool: Pool,
  options: AdapterTransactionOptions | undefined,
  cb: (adapter: TransactionAdapter) => Promise<T>,
  ctx: TransactionCtx,
  sql: SingleSqlItem,
  log?: QueryLogObject,
) => {
  let trxOpts: string | undefined;
  if (options?.level) {
    trxOpts = `ISOLATION LEVEL ${options.level}`;
  }

  if (options?.readOnly !== undefined) {
    const add = `READ ${options.readOnly ? 'ONLY' : 'WRITE'}`;
    trxOpts = trxOpts ? trxOpts + ' ' + add : add;
  }

  if (options?.deferrable !== undefined) {
    const add = `${options.deferrable ? '' : 'NOT '}DEFERRABLE`;
    trxOpts = trxOpts ? trxOpts + ' ' + add : add;
  }

  if (log) {
    sql.text = trxOpts ? `BEGIN ${trxOpts}` : 'BEGIN';
    ctx.logData = log.beforeQuery(sql);
  }

  const result = (await driverAdapter
    .begin(
      pool,
      (client) => {
        let promises: Promise<unknown>[] | undefined;

        const setRoleSql = getSetRoleSql(undefined, options);
        if (setRoleSql) {
          (promises ??= []).push(driverAdapter.queryClient(client, setRoleSql));
        }

        const setConfigSql = getSetConfigSql(undefined, options);
        if (setConfigSql) {
          (promises ??= []).push(
            driverAdapter.queryClient(client, setConfigSql),
          );
        }

        const transactionAdapter = new TransactionAdapterClass(adapter, client);
        // must be called before the driver sends `COMMIT` or `ROLLBACK`
        const end = () => {
          transactionAdapter.ended = true;
        };
        const transaction = cb(transactionAdapter).finally(end);
        if (!promises) return transaction;

        // handles a rejection of `transaction` that comes before `promises` finish
        promises.push(transaction);
        return (
          Promise.all(promises)
            // setting the role or config can fail before the callback settles
            .finally(end)
            .then(() => transaction)
        );
      },
      trxOpts,
    )
    .catch((err) => {
      if (log) log.afterQuery(rollbackSql, ctx.logData);

      throw err;
    })) as Promise<T>;

  if (log) log.afterQuery(commitSql, ctx.logData);

  if (ctx.afterCommitScope) {
    runAfterCommit(adapter, ctx.afterCommitScope.hooks, result);
  }

  return result;
};

let savepointI = 0;

/**
 * Generates a savepoint name that was never generated before.
 * Inside a test transaction, instances sharing an adapter run on one connection,
 * so names numbered per instance would repeat, and a rollback or a release would go to the savepoint of another instance.
 * The prefix tells savepoints apart in logs: `t` for transactions, `s` for caught queries.
 */
export const generateSavepointName = (prefix: 't' | 's') =>
  `${prefix}${++savepointI}`;

const nestedTransaction = async <T>(
  adapter: Adapter,
  driverAdapter: DriverAdapter,
  transactionAdapter: TransactionAdapter,
  client: Client,
  options: AdapterTransactionOptions | undefined,
  cb: (adapter: TransactionAdapter) => Promise<T>,
  ctx: TransactionCtx,
) => {
  const { state, afterCommitScope: scope } = ctx;
  const parentRole = state?.transactionRole;
  const parentSetConfig = state?.transactionSetConfig;

  // Only test transactions are around this one, and they never commit, so its hooks run when it succeeds.
  const isOutermost =
    scope && !scope.parent && !!ctx.state?.testTransactionCount;

  const result = await transactionAdapter
    .savepoint(generateSavepointName('t'), options?.log, async () => {
      const setRoleSql = getSetRoleSql(parentRole, options);
      const setConfigSql = getSetConfigSql(parentSetConfig, options);
      let setup: Promise<unknown> | undefined;
      if (setRoleSql || setConfigSql) {
        // Don't await it before the callback:
        // a parallel transaction could set its role and config before the first query of this one.
        setup = Promise.all([
          setRoleSql && driverAdapter.queryClient(client, setRoleSql),
          setConfigSql && driverAdapter.queryClient(client, setConfigSql),
        ]);
        // it is awaited below, but can reject before that
        setup.catch(noop);
      }

      let result;
      try {
        result = await cb(new TransactionAdapterClass(adapter, client));
      } finally {
        // its error is the cause of errors of the callback
        if (setup) await setup;
      }

      // `RELEASE SAVEPOINT` keeps the role, so restore it here.
      // After a failed query, restoring it would fail too, and `ROLLBACK TO SAVEPOINT` does it.
      const resetRoleSql = getResetRoleSql(parentRole, options);
      if (resetRoleSql) {
        await driverAdapter.queryClient(client, resetRoleSql);
      }

      const resetSetConfigSql = getResetSetConfigSql(parentSetConfig, options);
      if (resetSetConfigSql) {
        // awaited by await release savepoint
        driverAdapter.queryClient(client, resetSetConfigSql);
      }

      return result;
    })
    .catch((err) => {
      if (scope) scope.rolledBack = true;
      throw err;
    })
    .finally(() => {
      if (scope) scope.ended = true;
    });

  if (isOutermost) runAfterCommit(adapter, scope.hooks, result);

  return result;
};

// Check that neither the transaction of the hook nor the ones around it were rolled back.
const isNotRolledBack = (item: TransactionAfterCommitHook) => {
  let scope: AfterCommitScope | undefined = item.scope;
  for (; scope; scope = scope.parent) {
    if (scope.rolledBack) return false;
  }
  return true;
};

// `afterCommit` hooks are detached from the main flow, this function won't throw.
const runAfterCommit = (
  adapter: Adapter,
  afterCommit: TransactionAfterCommitHook[],
  result: unknown,
) => {
  // to suppress throws of sync afterCommit hooks.
  queueMicrotask(async () => {
    if (afterCommit.length) {
      const end = startAfterCommitRun(adapter);
      const promises = [];
      const hooks = afterCommit.filter(isNotRolledBack);

      let catchAfterCommitErrors: AfterCommitErrorHandler[] | undefined;
      for (const item of hooks) {
        if ('hook' in item) {
          // not `item.hook()`, which would pass the item to the hook as `this`
          const { hook } = item;
          try {
            promises.push(hook());
          } catch (err) {
            promises.push(Promise.reject(err));
          }
        } else {
          const { q } = item;
          if (q.q.catchAfterCommitErrors) {
            (catchAfterCommitErrors ??= []).push(...q.q.catchAfterCommitErrors);
          }

          for (const fn of item.hooks) {
            try {
              promises.push(fn(item.result, q));
            } catch (err) {
              promises.push(Promise.reject(err));
            }
          }
        }
      }

      const getHookNames = () => {
        const hookNames = [];
        for (const item of hooks) {
          if ('hook' in item) {
            hookNames.push(item.hook.name);
          } else {
            for (const fn of item.hooks) {
              hookNames.push(fn.name);
            }
          }
        }
        return hookNames;
      };

      await _runAfterCommitHooks(
        result,
        promises,
        getHookNames,
        catchAfterCommitErrors,
        end,
      );
    }
  });
};

const runQueryHandlePool = async <Result extends QueryResult = QueryResult>(
  pool: Pool,
  driverAdapter: DriverAdapter,
  text: string,
  values?: unknown[],
  // SQL session state (role and setConfig) from async storage
  sqlSessionState?: SqlSessionState,
  arraysMode?: boolean,
  prepare?: true,
  client?: Client,
): Promise<Result> => {
  const setup = sqlSessionContextComputeSetup(sqlSessionState);

  if (client || (!driverAdapter.manualPool && !setup)) {
    return runQueryHandleSetupAndCleanup<Result>(
      driverAdapter,
      client || pool,
      text,
      values,
      setup,
      arraysMode,
      prepare,
    );
  }

  client = await driverAdapter.borrow(pool);

  try {
    return await runQueryHandleSetupAndCleanup<Result>(
      driverAdapter,
      client,
      text,
      values,
      setup,
      arraysMode,
      prepare,
    );
  } finally {
    driverAdapter.release(client);
  }
};

const runQueryHandleSetupAndCleanup = <
  Result extends QueryResult = QueryResult,
>(
  driverAdapter: DriverAdapter,
  client: Client,
  text: string,
  values?: unknown[],
  setup?: SqlSessionContextSetupResult,
  arraysMode?: boolean,
  prepare?: true,
): Promise<Result> => {
  const mainQuery = () =>
    driverAdapter.queryClient(client, text, values, arraysMode, prepare);

  if (setup) {
    return sqlSessionContextExecute<Result>(
      (text, values) => driverAdapter.queryClient(client, text, values, true),
      setup,
      mainQuery as () => Promise<Result>,
    );
  }

  return mainQuery() as Promise<Result>;
};

interface AdapterConnectionState {
  /**
   * Original config copy used for runtime metadata derivation and clone.
   */
  originalConfig: AdapterConfigBase;
  /**
   * Full connection URL when adapter config includes it.
   */
  databaseURL?: string;
  /**
   * Normalized database name derived from URL or direct config.
   */
  database?: string;
  /**
   * Normalized user name derived from URL or direct config.
   */
  user?: string;
  /**
   * Normalized password value derived from URL or direct config.
   */
  password?: string | (() => string | Promise<string>);
  /**
   * Normalized search_path derived from URL or direct config.
   */
  searchPath?: string;
  /**
   * Normalized host derived from URL or direct config.
   */
  host?: string;
  /**
   * Schema metadata from config or adapter instance.
   */
  schema?: QuerySchema;
}

const createAdapterConnectionState = (
  config: AdapterConfigBase,
): AdapterConnectionState => {
  const state: AdapterConnectionState = {
    originalConfig: { ...config },
  };

  const url = config.databaseURL ? new URL(config.databaseURL) : undefined;
  if (url) {
    state.databaseURL = url.toString();
    state.database = url.pathname.slice(1);
    state.user = url.username;
    state.password = url.password;
    state.searchPath = url.searchParams.get('searchPath') ?? config.searchPath;
    state.host = url.hostname;
  } else {
    state.database = config.database;
    state.user = config.user;
    state.password = config.password;
    state.searchPath = config.searchPath;
    state.host = config.host;
  }

  state.schema = config.schema;

  return state;
};

const cloneAdapterConfig = (
  config: AdapterConfigBase,
  params?: AdapterConfigBase,
): AdapterConfigBase => {
  if (!params) {
    return { ...config };
  }

  const clonedConfig = { ...config };

  if ('databaseURL' in params) {
    clonedConfig.databaseURL = params.databaseURL;
  }

  const url = clonedConfig.databaseURL
    ? new URL(clonedConfig.databaseURL)
    : undefined;
  if (url) {
    if ('database' in params) {
      url.pathname = `/${params.database ?? ''}`;
    }

    if ('user' in params) {
      url.username = params.user ?? '';
    }

    if ('password' in params && typeof params.password !== 'function') {
      url.password = params.password ?? '';
    }

    if ('searchPath' in params) {
      if (params.searchPath === undefined) {
        url.searchParams.delete('searchPath');
      } else {
        url.searchParams.set('searchPath', params.searchPath);
      }
      clonedConfig.searchPath = params.searchPath;
    }

    clonedConfig.databaseURL = url.toString();
  } else {
    if ('database' in params) {
      clonedConfig.database = params.database;
    }

    if ('user' in params) {
      clonedConfig.user = params.user;
    }

    if ('password' in params) {
      clonedConfig.password = params.password;
    }

    if ('searchPath' in params) {
      clonedConfig.searchPath = params.searchPath;
    }
  }

  if ('connectRetry' in params) {
    clonedConfig.connectRetry = params.connectRetry;
  }

  return clonedConfig;
};

const createDriverAdapterConfig = (
  config: AdapterConfigBase,
  state: AdapterConnectionState,
): AdapterConfigBase => {
  const setConfig: RecordString = config.setConfig
    ? { ...config.setConfig }
    : {};
  delete setConfig.search_path;
  if (state.searchPath && state.searchPath !== 'public') {
    setConfig.search_path = state.searchPath;
  }

  const driverConfig: AdapterConfigBase = {
    ...config,
    searchPath: state.searchPath,
    setConfig,
  };

  if (driverConfig.databaseURL) {
    const url = new URL(driverConfig.databaseURL);
    url.searchParams.delete('searchPath');

    const ssl = url.searchParams.get('ssl');
    if (ssl === 'false') {
      driverConfig.ssl = false;
      url.searchParams.delete('ssl');
    } else if (ssl === 'true') {
      driverConfig.ssl = true;
      url.searchParams.delete('ssl');
    }

    driverConfig.databaseURL = url.toString();
  }

  return driverConfig;
};

/**
 * Transaction that after-commit hooks are added to.
 */
export interface AfterCommitScope {
  // the transaction around this one, except test transactions
  parent?: AfterCommitScope;
  // hooks of the outermost transaction and of all transactions inside it, in the order they were added
  hooks: TransactionAfterCommitHook[];
  // Set when a nested transaction ends.
  // Code that it started can continue to run, and its new hooks belong to the transaction around it.
  ended?: boolean;
  // set when a nested transaction was rolled back, its hooks and those of the transactions inside it don't run
  rolledBack?: boolean;
}

/**
 * After-commit hooks of a query, or a standalone hook, with the transaction that added them.
 */
type TransactionAfterCommitHook =
  | {
      scope: AfterCommitScope;
      result: unknown[];
      q: Query;
      hooks: AfterCommitHook[];
    }
  | { scope: AfterCommitScope; hook: AfterCommitStandaloneHook };

// Function to call after transaction commit.
export interface AfterCommitHook {
  (data: unknown[], q: Query): unknown | Promise<unknown>;
}

export interface AfterCommitStandaloneHook {
  (): unknown | Promise<unknown>;
}

export const makeConnectRetryConfig = (
  config: AdapterConfigConnectRetryParam,
): AdapterConfigConnectRetry => {
  return {
    attempts: config.attempts ?? 10,
    strategy:
      typeof config.strategy === 'function'
        ? config.strategy
        : defaultConnectRetryStrategy(config.strategy ?? emptyObject),
  };
};

export const wrapAdapterFnWithConnectRetry = <
  // oxlint-disable-next-line typescript/no-explicit-any
  Fn extends (...args: any[]) => any,
>(
  connectRetryConfig: AdapterConfigConnectRetry,
  fn: Fn,
): Fn => {
  return async function (this: unknown, ...args: unknown[]) {
    let attempt = 1;
    for (;;) {
      try {
        return await fn.call(this as never, ...args);
      } catch (err) {
        if (
          !err ||
          typeof err !== 'object' ||
          (err as { code: string }).code !== 'ECONNREFUSED' ||
          attempt >= connectRetryConfig.attempts
        ) {
          throw err;
        }

        await connectRetryConfig.strategy(attempt, connectRetryConfig.attempts);
        attempt++;
      }
    }
  } as Fn;
};

const defaultConnectRetryStrategy = (
  param: AdapterConfigConnectRetryStrategyParam,
): AdapterConfigConnectRetryStrategy => {
  return (attempt) =>
    setTimeout((param.factor ?? 1.5) ** (attempt - 1) * (param.delay ?? 50));
};

export const getDriverErrorCode = (err: object) =>
  'errno' in err ? err.errno : (err as { code?: string }).code;
