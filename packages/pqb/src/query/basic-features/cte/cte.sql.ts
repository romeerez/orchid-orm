import { emptyObject, RecordUnknown, setFreeAlias } from '../../../utils';
import { Expression } from '../../expressions/expression';
import { toSql, ToSQLCtx, ToSQLQuery, TopToSqlCtx } from '../../sql/to-sql';
import { QueryData, WithItems } from '../../query-data';
import { Column } from '../../../columns';
import { SubQueryForSql } from '../../internal-features/sub-query/sub-query-for-sql';
import { moveMutativeQueryToCteBase } from './move-mutative-query-to-cte-base.sql';
import { setMoveMutativeQueryToCte } from '../../../columns/operators';
import {
  getSqlText,
  quoteTableWithSchema,
  SingleSql,
  SingleSqlItem,
} from '../../sql/sql';
import { hasStaticDefaultSchema } from '../storage/storage';

export interface WithDataItem {
  table: string;
  shape: Column.QueryColumns;
}

export interface WithDataItems {
  [K: string]: WithDataItem;
}

export interface CteItem {
  // name
  n: string | ((as: string) => void);
  // options
  o?: CteOptions;
  // query
  q?: SubQueryForSql;
  // sql
  s?: Expression;
  // A recursive CTE that this one reads: it refers to itself, so it has to keep its name when it's moved to the main query.
  r?: CteItem;
}

export interface CteOptions {
  columns?: string[];
  recursive?: true;
  materialized?: true;
  notMaterialized?: true;
}

interface DeclaredCte {
  // The CTE is visible to CTEs that have a greater index in `append`.
  // The order starts at `Infinity`. A CTE inserted before another one gets that CTE's index minus one.
  order: number;
  // is set for a CTE from `with`
  item?: CteItem;
}

export interface TopCTE {
  // names that a new CTE can't have, `true` for generated names
  names: RecordUnknown;
  // CTEs by name
  declared: Map<string, DeclaredCte>;
  // index in `append` of the CTE that is being built
  current?: number;
  // `WITH RECURSIVE`: all CTEs are visible to each other
  recursive?: boolean;
  // original names of CTEs that have other names in the main query
  renamed?: string[];
  // While a CTE of a sub-query is being built: `WITH` of this sub-query, for names that are changed in the main query.
  // The CTE needs it too, because it's moved out of the sub-query.
  aliases?: TopCTE;
  stack: string[][];
  append: string[][];
}

const newTopCte = (ctx: ToSQLCtx): TopCTE => ({
  names: { ...ctx.q.withShapes, ...ctx.q.joinedShapes },
  declared: new Map(),
  stack: [],
  append: [],
});

/** Finds a CTE with this name that is visible to the SQL that is being built. */
const findDeclaredCte = (
  ctx: ToSQLCtx,
  name: string,
): DeclaredCte | undefined => {
  let parent: TopToSqlCtx | undefined = ctx;
  let top: TopToSqlCtx;
  do {
    top = parent;
    if (top.topCTE) {
      const { declared, current, recursive } = top.topCTE;
      const cte = declared.get(name);
      if (cte && (recursive || current === undefined || cte.order < current)) {
        return cte;
      }
    }
    // a raw SQL expression can have no parent context
    parent = top.topCtx as TopToSqlCtx | undefined;
  } while (parent && parent !== top);

  return;
};

/** Checks if a CTE with this name is visible to the SQL that is being built. */
export const isDeclaredCte = (ctx: ToSQLCtx, name: string): boolean =>
  !!findDeclaredCte(ctx, name);

/** Quotes the source table, omitting the default schema for a visible CTE. */
export const quoteSourceTable = (ctx: ToSQLCtx, query: ToSQLQuery): string =>
  query.q.schema === null && isDeclaredCte(ctx, query.table as string)
    ? `"${query.table}"`
    : quoteTableWithSchema(query);

export const getTopCteSize = ({
  topCtx: { topCTE },
}: ToSQLCtx): number | undefined => topCTE?.append.length;

export const setTopCteSize = ({ topCtx }: ToSQLCtx, size?: number) => {
  if (topCtx.topCTE) {
    if (size) {
      topCtx.topCTE.append.length = size;
    } else {
      topCtx.topCTE = undefined;
    }
  }
};

/** Adds a CTE to the `WITH` of the sub-query. It reads the CTE of the main query that has another name. */
const addCteAlias = (ctx: ToSQLCtx, item: CteItem, mainName: string) => {
  const { append, declared } = ((ctx as TopToSqlCtx).topCTE ??= newTopCte(ctx));
  const name = item.n as string;
  declared.set(name, { order: append.length, item });
  append.push([`"${name}" AS (SELECT * FROM "${mainName}")`]);
};

/** Checks if there is a CTE with raw SQL, also in queries of other CTEs. */
const hasRawCte = (ctes?: WithItems): boolean | undefined =>
  ctes?.some((item) => item.s || hasRawCte(item.q?.q.with));

/** Gets a name for a CTE in the main query, where the name of a table would hide this table from other sub-queries. */
const getMainCteName = (name: string): string => `${name}#`;

