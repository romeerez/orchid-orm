import {
  HasCteHooks,
  HasTableHook,
} from '../basic-features/select/hook-select';
import { QueryResult } from '../../adapters/adapter';
import { PickQueryColumTypes } from '../pick-query-types';
import { DynamicSQLArg, StaticSQLArgs } from '../expressions/expression';
import {
  DynamicRawSQL,
  raw,
  RawSql,
  type RawSqlBase,
} from '../expressions/raw-sql';
import { Column } from '../../columns';
import { ToSQLCtx, ToSQLQuery } from './to-sql';
import { QueryType } from '../query-data';
import { wrapMainQueryInCte } from './wrap-main-query-in-cte';
import { OrchidOrmInternalError } from '../errors';
import { QuerySchema } from '../basic-features/schema/schema';
import { HookSet } from '../extra-features/hooks/hook-sets';
import { getQuerySchema } from '../basic-features/storage/storage';
import { MutativeQueriesSelectRelationsSqlProp } from '../internal-features/mutative-queries-select-relation/mutative-queries-select-relations.sql';
import { quoteIdentifier, type RecordUnknown } from '../../utils';
import { escapeString } from '../../quote';
import { type Query } from '../query';

export interface SqlCommonOptions
  extends HasTableHook, HasCteHooks, MutativeQueriesSelectRelationsSqlProp {}

export interface SingleSqlItem {
  // SQL string
  text: string;
  // bind values passed along with SQL string
  values?: unknown[];
  // execute with a driver prepared statement
  prepare?: true;
  runAfterQuery?: RunAfterQuery;
}

// is executed immediately after querying SQL.
// `then` early returns its result if `runAfterQuery` returns a result.
export interface RunAfterQuery {
  (
    queryResult: QueryResult,
    hookSets?: HookSet[],
  ): void | Promise<{ result: unknown }>;
}

export interface SingleSql extends SingleSqlItem, SqlCommonOptions {}

export interface BatchSql extends SqlCommonOptions {
  // batch of sql queries, is used when there is too many binding params for insert
  batch: SingleSql[];
}

// Output type of the `toSQL` method of query objects.
// This will be passed to database adapter to perform query.
export type Sql = SingleSql | BatchSql;

export const makeSql = (
  ctx: ToSQLCtx,
  type: QueryType,
  isSubSql: boolean | undefined,
  runAfterQuery?: RunAfterQuery,
): SingleSql => {
  // the parts of `union` have no column for the data of hooks, so it's added to the result of the `union`
  const wrapUnion =
    !isSubSql && !type && ctx.q.union && ctx.topCtx.cteHooks?.hasSelect;
  // the parts can select `*` from tables that have columns not defined in the code
  if (wrapUnion) ctx.selectedAll = true;

  if (
    wrapUnion ||
    (!isSubSql &&
      // require type to exclude SELECT because it does not require wrapping in CTE for UNION
      type &&
      // exclude insert because insert handles this logic on its own, since it has to deal with batches
      type !== 'insert' &&
      // exclude upsert because it upsert is SELECT from a union, select doesn't require wrapping
      type !== 'upsert' &&
      ctx.topCtx.cteHooks) ||
    ctx.q.appendQueries
  ) {
    wrapMainQueryInCte(ctx, ctx.q, isSubSql);
  }

  return {
    text: ctx.sql.join(' '),
    values: ctx.values,
    runAfterQuery,
  };
};

export const requireTableOrStringFrom = (query: ToSQLQuery): string => {
  const table =
    query.table ||
    (typeof query.q.from === 'string' ? query.q.from : undefined);

  if (!table) {
    throw new OrchidOrmInternalError(
      query,
      "The query object does not have a table and doesn't define a `from` string",
    );
  }

  return table;
};

export const getQueryRelationAlias = (query: ToSQLQuery): string | undefined =>
  query.table && query.q.nameInDb && query.table !== query.q.nameInDb
    ? `"${query.table}"`
    : undefined;

export const getQueryRelationAliasForAs = (
  query: ToSQLQuery,
  as: string | undefined,
): string | undefined => {
  if (!as) return getQueryRelationAlias(query);

  const nameInDb = query.q.nameInDb || requireTableOrStringFrom(query);
  return nameInDb && as !== nameInDb ? `"${as}"` : undefined;
};

