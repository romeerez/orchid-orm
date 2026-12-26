import { emptyObject, RecordUnknown, setFreeAlias } from '../../../utils';
import { Expression } from '../../expressions/expression';
import { toSql, ToSQLCtx } from '../../sql/to-sql';
import { QueryData, WithItems } from '../../query-data';
import { Column } from '../../../columns';
import { SubQueryForSql } from '../../internal-features/sub-query/sub-query-for-sql';
import { moveMutativeQueryToCteBase } from './move-mutative-query-to-cte-base.sql';
import { setMoveMutativeQueryToCte } from '../../../columns/operators';
import { getSqlText, SingleSql, SingleSqlItem } from '../../sql/sql';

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
  // prepend: false by default
  p?: boolean;
}

export interface CteOptions {
  columns?: string[];
  recursive?: true;
  materialized?: true;
  notMaterialized?: true;
}

export interface TopCTE {
  names: RecordUnknown;
  stack: string[][];
  append: string[][];
}

const newTopCte = (ctx: ToSQLCtx): TopCTE => ({
  names: { ...ctx.q.withShapes, ...ctx.q.joinedShapes },
  stack: [],
  append: [],
});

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

  for (const item of ctes) {
    const place = item.p ? 'before' : 'after';
    if (ctx !== ctx.topCtx && item.q?.q.type) {
      addTopCte(place, ctx, item.q, item.q.q.type, item.n);
    } else {
      addTopCteInternal(place, ctx, item, item.q?.q.type);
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
    sql: `${o.recursive ? 'RECURSIVE ' : ''}"${as}"${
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

  const target =
    (place === 'before' && topCTE.stack[topCTE.stack.length - 1]) ||
    (topCTE.append[topCTE.append.length] = []);

  const prepend: string[] = [];
  topCTE.stack.push(prepend);

  const sql = cteToSql(ctx, item, type, dontAddTableHook); // more ctes can be appended here

  target.push(...prepend, sql);

  topCTE.stack.pop();
};

export const addWithToSql = (
  ctx: ToSQLCtx,
  sql: SingleSql,
  isSubSql?: boolean,
): void => {
  if (!isSubSql && ctx.topCtx.topCTE?.append.length) {
    const sqls: string[] = [];
    for (const append of ctx.topCtx.topCTE.append) {
      sqls.push(...append);
    }

    sql.text = 'WITH ' + sqls.join(', ') + ' ' + sql.text;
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
