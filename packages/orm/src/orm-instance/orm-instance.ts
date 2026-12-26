import {
  Column,
  FromArg,
  FromResult,
  QueryLogOptions,
  StorageOptions,
  Adapter,
  AsyncStateStorage,
  defaultSchemaConfig,
  DbSharedOptions,
  DbTableOptionScopes,
  DbTableOptions,
  _initQueryBuilder,
  makeColumnTypes,
  MaybeArray,
  MergeQuery,
  NoPrimaryKeyOption,
  QueryData,
  ColumnSchemaConfig,
  Rls,
  Grant,
  EmptyObject,
  ColumnsShape,
  RecordUnknown,
  type TableDataItem,
  type QueryInternal,
} from 'pqb/internal';
import {
  ORMTableInput,
  BaseTableClass,
  TableClass,
  TableQueryBuilder,
} from '../orm-table/legacy-table';
import type { OrmTable } from '../orm-table/table';
import { applyRelations } from '../relations/relations';
import {
  transaction,
  ensureTransaction,
  isInTransaction,
  afterCommit,
} from '../transaction';
import { Db, Query } from 'pqb';
import { ormSelect, OrmSelectMethods } from './features/orm-select/orm-select';
import {
  ormPrepare,
  OrmPrepareMethods,
} from './features/orm-prepare/orm-prepare';

export interface FromQuery extends Query {
  returnType: 'all';
}

interface OrchidORMQueryHelper<
  Q extends Query,
  Args extends unknown[],
  Result,
> {
  <T extends Query>(
    q: T & { table: Q['table'] },
    ...args: Args
  ): Result extends Query ? MergeQuery<T, Result> : Result;
  isQueryHelper: true;
  table: Q['table'];
  __args: Args;
  __result: Result;
}

interface OrchidORMTableHelper<T extends Query> {
  /**
   * Static table name from the table class.
   */
  table: T['table'];

  /**
   * Create a helper that binds to the DB-aware table query when used.
   */
  makeHelper<Args extends unknown[], Result>(
    fn: (q: T, ...args: Args) => Result,
  ): OrchidORMQueryHelper<T, Args, Result>;
}

/**
 * Table definitions accepted by ORM setup.
 */
export interface OrmTableThunks {
  /**
   * ORM table or view definition keyed by the db instance property name.
   */
  [K: string]:
    | TableClass
    | {
        data: {
          id: string;
          name: string | undefined;
          table: string | undefined;
          relations: unknown;
          columns: ColumnsShape;
          types: unknown;
          computed: unknown;
          scopes: RecordUnknown | undefined;
          softDelete?: true | string | undefined;
          readOnly?: boolean | undefined;
          materialized?: true | undefined;
          tableData: unknown;
        };
        prototype: { columns: { shape: ColumnsShape } };
        instance(): ORMTableInput;
      };
}

type OrmTableInstance<T> = T extends {
  data: {
    id: infer Id extends string;
    table: infer Table extends string | undefined;
    name: infer Name extends string | undefined;
    columns: infer Columns extends ColumnsShape;
    types: infer ColumnTypes;
    relations: infer Relations;
    computed: infer Computed;
    scopes: infer Scopes extends RecordUnknown | undefined;
    softDelete: infer SoftDelete extends true | string | undefined;
    readOnly: infer ReadOnly extends boolean | undefined;
    materialized: infer Materialized extends true | undefined;
    tableData: infer Data extends TableDataItem[];
  };
}
  ? OrmTable.Input<
      Id,
      Table,
      Name,
      Columns,
      ColumnTypes,
      OrmTable.Relations.Resolve<Relations>,
      Computed,
      Scopes,
      SoftDelete,
      ReadOnly,
      Materialized,
      Data[number]
    >
  : never;

export type TableInstance<T> = T extends {
  new (): infer R extends ORMTableInput;
}
  ? R
  : OrmTableInstance<T>;

export type OrchidORMTables<
  TT extends OrmTableThunks = OrmTableThunks,
  VT extends OrmTableThunks = OrmTableThunks,
> = {
  [K in keyof TT]: OrchidORMTableHelper<
    TableQueryBuilder<TT, VT, TableInstance<TT[K]>>
  >;
};

