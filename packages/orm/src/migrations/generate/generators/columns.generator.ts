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
} from 'rake-db';
import { Column } from 'pqb/internal';
import {
  ArrayColumn,
  DbStructureDomainsMap,
  EnumColumn,
  getColumnBaseType,
  deepCompare,
  RecordUnknown,
  toSnakeCase,
  Adapter,
} from 'pqb/internal';
import { ChangeTableData, CompareSql } from './tables.generator';
import { AbortSignal } from '../generate';
import { MigrationDecisionCtx, MigrationItemId } from '../migration-decider';

export interface TypeCastsCache {
  value?: Map<string, Set<string>>;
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
): Promise<'change' | 'recreate' | undefined> => {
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

    const dbBaseType = getColumnBaseType(dbColumn, domainsMap, dbType);
    const codeBaseType = getColumnBaseType(codeColumn, domainsMap, codeType);

    if (!typeCasts.get(dbBaseType)?.has(codeBaseType)) {
      if (
        !(dbColumn instanceof EnumColumn) ||
        !(codeColumn instanceof EnumColumn) ||
        !deepCompare(dbColumn.options, codeColumn.options)
      ) {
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

const getTypeCasts = async (
  adapter: Adapter,
  typeCastsCache: TypeCastsCache,
) => {
  let typeCasts = typeCastsCache.value;
  if (!typeCasts) {
    const { rows } = await adapter.arrays(`SELECT s.typname s, t.typname t
FROM pg_cast
JOIN pg_type AS s ON s.oid = castsource
JOIN pg_type AS t ON t.oid = casttarget`);

    const directTypeCasts = new Map<string, Set<string>>();
    for (const [source, target] of rows) {
      const set = directTypeCasts.get(source);
      if (set) {
        set.add(target);
      } else {
        directTypeCasts.set(source, new Set([target]));
      }
    }

    typeCasts = new Map<string, Set<string>>();
    for (const [type, directSet] of directTypeCasts.entries()) {
      const set = new Set<string>(directSet);
      typeCasts.set(type, set);

      for (const subtype of directSet) {
        const subset = directTypeCasts.get(subtype);
        if (subset) {
          for (const type of subset) {
            set.add(type);
          }
        }
      }
    }

    typeCastsCache.value = typeCasts;
  }

  return typeCasts;
};

const changeColumn = (
  changeTableData: ChangeTableData,
  key: string,
  dbName: string,
  dbColumn: Column,
  codeColumn: Column,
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
