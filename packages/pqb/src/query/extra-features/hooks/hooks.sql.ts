import { ToSQLCtx, ToSQLQuery } from '../../sql/to-sql';
import { Column } from '../../../columns/column';
import {
  CteHooks,
  CteTableHook,
  EnsureCountItem,
  HookSelect,
  TableHook,
} from '../../basic-features/select/hook-select';
import { QueryData } from '../../query-data';
import { someQueryInFrom } from '../../basic-features/cte/cte.sql';
import { SelectItem } from '../../basic-features/select/select.sql';
import { RowToJsonExpression } from '../../basic-features/json/json.utils';
import { isExpression } from '../../expressions/expression';
import { ColumnRefExpression } from '../../expressions/column-ref-expression';
import { FnExpression } from '../../expressions/fn-expression';
import { SelectItemExpression } from '../../expressions/select-item-expression';

export type HookPurpose = 'Create' | 'Update' | 'Delete';

export const addTableHook = (
  ctx: ToSQLCtx,
  q: ToSQLQuery,
  data: QueryData,
  select?: HookSelect,
  hookPurpose?: HookPurpose,
  dontAddTableHook?: boolean,
): void => {
  if (data.ensureCount !== undefined && ctx.cteName) {
    const cteHooks = setCteHooks(ctx, true);
    (cteHooks.ensureCount ??= {})[ctx.cteName] = {
      count: data.ensureCount.expected,
      message: data.ensureCount.message,
    };
  }

  const afterCreate = data.afterCreate;
  const afterUpdate = data.afterUpdate;
  const afterSave = data.afterSave;
  const afterDelete = data.afterDelete;
  const afterCreateCommit = data.afterCreateCommit;
  const afterUpdateCommit = data.afterUpdateCommit;
  const afterSaveCommit = data.afterSaveCommit;
  const afterDeleteCommit = data.afterDeleteCommit;
  const throwOnNotFound =
    // Assuming that Create always returns a record, though needs to be cautions with onConflictDoNothing
    hookPurpose !== 'Create' &&
    (data.cteThrowOnNotFound ||
      data.returnType === 'oneOrThrow' ||
      data.returnType === 'valueOrThrow');

  const hasAfterHook =
    afterCreate ||
    afterUpdate ||
    afterSave ||
    afterDelete ||
    afterCreateCommit ||
    afterUpdateCommit ||
    afterSaveCommit ||
    afterDeleteCommit;

  if (
    !select &&
    !throwOnNotFound &&
    (!hasAfterHook || (!hookPurpose && data.hasInitAfterHooks))
  ) {
    return;
  }

  const tableHook: TableHook = {
    hookPurpose,
    select,
    afterCreate,
    afterUpdate,
    afterSave,
    afterDelete,
    afterCreateCommit,
    afterUpdateCommit,
    afterSaveCommit,
    afterDeleteCommit,
  };

  if (ctx.cteName && !dontAddTableHook) {
    if ((hookPurpose && hasAfterHook) || throwOnNotFound) {
      const shape: Column.Shape.Data = {};
      if (tableHook.select) {
        for (const key of tableHook.select.keys()) {
          shape[key] = q.shape[key] as unknown as Column.Pick.Data;
        }
      }

      const item: CteTableHook = {
        // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
        table: q.table!,
        shape,
        tableHook: tableHook,
        throwOnNotFound,
      };

      const hasSelect = throwOnNotFound || !!tableHook.select;
      const cteHooks = setCteHooks(
        ctx,
        hasSelect,
        !throwOnNotFound && data.hasInitAfterHooks,
      );
      (cteHooks.tableHooks ??= {})[ctx.cteName] ??= item;
    }
  } else if (ctx === ctx.topCtx || ctx.topCtx.q?.from || ctx.topCtx.q?.union) {
    // A sub-query must not replace the hook data of the main query,
    // except for queries with `from` or `union`: any of their sub-queries, even a joined one,
    // can affect which hidden columns are removed from the result (#1126).
    ctx.topCtx.tableHook = tableHook;
  }
};

export const setCteHooks = (
  ctx: ToSQLCtx,
  hasSelect: boolean,
  isInitHookOfRelation?: boolean,
): CteHooks => {
  const { topCtx } = ctx;
  if (
    hasSelect &&
    topCtx.selectList &&
    topCtx === topCtx.topCtx &&
    (!topCtx.cteHookTopNull ||
      (topCtx.cteHookTopNull === 'repeat' && !isInitHookOfRelation))
  ) {
    topCtx.selectList.push(getHookDataNullSql(topCtx.q as QueryData));
    topCtx.cteHookTopNull = 'added';
  }

  const cteHooks = (topCtx.cteHooks ??= {});
  if (hasSelect) {
    cteHooks.hasSelect = true;
    if (!isInitHookOfRelation) cteHooks.hasDirectSelect = true;
  }
  return cteHooks;
};

/**
 * The column for the data of hooks in rows of the main query.
 *
 * The db names both `NULL` and an unnamed SQL expression, such as `1 + 1`, as `?column?`.
 * When the query can select such an expression, the column gets a name to not replace it in the result.
 */
export const getHookDataNullSql = (q: QueryData): string =>
  hasMaybeUnnamed(q) ? 'NULL "hook data"' : 'NULL';

const hasMaybeUnnamed = (q: QueryData): boolean =>
  (q.union && !q.type) ||
  q.select?.some(isMaybeUnnamed) ||
  someQueryInFrom(q.from, hasMaybeUnnamed);

const isMaybeUnnamed = (item: SelectItem): boolean => {
  if (!isExpression(item)) return false;
  if (item.q.chain) return true;

  if (
    item instanceof SelectItemExpression ||
    item instanceof ColumnRefExpression
  ) {
    const data = item.result.value?.data;
    return !data || !!data.computed || !!data.selectSql;
  }

  // the db names the value of a function by the name of the function
  return !(item instanceof FnExpression || item instanceof RowToJsonExpression);
};

export const ensureCTECount = (
  ctx: ToSQLCtx,
  cteName: string,
  countItem: EnsureCountItem,
) => {
  (setCteHooks(ctx, true).ensureCount ??= {})[cteName] = countItem;
};
