import { IsQuery, Query } from '../../query';
import { ToSQLCtx, ToSQLQuery } from '../../sql/to-sql';
import { _clone } from '../../basic-features/clone/clone';
import {
  prepareSubQueryForSql,
  SubQueryForSql,
} from '../sub-query/sub-query-for-sql';
import { requirePrimaryKeys } from '../../query-columns/primary-keys';
import {
  _addToHookSelect,
  HookSelect,
} from '../../basic-features/select/hook-select';
import { moveQueryToCte } from '../../basic-features/cte/move-mutative-query-to-cte-base.sql';
import { ensureCTECount } from '../../extra-features/hooks/hooks.sql';
import { JoinItem } from '../../basic-features/join/join.sql';
import { getQueryAs } from '../../basic-features/as/as';
import { WhereCheck } from '../../basic-features/where/where.sql';
import { Expression } from '../../expressions/expression';
import { RawSql } from '../../expressions/raw-sql';
import { Column } from '../../../columns/column';
import { quoteIdentifier } from '../../../utils';

export interface MutativeQueriesSelectRelationsQueryData {
  selectRelation?: true;
  // is set on the CTE that receives the conditions of `delete`
  whereCheck?: WhereCheck;
}

export interface MutativeQueriesSelectRelationsSqlProp {
  mutativeQueriesSelectRelationsState?: MutativeQueriesSelectRelationsSqlState;
}

export interface MutativeQueriesSelectRelationsSqlState {
  query: IsQuery;
  value?: MutativeQueriesSelectRelationsValue;
}

export interface MutativeQueriesSelectRelationsValue {
  [K: string]: IsQuery;
}

export const newMutativeQueriesSelectRelationsSqlState = (
  query: ToSQLQuery,
): MutativeQueriesSelectRelationsSqlState | undefined =>
  query.q.selectRelation && {
    query,
  };

export const setMutativeQueriesSelectRelationsSqlState = (
  d: MutativeQueriesSelectRelationsSqlState,
  as: string,
  rel: IsQuery,
) => {
  (d.value ??= {})[as] = rel;
};

export const handleInsertAndUpdateSelectRelationsSqlState = (
  ctx: ToSQLCtx,
  state: MutativeQueriesSelectRelationsSqlState | undefined,
) => {
  if (state) {
    ctx.topCtx.mutativeQueriesSelectRelationsSqlState = state;
  }
};

// `orderSql` can refer to any column by its name. Only the beginning is compared,
// because a number is added to the end of a name that is also selected.
const hasColumnStartingWith = (
  shapes: Record<string, Column.QueryColumns> | undefined,
  start: string,
): boolean => {
  for (const as in shapes) {
    const shape = shapes[as];
    for (const key in shape) {
      // `exists` and raw SQL without a type have no column
      const name = (shape[key] as Column | undefined)?.data?.name;
      if (key.startsWith(start) || name?.startsWith(start)) return true;
    }
  }
  return false;
};

export const handleDeleteSelectRelationsSqlState = (
  ctx: ToSQLCtx,
  query: ToSQLQuery,
  relationSelectState: MutativeQueriesSelectRelationsSqlState | undefined,
):
  | {
      join: JoinItem;
      joinedShape: string;
      movedWhereToCte: boolean;
      whereCheck: WhereCheck;
      addReturning: string;
    }
  | undefined => {
  const selectRelations = relationSelectState?.value;
  if (!selectRelations) return;

  const selectPrimaryKeysQuery = prepareSubQueryForSql(query, _clone(query));
  selectPrimaryKeysQuery.q.valuesJoinedAs = undefined;
  const whereCheck: WhereCheck = (selectPrimaryKeysQuery.q.whereCheck = {});

  const primaryKeys = requirePrimaryKeys(
    query as Query,
    'primary keys are required for selecting relation in delete',
  );

  _addToHookSelect(selectPrimaryKeysQuery, primaryKeys, true);

  const hookSelect = selectPrimaryKeysQuery.q.hookSelect as HookSelect;
  const queryAs = getQueryAs(query);

  // `selectSql` can return the same value for several records,
  // so select and compare the stored values of the key. The value of `selectSql`
  // stays selected, because `orderSql` can refer to it.
  // Except for `distinct()` and `group`, where an added column changes the result
  // or fails, and `union`, `from`, and `with` that has the name of the table,
  // where the stored values can be unavailable.
  const { q } = selectPrimaryKeysQuery;
  const matchStored =
    !(q.distinct?.length === 0 || q.group || q.union || q.from) &&
    !ctx.topCtx.q?.withShapes?.[q.nameInDb || (query.table as string)] &&
    primaryKeys.some((key) => (query.shape[key] as Column).data.selectSql);

  // keys of `hookSelect`, and what `delete` compares them with
  const matchKeys = primaryKeys.map((key): [string, string | Expression] => {
    if (!matchStored) return [key, `${queryAs}.${key}`];

    let name = '#pk';
    while (
      hookSelect.has(name) ||
      hasColumnStartingWith({ [queryAs]: query.shape }, name) ||
      hasColumnStartingWith(q.joinedShapes, name) ||
      q.selectCache?.sql.includes(`"${name}"`)
    ) {
      name += '_';
    }

    const { data } = query.shape[key] as Column;
    const sql = `"${queryAs}".${quoteIdentifier(data.name || key)}`;
    hookSelect.set(name, { select: { sql }, notLoaded: true });
    // inside `select` or `json`, SQL of the selected columns is already built
    if (q.selectCache) {
      q.selectCache = {
        ...q.selectCache,
        sql: `${q.selectCache.sql}, ${sql} "${name}"`,
      };
    }

    return [name, new RawSql(sql)];
  });

  const { as: cteAs } = moveQueryToCte(
    ctx,
    selectPrimaryKeysQuery as unknown as SubQueryForSql,
    undefined,
    true,
  );

  const relKeys = Object.keys(selectRelations);

  const join: JoinItem = {
    type: 'JOIN',
    args: {
      w: cteAs,
      a: [
        Object.fromEntries(
          matchKeys.map(([name, value]) => [
            `${cteAs}.${hookSelect.get(name)?.as || name}`,
            value,
          ]),
        ),
      ],
    },
  };

  for (const relKey in selectRelations) {
    const rel = selectRelations[relKey] as Query;
    if (
      rel.q.returnType === 'oneOrThrow' ||
      rel.q.returnType === 'valueOrThrow'
    ) {
      ensureCTECount(ctx, cteAs, { jsonNotNull: relKey });
    }
  }

  return {
    join,
    joinedShape: cteAs,
    movedWhereToCte: true,
    whereCheck,
    addReturning: relKeys.map((key) => `${cteAs}."${key}"`).join(', '),
  };
};

export const setMutativeQueriesSelectRelationsStateOnSql = (
  ctx: ToSQLCtx,
  sql: MutativeQueriesSelectRelationsSqlProp,
) => {
  sql.mutativeQueriesSelectRelationsState =
    ctx.topCtx.mutativeQueriesSelectRelationsSqlState;
};
