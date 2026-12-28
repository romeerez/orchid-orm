import { QueryData } from '../../query-data';
import { ToSQLCtx, ToSQLQuery } from '../../sql/to-sql';
import { getQueryAs } from '../as/as';
import { getJoinAs, JoinItemArgs } from '../join/join.sql';
import { emptyArray } from '../../../utils';
import { isExpression } from '../../expressions/expression';
import { forEachHookSelect, SelectItem } from './select.sql';

// A dependency is an item that the ORM adds to SELECT to compute a runtime
// computed column. A record of a joined table, such as `person.*`, must not have
// it. The functions below find the names of such items.

/**
 * Returns the names of dependencies in the row of the joined `table`.
 *
 * Several joins can have the same SQL, and only one of them is rendered then.
 * A column that is a dependency in one of them can be selected in another, so
 * it returns only the names that are dependencies in all of them.
 */
export const getJoinedRecordDeps = (
  ctx: ToSQLCtx,
  table: string,
): string[] | undefined => {
  const query = ctx.selectOf;

  // A mutation can be rendered without its joins, such as an `update` with
  // nothing to set. Then the name can belong to another table.
  if (!query?.join || query.type) return;

  let deps: string[] | undefined;
  for (const { args } of query.join) {
    const other = getJoinDeps(query, table, args);
    if (!other) continue;
    deps = deps ? deps.filter((name) => other.includes(name)) : other;
  }
  return deps?.length ? deps : undefined;
};

/**
 * Returns the names of dependencies that one join adds to the row of `table`,
 * or `undefined` when it's a join of another table.
 *
 * It looks at the query that is rendered in JOIN. Its SELECT can have columns
 * that are missing in the shape of a join callback.
 */
const getJoinDeps = (
  query: QueryData,
  table: string,
  args: JoinItemArgs,
): string[] | undefined => {
  if (getJoinAs(query, args) !== table) return;

  if ('l' in args) return getRecordDeps(args.l) || emptyArray;

  if ('w' in args) {
    if ('r' in args && args.s) {
      return getRecordDeps(args.r as ToSQLQuery) || emptyArray;
    }
    const cte = query.with?.find((item) => item.n === table);
    const deps = cte?.q && getRecordDeps(cte.q);
    if (!deps) return emptyArray;
    // A column list can assign the name of a dependency to a visible
    // output. Leave those names alone, including columns: true.
    const columns = cte.o?.columns;
    if (!columns) return deps;
    // PostgreSQL may have truncated a longer identifier to a dependency key.
    if (columns.some((name) => Buffer.byteLength(name) > 63)) return emptyArray;
    return deps.filter((name) => !columns.includes(name));
  }

  // without a sub-query the row has only the columns of the table
  const joined =
    's' in args && args.s && (('j' in args ? args.j : args.q) as ToSQLQuery);
  return (joined && getRecordDeps(joined)) || emptyArray;
};

/**
 * Returns the names of dependencies in the SELECT of a query. An item that the
 * user selected isn't a dependency, even if a computed column uses it too.
 */
const getRecordDeps = (table: ToSQLQuery): string[] | undefined => {
  const { q } = table;
  if (q.type || q.selectCache) return;
  if (q.union) {
    // All arms must agree on the same suffix of added columns.
    const deps = getRecordDeps(q.union.b);
    if (!deps) return;
    for (const { a } of q.union.u) {
      if (isExpression(a)) return;
      const other = getRecordDeps(a);
      if (
        other?.length !== deps.length ||
        deps.some((name, i) => other[i] !== name)
      ) {
        return;
      }
    }
    return deps;
  }

  let deps: string[] | undefined;
  if (q.selectedComputeds && q.hookSelect) {
    const as = getQueryAs(table);
    forEachHookSelect(
      table,
      q,
      as && `"${as}"`,
      q.hookSelect,
      (_column, item, _, name, reuse) => {
        if (!reuse && typeof item.select === 'string') (deps ??= []).push(name);
      },
    );
  }

  // A star can forward the dependencies of a single source. Don't
  // follow it through a projection that adds any real columns.
  const { from, select } = q;
  if (
    !q.selectAllColumns &&
    from &&
    typeof from === 'object' &&
    !Array.isArray(from) &&
    !isExpression(from) &&
    (!select || (select.includes('*') && select.every(isStarOrRuntime)))
  ) {
    const inner = getRecordDeps(from);
    if (inner) return deps ? [...inner, ...deps] : inner;
  }
  return deps;
};

/**
 * Checks if the selected item is `*`, or only runtime computed columns with
 * aliases: these add nothing to SQL.
 */
const isStarOrRuntime = (item: SelectItem) =>
  item === '*' ||
  (item &&
    typeof item === 'object' &&
    'selectAs' in item &&
    !Object.values(item.selectAs).some(Boolean));
