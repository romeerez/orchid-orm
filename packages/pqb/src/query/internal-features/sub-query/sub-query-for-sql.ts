import { concatOptionalArrays } from '../../../utils';
import { pushQueryArrayImmutable } from '../../query.utils';
import {
  pushQueryValueImmutable,
  QueryBeforeHook,
  QueryData,
} from '../../query-data';
import { ToSQLQuery } from '../../sql/to-sql';
import { setPrepareSubQueryForSql } from '../../../columns/operators';
import { setRawSqlPrepareSubQueryForSql } from '../../expressions/raw-sql';
import { PickQueryQ } from '../../pick-query-types';

export interface SubQueryForSql extends ToSQLQuery {
  __forSql: true;
}

export interface HasBeforeAndBeforeSet {
  before?: QueryBeforeHook[];
  beforeSet?: QueryData['beforeSet'];
}

export interface ArgWithBeforeAndBeforeSet {
  q: HasBeforeAndBeforeSet;
}

export interface PrepareSubQueryForSqlArg extends PickQueryQ {
  dynamicBefore?: boolean;
}

export interface PrepareSubQueryForSql {
  (
    mainQuery: ArgWithBeforeAndBeforeSet,
    subQuery: PrepareSubQueryForSqlArg,
    // the sub-query writes to a relation as a part of the main query
    isNestedWrite?: boolean,
  ): SubQueryForSql;
}

/**
 * A `before` hook bound to its sub-query.
 */
interface SubQueryBeforeHook extends QueryBeforeHook {
  subQueryHook: QueryBeforeHook;
  isNestedWrite?: boolean;
}

export const isSubQueryBeforeHook = (
  hook: QueryBeforeHook,
): hook is SubQueryBeforeHook => 'subQueryHook' in hook;

export const prepareSubQueryForSql: PrepareSubQueryForSql = (
  mainQuery,
  subQuery,
  isNestedWrite,
) => {
  // used in DynamicRawSql because it doesn't know what callbacks does it need before executing
  if (subQuery.dynamicBefore) {
    pushQueryValueImmutable(mainQuery as never, 'dynamicBefore', subQuery.q);
    return subQuery as never;
  }

  const beforeAction = subQuery.q.type
    ? subQuery.q.type === 'insert'
      ? subQuery.q.beforeCreate
      : subQuery.q.type === 'update'
        ? subQuery.q.beforeUpdate
        : subQuery.q.type === 'upsert'
          ? subQuery.q.upsertUpdate && subQuery.q.updateData
            ? concatOptionalArrays(
                subQuery.q.beforeUpdate,
                subQuery.q.beforeCreate,
              )
            : subQuery.q.beforeCreate
          : subQuery.q.type === 'delete'
            ? subQuery.q.beforeDelete
            : undefined
    : undefined;

  // hooks of deeper sub-queries are already bound to their own queries
  const deeperHooks = concatOptionalArrays(
    subQuery.q.before,
    // an upsert in a sub-query runs both phases in one SQL statement
    subQuery.q.upsertCreateBefore,
  )?.filter(isSubQueryBeforeHook);
  if (beforeAction || deeperHooks?.length) {
    const newSet = new Set(mainQuery.q.beforeSet);
    const filteredHooks: SubQueryBeforeHook[] = [];

    // Each nested write needs its own values from the hook. Other sub-queries
    // can be prepared several times or be dropped from the SQL later,
    // so they share one call.
    beforeAction?.forEach((hook) => {
      if (isNestedWrite || !newSet.has(hook)) {
        newSet.add(hook);
        filteredHooks.push(
          Object.assign(() => hook(subQuery as never), {
            subQueryHook: hook,
            isNestedWrite,
          }),
        );
      }
    });
    deeperHooks?.forEach((boundHook) => {
      if (
        (isNestedWrite && boundHook.isNestedWrite) ||
        !newSet.has(boundHook.subQueryHook)
      ) {
        newSet.add(boundHook.subQueryHook);
        filteredHooks.push(
          isNestedWrite || !boundHook.isNestedWrite
            ? boundHook
            : // it is nested in the sub-query, but not in the main query
              Object.assign(boundHook.bind(undefined), {
                subQueryHook: boundHook.subQueryHook,
              }),
        );
      }
    });

    if (filteredHooks.length) {
      mainQuery.q.beforeSet = newSet;
      pushQueryArrayImmutable(mainQuery as PickQueryQ, 'before', filteredHooks);
    }
  }

  return subQuery as never;
};

setPrepareSubQueryForSql(prepareSubQueryForSql);
setRawSqlPrepareSubQueryForSql(prepareSubQueryForSql);
