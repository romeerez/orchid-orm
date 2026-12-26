import {
  _clone,
  _queryHookAfterCreate,
  _hookSelectColumns,
  _queryWhereIn,
  Column,
  CreateCtx,
  getForeignKeyTableNameInDb,
  getQueryAs,
  isQueryReturnsAll,
  pushQueryOnForOuter,
  RawSql,
  setQueryObjectValueImmutable,
  UpdateData,
  WhereArg,
  emptyObject,
  MaybeArray,
  PickQueryRelations,
  RecordUnknown,
  RelationConfigBase,
  PickQuerySelectableRelations,
  UpdateSelf,
  prepareSubQueryForSql,
  quoteIdentifier,
} from 'pqb/internal';
import { Query } from 'pqb';
import { HasOneNestedInsert } from '../has-one/has-one';
import { HasManyNestedInsert } from '../has-many/has-many.create';
import { ORMTableInput } from '../../orm-table/legacy-table';
import { RelationRefsOptions } from './options';

export interface NestedInsertOneItem {
  create?: NestedInsertOneItemCreate;
  connect?: NestedInsertOneItemConnect;
  connectOrCreate?: NestedInsertOneItemConnectOrCreate;
  upsert?: NestedUpdateUpsert;
}

export type NestedInsertOneItemCreate = RecordUnknown;
export type NestedInsertOneItemConnect = RecordUnknown;

export interface NestedInsertOneItemConnectOrCreate {
  where: WhereArg<PickQuerySelectableRelations>;
  create: RecordUnknown;
}

export interface NestedInsertManyItems {
  create?: NestedInsertManyCreate;
  connect?: NestedInsertManyConnect;
  connectOrCreate?: NestedInsertManyConnectOrCreate;
  upsert?: MaybeArray<NestedUpdateManyUpsert>;
}

export type NestedInsertManyCreate = RecordUnknown[];

export type NestedInsertManyConnect = WhereArg<PickQuerySelectableRelations>[];

export type NestedInsertManyConnectOrCreate =
  NestedInsertOneItemConnectOrCreate[];

export type NestedInsertItem = NestedInsertOneItem | NestedInsertManyItems;

export interface NestedUpdateOneItem {
  add?: MaybeArray<WhereArg<PickQuerySelectableRelations>>;
  disconnect?: boolean;
  set?: WhereArg<PickQuerySelectableRelations>;
  delete?: boolean;
  update?: UpdateData<UpdateSelf>;
  upsert?: {
    update: UpdateData<UpdateSelf>;
    create: RecordUnknown | (() => RecordUnknown);
  };
  create: RecordUnknown;
}

export interface NestedUpdateManyItems {
  add?: NestedUpdateManyAdd;
  disconnect?: NestedUpdateManyDisconnect;
  set?: NestedUpdateManySet;
  delete?: NestedUpdateManyDelete;
  update?: NestedUpdateManyUpdate;
  create: NestedUpdateManyCreate;
  upsert?: NestedUpdateManyUpsert;
}

export type NestedUpdateManyAdd = MaybeArray<
  WhereArg<PickQuerySelectableRelations>
>;

export type NestedUpdateManyDisconnect = MaybeArray<
  WhereArg<PickQuerySelectableRelations>
>;

export type NestedUpdateManySet = MaybeArray<
  WhereArg<PickQuerySelectableRelations>
>;

export type NestedUpdateManyDelete = MaybeArray<
  WhereArg<PickQuerySelectableRelations>
>;

export interface NestedUpdateManyUpdateItem {
  where: MaybeArray<WhereArg<PickQuerySelectableRelations>>;
  data: UpdateData<UpdateSelf>;
}

export type NestedUpdateManyUpdate = MaybeArray<NestedUpdateManyUpdateItem>;

export type NestedUpdateManyCreate = RecordUnknown[];

export interface NestedUpdateManyUpsert {
  findBy: PickQuerySelectableRelations;
  update: UpdateData<UpdateSelf>;
  create?: RecordUnknown | (() => RecordUnknown);
}

interface NestedUpdateSingleRecordParams {
  set?: unknown;
  create?: unknown;
  upsert?: unknown;
}

export interface NestedUpdateUpsert {
  update: UpdateData<UpdateSelf>;
  create?: RecordUnknown | (() => RecordUnknown);
}

