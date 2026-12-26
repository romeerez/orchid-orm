import { addTopCte, addTopCteSql } from '../basic-features/cte/cte.sql';
import { getHookDataNullSql } from '../extra-features/hooks/hooks.sql';
import { QueryData, QueryType } from '../query-data';
import { ToSQLCtx } from './to-sql';

export const getShouldWrapMainQueryInCte = (
  ctx: ToSQLCtx,
  q: QueryData,
  type: QueryType,
  isSubSql?: boolean,
): boolean | undefined => {
  return (
    ((!isSubSql && type && ctx.topCtx.cteHooks) || q.appendQueries) && true
  );
};

export const wrapMainQueryInCte = (
  ctx: ToSQLCtx,
  q: QueryData,
  isSubSql?: boolean,
) => {
  let as: string | undefined;
  if (!isSubSql && !ctx.cteName) {
    as = addTopCteSql(ctx, ctx.wrapAs, ctx.sql.join(' '));
  }

  q.appendQueries?.forEach((query) =>
    addTopCte('after', ctx, query, query.q.type),
  );

  if (!isSubSql && !ctx.cteName) {
    const addNull = ctx.topCtx.cteHooks?.hasSelect;
    if (ctx.selectedAll) ctx.selectedAllFrom = as;
    ctx.sql = [
      `SELECT *${addNull ? `, ${getHookDataNullSql(q)}` : ''} FROM ${as}`,
    ];
  }
};
