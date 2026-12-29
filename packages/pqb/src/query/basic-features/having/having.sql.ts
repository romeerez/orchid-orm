import { ToSQLCtx } from '../../sql/to-sql';
import { templateLiteralToSQL } from '../../expressions/raw-sql';
import { QueryData } from '../../query-data';
import { Expression, TemplateLiteralArgs } from '../../expressions/expression';
import { checkRawSqlScope } from '../cte/cte-names';

export type HavingItem = TemplateLiteralArgs | Expression[];

export const pushHavingSql = (
  ctx: ToSQLCtx,
  query: QueryData,
  quotedAs?: string,
) => {
  const conditions = havingToSql(ctx, query, quotedAs);
  if (conditions?.length) ctx.sql.push('HAVING', conditions);
};

export const havingToSql = (
  ctx: ToSQLCtx,
  query: QueryData,
  quotedAs?: string,
): string | undefined => {
  return query.having
    ?.map((it) => {
      if ('raw' in it[0]) {
        checkRawSqlScope(ctx);
        return templateLiteralToSQL(it as TemplateLiteralArgs, ctx, quotedAs);
      }
      return it
        .map((item) => (item as Expression).toSQL(ctx, quotedAs))
        .join(' AND ');
    })
    .join(' AND ');
};