export interface NestedUpdateRelationIds {
  existingRelQuery: Query;
  setIds: RecordUnknown;
  setAppendedAs: (as: string) => void;
}

export const throwIfQueryReturnsAllForNestedUpdate = (
  q: Query,
  params: NestedUpdateSingleRecordParams,
) => {
  if (!(params.set || params.create || params.upsert) || !isQueryReturnsAll(q))
    return;

  let key: 'set' | 'create' | 'upsert';
  if (params.set) {
    key = 'set';
  } else if (params.create) {
    key = 'create';
  } else {
    key = 'upsert';
  }

  throw new Error(`\`${key}\` option is not allowed in a batch update`);
};

const getNestedUpdateUpsertCreate = (upsert: NestedUpdateUpsert) => {
  if (typeof upsert.create === 'function') {
    return upsert.create();
  }

  return upsert.create || emptyObject;
};

export const makeNestedUpdateUpsertData = (
  upsert: NestedUpdateUpsert,
  setIds: RecordUnknown,
) => ({
  update: upsert.update,
  create: {
    ...getNestedUpdateUpsertCreate(upsert),
    ...setIds,
  },
});

/**
 * Runs all queries with a single `UNION ALL`, or separately if they are writes
 * that run hooks: `union` doesn't call `before` hooks of its parts.
 */
export const queryAll = async (queries: Query[]): Promise<unknown[]> => {
  const { q } = queries[0];
  return (q.type && (q.beforeUpdate || q.afterUpdateSelect)) ||
    (q.type === 'upsert' && (q.beforeCreate || q.afterCreateSelect))
    ? (await Promise.all(queries)).flat()
    : ((await queries[0].unionAll(...queries.slice(1))) as unknown[]);
};

/**
 * Checks if the data for creating or updating a record can write to other
 * tables: it has data of a relation, or a callback that returns a query.
 */
export const canHaveNestedWrites = (query: Query, data: RecordUnknown) => {
  for (const key in data) {
    if (key in query.relations || typeof data[key] === 'function') return true;
  }
  return false;
};

export const queryAllByIndex = async (queries: Query[], indexAs: string) => {
  const records = (await queryAll(queries)) as RecordUnknown[];
  const result: (RecordUnknown | undefined)[] = Array(queries.length);
  for (const record of records) {
    result[record[indexAs] as number] = record;
  }
  return result;
};

export const makeRawSqlPlaceholders = (length: number): RawSql[] => {
  return Array.from({ length }, () => new RawSql(''));
};

export const makeRawSqlPlaceholderRecord = (keys: string[]): RecordUnknown => {
  const placeholders = makeRawSqlPlaceholders(keys.length);
  const record: RecordUnknown = {};

  for (let i = 0; i < keys.length; i++) {
    record[keys[i]] = placeholders[i];
  }

  return record;
};

export const setRawSqlPlaceholdersFromCte = (
  placeholders: RawSql[],
  cte: string,
  primaryKeys: string[],
  rowIndex: number,
  count: number,
) => {
  for (let i = 0; i < placeholders.length; i++) {
    placeholders[i]._sql = selectCteColumnFromManySql(
      cte,
      primaryKeys[i],
      rowIndex,
      count,
    );
  }
};

export const setRawSqlPlaceholderRecordFromCte = (
  record: RecordUnknown,
  keys: string[],
  cte: string,
  primaryKeys: string[],
  rowIndex: number,
  count: number,
) => {
  setRawSqlPlaceholdersFromCte(
    keys.map((key) => record[key] as RawSql),
    cte,
    primaryKeys,
    rowIndex,
    count,
  );
};

export const getThroughRelation = (
  table: Query,
  through: string,
): RelationConfigBase => {
  return table.relations[through];
};

export const getSourceRelation = (
  throughRelation: RelationConfigBase,
  source: string,
): RelationConfigBase => {
  return (throughRelation.query as unknown as PickQueryRelations).relations[
    source
  ];
};

