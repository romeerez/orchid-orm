import {
  DynamicSQLArg,
  Expression,
  ExpressionData,
  ExpressionTypeMethod,
  isExpression,
  isTemplateLiteralArgs,
  RawSQLValues,
  SQLArgs,
  StaticSQLArgs,
  TemplateLiteralArgs,
  templateLiteralSQLToCode,
} from './expression';
import { SqlJoinExpression } from './sql-join-expression';
import { SqlRefExpression } from './sql-ref-expression';
import { ValExpression } from './val-expression';
import { Column } from '../../columns/column';
import { ColumnSchemaConfig } from '../../columns/column-schema';
import { DefaultColumnTypes } from '../../columns/column-types';
import { ToSQLCtx, ToSqlValues } from '../sql/to-sql';
import {
  backtickQuote,
  emptyObject,
  RecordUnknown,
  singleQuote,
} from '../../utils';
import { PrepareSubQueryForSql } from '../internal-features/sub-query/sub-query-for-sql';
import { SQLQueryArgs } from '../db-sql-query';
import { checkRawSqlScope } from '../basic-features/cte/cte-names';

let prepareSubQueryForSql: PrepareSubQueryForSql;
export const setRawSqlPrepareSubQueryForSql = (fn: PrepareSubQueryForSql) => {
  prepareSubQueryForSql = fn;
};

// reuse array to track which variables were used in the SQL, to throw when there are some unused.
const used: string[] = [];
const literalValues: number[] = [];

export const templateLiteralToSQL = (
  template: TemplateLiteralArgs,
  ctx: ToSqlValues,
  quotedAs?: string,
): string => {
  let sql = '';
  const { values } = ctx;
  const parts = template[0];
  literalValues.length = 0;

  let i = 0;
  for (let last = parts.length - 1; i < last; i++) {
    sql += parts[i];

    const value = template[i + 1];
    if (isExpression(value)) {
      sql += value.toSQL(ctx, quotedAs);
    } else {
      values.push(value);
      literalValues.push(sql.length);
      sql += `$${values.length}`;
    }
  }

  return sql + parts[i];
};

export interface RawSqlBase<
  T extends Column.Pick.QueryColumn = Column.Pick.QueryColumn,
> extends Expression<T> {
  _sql: string | TemplateLiteralArgs;
  _values?: RawSQLValues;
}

// RawSql extends both Expression and ExpressionTypeMethod, so it needs a separate interface.
export interface RawSql<
  T extends Column.Pick.QueryColumn,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  ColumnTypes,
>
  extends Expression<T>, RawSqlBase<T>, ExpressionTypeMethod {}

export class RawSql<
  T extends Column.Pick.QueryColumn = Column.Pick.QueryColumn,
  ColumnTypes = DefaultColumnTypes<ColumnSchemaConfig>,
> extends Expression<T> {
  // Column type instance, it is assigned directly to the prototype of RawSql class.
  declare result: { value: T };
  // Column types are stored to be passed to the `type` callback.
  declare columnTypes: ColumnTypes;
  q: ExpressionData;
  _sql: string | TemplateLiteralArgs;
  _values?: RawSQLValues;

  constructor(
    sql: string | TemplateLiteralArgs,
    values?: RawSQLValues,
    type?: T,
  ) {
    super();
    this.q = { expr: this };
    this._sql = sql;
    this._values = values;
    this.result = { value: type as T };
    if (type) {
      Object.assign(this, type.operators);
    }
  }

  // Attach query variables to the raw SQL.
  values<Self extends RawSqlBase>(this: Self, values: RawSQLValues): Self {
    this._values = values;
    return this;
  }

  // Produce SQL string, push query variables into given `values` array.
  makeSQL(ctx: ToSqlValues, quotedAs?: string): string {
    let sql;
    const isTemplate = typeof this._sql !== 'string';

    if (isTemplate) {
      sql = templateLiteralToSQL(
        this._sql as TemplateLiteralArgs,
        ctx,
        quotedAs,
      );
    } else {
      sql = this._sql as string;
    }

    const data = this._values;
    if (!data) {
      return sql;
    }

    const { values } = ctx;
    const arr = sql.split("'");
    const len = arr.length;
    used.length = 0;
    for (let i = 0; i < len; i += 2) {
      arr[i] = arr[i].replace(/\$\$?(\w+)/g, (match, key, i) => {
        if (isTemplate && literalValues.includes(i)) return match;

        const value = data[key];
        if (value === undefined) {
          throw new Error(`Query variable \`${key}\` is not provided`);
        }

        used.push(key);

        if (match.length - key.length === 2) {
          if (typeof value !== 'string') {
            throw new Error(
              `Expected string value for $$${key} SQL keyword, got ${typeof value}`,
            );
          }

          return `"${value.replace('"', '""').replace('.', '"."')}"`;
        }

        values.push(value);
        return `$${values.length}`;
      });
    }

    if (used.length > 0 && used.length < Object.keys(data).length) {
      for (const key in data) {
        if (!used.includes(key)) {
          throw new Error(`Query variable \`${key}\` is unused`);
        }
      }
    }

    return arr.join("'");
  }
}

