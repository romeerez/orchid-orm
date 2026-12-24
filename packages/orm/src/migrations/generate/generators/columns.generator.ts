import {
  RakeDbAst,
  dbColumnToAst,
  getDbTableColumnsChecks,
  instantiateDbColumn,
  StructureToAstCtx,
  DbStructure,
  IntrospectedStructure,
  encodeColumnDefault,
  concatSchemaAndName,
  getSchemaAndTableFromName,
  RakeDbConfig,
  columnTypeToSql,
} from 'rake-db';
import { Column, RawSql } from 'pqb/internal';
import {
  ArrayColumn,
  assignDbDataToColumn,
  BigSerialColumn,
  DbStructureDomainsMap,
  DomainColumn,
  EnumColumn,
  SerialColumn,
  SmallSerialColumn,
  deepCompare,
  RecordUnknown,
  toSnakeCase,
  Adapter,
} from 'pqb/internal';
import { ChangeTableData, CompareSql } from './tables.generator';
import { AbortSignal } from '../generate';
import { MigrationDecisionCtx, MigrationItemId } from '../migration-decider';

export interface TypeCastsCache {
  value?: TypeCasts;
}

interface TypeCasts {
  // casts from `pg_cast` by source and target, `true` for explicit-only casts
  casts: Map<string, Map<string, boolean>>;
  // string types, such as `text`: PostgreSQL can assign any type to them
  stringTypes: Set<string>;
}

type ColumnsToChange = Map<
  string,
  { key: string; dbName: string; column: Column }
>;

export const processColumns = async (
  adapter: Adapter,
  config: RakeDbConfig,
  structureToAstCtx: StructureToAstCtx,
  dbStructure: IntrospectedStructure,
  domainsMap: DbStructureDomainsMap,
  changeTableData: ChangeTableData,
  ast: RakeDbAst[],
  currentSchema: string,
  compareSql: CompareSql,
  typeCastsCache: TypeCastsCache,
  decisionCtx: MigrationDecisionCtx,
) => {
  const { dbTable } = changeTableData;
  const dbColumns = Object.fromEntries(
    dbTable.columns.map((column) => [column.name, column]),
  );

  const { columnsToAdd, columnsToDrop, columnsToChange } = groupColumns(
    structureToAstCtx,
    dbStructure,
    domainsMap,
    dbColumns,
    changeTableData,
  );

  await addOrRenameColumns(
    config,
    dbStructure,
    changeTableData,
    columnsToAdd,
    columnsToDrop,
    columnsToChange,
    decisionCtx,
  );

  await changeColumns(
    adapter,
    config,
    structureToAstCtx,
    dbStructure,
    domainsMap,
    ast,
    currentSchema,
    dbColumns,
    columnsToChange,
    compareSql,
    changeTableData,
    typeCastsCache,
    decisionCtx,
  );

  dropColumns(changeTableData, columnsToDrop);
};

type KeyAndColumn = { key: string; column: Column };

const groupColumns = (
  structureToAstCtx: StructureToAstCtx,
  dbStructure: IntrospectedStructure,
  domainsMap: DbStructureDomainsMap,
  dbColumns: { [K: string]: DbStructure.Column },
  changeTableData: ChangeTableData,
): {
  columnsToAdd: KeyAndColumn[];
  columnsToDrop: KeyAndColumn[];
  columnsToChange: ColumnsToChange;
} => {
  const columnsToAdd: { key: string; column: Column }[] = [];
  const columnsToDrop: { key: string; column: Column }[] = [];
  const columnsToChange: ColumnsToChange = new Map();
  const columnsToChangeByDbName = new Map<string, true>();

  const { codeTable, dbTable, dbTableData } = changeTableData;
  const checks = getDbTableColumnsChecks(changeTableData.dbTableData);

  for (const key in codeTable.shape) {
    const column = codeTable.shape[key] as Column;
    // skip virtual columns
    if (!column.dataType) continue;

    const name = column.data.name ?? key;
    if (dbColumns[name]) {
      columnsToChange.set(key, { key, dbName: name, column });
      columnsToChangeByDbName.set(name, true);
    } else {
      columnsToAdd.push({ key, column });
    }
  }

  for (const name in dbColumns) {
    if (columnsToChangeByDbName.has(name)) continue;

    const [key, column] = dbColumnToAst(
      structureToAstCtx,
      dbStructure,
      domainsMap,
      dbTable.name,
      dbColumns[name],
      dbTable,
      dbTableData,
      checks,
    );

    columnsToDrop.push({ key, column });
  }

  return {
    columnsToAdd,
    columnsToDrop,
    columnsToChange,
  };
};