export const hasRelationHandleCreate = (
  q: Query,
  ctx: CreateCtx,
  items: RecordUnknown[],
  rowIndexes: number[],
  key: string,
  primaryKeys: string[],
  nestedInsert: HasOneNestedInsert | HasManyNestedInsert,
) => {
  q.q.wrapInTransaction = true;

  items.forEach((item, i) => {
    const value = item[key] as NestedInsertItem;
    if (
      (!value.create ||
        (Array.isArray(value.create) && value.create.length === 0)) &&
      (!value.connect ||
        (Array.isArray(value.connect) && value.connect.length === 0)) &&
      (!value.connectOrCreate ||
        (Array.isArray(value.connectOrCreate) &&
          value.connectOrCreate.length === 0)) &&
      (!('upsert' in value) ||
        !value.upsert ||
        (Array.isArray(value.upsert) && value.upsert.length === 0))
    )
      return;

    const store = ctx as unknown as {
      hasRelation?: Record<string, [number, NestedInsertItem][]>;
    };

    if (!store.hasRelation) store.hasRelation = {};

    const values = [rowIndexes[i], value] as [number, NestedInsertItem];

    if (store.hasRelation[key]) {
      store.hasRelation[key].push(values);
      return;
    }

    const relationData = [values];
    store.hasRelation[key] = relationData;

    _queryHookAfterCreate(q, primaryKeys, (rows, q) =>
      (nestedInsert as HasOneNestedInsert)(
        q,
        relationData.map(([rowIndex, data]) => [
          rows[rowIndex],
          data as NestedInsertOneItem,
        ]),
      ),
    );
  });
};

/**
 * Prepares the parent query that supplies foreign key values for a related insert.
 */
export const prepareInsertFromParent = (
  relationQuery: Query,
  parentQuery: Query,
): ReturnType<typeof prepareSubQueryForSql> =>
  // in a `select` callback, the parent is the outer query, which runs its hooks itself
  parentQuery.q.subQuery === 1
    ? (parentQuery as never)
    : prepareSubQueryForSql(relationQuery, parentQuery);

export function joinHasThrough(
  q: Query,
  baseQuery: Query,
  joiningQuery: Query,
  throughRelation: RelationConfigBase,
  sourceRelation: RelationConfigBase,
): Query {
  return q.whereExists(
    throughRelation.joinQuery(
      throughRelation.query as never,
      baseQuery as never,
    ) as never,
    (() => {
      const as = getQueryAs(joiningQuery);
      return sourceRelation.joinQuery(
        (sourceRelation.query as Query).as(as),
        throughRelation.query as never,
      );
    }) as never,
  );
}

export function joinHasRelation(
  baseQuery: Query,
  joiningQuery: Query,
  primaryKeys: string[],
  foreignKeys: string[],
  len: number,
) {
  const baseAs = getQueryAs(baseQuery);

  const q = joiningQuery.clone();
  setQueryObjectValueImmutable(
    q,
    'joinedShapes',
    baseAs,
    baseQuery.q.selectShape,
  );

  for (let i = 0; i < len; i++) {
    pushQueryOnForOuter(
      q,
      baseQuery,
      joiningQuery,
      foreignKeys[i],
      `${baseAs}.${primaryKeys[i]}`,
    );
  }

  return q;
}

export const addAutoForeignKey = (
  tableConfig: ORMTableInput,
  from: Query,
  to: Query,
  primaryKeys: string[],
  foreignKeys: string[],
  options: RelationRefsOptions<PropertyKey>,
  // non-snake-cased
  originalForeignKeys?: string[],
) => {
  const toTable = to.q.nameInDb || (to.table as string);

  let fkeyOptions =
    options.foreignKey !== undefined
      ? options.foreignKey
      : tableConfig.autoForeignKeys;
  if (!fkeyOptions) return;

  if (fkeyOptions === true) {
    fkeyOptions = tableConfig.autoForeignKeys || emptyObject;
  }

  if (foreignKeys.length === 1) {
    const column = from.shape[foreignKeys[0]] as Column;
    if (column.data.foreignKeys) {
      const pkey = primaryKeys[0];

      for (const fkey of column.data.foreignKeys) {
        let fkeyTable: string;
        let fkeyColumn = fkey.foreignColumns[0];
        if (typeof fkey.fnOrTable === 'string') {
          fkeyTable = fkey.fnOrTable;
          fkeyColumn = getColumnKeyFromDbName(to, fkeyColumn);
        } else {
          fkeyTable = getForeignKeyTableNameInDb(fkey.fnOrTable());
        }

        if (toTable === fkeyTable && pkey === fkeyColumn) return;
      }
    }
  }

  const { constraints } = from.internal.tableData;
  if (constraints) {
    const sortedPkeys = [...primaryKeys].sort();
    const sortedFkeys = [...foreignKeys].sort();

    for (const { references: refs } of constraints) {
      if (!refs) continue;

      let sameForeignTable = false;
      if (typeof refs.fnOrTable === 'string') {
        sameForeignTable =
          refs.fnOrTable === toTable &&
          refs.foreignColumns.every(
            (column, i) =>
              getColumnKeyFromDbName(to, column) === sortedPkeys[i],
          );
      } else {
        sameForeignTable =
          getForeignKeyTableNameInDb(refs.fnOrTable()) === toTable &&
          refs.foreignColumns.every((column, i) => column === sortedPkeys[i]);
      }

      if (
        refs.columns.length === sortedFkeys.length &&
        refs.columns.every((column, i) => column === sortedFkeys[i]) &&
        refs.foreignColumns.length === sortedPkeys.length &&
        sameForeignTable
      )
        return;
    }
  }

  (from.internal.tableData.constraints ??= []).push({
    references: {
      columns: originalForeignKeys || foreignKeys,
      fnOrTable: toTable,
      foreignColumns: primaryKeys,
      options: fkeyOptions,
    },
    dropMode: fkeyOptions.dropMode,
  });
};

