import { SelectItemExpression } from '../../expressions/select-item-expression';
import { ToSql, ToSQLCtx } from '../../sql/to-sql';
import { SubQueryForSql } from '../../internal-features/sub-query/sub-query-for-sql';
import { addTopCte } from './cte.sql';
import { _clone } from '../clone/clone';
import { getShapeFromSelect } from '../select/select.utils';
import { getQueryAs } from '../as/as';
import { getSqlText } from '../../sql/sql';
import { QueryType } from '../../query-data';

export const moveQueryToCte = (
  ctx: ToSQLCtx,
  query: SubQueryForSql,
  type: QueryType,
  dontAddTableHook?: boolean,
): {
  as: string;
  makeSelectList(isSubSql?: boolean): string[];
} => {
  const { returnType } = query.q;
  const throwOnNotFound = returnType === 'valueOrThrow';

  let valueAs: string | undefined;
  if (
    returnType === 'value' ||
    returnType === 'valueOrThrow' ||
    returnType === 'pluck'
  ) {
    const first = query.q.select![0];
    if (
      first instanceof SelectItemExpression &&
      typeof first.item === 'string'
    ) {
      const columnName = first.result.value?.data.name;
      // A value query from `get` must expose its app-side key from the CTE,
      // otherwise named columns return their db name and the outer CTE select cannot reference them.
      if (columnName && columnName !== first.item) {
        query = _clone(query) as unknown as SubQueryForSql;
        query.q.returnType = 'one';
        query.q.select = [{ selectAs: { [first.item]: first } }];
        if (throwOnNotFound && query.q.type !== 'upsert') {
          query.q.cteThrowOnNotFound = true;
        }
      }
      valueAs = first.item;
    } else {
      query = _clone(query) as unknown as SubQueryForSql;
      query.q.returnType = 'one';
      query.q.select = [{ selectAs: { value: query.q.select![0] as never } }];
      // only `union` checks this, other queries return `undefined`
      if (throwOnNotFound && type !== 'upsert' && ctx.topCtx.q?.union) {
        query.q.cteThrowOnNotFound = true;
      }
      valueAs = 'value';
    }
  }

  const as = addTopCte('before', ctx, query, type, undefined, dontAddTableHook);

  const makeSelectList = (isSubSql?: boolean) => {
    const list: string[] = [];

    let selectedCount = 0;
    if (valueAs) {
      selectedCount = 1;
      list.push(`"${as}"."${valueAs}"`);
    } else if (returnType !== 'void') {
      const shape = getShapeFromSelect(query, true);
      const keys = Object.keys(shape);
      selectedCount = keys.length;
      list.push(...keys.map((key) => `"${as}"."${key}"`));
    }

    if (!isSubSql && ctx.topCtx.cteHooks?.hasSelect) {
      list.push('NULL::json');
      ctx.selectedCount = selectedCount;
    }

    return list;
  };

  return {
    as,
    makeSelectList,
  };
};

export const moveMutativeQueryToCteBase = (
  toSql: ToSql,
  ctx: ToSQLCtx,
  query: SubQueryForSql,
  type = query.q.type,
): {
  as: string;
  makeSql(isSubSql?: boolean): string;
} => {
  if (!query.q.type) {
    const as = getQueryAs(query);
    return {
      as,
      makeSql: () => getSqlText(toSql(query, query.q.type, ctx, true)),
    };
  }

  const { as, makeSelectList } = moveQueryToCte(ctx, query, type);

  return {
    as,
    // need to be called lazily for the upsert case because `ctx.cteHooks?.hasSelect` can change after the first query
    makeSql(isSubSql) {
      return 'SELECT ' + makeSelectList(isSubSql) + ` FROM "${as}"`;
    },
  };
};