const addOrRenameColumns = async (
  config: RakeDbConfig,
  dbStructure: IntrospectedStructure,
  changeTableData: ChangeTableData,
  columnsToAdd: KeyAndColumn[],
  columnsToDrop: KeyAndColumn[],
  columnsToChange: ColumnsToChange,
  decisionCtx: MigrationDecisionCtx,
) => {
  const {
    dbTableData,
    schema,
    changeTableAst: { name: tableName, shape },
  } = changeTableData;

  for (const { key, column } of columnsToAdd) {
    if (columnsToDrop.length) {
      const codeName = column.data.name ?? key;
      const drop = await decisionCtx.decider.createOrRename({
        kind: 'column',
        target: codeColumnTarget(changeTableData, codeName),
        candidates: columnsToDrop,
        candidateSource: (x) =>
          dbColumnSource(
            decisionCtx,
            changeTableData,
            x.column.data.name ?? x.key,
          ),
        name: codeName,
        candidateName: (x) => x.key,
      });
      if (drop) {
        columnsToDrop.splice(columnsToDrop.indexOf(drop), 1);

        const from = drop.column.data.name ?? drop.key;
        columnsToChange.set(from, {
          key,
          dbName: from,
          column: column.name(codeName),
        });

        const to = config.snakeCase ? toSnakeCase(key) : key;

        if (dbTableData.primaryKey) {
          renameColumn(dbTableData.primaryKey.columns, from, to);
        }

        for (const index of dbTableData.indexes) {
          for (const column of index.columns) {
            if ('column' in column && column.column === from) {
              column.column = to;
            }
          }
        }

        for (const exclude of dbTableData.excludes) {
          for (const column of exclude.columns) {
            if ('column' in column && column.column === from) {
              column.column = to;
            }
          }
        }

        for (const c of dbTableData.constraints) {
          if (c.check?.columns) {
            renameColumn(c.check.columns, from, to);
          }
          if (c.references) {
            renameColumn(c.references.columns, from, to);
          }
        }

        for (const c of dbStructure.constraints) {
          if (
            c.references &&
            c.references.foreignSchema === schema &&
            c.references.foreignTable === tableName
          ) {
            renameColumn(c.references.foreignColumns, from, to);
          }
        }

        continue;
      }
    }

    shape[key] = {
      type: 'add',
      item: column,
    };
  }
};

const dropColumns = (
  { changeTableAst: { shape } }: ChangeTableData,
  columnsToDrop: KeyAndColumn[],
) => {
  for (const { key, column } of columnsToDrop) {
    shape[key] = {
      type: 'drop',
      item: column,
    };
  }
};