// SQL written by a user, unlike `RawSql` that the library builds itself.
class UserRawSql extends RawSql {
  makeSQL(ctx: ToSqlValues, quotedAs?: string): string {
    checkRawSqlScope(ctx);
    return super.makeSQL(ctx, quotedAs);
  }
}

// Check if something is a raw SQL.
export const isRawSQL = (arg: unknown): arg is RawSqlBase =>
  arg instanceof RawSql;

RawSql.prototype.type = ExpressionTypeMethod.prototype.type;

interface RawSqlToCodeCtx {
  t: string;
  sql?: string;
  isSqlUsed?: boolean;
}

// Convert raw SQL to code for a code generator.
export const rawSqlToCode = (
  rawSql: RawSqlBase,
  ctx: string | RawSqlToCodeCtx,
): string => {
  const { _sql: sql, _values: values } = rawSql;
  let code: string;

  if (typeof ctx === 'string') {
    code = `${ctx}.sql`;
  } else {
    ctx.isSqlUsed = true;
    code = ctx.sql ?? `${ctx.t}.sql`;
  }

  code +=
    typeof sql === 'string'
      ? values
        ? `({ raw: ${singleQuote(sql)} })`
        : backtickQuote(sql)
      : templateLiteralSQLToCode(sql);

  if (values) {
    code += `.values(${JSON.stringify(values)})`;
  }

  return code;
};

// `DynamicRawSQL` extends both `Expression` and `ExpressionTypeMethod`, so it needs a separate interface.
export interface DynamicRawSQL<T extends Column.Pick.QueryColumn>
  extends Expression<T>, ExpressionTypeMethod {}

// Calls the given function to get inner SQL each time when converting to SQL.
export class DynamicRawSQL<
  T extends Column.Pick.QueryColumn,
  ColumnTypes = DefaultColumnTypes<ColumnSchemaConfig>,
> extends Expression<T> {
  declare columnTypes: ColumnTypes;
  result: { value: T } = emptyObject as { value: T };
  q: ExpressionData;
  dynamicBefore = true;

  constructor(public fn: DynamicSQLArg<T>) {
    super();
    this.q = { expr: this };
  }

  // Calls the given function to get SQL from it.
  makeSQL(ctx: ToSQLCtx, quotedAs?: string): string {
    const expr = this.fn(raw as never);
    this.q.beforeSet = this.q.before = undefined;
    const prepared = prepareSubQueryForSql(
      this,
      expr as never,
    ) as unknown as Expression;
    return prepared.toSQL(ctx, quotedAs);
  }
}

DynamicRawSQL.prototype.type = ExpressionTypeMethod.prototype.type;

/**
 * @deprecated use `sql` instead
 */
export function raw<T = never>(
  ...args: StaticSQLArgs
): RawSql<Column.Pick.QueryColumnOfType<T>>;
/**
 * @deprecated use `sql` instead
 */
export function raw<T = never>(
  ...args: [DynamicSQLArg<Column.Pick.QueryColumnOfType<T>>]
): DynamicRawSQL<Column.Pick.QueryColumnOfType<T>>;
export function raw(...args: SQLArgs) {
  return isTemplateLiteralArgs(args)
    ? new UserRawSql(args)
    : typeof args[0] === 'function'
      ? new DynamicRawSQL(args[0])
      : new UserRawSql(args[0].raw, args[0].values);
}

