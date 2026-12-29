import { ToSQLCtx, ToSqlValues, TopToSqlCtx } from '../../sql/to-sql';
import { CteItem, DeclaredCte, TopCTE } from './cte.sql';

/** Checks names of CTEs that a part of the source of `EXISTS` can see. */
export interface CteNameCheck {
  check(name: string): void;
  // index in `append` of the CTE that this part is in
  current?: number;
}

/** Checks if a CTE is visible to the CTE with the index `current`, or to the query itself. */
const isCteVisible = (
  { recursive }: TopCTE,
  { order }: DeclaredCte,
  current?: number,
): boolean => recursive || current === undefined || order < current;

/**
 * Finds a CTE that is visible to the SQL that is being built.
 *
 * @param isSqlName - `name` is the name in SQL, it can differ from the name in `with`
 */
export const findCte = (
  ctx: ToSQLCtx,
  name: string,
  isSqlName?: boolean,
): { as: string; item?: CteItem } | undefined => {
  let parent: TopToSqlCtx | undefined = ctx;
  let top: TopToSqlCtx;
  do {
    top = parent;

    const as = !isSqlName && top.cteNames?.get(name);
    if (as) return { as };

    if (top.topCTE) {
      const cte = top.topCTE.declared.get(name);
      if (cte && isCteVisible(top.topCTE, cte, top.topCTE.current)) {
        return { as: name, item: cte.item };
      }
    }
    // a raw SQL expression can have no parent context
    parent = top.topCtx as TopToSqlCtx | undefined;
  } while (parent && parent !== top);

  return;
};

/**
 * Adds a check of the names of CTEs that are visible to the source of `EXISTS`, if this source has `with`.
 * Another sub-query can add a CTE later, so the check runs when `WITH` of each enclosing query is complete.
 */
const addCteNameCheck = (ctx: ToSQLCtx, check: CteNameCheck['check']): void => {
  let parent: TopToSqlCtx | undefined = ctx;
  let top: TopToSqlCtx;
  let isInExists;
  do {
    top = parent;
    isInExists ||= top.cteNames;
    if (isInExists) {
      (top.cteNameChecks ??= []).push({ check, current: top.topCTE?.current });
    }
    // a raw SQL expression can have no parent context
    parent = top.topCtx as TopToSqlCtx | undefined;
  } while (parent && parent !== top);
};

/** Runs the checks when all CTEs of `WITH` are known. */
export const runCteNameChecks = (
  topCTE: TopCTE,
  checks: CteNameCheck[],
): void => {
  for (const [name, cte] of topCTE.declared) {
    // it's a generated name
    if (topCTE.names[name] === true) continue;

    for (const { check, current } of checks) {
      if (isCteVisible(topCTE, cte, current)) check(name);
    }
  }
};

/** Makes the query throw if a CTE hides the table from the source of `EXISTS`. */
export const checkTableIsNotHidden = (
  ctx: ToSQLCtx,
  quotedTable: string,
): void =>
  addCteNameCheck(ctx, (name) => {
    if (quotedTable === `"${name}"`) {
      throw new Error(
        `CTE "${name}" hides the table that \`whereExists\` reads. Give the CTE another name`,
      );
    }
  });

/**
 * Makes the query throw if user SQL in the source of `EXISTS` could read another table or CTE,
 * because a CTE has another name in SQL, or because another part of the query has a CTE.
 * Names in the SQL aren't parsed, so it throws even if the SQL doesn't use the name of the CTE.
 */
export const checkRawSqlScope = (ctx: ToSqlValues): void => {
  let parent = ctx as ToSQLCtx | undefined;
  let top: ToSQLCtx;
  let visible: Set<string> | undefined;
  do {
    top = parent as ToSQLCtx;
    if (top.cteNames) {
      visible ??= new Set();
      for (const [name, as] of top.cteNames) {
        if (findCte(ctx as ToSQLCtx, name)?.as !== name) throwRawSqlError();
        visible.add(name);
        visible.add(as);
      }
    }
    // a raw SQL expression can have no parent context
    parent = top.topCtx as ToSQLCtx | undefined;
  } while (parent && parent !== top);

  if (visible) {
    addCteNameCheck(ctx as ToSQLCtx, (name) => {
      if (!visible.has(name)) throwRawSqlError();
    });
  }
};

const throwRawSqlError = (): never => {
  throw new Error(
    'Cannot use raw SQL in a query with CTEs that is passed to `whereExists` or `whereNotExists`. Replace raw SQL with a typed query',
  );
};
