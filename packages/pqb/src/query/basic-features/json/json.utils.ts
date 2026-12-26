import { _queryGetOptional } from '../get/get.utils';
import {
  Query,
  queryTypeWithLimitOne,
  SetQueryReturnsColumnOptional,
} from '../../query';
import { Column } from '../../../columns/column';
import { cloneQueryBaseUnscoped, queryWrap } from '../wrap/wrap';
import { UnknownColumn } from '../../../columns';
import { selectToSql } from '../select/select.sql';
import { Expression, ExpressionData } from '../../expressions/expression';
import { getQueryAs } from '../as/as';
import { ToSQLCtx } from '../../sql/to-sql';
import { hasDirectWriteWithHooks } from '../cte/cte.sql';

export class RowToJsonExpression extends Expression {
  q: ExpressionData;
  result = { value: UnknownColumn.instance };

  constructor(
    public from: Query,
    public one: boolean,
    public coalesce?: boolean,
  ) {
    super();
    this.q = { expr: this };
  }

  makeSQL(ctx: ToSQLCtx) {
    const q = this.from;
    const aliases: string[] = [];
    const jsonList: { [K: string]: Column | undefined } = {};
    // the outer query selects only the json, not the columns that are counted here
    const { selectedCount, selectedAllOf } = ctx;
    const select = selectToSql(
      ctx,
      q,
      q.q,
      `"${getQueryAs(q)}"`,
      q.q.hookSelect,
      undefined,
      aliases,
      jsonList,
    );
    if (!hasDirectWriteWithHooks(q.q)) {
      ctx.selectedCount = selectedCount;
      ctx.selectedAllOf = selectedAllOf;
    }
    q.q.selectCache = { sql: select, aliases };

    let rowToJson: string;
    if (Object.values(jsonList).some((x) => x?.data.jsonCast)) {
      rowToJson = `json_build_object(${Object.entries(jsonList)
        .map(
          ([key, column]) =>
            `'${key}', t."${key}"${
              column?.data.jsonCast ? `::${column.data.jsonCast}` : ''
            }`,
        )
        .join(', ')})`;
    } else {
      rowToJson = 'row_to_json(t.*)';
    }

    return this.one
      ? rowToJson
      : this.coalesce !== false
        ? `COALESCE(json_agg(${rowToJson}), '[]')`
        : `json_agg(${rowToJson})`;
  }
}

export function queryJson<T>(
  self: T,
  coalesce?: boolean,
): SetQueryReturnsColumnOptional<T, Column.Pick.QueryColumnOfType<string>> {
  const inner = (self as Query).clone();

  const q = queryWrap(inner, cloneQueryBaseUnscoped(inner)) as unknown as Query;
  // json_agg is used instead of jsonb_agg because it is 2x faster, according to my benchmarks
  _queryGetOptional(
    q,
    new RowToJsonExpression(
      inner,
      queryTypeWithLimitOne[(self as Query).q.returnType as string],
      coalesce,
    ),
  );

  // to skip LIMIT 1
  q.q.returnsOne = true;

  return q as never;
}