// Raw SQL count(*) to apply directly to `QueryData.select`.
export const countSelect = [new RawSql('count(*)')];

export function sqlQueryArgsToExpression(args: SQLQueryArgs): RawSqlBase {
  return Array.isArray(args[0])
    ? new UserRawSql(args as TemplateLiteralArgs)
    : (args[0] as never);
}

export interface SqlFnMethods {
  /**
   * `sql.join` builds a SQL list from values and expressions.
   * Plain values are bound as query parameters, while SQL expressions render as SQL.
   *
   * Use it for SQL constructs such as `ARRAY[...]`, `IN (...)`, function arguments,
   * or tuple lists. The default separator is `, `. Provide a SQL expression as the
   * custom separator when a different separator is needed.
   *
   * ```ts
   * await db.user.whereSql`"id" IN (${sql.join([1, 2, 3])})`;
   * ```
   *
   * ```ts
   * await db.user.whereSql`
   *   (${sql.join([sql.ref('name'), sql.ref('age')])}) IN (${sql.join(
   *     users.map((user) => sql`(${user.name}, ${user.age})`),
   *   )})
   * `;
   * ```
   *
   * ```ts
   * await db.user.select({
   *   displayName: (q) =>
   *     sql<string>`concat(${sql.join(
   *       [q.column('firstName'), q.column('lastName')],
   *       sql` || ' ' || `,
   *     )})`,
   * });
   * ```
   */
  join<T = unknown>(
    items: readonly unknown[],
    separator?: RawSqlBase,
  ): SqlJoinExpression<Column.Pick.QueryColumnOfType<T>>;

  /**
   * `sql.ref` quotes a SQL identifier such as a table name, column name, or schema name.
   * Use it when you need to dynamically reference an identifier in raw SQL.
   *
   * ```ts
   * import { sql } from './baseTable';
   *
   * const schema = 'my_schema';
   *
   * // Produces: SET LOCAL search_path TO "my_schema"
   * await db.$query`SET LOCAL search_path TO ${sql.ref(schema)}`
   * ```
   *
   * It handles dots to support qualified names:
   *
   * ```ts
   * // "my_schema"."my_table"
   * sql.ref('my_schema.my_table');
   * ```
   */
  ref(name: string): SqlRefExpression;
  unsafe(sql: string | number | boolean): UnsafeSqlExpression;
  val<T>(value: T): ValExpression<T>;
}

export interface SqlFn extends SqlFnMethods {
  <
    T,
    Args extends
      | TemplateLiteralArgs
      | [sql: string]
      | [values: RecordUnknown, sql?: string],
  >(
    this: T,
    ...args: Args
  ): Args extends [RecordUnknown]
    ? (...sql: TemplateLiteralArgs) => RawSql<Column.Pick.QueryColumn, T>
    : RawSql<Column.Pick.QueryColumn, T>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const sqlFn: SqlFn = ((...args: any[]): any => {
  const arg = args[0];
  if (Array.isArray(arg)) {
    return new UserRawSql(args as TemplateLiteralArgs);
  }

  if (typeof args[0] === 'string') {
    return new UserRawSql(args[0]);
  }

  if (args[1] !== undefined) {
    return new UserRawSql(args[1], arg);
  }

  return (...args: TemplateLiteralArgs) =>
    new UserRawSql(args, arg as RecordUnknown);
}) as SqlFn;

sqlFn.ref = (name) => new SqlRefExpression(name);
sqlFn.join = (items, separator) => new SqlJoinExpression(items, separator);
sqlFn.unsafe = (sql) => new UnsafeSqlExpression(sql);
sqlFn.val = (value) => new ValExpression(value);

export class UnsafeSqlExpression extends Expression {
  declare result: { value: Column.Pick.QueryColumn };
  q: ExpressionData;

  constructor(public sql: string | number | boolean) {
    super();
    this.q = { expr: this };
  }

  makeSQL(ctx: ToSqlValues): string {
    checkRawSqlScope(ctx);
    return String(this.sql);
  }
}