export type OrchidORMBundle<
  TT extends OrmTableThunks = OrmTableThunks,
  VT extends OrmTableThunks = OrmTableThunks,
> = OrchidORMTables<TT, VT> & {
  $views: OrchidORMTables<VT, TT>;
};

export type OrchidORMDbTables<
  TT extends OrmTableThunks = OrmTableThunks,
  VT extends OrmTableThunks = OrmTableThunks,
> = {
  [K in keyof TT]: TableQueryBuilder<TT, VT, TableInstance<TT[K]>>;
};

export type OrchidORM<
  TT extends OrmTableThunks = OrmTableThunks,
  VT extends OrmTableThunks = OrmTableThunks,
> = OrchidORMDbTables<TT, VT> & {
  $views: OrchidORMDbTables<VT, TT>;
} & OrchidORMMethods;

/**
 * Identity helper for table row-level security configuration.
 */
export const defineRls = <T extends Rls.TableConfig>(rls: T): T => rls;

/**
 * Identity helper for table-local grant configuration.
 */
export const setGrants = <const T extends readonly Grant.TableClassGrant[]>(
  grants: T,
): T => grants;

interface OrchidORMMethods extends OrmPrepareMethods, OrmSelectMethods {
  /**
   * @see import('pqb').QueryTransaction.prototype.transaction
   */
  $transaction: typeof transaction;
  /**
   * @see import('pqb').QueryTransaction.prototype.ensureTransaction
   */
  $ensureTransaction: typeof ensureTransaction;
  /**
   * @see import('pqb').QueryTransaction.prototype.isInTransaction
   */
  $isInTransaction: typeof isInTransaction;
  /**
   * @see import('pqb').QueryTransaction.prototype.afterCommit
   */
  $afterCommit: typeof afterCommit;
  $qb: Db;
  $adapterNotInTransaction: Adapter;

  /**
   * Adapter is a wrapper on top of `postgres-js`, `node-postgres`, or other db driver.
   *
   * When in transaction, returns a db adapter object for the transaction,
   * returns a default adapter object otherwise.
   *
   * Treat the adapter as implementation detail and avoid accessing it directly.
   */
  $getAdapter(): Adapter;

  /**
   * Use `$query` to perform raw SQL queries.
   *
   * ```ts
   * const value = 1;
   *
   * // it is safe to interpolate inside the backticks (``):
   * const result = await db.$query<{ one: number }>`SELECT ${value}  one`;
   * // data is inside `rows` array:
   * result.rows[0].one;
   * ```
   *
   * If the query is executing inside a transaction, it will use the transaction connection automatically.
   *
   * ```ts
   * await db.transaction(async () => {
   *   // both queries will execute in the same transaction
   *   await db.$query`SELECT 1`;
   *   await db.$query`SELECT 2`;
   * });
   * ```
   *
   * Alternatively, support a simple SQL string, with optional `values`:
   *
   * Note that the values is a simple array, and the SQL is referring to the values with `$1`, `$2` and so on.
   *
   * ```ts
   * const value = 1;
   *
   * // it is NOT safe to interpolate inside a simple string, use `values` to pass the values.
   * const result = await db.$query<{ one: number }>({
   *   raw: 'SELECT $1 AS one',
   *   values: [value],
   * });
   * // data is inside `rows` array:
   * result.rows[0].one;
   * ```
   *
   * @param args - SQL template literal, or an object { raw: string, values?: unknown[] }
   */
  $query: Db['query'];

  /**
   * The same as the {@link $query}, but returns an array of arrays instead of objects:
   *
   * ```ts
   * const value = 1;
   *
   * // it is safe to interpolate inside the backticks (``):
   * const result = await db.$queryArrays<[number]>`SELECT ${value} AS one`;
   * // `rows` is an array of arrays:
   * const row = result.rows[0];
   * row[0]; // our value
   * ```
   *
   * @param args - SQL template literal, or an object { raw: string, values?: unknown[] }
   */
  $queryArrays: Db['queryArrays'];

  /**
   * See {@link FromMethods.from}
   */
  $from<Arg extends MaybeArray<FromArg<Query>>>(
    arg: Arg,
  ): FromResult<FromQuery, Arg>;

