import postgres, { Row, RowList, TransactionSql } from 'postgres';
import {
  AdapterConfigBase,
  QueryResult,
  QueryResultRow,
  returnArg,
  DbOptions,
  DefaultColumnTypes,
  DefaultSchemaConfig,
  DbResult,
  ColumnSchemaConfig,
  AdapterClass,
  DriverAdapter,
  QuerySchema,
  noop,
  TransactionRolledBackError,
} from 'pqb/internal';
import { createDbWithAdapter } from 'pqb';
import { HackySavepointState, SavepointCallback } from './adapter';
import { checkCommitTag, parseInterval } from './driver-adapter-shared';
import { patchPostgresJsArrayParsers } from './postgres-js-array-parser-patch';

export interface CreatePostgresJsDbOptions<
  SchemaConfig extends ColumnSchemaConfig,
  ColumnTypes,
>
  extends PostgresJsAdapterOptions, DbOptions<SchemaConfig, ColumnTypes> {}

export const createDb = <
  SchemaConfig extends ColumnSchemaConfig = DefaultSchemaConfig,
  ColumnTypes = DefaultColumnTypes<SchemaConfig>,
>(
  options: CreatePostgresJsDbOptions<SchemaConfig, ColumnTypes>,
): DbResult<ColumnTypes> => {
  return createDbWithAdapter({
    ...options,
    adapter: new AdapterClass({
      driverAdapter: PostgresJsAdapter,
      config: options,
    }),
  });
};

/**
 * postgres.js options except `host` and `user`,
 * which the adapter accepts only as strings.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PostgresJsDriverOptions = Omit<postgres.Options<any>, 'host' | 'user'>;

export interface PostgresJsAdapterOptions
  extends
    PostgresJsDriverOptions,
    Omit<AdapterConfigBase, 'searchPath' | 'ssl'> {
  databaseURL?: string;
  schema?: QuerySchema;
}

type RawResult = RowList<(Row & Iterable<Row>)[]>;

class PostgresJsResult<T extends QueryResultRow> implements QueryResult<T> {
  rowCount: number;
  rows: T[];
  fields: QueryResult<T>['fields'];

  constructor(result: RawResult) {
    this.rowCount = result.count;
    this.rows = result as never;
    this.fields = result.statement?.columns;
  }
}

class PostgresJsArraysResult<
  // oxlint-disable-next-line @typescript-eslint/no-explicit-any
  R extends any[],
> implements QueryResult<R> {
  rowCount: number;
  rows: R[];
  fields: QueryResult['fields'];

  constructor(result: RawResult) {
    this.rowCount = result.count;
    this.rows = result as never;
    this.fields = result.statement.columns;
  }
}

const types: Record<string, Partial<postgres.PostgresType>> = {
  bytea: {
    to: 17,
    from: 17 as never,
    serialize: (x) => '\\x' + Buffer.from(x).toString('hex'),
    parse: (x: string) => Buffer.from(x.slice(2), 'hex'),
  },
  dateAndTimestampAsStrings: {
    to: 25,
    from: [1082, 1114, 1184],
    parse: returnArg,
  },
  interval: {
    from: [1186],
    serialize: returnArg,
    parse: parseInterval,
  },
  json: {
    to: 114,
    from: [114, 3802],
    parse: (x) => {
      return JSON.parse(x);
    },
  },
};

interface TransactionSqlWithFailed extends TransactionSql {
  /**
   * Whether a query has failed on this client: postgres.js remembers its error, rolls back, and rejects with it.
   */
  __failed?: boolean;
}