const getColumnKeyFromDbName = (query: Query, name: string) => {
  for (const k in query.shape) {
    if ((query.shape[k] as Column).data.name === name) {
      return k;
    }
  }
  return name;
};

export const selectCteColumnsSql = (cteAs: string, columns: string[]) =>
  `(SELECT ${columns
    .map((c) => `"${cteAs}".${quoteIdentifier(c)}`)
    .join(', ')} FROM "${cteAs}")`;

export const selectCteColumnSql = (cteAs: string, column: string) =>
  `(SELECT "${cteAs}"."${column}" FROM "${cteAs}")`;

export const makeNestedUpdateRelationIds = (
  q: Query,
  relQuery: Query,
  primaryKeys: string[],
  foreignKeys: string[],
): NestedUpdateRelationIds => {
  const selectIdsSql = new RawSql('');
  const setIds: RecordUnknown = {};

  for (const foreignKey of foreignKeys) {
    setIds[foreignKey] = new RawSql('');
  }

  let appendedAs: string | undefined;
  _hookSelectColumns(q, primaryKeys, (aliasedPrimaryKeys) => {
    selectIdsSql._sql = selectCteColumnsSql(
      appendedAs as string,
      aliasedPrimaryKeys,
    );

    foreignKeys.forEach((foreignKey, i) => {
      (setIds[foreignKey] as RawSql)._sql = selectCteColumnSql(
        appendedAs as string,
        aliasedPrimaryKeys[i],
      );
    });
  });

  return {
    existingRelQuery: _queryWhereIn(
      _clone(relQuery),
      true,
      foreignKeys,
      selectIdsSql,
    ),
    setIds,
    setAppendedAs(as) {
      appendedAs = as;
    },
  };
};

export const selectCteColumnFromManySql = (
  cteAs: string,
  column: string,
  rowIndex: number,
  count: number,
) => {
  let sql = `(SELECT "${cteAs}"."${column}" FROM "${cteAs}"`;
  if (count > 1) {
    sql += ` LIMIT 1`;
    if (rowIndex) sql += ` OFFSET ${rowIndex}`;
  }
  return sql + ')';
};

export const selectCteColumnMustExistSql = (
  i: number,
  cteAs: string,
  column: string,
) => {
  const selectColumn = selectCteColumnSql(cteAs, column);

  return i === 0
    ? `CASE WHEN (SELECT count(*) FROM "${cteAs}") = 0 AND (SELECT ':not-found:1:0')::int = 0 THEN NULL ELSE ${selectColumn} END`
    : selectColumn;
};

export const setForeignKeysFromCte = (
  record: RecordUnknown,
  primaryKeys: string[],
  foreignKeys: string[],
  mustExist?: boolean,
) => {
  for (const key of foreignKeys) {
    record[key] = new RawSql('');
  }

  return (as: string) => {
    foreignKeys.forEach(
      mustExist
        ? (foreignKey, i) => {
            (record[foreignKey] as RawSql)._sql = selectCteColumnMustExistSql(
              i,
              as,
              primaryKeys[i],
            );
          }
        : (foreignKey, i) => {
            (record[foreignKey] as RawSql)._sql = selectCteColumnSql(
              as,
              primaryKeys[i],
            );
          },
    );
  };
};