  /**
   * `$withOptions` supports overriding `log`, `schema`, `role`, and `setConfig`.
   *
   * - `log`: boolean, enables or disables logging in the scope of the callback.
   * - `schema`: set a **default** schema, note that it does not override
   *   if you already have a schema set in the ORM config or for a specific table.
   * - `role`: string, switches the Postgres role for the duration of the callback.
   *   Used for row-level security policies.
   * - `setConfig`: object with string, number, or boolean values, sets Postgres custom
   *   settings for the duration of the callback. Use dotted names like `app.tenant_id`.
   *   Values are normalized to strings internally.
   *
   * SQL session options (`role` and `setConfig`) cannot be nested.
   * If an outer scope already has `role` or `setConfig`, attempting to set them again
   * in a nested `$withOptions` call will throw an error.
   * To override them for a part of the work, use `$transaction` instead of `$withOptions`
   * for the outer scope: a nested `$transaction` inherits `role` and `setConfig`
   * of the outer one, and can override them.
   * `$withOptions` applies its `role` and `setConfig` around each query,
   * so a `$transaction` inside it cannot override them.
   * Nested scopes that only change `log` or `schema` will inherit the outer SQL session context.
   *
   * Explicit transactions inside the callback inherit the same SQL session context:
   *
   * ```ts
   * await db.$withOptions(
   *   {
   *     role: 'app_user',
   *     setConfig: {
   *       'app.tenant_id': tenantId,
   *       'app.user_id': userId,
   *     },
   *   },
   *   async () => {
   *     const project = await db.project.find(projectId);
   *
   *     await db.$transaction(async () => {
   *       // This query runs in the transaction with the same role and config
   *       await db.project.find(projectId).update({ lastViewedAt: new Date() });
   *     });
   *   },
   * );
   * ```
   *
   * When the request's DB work should run in one transaction, prefer passing
   * `role` and `setConfig` directly to `$transaction`.
   *
   * Basic usage with `log` and `schema`:
   *
   * ```ts
   * await db.$withOptions({ log: true, schema: 'custom' }, async () => {
   *   // will log this query, and will use the custom schema for this table,
   *   // unless this table already has a configured schema.
   *   await db.table.find(123);
   * });
   * ```
   */
  $withOptions<Result>(
    options: StorageOptions,
    cb: () => Promise<Result>,
  ): Promise<Result>;

  $close(): Promise<void>;
}

export type OrchidOrmParam<Options> = true | null extends true
  ? 'Set strict: true to tsconfig'
  : Options;

interface OrchidORMBundleMetadata {
  // Original table classes for later DB binding.
  tables: OrmTableThunks;
  // Original view classes for later DB binding.
  views: OrmTableThunks;
  // Set db-aware instance so that the minimal preliminary query objects can access it.
  setDbAwareInstance(orm: OrchidORM): void;
}

const orchidORMBundleMetadataKey = Symbol('orchidORMBundleMetadataKey');

type CommonOrmOptions = QueryLogOptions & {
  autoPreparedStatements?: boolean;
  noPrimaryKey?: NoPrimaryKeyOption;
};

export interface OrchidORMSetupOptions<
  V extends OrmTableThunks = OrmTableThunks,
> extends DbSharedOptions {
  /**
   * First-class regular views exposed under db.$views.
   */
  views?: V;
}

