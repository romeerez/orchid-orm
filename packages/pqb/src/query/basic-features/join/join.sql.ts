import {
  columnToSqlNotSelect,
  rawOrColumnToSql,
} from '../../sql/column-to-sql';
import { IsQuery, Query } from '../../query';
import {
  ConditionSql,
  conditionToSql,
  joinConditions,
  whereToSql,
} from '../where/where.sql';
import { ToSQLCtx, ToSQLQuery } from '../../sql/to-sql';
import { JoinedShapes, QueryData } from '../../query-data';
import { RawSql } from '../../expressions/raw-sql';
import { Column } from '../../../columns/column';
import {
  moveMutativeQueryToCte,
  quoteCte,
  quoteSourceTable,
  quoteTableToRead,
} from '../cte/cte.sql';
import { Expression, isExpression } from '../../expressions/expression';
import { _getQueryAliasOrName, getQueryAs } from '../as/as';
import {
  addValue,
  emptyArray,
  RecordString,
  RecordUnknown,
} from '../../../utils';
import { SubQueryForSql } from '../../internal-features/sub-query/sub-query-for-sql';
import {
  getQueryRelationAliasForAs,
  requireTableOrStringFrom,
} from '../../sql/sql';
import { fromExpressionToSql } from '../from/from-expression.sql';
import { SelectItem } from '../select/select.sql';
import { ColumnsShape } from '../../../columns';
import { getColumnCastType } from '../../../columns/column.utils';

export type SimpleJoinItemNonSubQueryArgs =
  | [{ [K: string]: string | Expression } | Expression | true]
  | [leftColumn: string | Expression, rightColumn: string | Expression]
  | [
      leftColumn: string | Expression,
      op: string,
      rightColumn: string | Expression,
    ];

export type JoinItemArgs =
  | {
      // raw join target, used for dynamically named CTEs
      u?: true;
      x: RawSql;
    }
  | {
      // `updateFrom`: forbid LATERAL
      u?: true;
      c?: Column.QueryColumns;
      // lateral join query
      l: SubQueryForSql;
      // as
      a: string;
      // "inner join" by checking `IS NOT NULL` in the `ON`
      i?: boolean;
    }
  | {
      // `updateFrom`: forbid LATERAL
      u?: true;
      c?: Column.QueryColumns;
      // relation query from `relation.joinQuery`
      j: IsQuery;
      // join a sub query, is not applicable in whereExists
      s: boolean;
      // callback result, if callback is present
      r?: IsQuery;
    }
  | {
      // `updateFrom`: forbid LATERAL
      u?: true;
      c?: Column.QueryColumns;
      // `with` item name
      w: string;
      // callback result
      r: IsQuery;
      // join a sub query, is not applicable in whereExists
      s: boolean;
    }
  | {
      // `updateFrom`: forbid LATERAL
      u?: true;
      c?: Column.QueryColumns;
      // `with` item name
      w: string;
      // join arguments
      a: SimpleJoinItemNonSubQueryArgs;
    }
  | {
      // `updateFrom`: forbid LATERAL
      u?: true;
      c?: Column.QueryColumns;
      // joining query
      q: IsQuery;
      // join a sub query, is not applicable in whereExists
      s: boolean;
      // Outer query alias used when the correlation conditions were built.
      outerAs?: string;
    }
  | {
      // `updateFrom`: forbid LATERAL
      u?: true;
      c?: Column.QueryColumns;
      // joining query
      q: IsQuery;
      // callback result
      r: IsQuery;
      // join a sub query, is not applicable in whereExists
      s: boolean;
    }
  | {
      // `updateFrom`: forbid LATERAL
      u?: true;
      c?: Column.QueryColumns;
      // joining query
      q: IsQuery;
      // join arguments
      a: SimpleJoinItemNonSubQueryArgs;
      // join a sub query, is not applicable in whereExists
      s: boolean;
    }
  | {
      // `updateFrom`: forbid LATERAL
      u?: true;
      c: Column.Shape.Data;
      // alias
      a: string;
      // array of values, item is a record
      d: RecordUnknown[];
    };

export interface JoinItem {
  type: string;
  args: JoinItemArgs;
}

type ItemOf2Or3Length =
  | [leftColumn: string | Expression, rightColumn: string | Expression]
  | [
      leftColumn: string | Expression,
      op: string,
      rightColumn?: string | Expression,
    ];

interface SqlJoinItem {
  target: string;
  on?: ConditionSql;
}

/**
 * Returns the name that the joined table has in SQL, such as `p` for
 * `JOIN "person" "p"`. It's unknown for a raw SQL join.
 */