export const quoteTableWithSchema = (query: ToSQLQuery): string =>
  quoteFromWithSchema(
    getQuerySchema(query),
    query.q.nameInDb || requireTableOrStringFrom(query),
  );

export const quoteTableWithSchemaAndAlias = (query: ToSQLQuery): string => {
  const table = quoteTableWithSchema(query);
  const alias = getQueryRelationAlias(query);
  return alias ? `${table} ${alias}` : table;
};

export const quoteFromWithSchema = (
  schema: QuerySchema | null | undefined,
  table: string,
): string => {
  const s = typeof schema === 'function' ? schema() : schema;
  return s ? `"${s}"."${table}"` : `"${table}"`;
};

// PostgreSQL functions accept up to 100 arguments
const maxJsonPairs = 50;

/**
 * SQL of a JSON object with the given `'key', value` pairs.
 */
export const buildJsonObjectSql = (pairs: string[]): string => {
  if (pairs.length <= maxJsonPairs) {
    return `json_build_object(${pairs.join(', ')})`;
  }

  const objects: string[] = [];
  for (let i = 0; i < pairs.length; i += maxJsonPairs) {
    objects.push(
      `SELECT * FROM json_each(${buildJsonObjectSql(
        pairs.slice(i, i + maxJsonPairs),
      )})`,
    );
  }
  return `(SELECT json_object_agg(key, value) FROM (${objects.join(
    ' UNION ALL ',
  )}) t)`;
};

/** Returns SQL of a JSON record of the `table`. */
export const makeRowToJson = (
  ctx: ToSQLCtx,
  table: string,
  shape: Column.Shape.Data,
  isTableShape: boolean,
  // the values are already selected, with `selectSql` applied
  isSelected?: boolean,
  // names of columns to remove from the record
  deps?: string[],
): string => {
  let isSimple = true;
  const list: string[] = [];
  let hidden: string[] | undefined;

  for (const key in shape) {
    const column = shape[key];
    // A computed column of a different table can have a dependency
    // missing from the callback's shape.
    if (!column && deps) continue;
    if (!isSelected && column.data.explicitSelect) {
      // Table rows contain columns excluded from the default selection.
      if (isTableShape) isSimple = false;
      continue;
    }

    const selectSql =
      !isSelected && !column.data.computed ? column.data.selectSql : undefined;
    const outputColumn = getSelectedColumnData(column);
    if (
      (isTableShape && column.data.name) ||
      outputColumn.data.jsonCast ||
      selectSql
    ) {
      isSimple = false;
    }

    const name = (isTableShape && column.data.name) || key;
    const value = selectSql
      ? selectSql.toSQL(ctx, `"${table}"`)
      : `"${table}".${quoteIdentifier(name)}`;

    // Another column can have the key of a dependency, and `selectSql` can
    // read anything. Remove only a value that is the dependency itself.
    if (!selectSql && name === key && deps?.includes(key)) {
      (hidden ??= []).push(key);
    }

    list.push(
      `${escapeString(key)}, ${value}${
        outputColumn.data.jsonCast ? `::${outputColumn.data.jsonCast}` : ''
      }`,
    );
  }

  // Keep the entire original expression. Even omitting a pair here can
  // hide a missing column error and return a renamed dependency instead.
  if (isSimple) {
    const row = `row_to_json("${table}".*)`;
    return deps?.length ? omitRecordDeps(row, deps, 'row_to_json', true) : row;
  }

  const object = buildJsonObjectSql(list);
  const record = hidden
    ? omitRecordDeps(
        object,
        hidden,
        list.length > maxJsonPairs ? 'json_object_agg' : 'json_build_object',
      )
    : object;
  return `CASE WHEN to_jsonb("${table}") IS NULL THEN NULL ELSE ${record} END`;
};

/**
 * Returns SQL that removes the keys `deps` from the JSON object `row`.
 *
 * @param name - name of the result. PostgreSQL names a value without an alias by its function, so it's the function that builds the original record.
 * @param checkKeys - return the original `row` if any of the keys isn't in it exactly once
 */