export const PostgresJsAdapter: DriverAdapter = {
  manualPool: false,

  errorClass: postgres.PostgresError,
  errorFields: {
    message: 'message',
    severity: 'severity',
    code: 'code',
    detail: 'detail',
    schema: 'schema_name',
    table: 'table_name',
    constraint: 'constraint_name',
    hint: 'hint',
    position: 'position',
    internalPosition: 'internal_position',
    internalQuery: 'internal_query',
    where: 'where',
    column: 'column_name',
    // postgres.js v3 names it with a space
    dataType: ['data_type_name', 'data type_name'],
    file: 'file',
    line: 'line',
    routine: 'routine',
  },

  configure(params: PostgresJsAdapterOptions): postgres.Sql {
    const config: PostgresJsAdapterOptions = {
      ...params,
      types,
    };

    if (config.setConfig?.search_path) {
      config.connection = {
        ...config.connection,
        search_path: config.setConfig.search_path,
      };
    }

    let sql;
    if (config.databaseURL) {
      sql = postgres(config.databaseURL, config);
    } else {
      sql = postgres(config);
    }

    patchPostgresJsArrayParsers(sql);

    return sql;
  },

  async queryClient<T = QueryResultRow>(
    client: TransactionSqlWithFailed,
    text: string,
    values?: unknown[],
    arraysMode?: boolean,
    prepare?: true,
  ): Promise<QueryResult<T>> {
    let query = (
      prepare
        ? client.unsafe(text, values as never, { prepare: true })
        : client.unsafe(text, values as never)
    ) as any; // eslint-disable-line @typescript-eslint/no-explicit-any

    if (arraysMode) query = query.values();

    // Schedule this query before a subsequent `SAVEPOINT` issued by the driver.
    // Awaiting the query directly defers scheduling by an extra microtask.
    let result;
    try {
      result = await query.execute();
    } catch (err) {
      client.__failed = true;
      throw err;
    }

    if (result.constructor === Array) {
      return (result as RawResult[]).map((res) =>
        makePostgresJsResult(res, arraysMode),
      ) as never;
    } else {
      return makePostgresJsResult(
        result as RawResult,
        arraysMode,
      ) as QueryResult<T>;
    }
  },

  borrow(client: postgres.Sql): Promise<postgres.ReservedSql> {
    return client.reserve();
  },

  release(client: postgres.ReservedSql): void {
    client.release();
  },

  begin<DriverClient, Result>(
    client: postgres.Sql,
    cb: (adapter: DriverClient) => Promise<Result>,
    options?: string,
  ): Promise<Result> {
    return new Promise<Result>((resolve, reject) => {
      let resolved = false;

      const fn = async (sql: TransactionSqlWithFailed) => {
        const result = await cb(sql as DriverClient);
        resolved = true;

        // postgres.js v3, unlike v4, ignores that PostgreSQL answers `COMMIT` of an aborted transaction with `ROLLBACK`.
        // So commit here instead of the driver, and check the answer.
        // v3 has no `rollback` method.
        if (!sql.rollback && !sql.__failed) {
          sql
            .unsafe('COMMIT')
            .then(({ command }) => {
              checkCommitTag(command);
              resolve(result);
            })
            .catch(reject);

          // Never let the driver continue: after `COMMIT`, the connection may already run a transaction of other code,
          // and the driver would send its own `COMMIT` or `ROLLBACK` there.
          // It is safe to leave this promise pending: the driver returns the connection to the pool
          // when PostgreSQL answers `COMMIT`, without waiting for the promise.
          return new Promise<never>(noop);
        }

        return result;
      };

      (options ? client.begin(options, fn) : client.begin(fn)).then(
        resolve,
        (err) => {
          // The transaction was aborted, and postgres.js doesn't know the original error.
          // The first code is of a query that started after that, the second one is of `COMMIT` in v4.
          reject(
            resolved &&
              (err.code === '25P02' || err.code === 'TRANSACTION_ROLLED_BACK')
              ? new TransactionRolledBackError()
              : err,
          );
        },
      );
    });
  },

  async savepoint<T>(
    client: postgres.TransactionSql,
    setClient: (client: postgres.TransactionSql) => void,
    name: string,
    cb: () => Promise<T>,
    onSavepoint: SavepointCallback | undefined,
    beforeRelease: SavepointCallback | undefined,
    onRelease: SavepointCallback | undefined,
    beforeRollback: SavepointCallback | undefined,
    onRollback: SavepointCallback | undefined,
  ): Promise<T> {
    let result: T | undefined;
    let failed = false;
    try {
      await client.savepoint(name, async (savepointClient) => {
        setClient(savepointClient);
        onSavepoint?.();
        try {
          result = await cb();
          beforeRelease?.();
        } catch (err) {
          beforeRollback?.();
          failed = true;
          throw err;
        }
      });
      onRelease?.();
    } finally {
      setClient(client);
      if (failed) onRollback?.();
    }

    return result as T;
  },

  async hackySavepoint<T extends QueryResultRow>(
    client: postgres.TransactionSql,
    setClient: (client: postgres.TransactionSql) => void,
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
  ): Promise<QueryResult<T>> {
    let resolve: () => void;
    let reject: (err: unknown) => void;
    const promise = new Promise<void>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    // handled: `rollback` rejects it even after the savepoint has failed
    promise.catch(noop);

    let resultResolve: (res: QueryResult<T>) => void;
    let resultReject: (err: unknown) => void;
    const resultPromise = new Promise<QueryResult<T>>((res, rej) => {
      resultResolve = res;
      resultReject = rej;
    });

    let failed = false;
    const savepointPromise = client
      .savepoint<void>(state.name, async (savepointClient) => {
        setClient(savepointClient);
        onSavepoint?.();
        try {
          const res = await this.queryClient<T>(
            savepointClient,
            text,
            values,
            arraysMode,
            prepare,
          );
          resultResolve(res as QueryResult<T>);

          await promise;
          beforeRelease?.();
        } catch (err) {
          resultReject(err);
          beforeRollback?.();
          failed = true;
          throw err;
        }
      })
      .then(() => onRelease?.())
      .finally(() => {
        setClient(client);
        if (failed) onRollback?.();
      });
    // the query never runs when `SAVEPOINT` fails
    savepointPromise.catch(resultReject!);

    state.activeSavepoint = {
      async release() {
        resolve();
        await savepointPromise;
      },
      async rollback(err) {
        reject(err);
        await savepointPromise.catch(noop);
      },
    };

    return resultPromise;
  },

  close(client: postgres.Sql): Promise<void> {
    return client.end();
  },
};

const makePostgresJsResult = (
  result: RawResult,
  arraysMode?: boolean,
): QueryResult => {
  return arraysMode
    ? new PostgresJsArraysResult(result)
    : new PostgresJsResult(result);
};