const changeColumns = async (
  adapter: Adapter,
  config: RakeDbConfig,
  structureToAstCtx: StructureToAstCtx,
  dbStructure: IntrospectedStructure,
  domainsMap: DbStructureDomainsMap,
  ast: RakeDbAst[],
  currentSchema: string,
  dbColumns: { [K: string]: DbStructure.Column },
  columnsToChange: ColumnsToChange,
  compareSql: CompareSql,
  changeTableData: ChangeTableData,
  typeCastsCache: TypeCastsCache,
  decisionCtx: MigrationDecisionCtx,
) => {
  for (const [
    key,
    { key: codeKey, dbName, column: codeColumn },
  ] of columnsToChange) {
    const dbColumnStructure = dbColumns[dbName];

    const dbColumn = instantiateDbColumn(
      structureToAstCtx,
      dbStructure,
      domainsMap,
      dbColumnStructure,
    );

    // A column of a domain type is instantiated without its own default and nullability.
    // The migration needs both when changing the column type.
    const item =
      dbColumn instanceof ArrayColumn ? dbColumn.data.item : dbColumn;
    if (
      item instanceof DomainColumn &&
      getColumnDbType(dbColumn, currentSchema) !==
        getColumnDbType(codeColumn, currentSchema)
    ) {
      assignDbDataToColumn(dbColumn, {
        default: dbColumnStructure.default,
        isNullable:
          dbColumnStructure.isNullable ||
          dbColumnStructure.isNotNullByDomain ||
          undefined,
        typmod: dbColumnStructure.typmod,
      });
    }

    const action = await compareColumns(
      adapter,
      domainsMap,
      ast,
      currentSchema,
      compareSql,
      changeTableData,
      typeCastsCache,
      decisionCtx,
      key,
      dbName,
      codeColumn.data.name ?? codeKey,
      dbColumn,
      codeColumn,
    );

    if (action === 'change') {
      changeColumn(changeTableData, key, dbName, dbColumn, codeColumn);
    } else if (typeof action === 'object') {
      changeColumn(changeTableData, key, dbName, dbColumn, codeColumn, action);
    } else if (action === 'recreate') {
      changeTableData.changeTableAst.shape[key] = [
        {
          type: 'drop',
          item: dbColumn,
        },
        {
          type: 'add',
          item: codeColumn,
        },
      ];
    } else if (action !== 'recreate') {
      const to = codeColumn.data.name ?? codeKey;
      if (dbName !== to) {
        changeTableData.changeTableAst.shape[
          config.snakeCase
            ? dbName === toSnakeCase(codeKey)
              ? codeKey
              : dbName
            : dbName
        ] = {
          type: 'rename',
          name: config.snakeCase
            ? to === toSnakeCase(codeKey)
              ? codeKey
              : to
            : to,
        };
      }
    }
  }
};

const compareColumns = async (
  adapter: Adapter,
  domainsMap: DbStructureDomainsMap,
  ast: RakeDbAst[],
  currentSchema: string,
  compareSql: CompareSql,
  changeTableData: ChangeTableData,
  typeCastsCache: TypeCastsCache,
  decisionCtx: MigrationDecisionCtx,
  key: string,
  dbName: string,
  codeName: string,
  dbColumn: Column,
  codeColumn: Column,
): Promise<
  'change' | 'recreate' | RakeDbAst.ChangeTableItem.ChangeUsing | undefined
