import {
  ConditionSql,
  conditionToSql,
  groupOr,
  joinConditions,
  WhereCheck,
  whereToSql,
} from '../where/where.sql';
import { makeReturningSql } from './insert.sql';
import { processJoinItem } from '../join/join.sql';
import { ToSQLCtx, ToSQLQuery } from '../../sql/to-sql';
import { QueryData } from '../../query-data';
import { Query } from '../../query';
import { isRelationQuery } from '../../relations';
import { OrchidOrmInternalError } from '../../errors';
import {
  getQueryRelationAliasForAs,
  makeSql,
  quoteTableWithSchema,
  Sql,
} from '../../sql/sql';
import {
  handleDeleteSelectRelationsSqlState,
  newMutativeQueriesSelectRelationsSqlState,
} from '../../internal-features/mutative-queries-select-relation/mutative-queries-select-relations.sql';
import { anyShape } from '../../../columns';

export const pushDeleteSql = (
  ctx: ToSQLCtx,
  query: ToSQLQuery,
  q: QueryData,
  quotedAs: string,
  isSubSql?: boolean,
): Sql => {
  const from = quoteTableWithSchema(query);
  ctx.sql.push(`DELETE FROM ${from}`);

  const alias = getQueryRelationAliasForAs(query, q.as);
  if (alias) {
    ctx.sql.push(alias);
  }

  const relationSelectState = newMutativeQueriesSelectRelationsSqlState(query);

  let returning = makeReturningSql(
    ctx,
    query,
    q,
    quotedAs,
    relationSelectState,
    'Delete',
    undefined,
    isSubSql,
  );

  const selectRelations = handleDeleteSelectRelationsSqlState(
    ctx,
    query,
    relationSelectState,
  );

  let join = q.join;
  if (selectRelations) {
    returning =
      (returning ? returning + ', ' : '') + selectRelations.addReturning;

    join = join ? [...join, selectRelations.join] : [selectRelations.join];

    q = {
      ...q,
      joinedShapes: {
        ...q.joinedShapes,
        [selectRelations.joinedShape]: anyShape,
      },
    };
  }

  let conditions: ConditionSql | undefined;
  let hasJoinConditions: boolean | undefined;
  if (join?.length) {
    const targets: string[] = [];

    const joinSet = join.length > 1 ? new Set<string>() : null;

    for (const item of join) {
      const lateral = 'l' in item.args && item.args.l;
      if (lateral) {
        if (isRelationQuery(lateral)) {
          continue;
        }

        throw new OrchidOrmInternalError(
          query as Query,
          'Join lateral is not supported in delete',
        );
      }

      const join = processJoinItem(ctx, query, q, item.args, quotedAs);

      const key = `${join.target}${join.on && conditionToSql(join.on)}`;
      if (joinSet) {
        if (joinSet.has(key)) continue;
        joinSet.add(key);
      }
      targets.push(join.target);

      if (join.on) {
        // `join.on` can be a string of raw SQL with `OR`. Passing it as `or`
        // adds parentheses when there are other conditions.
        conditions = joinConditions(conditions, {
          or: conditionToSql(join.on),
        });

        // the join that loads selected relations doesn't permit `delete`
        if (item !== selectRelations?.join) hasJoinConditions = true;
      }
    }

    if (targets.length) {
      ctx.sql.push(`USING ${targets.join(', ')}`);
    }
  }

  const whereCheck: WhereCheck = selectRelations?.whereCheck || {};
  const hasWhereItems = q.and?.length || q.or?.length || q.scopes;

  if (!selectRelations?.movedWhereToCte) {
    const whereSql = whereToSql(ctx, query, q, quotedAs, undefined, whereCheck);
    if (whereSql) {
      ctx.sql.push(
        'WHERE',
        conditions ? groupOr(whereSql) : conditionToSql(whereSql),
      );
    }
  }

  if (conditions) {
    if (!selectRelations?.movedWhereToCte && hasWhereItems) {
      ctx.sql.push('AND', groupOr(conditions));
    } else {
      ctx.sql.push('WHERE', conditionToSql(conditions));
    }
  }

  if (
    !q.all &&
    !whereCheck.isExplicit &&
    // Joins permit `delete`, except next to conditions that give no SQL, such as
    // `{ id: undefined }`. Without selected relations, SQL of such a `delete` is
    // invalid: it has `AND` without `WHERE` (#854). It must not become valid here.
    !(
      hasJoinConditions &&
      (!selectRelations || !hasWhereItems || whereCheck.hasSql)
    )
  ) {
    throw new OrchidOrmInternalError(
      query as Query,
      `Dangerous delete without conditions`,
    );
  }

  if (returning) {
    ctx.sql.push('RETURNING', returning);
  }

  return makeSql(ctx, 'delete', isSubSql);
};