export const ctesToSql = (ctx: ToSQLCtx, ctes?: WithItems): void => {
  const { topCtx } = ctx;

  const aliases = ctx !== topCtx && ctx.cteName && topCtx.topCTE?.aliases;
  if (aliases) {
    (ctx as TopToSqlCtx).topCTE = {
      ...newTopCte(ctx),
      declared: new Map(aliases.declared),
      append: [...aliases.append],
    };
  }

  if (!ctes) return;

  // The main query collects CTEs from its direct sub-queries. Deeper queries have their own `WITH`.
  const isDirectSubQuery = topCtx.collectsSubQueryCtes && ctx !== topCtx;
  if (!topCtx.collectsSubQueryCtes) {
    ctes = ctes.filter((item) => {
      const { n: name } = item;
      if (typeof name !== 'string') return true;

      // the same CTE may already be visible in an enclosing query
      if (findDeclaredCte(ctx, name)?.item === item) return false;

      // or it may be in the main query with another name
      const mainName = getMainCteName(name);
      if (findDeclaredCte(ctx, mainName)?.item !== item) return true;

      addCteAlias(ctx, item, mainName);
      return false;
    });
    if (!ctes.length) return;

    ctx = { ...ctx, topCtx: ctx };
  }

  // CTEs with these names get other names in the main query. With the default schema, they can't hide a table.
  // Raw SQL can refer to the other CTEs by their names, so they have to keep them, even if they hide a table.
  const tableNames =
    isDirectSubQuery && !hasStaticDefaultSchema() && !hasRawCte(ctes)
      ? ctx.qb.internal.tableNames
      : undefined;

  const topCTE = (ctx.topCtx.topCTE ??= newTopCte(ctx));
  const { declared } = topCTE;
  for (const item of ctes) {
    const { n: name } = item;
    const rename = tableNames?.has(name as string);

    // only `WITH RECURSIVE` allows to refer to a CTE that is declared later
    if (item.o?.recursive && !rename) topCTE.recursive = true;

    if (rename) {
      (topCTE.renamed ??= []).push(name as string);
    }

    if (typeof name === 'string') {
      declared.set(rename ? getMainCteName(name) : name, {
        order: Infinity,
        item,
      });
    }
  }

  for (const item of ctes) {
    const name = item.n as string;
    if (tableNames?.has(name)) {
      const mainName = getMainCteName(name);
      addCte(
        ctx,
        item.o?.recursive ? { n: mainName, r: item } : { ...item, n: mainName },
      );
      addCteAlias(ctx, item, mainName);
    } else {
      addCte(ctx, item);
    }
  }
};

const addCte = (ctx: ToSQLCtx, item: CteItem): void => {
  // CTEs of a query that is in a CTE itself go before that CTE
  if (ctx !== ctx.topCtx && item.q?.q.type) {
    addTopCte('before', ctx, item.q, item.q.q.type, item.n);
  } else {
    addTopCteInternal('before', ctx, item, item.q?.q.type);
  }
};

export const cteToSqlGiveAs = (
  ctx: ToSQLCtx,
  item: CteItem,
  type: QueryData['type'],
  dontAddTableHook?: boolean,
): { as: string; sql: string } => {
  let inner: string;

  let as;
  if (typeof item.n === 'string') {
    as = item.n;
  } else {
    if (ctx === ctx.topCtx) {
      const topCTE = (ctx.topCtx.topCTE ??= newTopCte(ctx));
      as = setFreeAlias(topCTE.names, 'q', true);
      item.n(as);
    } else {
      // TODO
      throw new Error('not implemented yet');
    }
  }

  if (item.q) {
    inner = getSqlText(
      toSql(item.q, type, ctx.topCtx, true, as, undefined, dontAddTableHook),
    );
  } else if (item.r) {
    inner = `WITH RECURSIVE ${cteToSql(ctx, item.r, type)} SELECT * FROM "${item.r.n}"`;
  } else {
    inner = (item.s as Expression).toSQL(ctx.topCtx, `"${as}"`);
  }

  const o = item.o ?? (emptyObject as CteOptions);
  return {
    as,
    sql: `"${as}"${
      o.columns ? `(${o.columns.map((x) => `"${x}"`).join(', ')})` : ''
    } AS ${
      o.materialized
        ? 'MATERIALIZED '
        : o.notMaterialized
          ? 'NOT MATERIALIZED '
          : ''
    }(${inner})`,
  };
};

/**
 * Checks if the query, or the query in its `from`, has a direct write in `with` that has `after` hooks.
 * The count of columns in such a query can be wrong (#1184), and it must stay so until that is fixed:
 * some queries work only because two mistakes in the count compensate each other.
 */
export const hasDirectWriteWithHooks = ({
  with: ctes,
  from,
}: Pick<QueryData, 'with' | 'from'>): boolean =>
  ctes?.some(
    ({ q }) =>
      q?.q.type &&
      !q.q.hasInitAfterHooks &&
      (q.q.type === 'delete'
        ? q.q.afterDeleteSelect
        : (q.q.type !== 'update' && q.q.afterCreateSelect) ||
          (q.q.type !== 'insert' && q.q.afterUpdateSelect)),
  ) || someQueryInFrom(from, hasDirectWriteWithHooks);