const assignTablesToOrm = <T extends OrmTableThunks>(
  isTable: boolean,
  tables: T,
  result: { [K: string]: Query },
  adapter: Adapter,
  qb: Db,
  asyncStorage: AsyncStateStorage,
  commonOptions: CommonOrmOptions,
  schema: DbSharedOptions['schema'],
) => {
  const tableInstances: Record<string, ORMTableInput> = {};

  for (const key in tables) {
    if (key[0] === '$') {
      throw new Error(
        `${isTable ? 'Table' : 'View'} class name must not start with $`,
      );
    }

    const tableClass = tables[key];
    const tableImmutable = (
      tableClass as unknown as { instance(): ORMTableInput }
    ).instance();
    const table = Object.create(tableImmutable);
    table.q = { ...table.q };
    table.columns = {
      shape: { ...table.columns.shape },
      data: { ...table.columns.data },
    };
    tableInstances[key] = table;

    const options: DbTableOptions<unknown, string, Column.Shape.QueryInit> = {
      ...commonOptions,
      schema: table.schema || schema,
      language: table.language,
      scopes: table.scopes as DbTableOptionScopes<
        string,
        Column.Shape.QueryInit
      >,
      softDelete: table.softDelete,
      snakeCase: (table as { snakeCase?: boolean }).snakeCase,
      nameInDb: table.nameInDb,
      comment: table.comment,
      readOnly: isTable
        ? table.readOnly
          ? true
          : undefined
        : table.materialized || table.readOnly !== false
          ? true
          : undefined,
      materialized: !isTable && table.materialized ? true : undefined,
      generatorIgnore: table.generatorIgnore,
      noPrimaryKey: table.noPrimaryKey || !isTable ? 'ignore' : undefined,
      computed: table.computed as never,
      nowSQL: (
        tableClass as unknown as BaseTableClass<ColumnSchemaConfig, unknown>
      ).nowSQL,
    };

    const dbTable = new Db(
      adapter,
      qb,
      isTable ? table.table : table.name,
      table.columns.shape as never,
      table.types,
      asyncStorage,
      options,
      table.columns?.data ?? {},
      getViewData(isTable, table),
    );

    (dbTable as unknown as { definedAs: string }).definedAs = key;
    (dbTable as unknown as { db: unknown }).db = result;
    (dbTable as unknown as { filePath: string }).filePath = table.filePath;
    (dbTable as unknown as { name: string }).name = table.constructor.name;
    dbTable.internal.tableRls = table.rls;
    dbTable.internal.tableGrants = table.grants;

    result[key] = dbTable as never;
  }

  return tableInstances;
};

const getViewData = (
  isTable: boolean,
  table: ORMTableInput,
): QueryInternal['viewData'] | undefined => {
  if (isTable) return;

  return {
    query: table.query,
    sql: table.sql,
    recursive: table.recursive,
    checkOption: table.checkOption,
    securityBarrier: table.securityBarrier,
    securityInvoker: table.securityInvoker,
    withData: table.withData,
  };
};

/**
 * Separator of a schema and a name in a comparison key.
 * A Postgres identifier cannot contain the zero character, while joined with
 * a dot, `a.b` + `c` and `a` + `b.c` look the same.
 */
const nameKeySeparator = '\0';

/**
 * Comparison key of a table or a view: its name in the database with the
 * schema its queries use, or `undefined` when that schema is a function.
 * The schema is its own, or else the schema of the ORM.
 * A dynamic schema is known only when a query is built, and calling it while
 * creating an ORM fails outside of the context it relies on.
 */
const getStaticNameKey = (
  table: ORMTableInput,
  ormSchema: DbSharedOptions['schema'],
): string | undefined => {
  const schema = table.schema || ormSchema;
  if (typeof schema === 'function') return;

  return schema ? schema + nameKeySeparator + table.nameInDb : table.nameInDb;
};

/**
 * Throws when a table and a view have the same schema and name in the database.
 * A table or a view with a dynamic schema is not checked.
 */
const throwIfTableAndViewShareNameInDb = (
  tables: Record<string, ORMTableInput>,
  views: Record<string, ORMTableInput>,
  ormSchema: DbSharedOptions['schema'],
) => {
  const viewNameKeys = new Set<string>();
  for (const key in views) {
    const nameKey = getStaticNameKey(views[key], ormSchema);
    if (nameKey) viewNameKeys.add(nameKey);
  }

  if (!viewNameKeys.size) return;

  for (const key in tables) {
    const nameKey = getStaticNameKey(tables[key], ormSchema);
    if (nameKey && viewNameKeys.has(nameKey)) {
      throw new Error(
        `Cannot configure both a table and a view for database relation ${nameKey.replace(nameKeySeparator, '.')}`,
      );
    }
  }
};

export const bundleOrchidORM = <
  T extends OrmTableThunks = EmptyObject,
  V extends OrmTableThunks = EmptyObject,