> => {
  const maybeArrayDbColumn = dbColumn;
  const maybeArrayCodeColumn = codeColumn;
  if (dbColumn instanceof ArrayColumn && codeColumn instanceof ArrayColumn) {
    dbColumn = dbColumn.data.item;
    codeColumn = codeColumn.data.item;
  }

  const dbType = getColumnDbType(dbColumn, currentSchema);
  const codeType = getColumnDbType(codeColumn, currentSchema);

  if (dbType !== codeType) {
    const typeCasts = await getTypeCasts(adapter, typeCastsCache);

    const dbBaseType = getBaseType(dbColumn, domainsMap, currentSchema);
    const codeBaseType = getBaseType(codeColumn, domainsMap, currentSchema);
    const isArray = maybeArrayCodeColumn !== codeColumn;

    const canChange =
      isArray || codeColumn instanceof EnumColumn
        ? canCastThroughText(typeCasts, dbBaseType, codeBaseType)
        : canCastAutomatically(typeCasts, dbColumn, dbBaseType, codeBaseType);

    if (!canChange) {
      const recreate = await decisionCtx.decider.recreateColumn({
        source: dbColumnSource(decisionCtx, changeTableData, dbName),
        target: codeColumnTarget(changeTableData, codeName),
        tableName: concatSchemaAndName(changeTableData.changeTableAst),
        columnName: key,
        fromType: dbType,
        toType: codeType,
      });
      if (!recreate) {
        throw new AbortSignal();
      }

      // the column to drop must keep its database name, even if it is renamed in the code
      maybeArrayDbColumn.data.name = dbName;
      return 'recreate';
    }

    const { stringTypes } = typeCasts;
    if (
      stringTypes.has(codeBaseType) &&
      !stringTypes.has(dbBaseType) &&
      // `rake-db` adds `USING` when changing one array to another
      !isArray
    ) {
      return {
        usingDown: new RawSql(
          `"${dbName}"::text::${columnTypeToSql(undefined, dbColumn)}`,
        ),
      };
    }

    return 'change';
  }

  const dbData = dbColumn.data as unknown as RecordUnknown;
  const codeData = codeColumn.data as unknown as RecordUnknown;
  const dbColumnData = maybeArrayDbColumn.data as unknown as RecordUnknown;
  const codeColumnData = maybeArrayCodeColumn.data as unknown as RecordUnknown;

  for (const key of ['isNullable', 'comment']) {
    if (dbData[key] !== codeData[key]) {
      return 'change';
    }
  }

  for (const key of [
    'maxChars',
    'collation',
    'compression',
    'numericPrecision',
    'numericScale',
    'dateTimePrecision',
  ]) {
    // Check if key in codeData so that default precision/scale values for such columns as integer aren't counted.
    // If column supports precision/scale, it should have it listed in the data, even if it's undefined.
    if (key in codeData && dbData[key] !== codeData[key]) {
      return 'change';
    }
  }

  if (dbColumn.data.isOfCustomType) {
    const { typmod } = dbColumn.data;
    if (typmod !== undefined && typmod !== -1) {
      const i = codeColumn.dataType.indexOf('(');
      if (i === -1 || codeColumn.dataType.slice(i + 1, -1) !== `${typmod}`) {
        return 'change';
      }
    }
  }

  if (
    !deepCompare(
      dbColumnData.identity,
      codeColumnData.identity
        ? {
            always: false,
            start: 1,
            increment: 1,
            cache: 1,
            cycle: false,
            ...(codeColumnData.identity ?? {}),
          }
        : undefined,
    )
  ) {
    return 'change';
  }

  if (
    (dbColumnData.default === undefined) !==
    (codeColumnData.default === undefined)
  ) {
    const valuesBeforeLen = compareSql.values.length;
    const dbDefault = encodeColumnDefault(
      dbColumnData.default,
      compareSql.values,
      maybeArrayDbColumn,
    );
    const codeDefault = encodeColumnDefault(
      codeColumnData.default,
      compareSql.values,
      maybeArrayCodeColumn,
    );

    compareSql.values.length = valuesBeforeLen;
    if (dbDefault !== codeDefault) {
      return 'change';
    }
  }

  if (
    dbColumnData.default !== undefined &&
    codeColumnData.default !== undefined
  ) {
    const valuesBeforeLen = compareSql.values.length;
    const dbDefault = encodeColumnDefault(
      dbColumnData.default,
      compareSql.values,
      maybeArrayDbColumn,
    ) as string;
    const dbValues = compareSql.values.slice(valuesBeforeLen);

    const codeDefault = encodeColumnDefault(
      codeColumnData.default,
      compareSql.values,
      maybeArrayCodeColumn,
    );
    const codeValues = compareSql.values.slice(valuesBeforeLen);

    if (
      dbValues.length !== codeValues.length ||
      (dbValues.length &&
        JSON.stringify(dbValues) !== JSON.stringify(codeValues))
    ) {
      compareSql.values.length = valuesBeforeLen;
      return 'change';
    } else if (dbDefault !== codeDefault && dbDefault !== `(${codeDefault})`) {
      const change = () => {
        changeColumn(changeTableData, key, dbName, dbColumn, codeColumn);
        if (!changeTableData.pushedAst) {
          changeTableData.pushedAst = true;
          ast.push(changeTableData.changeTableAst);
        }
      };

      compareSql.expressions.push({
        inDb: dbDefault,
        inCode: codeDefault,
        change,
      });
    }
  }

  return;
};

/**
 * Type whose casts apply to the column: the underlying type for a domain, `text` for an enum.
 */
const getBaseType = (
  column: Column,
  domainsMap: DbStructureDomainsMap,
  currentSchema: string,
): string => {
  if (column instanceof EnumColumn) return 'text';

  const domain = column instanceof DomainColumn && domainsMap[column.dataType];
  return getColumnDbType(domain || column, currentSchema);
};

/**
 * Checks if PostgreSQL can change the column type without `USING`:
 * it needs an implicit or assignment cast and does not chain casts.
 */
const canCastAutomatically = (
  { casts, stringTypes }: TypeCasts,
  dbColumn: Column,
  from: string,
  to: string,
): boolean => {
  if (from === to) return true;

  if (stringTypes.has(to)) {
    // the migration does not detach the sequence of such columns before changing the type
    return !(
      dbColumn.data.identity ||
      dbColumn instanceof SmallSerialColumn ||
      dbColumn instanceof SerialColumn ||
      dbColumn instanceof BigSerialColumn
    );
  }

  return casts.get(from)?.get(to) === false;
};