export const someQueryInFrom = (
  from: QueryData['from'],
  check: (q: QueryData) => boolean,
): boolean =>
  Array.isArray(from)
    ? from.some((item) => someQueryInFrom(item, check))
    : typeof from === 'object' && 'q' in from && check(from.q as QueryData);

export const cteToSql = (
  ctx: ToSQLCtx,
  item: CteItem,
  type: QueryData['type'],
  dontAddTableHook?: boolean,
): string => cteToSqlGiveAs(ctx, item, type, dontAddTableHook).sql;

export const setFreeTopCteAs = (ctx: ToSQLCtx) => {
  const topCTE = (ctx.topCtx.topCTE ??= newTopCte(ctx));
  const as = setFreeAlias(topCTE.names, 'q', true);
  topCTE.names[as] = true;
  return as;
};

export const addTopCteSql = (
  ctx: ToSQLCtx,
  as: string | undefined,
  sql: string,
): string => {
  const topCTE = (ctx.topCtx.topCTE ??= newTopCte(ctx));

  as ??= setFreeAlias(topCTE.names, 'q', true);
  topCTE.names[as] = true;

  const target =
    topCTE.stack[topCTE.stack.length - 1] ||
    (topCTE.append[topCTE.append.length] = []);

  target.push(as + ' AS (' + sql + ')');
  return as;
};

export const addTopCte = (
  place: 'before' | 'after',
  ctx: ToSQLCtx,
  q: SubQueryForSql,
  type: QueryData['type'],
  as?: string | ((as: string) => void),
  dontAddTableHook?: boolean,
): string => {
  const topCTE = (ctx.topCtx.topCTE ??= newTopCte(ctx));

  if (typeof as !== 'string') {
    const name = setFreeAlias(topCTE.names, 'q', true);

    if (as) {
      as(name);
    }

    as = name;
  }

  addTopCteInternal(place, ctx, { n: as, q }, type, dontAddTableHook);

  return as;
};

const addTopCteInternal = (
  place: 'before' | 'after',
  ctx: ToSQLCtx,
  item: CteItem,
  type: QueryData['type'],
  dontAddTableHook?: boolean,
) => {
  const topCTE = (ctx.topCtx.topCTE ??= newTopCte(ctx));

  const { append, stack, declared, current, aliases } = topCTE;

  let target = place === 'before' && stack[stack.length - 1];
  if (!target) {
    append.push((target = []));
    topCTE.current = append.length - 1;
  }
  const index = topCTE.current as number;

  const prepend: string[] = [];
  stack.push(prepend);
  topCTE.aliases =
    ctx !== ctx.topCtx && ctx.topCtx.collectsSubQueryCtes
      ? (ctx as TopToSqlCtx).topCTE
      : undefined;

  const sql = cteToSql(ctx, item, type, dontAddTableHook); // more ctes can be appended here

  target.push(...prepend, sql);

  stack.pop();

  if (typeof item.n === 'string') {
    // with the same index as the current CTE, it goes before that CTE and is visible to it
    declared.set(item.n, {
      order: index === current ? index - 1 : index,
      item: declared.get(item.n)?.item,
    });
  }
  topCTE.current = current;
  topCTE.aliases = aliases;
};

export const addWithToSql = (
  ctx: ToSQLCtx,
  sql: SingleSql,
  isSubSql?: boolean,
): void => {
  const { topCTE, cteHooks } = isSubSql ? (ctx as TopToSqlCtx) : ctx.topCtx;
  if (topCTE?.append.length) {
    // only the main query can return the data for hooks and checks
    if (isSubSql && cteHooks) {
      throw new Error(
        "Cannot run `after` hooks or check for missing records in a sub-query's `WITH` clause",
      );
    }

    const { names, declared } = topCTE;
    const repeated = topCTE.renamed?.find(
      (name) => names[name] === true || declared.has(name),
    );
    // PostgreSQL throws this for equal names, but one of these CTEs has another name here
    if (repeated) {
      throw new Error(`WITH query name "${repeated}" specified more than once`);
    }

    const sqls: string[] = [];
    for (const append of topCTE.append) {
      sqls.push(...append);
    }

    const recursive = topCTE.recursive ? 'RECURSIVE ' : '';
    sql.text = `WITH ${recursive}${sqls.join(', ')} ${sql.text}`;
  }
};

export const composeCteSingleSql = (ctx: ToSQLCtx): SingleSqlItem => {
  const result = {
    text: ctx.sql.join(' '),
    values: ctx.values,
  };
  addWithToSql(ctx, result);
  return result;
};

export interface MoveMutativeQueryToCte {
  (ctx: ToSQLCtx, query: SubQueryForSql): string;
}

export const moveMutativeQueryToCte: MoveMutativeQueryToCte = (ctx, query) => {
  const { makeSql } = moveMutativeQueryToCteBase(toSql, ctx, query);
  return makeSql(true);
};

setMoveMutativeQueryToCte(moveMutativeQueryToCte);
