import { Expression, Query } from 'pqb';
import {
  Column,
  emptyObject,
  getClonedQueryData,
  type ExpressionData,
  type QueryData,
  type QueryThen,
  type SingleSql,
  type Sql,
  type ToSqlValues,
} from 'pqb/internal';

type RequiredPreparedParams<Params extends object> = {
  [K in keyof Params]-?: Exclude<Params[K], undefined>;
};

export type PreparedQueryParams<Params extends object> = {
  [K in keyof Params]: Expression<Column.Pick.QueryColumnOfType<Params[K]>>;
};

type PreparedQueryResult<Q extends Query> =
  Q['then'] extends QueryThen<infer Result> ? Promise<Result> : never;

export type PreparedQueryExecutor<
  Params extends object,
  Q extends Query,
> = keyof Params extends never
  ? () => PreparedQueryResult<Q>
  : (params: Params) => PreparedQueryResult<Q>;

export interface OrmPrepareMethods {
  /**
   * Creates a query executor that builds SQL once on its first execution and
   * reuses it as a driver prepared statement afterwards.
   * SQL is built again when the default schema of `$withOptions` changes.
   *
   * Values closed over by `callback` are static: they are captured when the
   * prepared query is defined. Use `Params` for values that change per call.
   */
  $prepare<Params extends object = {}, Q extends Query = Query>(
    callback: (params: PreparedQueryParams<Params>) => Q,
    ...invalidParams: Params extends RequiredPreparedParams<Params>
      ? []
      : [
          message: 'Prepared statement parameters must be required and cannot include undefined',
        ]
  ): PreparedQueryExecutor<Params, Q>;
}

class PreparedParamExpression<T> extends Expression<
  Column.Pick.QueryColumnOfType<T>
> {
  result = {
    value: emptyObject as Column.Pick.QueryColumnOfType<T>,
  };
  q: ExpressionData = { expr: this };

  constructor(readonly key: string) {
    super();
  }

  makeSQL(ctx: ToSqlValues): string {
    ctx.values.push(this);
    return `$${ctx.values.length}`;
  }
}

const prepareSqlItem = (
  sql: SingleSql,
  params: Record<string, unknown>,
): SingleSql => {
  const values = sql.values?.map((value) => {
    return value instanceof PreparedParamExpression ? params[value.key] : value;
  });

  return { ...sql, values, prepare: true };
};

const prepareSql = (sql: Sql, params: Record<string, unknown>): Sql => {
  if ('text' in sql) return prepareSqlItem(sql, params);

  return {
    ...sql,
    batch: sql.batch.map((item) => prepareSqlItem(item, params)),
  };
};

const createPreparedParams = <
  Params extends object,
>(): PreparedQueryParams<Params> => {
  const expressions = Object.create(null) as Record<
    string,
    PreparedParamExpression<unknown>
  >;

  const params = new Proxy(expressions, {
    get(expressions, key) {
      if (typeof key !== 'string') return;

      let expression = expressions[key];
      if (!expression) {
        expression = new PreparedParamExpression(key);
        expressions[key] = expression;
      }

      return expression;
    },
  });

  return params as unknown as PreparedQueryParams<Params>;
};

export const ormPrepare = (): OrmPrepareMethods['$prepare'] => {
  return ((callback) => {
    const query = callback(createPreparedParams());
    const emptyParams: Record<string, unknown> = {};
    let prepared:
      | { sql: Sql; q: QueryData; schema: string | undefined }
      | undefined;

    return async (params?: Record<string, unknown>) => {
      const { asyncStorage } = query.internal;
      const state = asyncStorage.getStore();
      const schema =
        typeof state?.schema === 'function' ? state.schema() : state?.schema;

      // Keep SQL only for the last schema: there can be a schema per tenant.
      if (!prepared || prepared.schema !== schema) {
        // a schema function could return another schema for SQL
        const sql = state
          ? asyncStorage.run({ ...state, schema }, () => query.toSQL())
          : query.toSQL();
        const q = getClonedQueryData(query.q);
        // building SQL again replaces `before` hooks in the original objects
        q.dynamicBefore = q.dynamicBefore?.map(({ before }) => ({ before }));
        prepared = { sql, q, schema };
      }
      const { sql, q } = prepared;

      const executionQuery = Object.create(query) as Query;
      executionQuery.q = q;
      Object.defineProperty(executionQuery, 'toSQL', {
        value: () => prepareSql(sql, params ?? emptyParams),
      });
      return executionQuery.then();
    };
  }) as OrmPrepareMethods['$prepare'];
};