export const getJoinAs = (
  query: Pick<QueryData, 'aliases'>,
  args: JoinItemArgs,
): string | undefined => {
  // JOIN LATERAL
  if ('l' in args) return _getQueryAliasOrName(query, args.a);
  // relation
  if ('j' in args) return getQueryAs(args.j as ToSQLQuery);
  // CTE
  if ('w' in args) return args.w;
  // VALUES
  if ('d' in args) return args.a;
  // query or table
  if ('q' in args) return getQueryAs(args.q as ToSQLQuery);
  return;
};

/**
 * Checks if the query joins something else under the same name as this join.
 * `updateFrom` is checked too: it can be rendered as a join.
 */
const hasOtherJoinWithSameName = (
  query: Pick<QueryData, 'aliases' | 'join' | 'updateFrom'>,
  args: JoinItemArgs,
): boolean => {
  const { join, updateFrom } = query;
  // the usual case: this join is the only one
  if (!join || (join.length === 1 && !updateFrom)) return false;

  const as = getJoinAs(query, args);
  if (!as) return false;

  if (
    updateFrom &&
    updateFrom !== args &&
    getJoinAs(query, updateFrom) === as
  ) {
    return true;
  }

  return join.some(
    (item) => item.args !== args && getJoinAs(query, item.args) === as,
  );
};

/**
 * Decides if records inside this join must keep the columns that are selected
 * only to compute other columns. Returns a value for `keepRecordDeps` of `ctx`.
 */
const getKeepRecordDeps = (
  query: Pick<
    QueryData,
    'aliases' | 'join' | 'updateFrom' | 'detachedJoinValues'
  >,
  args: JoinItemArgs,
): boolean | QueryData | undefined => {
  // only one of these joins is rendered, and only if their SQL is the same
  if (hasOtherJoinWithSameName(query, args)) return true;

  if (!('l' in args)) return;

  const { q } = args.l;
  // it's unknown which query the value of this join is selected for
  if (
    query.detachedJoinValues &&
    (q.returnType === 'value' || q.returnType === 'valueOrThrow')
  ) {
    return true;
  }

  // several values are selected from this join, by different queries
  return q.sharedBy && q;
};