/**
 * Decides if a column can change its type with `USING` through `text`,
 * which `rake-db` adds when changing to an enum or from one array to another.
 *
 * It's a guess that does not prove that the values fit: a cast or a chain of two casts means that
 * the types are related. A chain through `bytea` doesn't, because `bytea` holds any binary data.
 */
const canCastThroughText = (
  { casts }: TypeCasts,
  from: string,
  to: string,
): boolean => {
  const targets = casts.get(from);
  if (!targets) return false;
  if (targets.has(to)) return true;

  for (const type of targets.keys()) {
    if ((type !== 'bytea' || from === to) && casts.get(type)?.has(to)) {
      return true;
    }
  }
  return false;
};

const getTypeCasts = async (
  adapter: Adapter,
  typeCastsCache: TypeCastsCache,
): Promise<TypeCasts> => {
  if (typeCastsCache.value) return typeCastsCache.value;

  // domains have the category of their underlying type, `typtype = 'b'` excludes them
  const { rows } =
    await adapter.arrays(`SELECT s.typname, t.typname, castcontext = 'e'
FROM pg_cast
JOIN pg_type AS s ON s.oid = castsource
JOIN pg_type AS t ON t.oid = casttarget
UNION ALL
SELECT NULL, typname, false FROM pg_type WHERE typcategory = 'S' AND typtype = 'b'`);

  const casts: TypeCasts['casts'] = new Map();
  const stringTypes: TypeCasts['stringTypes'] = new Set();
  for (const [source, target, isExplicit] of rows) {
    if (source === null) {
      stringTypes.add(target);
    } else {
      const targets = casts.get(source);
      if (targets) targets.set(target, isExplicit);
      else casts.set(source, new Map([[target, isExplicit]]));
    }
  }

  return (typeCastsCache.value = { casts, stringTypes });
};

const changeColumn = (
  changeTableData: ChangeTableData,
  key: string,
  dbName: string,
  dbColumn: Column,
  codeColumn: Column,
  using?: RakeDbAst.ChangeTableItem.ChangeUsing,
) => {
  dbColumn.data.as = codeColumn.data.as = undefined;

  const simpleCodeColumn = Object.create(codeColumn);
  simpleCodeColumn.data = {
    ...codeColumn.data,
    primaryKey: undefined,
    indexes: undefined,
    excludes: undefined,
    foreignKeys: undefined,
    check: undefined,
  };

  changeTableData.changingColumns[dbName] = {
    from: dbColumn,
    to: simpleCodeColumn,
  };

  changeTableData.changeTableAst.shape[key] = {
    type: 'change',
    from: { column: dbColumn },
    to: { column: simpleCodeColumn },
    using,
  };
};

const dbColumnSource = (
  decisionCtx: MigrationDecisionCtx,
  { dbTable }: ChangeTableData,
  name: string,
): MigrationItemId => {
  const { schema, name: table } = decisionCtx.dbSource(dbTable);
  return { schema, table, name };
};

const codeColumnTarget = (
  { schema, changeTableAst }: ChangeTableData,
  name: string,
): MigrationItemId => ({ schema, table: changeTableAst.name, name });

export const getColumnDbType = (
  column: Column.Pick.DataAndDataType,
  currentSchema: string,
) => {
  if (column instanceof EnumColumn) {
    const [schema = currentSchema, name] = getSchemaAndTableFromName(
      currentSchema,
      column.enumName,
    );
    return `${schema}.${name}`;
  } else if (column instanceof ArrayColumn) {
    const { item } = column.data;
    let type = item instanceof EnumColumn ? item.enumName : item.dataType;

    type = type.startsWith(currentSchema + '.')
      ? type.slice(currentSchema.length + 1)
      : type;

    return type + '[]'.repeat(column.data.arrayDims);
  } else if (column.data.isOfCustomType) {
    let type = column.dataType;

    const i = type.indexOf('(');
    if (i !== -1) {
      type = type.slice(0, i);
    }

    return type.includes('.') ? type : currentSchema + '.' + type;
  } else {
    return column.dataType;
  }
};

const renameColumn = (columns: string[], from: string, to: string) => {
  for (let i = 0; i < columns.length; i++) {
    if (columns[i] === from) {
      columns[i] = to;
    }
  }
};