>({
  tables = {} as T,
  views = {} as V,
}: {
  tables?: T;
  views?: V;
}): OrchidORMBundle<T, V> => {
  const result = {} as OrchidORMBundle<T, V>;
  const bundledViews = {} as OrchidORMTables<V, T>;
  const hasViews = Object.keys(views).length > 0;

  Object.defineProperty(result, '$views', {
    enumerable: hasViews,
    value: bundledViews,
  });

  let dbAwareInstance: OrchidORM;

  for (const key in tables) {
    const tableClass = tables[key];
    const table = (
      tableClass as unknown as { instance(): ORMTableInput }
    ).instance().table;

    result[key] = {
      table,
      makeHelper(arg: unknown) {
        // oxlint-disable-next-line typescript/no-explicit-any
        let fn: (...args: any[]) => unknown;
        return (...args: unknown[]) => {
          if (!fn) {
            fn = dbAwareInstance[key].makeHelper(arg as never);
          }
          return fn(...args);
        };
      },
    } as never;
  }

  for (const key in views) {
    const viewClass = views[key];
    const table = (
      viewClass as unknown as { instance(): ORMTableInput }
    ).instance().name;

    bundledViews[key] = {
      table,
      makeHelper(arg: unknown) {
        // oxlint-disable-next-line typescript/no-explicit-any
        let fn: (...args: any[]) => unknown;
        return (...args: unknown[]) => {
          if (!fn) {
            fn = dbAwareInstance.$views[key].makeHelper(arg as never);
          }
          return fn(...args);
        };
      },
    } as never;
  }

  const meta: OrchidORMBundleMetadata = {
    tables,
    views,
    setDbAwareInstance(orm) {
      dbAwareInstance = orm;
    },
  };

  Object.defineProperty(result, orchidORMBundleMetadataKey, {
    enumerable: false,
    value: meta,
  });

  return result;
};

export const bundleOrchidORMTables = <T extends OrmTableThunks>(
  tables: T,
): OrchidORMBundle<T, EmptyObject> => bundleOrchidORM({ tables });

const getOrchidORMBundleMetadata = <
  T extends OrmTableThunks,
  V extends OrmTableThunks,
>(
  orm: OrchidORMBundle<T, V>,
): OrchidORMBundleMetadata => {
  const meta = (
    orm as {
      [orchidORMBundleMetadataKey]?: OrchidORMBundleMetadata;
    }
  )[orchidORMBundleMetadataKey];

  if (!meta) {
    throw new Error(
      'Failed to bind Orchid ORM tables: pass a bundle created by bundleOrchidORM.',
    );
  }

  return meta;
};

export const makeOrchidOrmDbWithAdapter = <
  T extends OrmTableThunks,
  V extends OrmTableThunks,
>(
  orm: OrchidORMBundle<T, V>,
  options: OrchidOrmParam<
    ({ db: Query } | { adapter: Adapter }) & DbSharedOptions
  >,
): OrchidORM<T, V> => {
  const meta = getOrchidORMBundleMetadata(orm);
  return privateOrchidORMWithAdapter<T, V>(
    options,
    meta.tables as T,
    meta.views as V,
    meta.setDbAwareInstance,
  );
};

const privateOrchidORMWithAdapter = <
  T extends OrmTableThunks,
  V extends OrmTableThunks,
