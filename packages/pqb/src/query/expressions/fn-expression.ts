import { Query, SetQueryReturnsColumnOrThrow } from '../query';
import { columnToSql, joinedValueToSql } from '../sql/column-to-sql';
import { OrderItem, pushOrderBySql } from '../basic-features/order/order.sql';
import {
  conditionToSql,
  WhereItem,
  whereToSql,
} from '../basic-features/where/where.sql';
import { windowToSql } from '../basic-features/window/window.sql';
import { extendQuery } from '../query.utils';
import { Column } from '../../columns';
import {
  PickQuerySelectableResultRelationsWindows,
  PickQuerySelectable,
  PickQuerySelectableResultWindows,
} from '../pick-query-types';
import {
  Expression,
  ExpressionData,
  ExpressionTypeMethod,
  isExpression,
  SelectableOrExpression,
} from './expression';
import { addValue, emptyObject, toArray } from '../../utils';
import { WhereArg, WhereArgs } from '../basic-features/where/where';
import { Order } from '../basic-features/order/order';
import { WindowArgDeclaration } from '../basic-features/window/window';
import { ToSQLCtx } from '../sql/to-sql';
import { QueryData } from '../query-data';
import { setValueParserToQuery } from '../query-columns/query-column-parsers';

// Additional SQL options that can be accepted by any aggregate function.
export interface AggregateOptions<
  T extends PickQuerySelectableResultRelationsWindows,
> {
  // Add DISTINCT inside of function call.
  distinct?: boolean;
  // The same argument as in .order() to be set inside of function call.
  order?: Order.Arg<T> | Order.Args<T>;
  // The same argument as in .where() to be set inside of function call.
  filter?: WhereArg<T>;
  // The same argument as in .orWhere() to support OR logic of the filter clause.
  filterOr?: WhereArgs<T>;
  // Adds WITHIN GROUP SQL statement.
  withinGroup?: boolean;
  // defines OVER clause.
  // Can be the name of a window defined by calling the .window() method,
  // or object the same as the .window() method takes to define a window.
  over?: Over<T>;
}

// Window definition or name.
export type Over<T extends PickQuerySelectableResultWindows> =
  | keyof T['windows']
  | WindowArgDeclaration<T>;

// Arguments of function.
// It can be a column name, expression,
// `pairs` is for { key: value } which is translated to ('key', value) (used by `jsonObjectAgg`),
// `value` is for a query variable (used by `stringAgg` for a delimiter).
export type FnExpressionArgs<Q extends PickQuerySelectable> = (
  | SelectableOrExpression<Q>
  | FnExpressionArgsPairs<Q>
  | FnExpressionArgsValue
)[];

export interface FnExpressionArgsPairs<Q extends PickQuerySelectable> {
  pairs: { [K: string]: SelectableOrExpression<Q> };
}

export interface FnExpressionArgsValue {
  value: unknown;
}

// Expression for SQL function calls.
export class FnExpression<
  Q extends Query = Query,
  T extends Column.Pick.QueryColumn = Column.Pick.QueryColumn,
