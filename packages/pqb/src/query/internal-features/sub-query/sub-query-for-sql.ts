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
  ): SubQueryForSql;
}

/**
 * A `before` hook bound to its sub-query.
 */
interface SubQueryBeforeHook extends QueryBeforeHook {
  subQueryHook: QueryBeforeHook;
}

export const isSubQueryBeforeHook = (
  hook: QueryBeforeHook,
): hook is SubQueryBeforeHook => 'subQueryHook' in hook;

export const prepareSubQueryForSql: PrepareSubQueryForSql = (
  mainQuery,
  subQuery,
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

    beforeAction?.forEach((hook) => {
      if (!newSet.has(hook)) {
        newSet.add(hook);
        filteredHooks.push(
          Object.assign(() => hook(subQuery as never), { subQueryHook: hook }),
        );
      }
    });
    deeperHooks?.forEach((boundHook) => {
      if (!newSet.has(boundHook.subQueryHook)) {
        newSet.add(boundHook.subQueryHook);
        filteredHooks.push(boundHook);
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
