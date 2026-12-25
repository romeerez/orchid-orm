import { callWithThis, RecordUnknown } from '../../../utils';
import { Query } from '../../query';
import { QueryBeforeHook, QueryData } from '../../query-data';
import { Sql } from '../../sql/sql';

/**
 * Values that a `before` hook passed to `set`, and the query to set them in.
 *
 * They belong to one run of the query: other runs can use the same query object
 * at the same time.
 */
export interface HookSet {
  q: QueryData;
  key: 'hookCreateSet' | 'hookUpdateSet';
  set: RecordUnknown;
}

let currentHookSets: HookSet[] = [];

/**
 * Returns the list for the values of the hook that is being called.
 * The hook must take it before its first `await`.
 */
export const getCurrentHookSets = () => currentHookSets;

/**
 * Calls `before` hooks. Their `set` adds values to `hookSets`, the list of this
 * run.
 */
export const callBeforeHooks = (
  query: Query,
  hooks: QueryBeforeHook[],
  hookSets: HookSet[],
) => {
  // a hook can run another query, which calls its own hooks
  const previous = currentHookSets;
  currentHookSets = hookSets;
  try {
    return hooks.map(callWithThis, query);
  } finally {
    currentHookSets = previous;
  }
};

/**
 * Builds SQL with the values from `hookSets`.
 * They are removed from the queries right after that. Only the clone for the
 * second query of `upsert` keeps its `hookUpdateSet` until it finishes.
 */
export const toSqlWithHookSets = (
  query: Query,
  hookSets: HookSet[] | undefined,
): Sql => {
  if (!hookSets?.length) return query.toSQL(true);

  for (const { q, key, set } of hookSets) (q[key] ??= []).push(set);
  try {
    return query.toSQL(true);
  } finally {
    for (const { q, key } of hookSets) q[key] = undefined;
  }
};