export const processJoinItem = (
  ctx: ToSQLCtx,
  table: ToSQLQuery,
  query: {
    selectShape: ColumnsShape;
    joinedShapes?: JoinedShapes;
    as?: string;
    outerAliases?: RecordString;
    aliases?: RecordString;
    join?: JoinItem[];
    updateFrom?: JoinItemArgs;
    detachedJoinValues?: true;
  },
  args: JoinItemArgs,
  quotedAs: string | undefined,
  whereExists?: boolean,
  groupConditions?: boolean,
): SqlJoinItem => {
  let target: string;
  let on: ConditionSql | undefined;

  const forbidLateral = 'u' in args;

  const { keepRecordDeps } = ctx;
  // the source of EXISTS isn't one of the joins of the query
  ctx.keepRecordDeps =
    keepRecordDeps || (!whereExists && getKeepRecordDeps(query, args));

  // lateral
  if ('l' in args) {
    const { aliasValue } = ctx;
    ctx.aliasValue = true;

    target = `(${moveMutativeQueryToCte(ctx, args.l)}) "${_getQueryAliasOrName(
      query,
      args.a,
    )}"`;

    on = `${args.i ? `"${args.a}"."${args.a}" IS NOT NULL` : 'true'}`;

    ctx.aliasValue = aliasValue;
  } else if ('j' in args) {
    const { j, s, r } = args as {
      j: SubQueryForSql;
      s: boolean;
      r?: Query;
    };

    const as = j.q.as as string;
    const joinAs = `"${as}"`;

    if (r && s) {
      target = subJoinToSql(
        ctx,
        j,
        `"${j.q.nameInDb || requireTableOrStringFrom(j)}"`,
        !forbidLateral,
        joinAs,
        true,
      );
    } else {
      target = quoteTableToRead(ctx, j);
      const alias = getQueryRelationAliasForAs(j, as);
      if (alias) target += ` ${alias}`;

      if (whereExists) target = appendQueryJoins(ctx, target, j, joinAs);
      on = whereToSql(ctx, j, j.q, joinAs);
    }
  } else if ('x' in args) {
    target = args.x.makeSQL(ctx, quotedAs);
  } else if ('w' in args) {
    const { w } = args;
    const joinAs = `"${w}"`;
    target = quoteCte(ctx, w) || joinAs;

    if ('r' in args) {
      const { s, r } = args as {
        w: string;
        s: boolean;
        r: SubQueryForSql;
      };
      if (s) {
        target = subJoinToSql(ctx, r, joinAs, !forbidLateral, joinAs);
      } else {
        if (whereExists) target = appendQueryJoins(ctx, target, r, joinAs);
        on = whereToSql(ctx, r as unknown as Query, r.q, joinAs);
      }
    } else {
      on = processArgs(
        args.a,
        ctx,
        query,
        joinAs,
        (query.joinedShapes as JoinedShapes)[w],
        quotedAs,
      );
    }
  } else if ('d' in args) {
    const shape = args.c;
    const { values } = ctx;

    target = `(VALUES ${args.d
      .map((x) => {
        return (
          '(' +
          Object.entries(shape)
            .map(([key, column]) => {
              const value = x[key];
              return (
                addValue(
                  values,
                  value === null || value === undefined
                    ? null
                    : column.data.encode
                      ? column.data.encode(value)
                      : value,
                ) +
                '::' +
                getColumnCastType(column as Column)
              );
            })
            .join(', ') +
          ')'
        );
      })
      .join(', ')}) "${args.a}"(${Object.entries(shape)
      .map(([key, column]) => `"${column.data.name || key}"`)
      .join(', ')})`;
  } else {
    const { q, s, outerAs } = args as {
      q: SubQueryForSql;
      s: boolean;
      outerAs?: string;
    };
    let joinAs;

    if ('r' in args) {
      const { r } = args as {
        q: Query;
        s: boolean;
        r: Query;
      };

      const res = getArgQueryTarget(ctx, q, s && !forbidLateral, s, s);
      target = res.target;
      joinAs = res.joinAs;

      if (!s || forbidLateral) {
        on = whereToSql(ctx, r, r.q, `"${getQueryAs(r)}"`);
      }
    } else {
      const res = getArgQueryTarget(ctx, q, false, s);
      target = res.target;
      joinAs = res.joinAs;

      if ('a' in args) {
        // a source that is not wrapped into a sub-query exposes the columns of its `FROM`
        on = processArgs(
          args.a,
          ctx,
          query,
          joinAs,
          s ? q.shape : q.q.selectShape,
          quotedAs,
        );
      }
    }

    // if it's a sub query, WHERE conditions are already in the sub query
    if (!s) {
      if (whereExists) target = appendQueryJoins(ctx, target, q, joinAs);
      const as = (table.q.as || table.table) as string;
      const whereSql = whereToSql(
        ctx,
        q,
        {
          ...q.q,
          joinedShapes: {
            ...query.joinedShapes,
            ...q.q.joinedShapes,
            [as]: table.q.selectShape,
          },
          // Resolve the recorded outer alias after the query is renamed.
          outerAliases:
            outerAs && outerAs !== as
              ? { ...q.q.outerAliases, [outerAs]: as }
              : q.q.outerAliases,
        },
        joinAs,
      );
      on =
        groupConditions && on && whereSql
          ? `(${conditionToSql(on)}) AND (${conditionToSql(whereSql)})`
          : joinConditions(on, whereSql);
    }
  }

  ctx.keepRecordDeps = keepRecordDeps;

  return { target, on };
};

/**
 * Appends joins of the query to the join target.
 * When `whereExists` does not wrap the query into a sub query, its joins
 * must be rendered directly in the `EXISTS` `FROM` clause to preserve them.
 */
const appendQueryJoins = (
  ctx: ToSQLCtx,
  target: string,
  query: ToSQLQuery,
  quotedAs: string,
) => {
  if (!query.q.join) return target;

  const { sql } = ctx;
  ctx.sql = [target];
  pushJoinSql(ctx, query, quotedAs);
  target = ctx.sql.join(' ');
  ctx.sql = sql;
  return target;
};

const getArgQueryTarget = (
  ctx: ToSQLCtx,
  first: SubQueryForSql,
  lateral: boolean,
  joinSubQuery: boolean,
  cloned?: boolean,
) => {
  const joinQuery = first.q;

  const quotedFrom =
    typeof joinQuery.from === 'string' ? `"${joinQuery.from}"` : undefined;

  let joinAs = quotedFrom || `"${first.table}"`;

  const qAs = joinQuery.as ? `"${joinQuery.as}"` : undefined;

  if (joinSubQuery) {
    return {
      target: subJoinToSql(ctx, first, joinAs, lateral, qAs, cloned),
      joinAs: qAs || joinAs,
    };
  } else if (isExpression(joinQuery.from)) {
    return {
      target: fromExpressionToSql(ctx, joinQuery.from, qAs),
      joinAs: qAs as string,
    };
  } else {
    const aliasToAdd = getQueryRelationAliasForAs(first, joinQuery.as);
    if (aliasToAdd) joinAs = aliasToAdd;

    const { from } = joinQuery;
    return {
      target:
        typeof from === 'string'
          ? quoteCte(ctx, from, aliasToAdd) ||
            (aliasToAdd ? `"${from}" ${aliasToAdd}` : `"${from}"`)
          : quoteSourceTable(ctx, first, aliasToAdd),
      joinAs,
    };
  }
};