>(
  {
    log,
    logger,
    autoPreparedStatements,
    noPrimaryKey = 'error',
    schema,
    views,
    ...options
  }: OrchidOrmParam<
    ({ db: Query } | { adapter: Adapter }) & OrchidORMSetupOptions<V>
  >,
  tables: T,
  bundledViews?: V,
  setDbAwareInstance?: OrchidORMBundleMetadata['setDbAwareInstance'],
): OrchidORM<T, V> => {
  if (bundledViews) {
    views = bundledViews;
  }

  const commonOptions: CommonOrmOptions = {
    log,
    logger,
    autoPreparedStatements,
    noPrimaryKey,
  };

  let adapter: Adapter;
  let asyncStorage;
  let qb: Db;
  if ('db' in options) {
    const { q } = options.db;
    adapter = q.adapter;
    asyncStorage = options.db.internal.asyncStorage;
    qb = options.db.qb as Db;

    commonOptions.log ??= q.log;
    commonOptions.logger ??= q.logger;
    commonOptions.autoPreparedStatements ??= q.autoPreparedStatements;
  } else {
    adapter = options.adapter;

    asyncStorage = new AsyncStateStorage();

    qb = _initQueryBuilder(
      adapter,
      makeColumnTypes(defaultSchemaConfig(adapter.driverAdapter.schemaConfig)),
      asyncStorage,
      commonOptions,
      options,
    );
  }

  qb.internal.rls = options.rls;

  const result = {
    $transaction: transaction,
    $ensureTransaction: ensureTransaction,
    $isInTransaction: isInTransaction,
    $afterCommit: afterCommit,
    $adapterNotInTransaction: adapter,
    $getAdapter,
    $qb: qb,
    get $query() {
      return qb.query;
    },
    $queryArrays: ((...args) =>
      qb.queryArrays(...args)) as typeof qb.queryArrays,
    $with: qb.with.bind(qb),
    $withRecursive: qb.withRecursive.bind(qb),
    $withSql: qb.withSql.bind(qb),
    $from: qb.from.bind(qb),
    $select: ormSelect(qb),
    $prepare: ormPrepare(),
    $close: adapter.close.bind(adapter),
    $withOptions: qb.withOptions.bind(qb),
  } as unknown as OrchidORM<T, V>;

  result.$views = {} as never;

  const tableInstances = assignTablesToOrm(
    true,
    tables,
    result as OrchidORMDbTables<T>,
    adapter,
    qb,
    asyncStorage,
    commonOptions,
    schema,
  );

  let viewInstances;
  if (views) {
    viewInstances = assignTablesToOrm(
      false,
      views,
      result.$views,
      adapter,
      qb,
      asyncStorage,
      commonOptions,
      schema,
    );

    throwIfTableAndViewShareNameInDb(tableInstances, viewInstances, schema);
  }

  applyRelations(
    qb,
    { ...tableInstances, ...viewInstances },
    { ...result, ...result.$views },
    schema,
  );

  setDbAwareInstance?.(result as never);

  const initHooks = new Map<Query, QueryData>();
  const initItems = [
    [tableInstances, result, true],
    [viewInstances, result.$views, false],
  ] as const;

  for (const [items, queries, isTable] of initItems) {
    if (!items) continue;

    for (const key in items) {
      const table = items[key] as unknown as {
        init?(orm: unknown): void;
        q: QueryData;
      } & ORMTableInput;

      if (table.init) {
        table.init(result);
        // assign before and after hooks from table.query to the table base query
        Object.assign(queries[key].baseQuery.q, table.q);
        initHooks.set(queries[key], table.q);
        if (!isTable) {
          queries[key].internal.viewData = getViewData(false, table);
        }
      }
    }
  }

  if (initHooks.size) {
    for (const [items, queries] of initItems) {
      for (const key in items) {
        addInitHooksToRelations(queries[key], initHooks);
      }
    }
  }

  return result as unknown as OrchidORM<T, V>;
};

/**
 * Adds the hooks that related tables registered in `init` to the relation
 * queries of a table: `applyRelations` creates these queries before `init`.
 */
const addInitHooksToRelations = (
  dbTable: Query,
  initHooks: Map<Query, QueryData>,
) => {
  const relations = dbTable.relations as unknown as Record<
    string,
    { table: Query; query: Query }
  >;
  for (const name in relations) {
    const { table, query } = relations[name];
    const hooks = initHooks.get(table) as RecordUnknown | undefined;
    if (!hooks) continue;

    const q = query.q as unknown as RecordUnknown;
    for (const key in hooks) {
      if (key.startsWith('after')) query.q.hasInitAfterHooks = true;

      const added = hooks[key] as Iterable<unknown>;
      const existing = q[key] as Iterable<unknown> | undefined;
      // the query already has hooks of columns, such as `setOnCreate`
      q[key] = !existing
        ? added
        : added instanceof Set
          ? new Set([...existing, ...added])
          : [...existing, ...added];
    }
  }
};

export const orchidORMWithAdapter = <
  T extends OrmTableThunks,
  V extends OrmTableThunks = EmptyObject,
>(
  options: OrchidOrmParam<
    ({ db: Query } | { adapter: Adapter }) & OrchidORMSetupOptions<V>
  >,
  tables: T,
): OrchidORM<T, V> => privateOrchidORMWithAdapter(options, tables);

function $getAdapter(this: OrchidORM) {
  return this.$qb.$getAdapter();
}