const omitRecordDeps = (
  row: string,
  deps: string[],
  name: string,
  checkKeys?: boolean,
) => {
  // json_each rejects NUL and unpaired surrogates in valid json. Encode
  // their backslashes (and the escape itself) until the object is rebuilt.
  // Leave the other control escapes alone: they can occur in key names.
  const input = String.raw`regexp_replace(${row}::text, E'\\\\u(?=0000|005C|[dD])', E'\\\\u005Cu', 'g')`;
  const keys = deps.map((key) =>
    escapeString(key.replace(/\\u(?=0000|005C|[dD])/g, '\\u005Cu')),
  );

  const visible = `json_object_agg(key, value ORDER BY ordinality) FILTER (WHERE key COLLATE "C" NOT IN (${keys.join(', ')}))`;
  const aggregate = String.raw`SELECT replace(COALESCE(${visible}, '{}')::text, E'\\u005Cu', E'\\u')::json AS ${name} FROM json_each(${input}::json) WITH ORDINALITY`;

  // json_build_object uses distinct, literal keys and has its own null check.
  if (!checkKeys) return `(${aggregate})`;

  // On a whole row a star or a truncated alias can duplicate a key.
  // Fall back to the original row, including NULL on an unmatched LEFT JOIN.
  // It must be outside of the aggregate: the table can be named json_each.
  const unique = keys
    .map((key) => `count(*) FILTER (WHERE key COLLATE "C" = ${key}) = 1`)
    .join(' AND ');
  return `(SELECT COALESCE((${aggregate} HAVING ${unique}), ${row}) AS ${name})`;
};

export const getSelectedColumnData = (
  column: Column.Pick.Data,
): Column.Pick.Data => {
  return (
    (column.data.selectSql?.result.value as Column.Pick.Data | undefined) ||
    column
  );
};

export const getSqlText = (sql: Sql) => {
  if ('text' in sql) return sql.text;
  throw new Error(`Batch SQL is not supported in this query`);
};

export const queryToSql = (query: Query): SingleSql => {
  const sql = query.toSQL();
  if ('batch' in sql) {
    throw new OrchidOrmInternalError(
      query,
      'Batch SQL is not supported in query definitions',
    );
  }

  return sql;
};

export const rawSqlToSql = (sql: string | RawSqlBase): SingleSql => {
  if (typeof sql === 'string') return { text: sql };

  const values: unknown[] = [];
  return {
    text: sql.toSQL({ values }),
    values,
  };
};

export const sqlToRawSql = (sql: SingleSql): RawSqlBase => {
  const { values } = sql;
  if (!values?.length) return raw({ raw: sql.text });

  const rawValues: RecordUnknown = {};
  for (let i = 0; i < values.length; i++) {
    rawValues[`queryValue${i + 1}`] = values[i];
  }

  return raw({
    raw: replaceSqlPlaceholders(sql.text, values.length),
  }).values(rawValues);
};

const replaceSqlPlaceholders = (sql: string, valuesCount: number): string => {
  const parts = sql.split("'");
  for (let i = 0; i < parts.length; i += 2) {
    parts[i] = parts[i].replace(/\$(\d+)/g, (match, index) => {
      const number = Number(index);
      return number > 0 && number <= valuesCount
        ? `$queryValue${number}`
        : match;
    });
  }

  return parts.join("'");
};

