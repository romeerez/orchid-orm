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
  // names that a new CTE can't have
  names: RecordUnknown;
  // CTEs by name
  declared: Map<string, DeclaredCte>;
  // index in `append` of the CTE that is being built
  current?: number;
  // `WITH RECURSIVE`: all CTEs are visible to each other
  recursive?: boolean;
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

export const ctesToSql = (ctx: ToSQLCtx, ctes?: WithItems): void => {
  if (!ctes) return;

  // The main query collects CTEs from its direct sub-queries. Deeper queries have their own `WITH`.
  // A direct sub-query has its own `WITH` too when a deeper query that is already built has a CTE with the same name:
  // in the main query, this CTE would hide a table with this name from the deeper query.
  let main: TopToSqlCtx = ctx;
  while (main.topCtx && main.topCtx !== main) main = main.topCtx;
  if (
    !ctx.topCtx.collectsSubQueryCtes ||
    (ctx !== ctx.topCtx &&
      ctes.some(({ n }) => main.localCteNames?.has(n as string)))
  ) {
    // the same CTE may already be visible in an enclosing query
    ctes = ctes.filter(
      (item) =>
        typeof item.n !== 'string' ||
        findDeclaredCte(ctx, item.n)?.item !== item,
    );
    if (!ctes.length) return;

    for (const { n } of ctes) {
      (main.localCteNames ??= new Set()).add(n as string);
    }

    ctx = { ...ctx, topCtx: ctx };
  }

  const topCTE = (ctx.topCtx.topCTE ??= newTopCte(ctx));
  for (const item of ctes) {
    if (item.o?.recursive) topCTE.recursive = true;
    // only `WITH RECURSIVE` allows to refer to a CTE that is declared later
    if (typeof item.n === 'string') {
      topCTE.declared.set(item.n, { order: Infinity, item });
    }
  }

  for (const item of ctes) {
    // CTEs of a query that is in a CTE itself go before that CTE
    if (ctx !== ctx.topCtx && item.q?.q.type) {
      addTopCte('before', ctx, item.q, item.q.q.type, item.n);
    } else {
      addTopCteInternal('before', ctx, item, item.q?.q.type);
    }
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

  const { append, stack, declared, current } = topCTE;

  let target = place === 'before' && stack[stack.length - 1];
  if (!target) {
    append.push((target = []));
    topCTE.current = append.length - 1;
  }
  const index = topCTE.current as number;

  const prepend: string[] = [];
  stack.push(prepend);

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