> extends Expression<T> {
  result: { value: T };
  q: ExpressionData;
  // is set for an arbitrary SQL function called with `fn`, which can be either a scalar or an aggregate function
  custom?: true;

  /**
   * @param query - query object.
   * @param fn - SQL function name.
   * @param args - arguments of the function.
   * @param options - aggregate options.
   * @param value - column type of the function result.
   */
  constructor(
    public query: Q,
    public fn: string,
    public args: FnExpressionArgs<Q>,
    public options: AggregateOptions<Q> = emptyObject,
    value: T,
  ) {
    super();
    this.result = { value };
    this.q = query.q as ExpressionData;
    this.q.expr = this;
  }

  // Builds function SQL.
  makeSQL(ctx: ToSQLCtx, quotedAs?: string): string {
    const sql: string[] = [`${this.fn}(`];

    const { values } = ctx;
    const { options } = this;

    if (options.distinct && !options.withinGroup) sql.push('DISTINCT ');

    const q = this.q as QueryData;
    sql.push(
      this.args
        .map((arg) => {
          if (typeof arg === 'string') {
            return arg === '*' ? '*' : fnArgToSql(ctx, q, arg, quotedAs);
          } else if (isExpression(arg)) {
            return arg.toSQL(ctx, quotedAs);
          } else if ('pairs' in (arg as FnExpressionArgsPairs<Query>)) {
            const args: string[] = [];
            const { pairs } = arg as FnExpressionArgsPairs<Query>;
            for (const key in pairs) {
              args.push(
                // ::text is needed to bypass "could not determine data type of parameter" postgres error
                `${addValue(values, key)}::text, ${fnArgToSql(
                  ctx,
                  q,
                  pairs[key as keyof typeof pairs] as never,
                  quotedAs,
                )}`,
              );
            }
            return args.join(', ');
          } else {
            return addValue(values, (arg as FnExpressionArgsValue).value);
          }
        })
        .join(', '),
    );

    if (options.withinGroup) sql.push(') WITHIN GROUP (');
    else if (options.order) sql.push(' ');

    if (options.order) {
      pushOrderBySql(
        { ...ctx, sql },
        q,
        quotedAs,
        toArray(options.order) as OrderItem[],
      );
    }

    sql.push(')');

    if (options.filter || options.filterOr) {
      const whereSql = whereToSql(
        ctx,
        this.query,
        {
          and: options.filter ? ([options.filter] as WhereItem[]) : undefined,
          or: options.filterOr?.map((item) => [item]) as WhereItem[][],
          selectShape: q.selectShape,
          joinedShapes: q.joinedShapes,
        },
        quotedAs,
      );
      if (whereSql) {
        sql.push(` FILTER (WHERE ${conditionToSql(whereSql)})`);
      }
    }

    if (options.over) {
      sql.push(
        ` OVER ${windowToSql(ctx, q, options.over as string, quotedAs)}`,
      );
    }

    return sql.join('');
  }
}

const fnArgToSql = (
  ctx: ToSQLCtx,
  data: QueryData,
  arg: SelectableOrExpression,
  quotedAs?: string,
): string => {
  if (typeof arg === 'string') {
    const joinAs = data.valuesJoinedAs?.[arg];
    if (joinAs) {
      return joinedValueToSql(ctx, data, data.selectShape, arg, joinAs);
    }

    if (arg.endsWith('.*')) {
      return columnToSql(
        ctx,
        data,
        data.selectShape,
        arg,
        quotedAs,
        undefined,
        undefined,
        undefined,
        undefined,
        true,
      );
    }

    return columnToSql(
      ctx,
      data,
      data.selectShape,
      arg,
      quotedAs,
      true,
      undefined,
      undefined,
      undefined,
      true,
    );
  }

  return (arg as Expression).toSQL(ctx, quotedAs);
};

// Applies a function expression to the query.
export function makeFnExpression<
  T extends PickQuerySelectableResultRelationsWindows,
  C extends Column.Pick.QueryColumn,
>(
  self: T,
  type: C,
  fn: string,
  args: FnExpressionArgs<Query>,
  options?: AggregateOptions<T>,
): SetQueryReturnsColumnOrThrow<T, C> & C['operators'] {
  const q = extendQuery(self as unknown as Query, type.operators);
  (q.baseQuery as unknown as ExpressionTypeMethod).type =
    ExpressionTypeMethod.prototype.type;

  q.q.select = [
    new FnExpression<Query, Column.Pick.QueryColumn>(
      q,
      fn,
      args,
      options as AggregateOptions<Query> | undefined,
      type,
    ),
  ];

  q.q.getColumn = type;
  Object.assign(q, type.operators);
  setValueParserToQuery(q.q, type);

  // Throw happens only on `undefined`, which is not the case for `sum` and other functions that can return `null`.
  q.q.returnType = 'valueOrThrow';
  q.q.returnsOne = true;
  // discard 'map` and 'transform' when applying aggregations
  q.q.transform = undefined;
  q.q.batchParsers = undefined;

  return q as never;
}