export class QuerySql<ColumnTypes> {
  /**
   * @deprecated: use `sql` exported from the table factory file.
   *
   * When there is a need to use a piece of raw SQL, use the `sql` exported from the table factory file, it is also attached to query objects for convenience.
   *
   * When selecting a custom SQL, specify a resulting type with `<generic>` syntax:
   *
   * ```ts
   * import { sql } from './table-factory';
   *
   * const result: { num: number }[] = await db.table.select({
   *   num: sql<number>`random() * 100`,
   * });
   * ```
   *
   * In a situation when you want the result to be parsed, such as when returning a timestamp that you want to be parsed into a `Date` object, provide a column type in such a way:
   *
   * This example assumes that the `timestamp` column was overridden with `asDate` as shown in [Override column types](/guide/columns-overview#override-column-types).
   *
   * ```ts
   * import { sql } from './table-factory';
   *
   * const result: { timestamp: Date }[] = await db.table.select({
   *   timestamp: sql`now()`.type((t) => t.timestamp()),
   * });
   * ```
   *
   * In some cases such as when using [from](/guide/orm-and-query-builder.html#from), setting column type via callback allows for special `where` operations:
   *
   * ```ts
   * const subQuery = db.someTable.select({
   *   sum: () => sql`$a + $b`.type((t) => t.decimal()).values({ a: 1, b: 2 }),
   * });
   *
   * // `gt`, `gte`, `min`, `lt`, `lte`, `max` in `where`
   * // are allowed only for numeric columns:
   * const result = await db.$from(subQuery).where({ sum: { gte: 5 } });
   * ```
   *
   * Many query methods have a version suffixed with `Sql`, you can pass an SQL template literal directly to these methods.
   * These methods are: `whereSql`, `whereNotSql`, `orderSql`, `havingSql`, `fromSql`, `findBySql`.
   *
   * ```ts
   * await db.table.whereSql`"someValue" = random() * 100`;
   * ```
   *
   * Interpolating values in template literals is completely safe:
   *
   * ```ts
   * // get value from user-provided params
   * const { value } = req.params;
   *
   * // SQL injection is prevented by a library, this is safe:
   * await db.table.whereSql`column = ${value}`;
   * ```
   *
   * In the example above, TS cannot check if the table has `column` column, or if there are joined tables that have such column which will lead to error.
   * Instead, use the [column](/guide/sql-expressions#column) or [ref](/guide/sql-expressions#ref) to reference a column:
   *
   * ```ts
   * // ids will be prefixed with proper table names, no ambiguity:
   * db.table.join(db.otherTable, 'id', 'other.otherId').where`
   *   ${db.table.column('id')} = 1 AND
   *   ${db.otherTable.ref('id')} = 2
   * `;
   * ```
   *
   * SQL can be passed with a simple string, it's important to note that this is not safe to interpolate values in it.
   *
   * ```ts
   * import { sql } from './baseTable';
   *
   * // no interpolation is okay
   * await db.table.where(sql({ raw: 'column = random() * 100' }));
   *
   * // get value from user-provided params
   * const { value } = req.params;
   *
   * // this is NOT safe, SQL injection is possible:
   * await db.table.where(sql({ raw: `column = random() * ${value}` }));
   * ```
   *
   * To inject values into `sql({ raw: '...' })` SQL strings, denote it with `$` in the string and provide `values` object.
   *
   * Use `$$` to provide column or/and table name (`column` or `ref` are preferable). Column names will be quoted so don't quote them manually.
   *
   * ```ts
   * import { sql } from './baseTable';
   *
   * // get value from user-provided params
   * const { value } = req.params;
   *
   * // this is SAFE, SQL injection are prevented:
   * await db.table.where(
   *   sql<boolean>({
   *     raw: '$$column = random() * $value',
   *     values: {
   *       column: 'someTable.someColumn', // or simply 'column'
   *       one: value,
   *       two: 123,
   *     },
   *   }),
   * );
   * ```
   *
   * Summarizing:
   *
   * ```ts
   * import { sql } from './baseTable';
   *
   * // simplest form:
   * sql`key = ${value}`;
   *
   * // with resulting type:
   * sql<boolean>`key = ${value}`;
   *
   * // with column type for select:
   * sql`key = ${value}`.type((t) => t.boolean());
   *
   * // with column name via `column` method:
   * sql`${db.table.column('column')} = ${value}`;
   *
   * // raw SQL string, not allowed to interpolate values:
   * sql({ raw: 'random()' });
   *
   * // with resulting type and `raw` string:
   * sql<number>({ raw: 'random()' });
   *
   * // with column name and a value in a `raw` string:
   * sql({
   *   raw: `$$column = $value`,
   *   values: { column: 'columnName', value: 123 },
   * });
   *
   * // combine template literal, column type, and values:
   * sql`($one + $two) / $one`.type((t) => t.numeric()).values({ one: 1, two: 2 });
   * ```
   *
   * @param args - template literal or an object { raw: string }
   * @return object that has `type` and `values` methods
   */
  sql<T = unknown>(
    this: PickQueryColumTypes,
    ...args: StaticSQLArgs
  ): RawSql<Column.Pick.QueryColumnOfType<T>, ColumnTypes>;
  sql<T = unknown>(
    this: PickQueryColumTypes,
    ...args: [DynamicSQLArg<Column.Pick.QueryColumnOfType<T>>]
  ): DynamicRawSQL<Column.Pick.QueryColumnOfType<T>, ColumnTypes>;
  sql(this: PickQueryColumTypes, ...args: unknown[]) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sql = (raw as any)(...args);
    sql.columnTypes = this.columnTypes;
    return sql;
  }
}
