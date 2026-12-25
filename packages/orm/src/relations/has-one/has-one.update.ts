import {
  _appendQuery,
  _clone,
  _queryDelete,
  _queryInsert,
  _queryUpdate,
  _queryUpsert,
  _queryWhere,
  _queryWhereIn,
  ColumnsShape,
  CreateSelf,
  getPrimaryKeys,
  noop,
  prepareSubQueryForSql,
  RawSql,
  RecordUnknown,
  UpdateSelf,
} from 'pqb/internal';
import { Query } from 'pqb';
import {
  makeNestedUpdateRelationIds,
  makeNestedUpdateUpsertData,
  NestedUpdateOneItem,
  selectCteColumnsSql,
  throwIfQueryReturnsAllForNestedUpdate,
} from '../common/utils';
import { State } from './has-one';

export const hasOneUpdate = (
  key: string,
  state: State,
  self: UpdateSelf,
  set: RecordUnknown,
): void => {
  const querySelf = self as unknown as Query;
  const params = set[key] as NestedUpdateOneItem;
  throwIfQueryReturnsAllForNestedUpdate(querySelf, params);

  const { primaryKeys, foreignKeys, query: relQuery } = state;
  if (
    params.create ||
    params.update ||
    params.upsert ||
    params.disconnect ||
    params.set ||
    params.delete
  ) {
    const ids = makeNestedUpdateRelationIds(
      querySelf,
      relQuery,
      primaryKeys,
      foreignKeys,
    );

    const setNulls: RecordUnknown = {};
    for (const foreignKey of foreignKeys) {
      setNulls[foreignKey] = null;
    }

    let setQuery: Query | undefined;
    let setConnectedAs: ((as: string) => void) | undefined;

    if (params.set && !params.create) {
      setQuery = _queryUpdate(
        _queryWhere(_clone(relQuery), [
          params.set as never,
        ]) as unknown as UpdateSelf,
        ids.setIds as never,
      ) as unknown as Query;
      setQuery.q.returnType = 'void';

      const relPrimaryKeys = getPrimaryKeys(relQuery);
      if (
        relPrimaryKeys.length &&
        // `RETURNING` would return the result of `selectSql` instead of the stored key
        !relPrimaryKeys.some(
          (key) => (relQuery.shape as ColumnsShape)[key].data.selectSql,
        )
      ) {
        // Do not disconnect a record that `set` connects:
        // its foreign key may be non-nullable.
        const connectedSql = new RawSql('');
        setQuery.q.select = relPrimaryKeys;
        _queryWhereIn(
          ids.existingRelQuery,
          true,
          relPrimaryKeys,
          connectedSql,
          true,
        );
        setConnectedAs = (as) => {
          connectedSql._sql = selectCteColumnsSql(as, relPrimaryKeys);
        };
      }
    }

    const nullifyOrDeleteQuery = (params.update
      ? _queryUpdate(
          ids.existingRelQuery as unknown as UpdateSelf,
          params.update as never,
        )
      : params.upsert
        ? _queryUpsert(
            ids.existingRelQuery,
            makeNestedUpdateUpsertData(params.upsert, ids.setIds),
          )
        : params.delete
          ? _queryDelete(ids.existingRelQuery)
          : _queryUpdate(
              ids.existingRelQuery as unknown as UpdateSelf,
              setNulls as never,
            )) as unknown as Query;

    nullifyOrDeleteQuery.q.returnType = 'void';

    // Collect disconnect hooks first, so the disconnected record keeps its hook values
    // when this update is used as a sub-query (#1144).
    prepareSubQueryForSql(querySelf, nullifyOrDeleteQuery, true);

    if (setQuery && setConnectedAs) {
      _appendQuery(querySelf, setQuery, noop, setConnectedAs);
    }

    _appendQuery(
      querySelf,
      nullifyOrDeleteQuery,
      ids.setAppendedAs,
      undefined,
      true,
    );

    if (params.create) {
      const createQuery = _queryInsert(
        _clone(relQuery) as unknown as CreateSelf,
        {
          ...params.create,
          ...ids.setIds,
        },
      ) as unknown as Query;

      _appendQuery(querySelf, createQuery, noop);
    } else if (setQuery && !setConnectedAs) {
      // without a usable primary key, both updates can target the same row (#1114)
      _appendQuery(querySelf, setQuery, noop);
    }
  }
};
