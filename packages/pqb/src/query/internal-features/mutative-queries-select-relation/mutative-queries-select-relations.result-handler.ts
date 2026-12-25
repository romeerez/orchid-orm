import { Query } from '../../query';
import {
  MutativeQueriesSelectRelationsSqlProp,
  MutativeQueriesSelectRelationsSqlState,
  MutativeQueriesSelectRelationsValue,
} from './mutative-queries-select-relations.sql';
import { _clone } from '../../basic-features/clone/clone';
import { requirePrimaryKeys } from '../../query-columns/primary-keys';
import { _unscope } from '../../extra-features/scope/scope';
import { getFreeAlias, RecordString, RecordUnknown } from '../../../utils';
import {
  SelectAsValue,
  SelectItem,
} from '../../basic-features/select/select.sql';
import { HookSet } from '../../extra-features/hooks/hook-sets';
import { isSubQueryBeforeHook } from '../sub-query/sub-query-for-sql';
import { maybeWrappedThen, ThenSavepointState } from '../../then/then';
import { pushQueryValueImmutable } from '../../query-data';
import { setParserToQuery } from '../../query-columns/query-column-parsers';

export const checkIfNeedResultAllForMutativeQueriesSelectRelations = (
  sql: MutativeQueriesSelectRelationsSqlProp,
): MutativeQueriesSelectRelationsValue | undefined => {
  return sql.mutativeQueriesSelectRelationsState?.value;
};

export const checkIfShouldReleaseSavepointForMutativeQueriesSelectRelations = (
  sql: MutativeQueriesSelectRelationsSqlProp,
): MutativeQueriesSelectRelationsValue | undefined => {
  return sql.mutativeQueriesSelectRelationsState?.value;
};

export const loadMutativeQueriesSelectRelations = (
  sql: MutativeQueriesSelectRelationsSqlProp,
  result: unknown,
  savepointState?: ThenSavepointState,
  renames?: RecordString,
  hookSets?: HookSet[],
): Promise<void> | undefined =>
  sql.mutativeQueriesSelectRelationsState?.value
    ? loadRelations(
        sql.mutativeQueriesSelectRelationsState,
        result,
        savepointState,
        renames,
        hookSets,
      )
    : undefined;

export const loadRelations = async (
  state: MutativeQueriesSelectRelationsSqlState,
  result: unknown,
  savepointState?: ThenSavepointState,
  renames?: RecordString,
  hookSets?: HookSet[],
): Promise<void> => {
  const q = state.query as Query;

  const primaryKeys = requirePrimaryKeys(
    q,
    'Cannot select a relation of a table that has no primary keys',
  );
  // clone the mutating query, because it can run again
  const selectQuery = _unscope(_clone(q), 'nonDeleted');
  // type = undefined makes it a select query
  selectQuery.q.type = undefined;
  // returnType = undefined: need to select full objects for this relations loading logic to work,
  // will be transformed to what user requested later.
  selectQuery.q.returnType = undefined;
  // the original query can contain mutative withs, need to strip them all for selecting
  selectQuery.q.with = undefined;
  selectQuery.q.appendQueries = undefined;
  // reuse the values from hooks of sub-queries, because the hooks already ran
  selectQuery.q.before = selectQuery.q.before?.filter(
    (hook) => !isSubQueryBeforeHook(hook),
  );
  selectQuery.q.firstQueryHookSets = hookSets;
  selectQuery.q.valuesJoinedAs = undefined;
  // hook select renames would swap a relation loaded under a primary key name with that key
  selectQuery.q.hookSelect = undefined;

  const matchSourceTableIds: RecordUnknown = {};
  for (const pkey of primaryKeys) {
    matchSourceTableIds[pkey] = {
      in: (result as RecordUnknown[]).map((row) => row[pkey]),
    };
  }
  pushQueryValueImmutable(selectQuery, 'and', matchSourceTableIds);

  const relationsSelect = state.value as Record<string, Query>;

  const selectAs: SelectAsValue = { ...relationsSelect };

  const select: SelectItem[] = [{ selectAs }];

  // the mutation result has primary keys parsed by column parsers,
  // while the cloned parsers can have a parser of a value selected under a primary key name
  const { parsers, defaultParsers } = selectQuery.q;
  if (parsers) selectQuery.q.parsers = { ...parsers };

  const relationKeyAliases = primaryKeys.map((key) => {
    let as = key;
    if (key in selectAs) {
      as = getFreeAlias(selectAs, key);
      selectAs[as] = key;
    } else {
      select.push(key);
    }
    setParserToQuery(selectQuery.q, as, defaultParsers?.[key]);
    return as;
  });

  selectQuery.q.select = select;

  const relationsResult = (await maybeWrappedThen.call(
    selectQuery,
    undefined,
    undefined,
    savepointState,
  )) as RecordUnknown[];

  for (const row of result as RecordUnknown[]) {
    const relationRow = relationsResult.find((relationRow) => {
      return !primaryKeys.some(
        (key, i) => relationRow[relationKeyAliases[i]] !== row[key],
      );
    });
    if (relationRow) {
      Object.assign(row, relationRow);
    }
  }

  // when relation is loaded under the same key as a transient primary key:
  // no need to rename it because the relation was already loaded under the key name.
  if (renames) {
    for (const key in relationsSelect) {
      if (key in renames) {
        delete renames[key];
      }
    }
  }
};
