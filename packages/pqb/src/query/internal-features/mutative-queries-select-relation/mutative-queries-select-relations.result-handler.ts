import { Query } from '../../query';
import {
  MutativeQueriesSelectRelationsSqlProp,
  MutativeQueriesSelectRelationsSqlState,
  MutativeQueriesSelectRelationsValue,
} from './mutative-queries-select-relations.sql';
import { _clone } from '../../basic-features/clone/clone';
import { requirePrimaryKeys } from '../../query-columns/primary-keys';
import { RecordUnknown, setFreeAlias } from '../../../utils';
import { SelectAsValue } from '../../basic-features/select/select.sql';
import { HookSet } from '../../extra-features/hooks/hook-sets';
import { isSubQueryBeforeHook } from '../sub-query/sub-query-for-sql';
import { maybeWrappedThen, ThenSavepointState } from '../../then/then';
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
  renames?: Map<string, string>,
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
  renames?: Map<string, string>,
  hookSets?: HookSet[],
): Promise<void> => {
  const q = state.query as Query;

  const primaryKeys = requirePrimaryKeys(
    q,
    'Cannot select a relation of a table that has no primary keys',
  );
  // clone the mutating query, because it can run again
  const selectQuery = _clone(q);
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

  // Find the records only by primary keys. After the mutation, they may not match the conditions of the query,
  // and sub-queries in the conditions can be mutative.
  selectQuery.q.and = selectQuery.q.or = selectQuery.q.scopes = undefined;
  const records = result as RecordUnknown[];
  if (primaryKeys.length > 1 && records.length > 1) {
    // `IN` for each key would also find records with other combinations of the keys,
    // and `IN` for all keys exceeds the stack depth limit of the database on thousands of records.
    selectQuery.q.or = records.map((row) =>
      primaryKeys.map((key) => ({ [key]: { in: [row[key]] } })),
    );
  } else {
    selectQuery.q.and = primaryKeys.map((key) => ({
      [key]: { in: records.map((row) => row[key]) },
    }));
  }

  const relationsSelect = state.value as Record<string, Query>;

  const selectAs: SelectAsValue = { ...relationsSelect };

  // the mutation result has primary keys parsed by column parsers,
  // while the cloned parsers can have a parser of a value selected under a primary key name
  const { parsers, defaultParsers } = selectQuery.q;
  if (parsers) selectQuery.q.parsers = { ...parsers };

  const relationKeyAliases = primaryKeys.map((key) => {
    const as = setFreeAlias(selectAs, key, key);
    setParserToQuery(selectQuery.q, as, defaultParsers?.[key]);
    return as;
  });

  selectQuery.q.select = [{ selectAs }];

  const relationsResult = (await maybeWrappedThen.call(
    selectQuery,
    undefined,
    undefined,
    savepointState,
  )) as RecordUnknown[];

  for (const row of records) {
    const relationRow = relationsResult.find((relationRow) => {
      return !primaryKeys.some(
        (key, i) => relationRow[relationKeyAliases[i]] !== row[key],
      );
    });
    if (relationRow) {
      for (const key in relationsSelect) {
        row[key] = relationRow[key];
      }
    }
  }

  // when relation is loaded under the same key as a transient primary key:
  // no need to rename it because the relation was already loaded under the key name.
  if (renames) {
    for (const key in relationsSelect) {
      renames.delete(key);
    }
  }
};