const subJoinToSql = (
  ctx: ToSQLCtx,
  jq: SubQueryForSql,
  innerAs: string,
  lateral: boolean,
  outerAs?: string,
  cloned?: boolean,
) => {
  if (!jq.q.select && jq.q.selectAllColumns) {
    if (!cloned) jq = jq.clone();
    jq.q.select = [new RawSql(`${innerAs}.*`)];
  }

  const sql = `(${moveMutativeQueryToCte(ctx, jq)}) ${outerAs || innerAs}`;
  return lateral ? `LATERAL ${sql}` : sql;
};

const processArgs = (
  args: SimpleJoinItemNonSubQueryArgs,
  ctx: ToSQLCtx,
  query: {
    joinedShapes?: JoinedShapes;
    select?: SelectItem[];
    selectShape: ColumnsShape;
  },
  joinAs: string,
  joinShape: Column.QueryColumns,
  quotedAs?: string,
): string | undefined => {
  return args.length
    ? args.length === 1
      ? getObjectOrRawConditions(
          ctx,
          query,
          args[0],
          quotedAs,
          joinAs,
          joinShape,
        )
      : getConditionsFor3Or4LengthItem(
          ctx,
          query,
          joinAs,
          quotedAs,
          args as ItemOf2Or3Length,
          joinShape,
        )
    : undefined;
};

const getConditionsFor3Or4LengthItem = (
  ctx: ToSQLCtx,
  query: {
    joinedShapes?: JoinedShapes;
    select?: SelectItem[];
    selectShape: ColumnsShape;
  },
  target: string,
  quotedAs: string | undefined,
  args: ItemOf2Or3Length,
  joinShape: Column.QueryColumns,
): string => {
  const [leftColumn, opOrRightColumn, maybeRightColumn] = args;

  const op = maybeRightColumn ? opOrRightColumn : '=';
  const rightColumn = maybeRightColumn ? maybeRightColumn : opOrRightColumn;

  return `${rawOrColumnToSql(
    ctx,
    query,
    joinShape,
    leftColumn,
    target,
    undefined,
    true,
  )} ${op} ${rawOrColumnToSql(
    ctx,
    query,
    query.selectShape,
    rightColumn,
    quotedAs,
    undefined,
    true,
  )}`;
};

const getObjectOrRawConditions = (
  ctx: ToSQLCtx,
  query: {
    joinedShapes?: JoinedShapes;
    select?: SelectItem[];
    selectShape: ColumnsShape;
  },
  data: { [K: string]: string | Expression } | Expression | true,
  quotedAs: string | undefined,
  joinAs: string,
  joinShape: Column.QueryColumns,
): string => {
  if (data === true) {
    return 'true';
  } else if (isExpression(data)) {
    return data.toSQL(ctx, quotedAs);
  } else {
    const pairs: string[] = [];
    const shape = query.selectShape;

    for (const key in data) {
      const value = data[key];

      pairs.push(
        `${columnToSqlNotSelect(
          ctx,
          query,
          joinShape,
          key,
          joinAs,
        )} = ${rawOrColumnToSql(
          ctx,
          query,
          shape,
          value,
          quotedAs,
          undefined,
          true,
        )}`,
      );
    }

    return pairs.join(' AND ');
  }
};

export const pushJoinSql = (
  ctx: ToSQLCtx,
  table: ToSQLQuery,
  quotedAs?: string,
  forUpdate?: boolean,
) => {
  const query = table.q;
  const joins = query.join || emptyArray;
  const updateFrom = forUpdate && query.updateFrom;
  // Treat updateFrom as the first JOIN without copying the joins array.
  const offset = updateFrom ? 1 : 0;
  const count = joins.length + offset;
  const joinSet = count > 1 ? new Set<string>() : null;

  for (let i = 0; i < count; i++) {
    let type: string;
    let args: JoinItemArgs;
    if (updateFrom && i === 0) {
      type = 'JOIN';
      args = updateFrom;
    } else {
      const item = joins[i - offset];
      type = item.type;
      args = item.args;
    }

    const { target, on = 'true' } = processJoinItem(
      ctx,
      table,
      query,
      args,
      quotedAs,
      undefined,
      forUpdate,
    );

    if (forUpdate) {
      // Rows without a matching parent cannot be updated.
      if (type === 'RIGHT JOIN') type = 'JOIN';
      else if (type === 'FULL JOIN') type = 'LEFT JOIN';
    }

    const sql = `${type} ${target} ON ${conditionToSql(on)}`;

    if (joinSet) {
      if (joinSet.has(sql)) continue;
      joinSet.add(sql);
    }

    ctx.sql.push(sql);
  }
};
