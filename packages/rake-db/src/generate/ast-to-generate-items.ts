import { RakeDbAst } from '../ast';
import {
  getConstraintName,
  getExcludeName,
  getForeignKeyTable,
  getIndexName,
} from '../migration/migration.utils';
import {
  ArrayColumn,
  ArrayColumnValue,
  Column,
  EnumColumn,
  TableData,
  ColumnTypeSchemaArg,
  toArray,
  toSnakeCase,
  exhaustive,
} from 'pqb/internal';
import { getSchemaAndTableFromName } from '../common';
import { RakeDbConfig } from '../config/config';

/**
 * AST item with the keys that determine its place in the migration.
 *
 * `read:` keys stand for a column being read by a view that is dropped: dropping
 * the column or changing its type has the key in `drop`, so it waits for the view.
 * Other changes don't have to wait, and waiting could break their order.
 */
export interface GenerateItem {
  ast: RakeDbAst;
  add: Set<string>;
  drop: Set<string>;
  deps: Set<string>;
}

type TableColumn = [
  keys: string[],
  name: string,
  column: RakeDbAst.ColumnChange,
];

export const astToGenerateItems = (
  config: RakeDbConfig,
  asts: RakeDbAst[],
  currentSchema: string,
): GenerateItem[] => {
  return asts.map((ast) => astToGenerateItem(config, ast, currentSchema));
};

export const astToGenerateItem = (
  config: RakeDbConfig,
  ast: RakeDbAst,
  currentSchema: string,
): GenerateItem => {
  const add: string[] = [];
  const drop: string[] = [];
  const deps: string[] = [];
  const typeSchemaCache = new Map<string, string>();
  const resolveType = (type: string): string => {
    let dep = typeSchemaCache.get(type);
    if (!dep) {
      const [schema = currentSchema, name] = getSchemaAndTableFromName(
        currentSchema,
        type,
      );
      dep = `${schema}.${name}`;
      typeSchemaCache.set(type, dep);
    }
    return dep;
  };

  switch (ast.type) {
    case 'table':
    case 'changeTable':
    case 'view':
    case 'materializedView': {
      const schema = ast.schema ?? currentSchema;
      const table = `${schema}.${ast.name}`;

      if (
        ast.type === 'table' ||
        ast.type === 'view' ||
        ast.type === 'materializedView'
      ) {
        const keys = ast.action === 'create' ? add : drop;
        keys.push(table);
        deps.push(schema);

        const columns: TableColumn[] = Object.entries(ast.shape).map(
          ([name, column]) => [keys, name, { column }],
        );

        analyzeTableColumns(
          config,
          currentSchema,
          schema,
          table,
          deps,
          resolveType,
          columns,
        );

        if (ast.type === 'table') {
          analyzeTableData(
            config,
            currentSchema,
            schema,
            table,
            keys,
            deps,
            ast,
          );
        } else {
          for (const { schemaName, name, columns } of ast.deps) {
            const dep = `${schemaName}.${name}`;
            deps.push(dep);
            if (ast.action === 'drop' && columns) {
              for (const column of columns) deps.push(`read:${dep}.${column}`);
            }
          }
        }
      } else {
        deps.push(table);

        const readKey = (
          key: string,
          column?: RakeDbAst.ColumnChange['column'],
        ) =>
          `read:${table}.${
            column?.data.name ?? (config.snakeCase ? toSnakeCase(key) : key)
          }`;

        const columns: TableColumn[] = [];

        for (const name in ast.shape) {
          const arr = toArray(ast.shape[name]);
          for (const item of arr) {
            if (item.type === 'add') {
              columns.push([add, name, { column: item.item }]);
            } else if (item.type === 'drop') {
              columns.push([drop, name, { column: item.item }]);
              drop.push(readKey(name, item.item));
            } else if (item.type === 'change') {
              columns.push([add, name, item.to]);
              columns.push([drop, name, item.from]);
              if (isColumnTypeChanged(item)) {
                drop.push(readKey(name, item.from.column));
              }
            }
          }
        }

        analyzeTableColumns(
          config,
          currentSchema,
          schema,
          table,
          deps,
          resolveType,
          columns,
        );
        analyzeTableData(
          config,
          currentSchema,
          schema,
          table,
          add,
          deps,
          ast.add,
        );
        analyzeTableData(
          config,
          currentSchema,
          schema,
          table,
          drop,
          deps,
          ast.drop,
        );
      }
      break;
    }
    case 'renameType': {
      const { fromSchema = currentSchema, toSchema = currentSchema } = ast;
      add.push(`${toSchema}.${ast.to}`);
      drop.push(`${fromSchema}.${ast.from}`);
      deps.push(fromSchema, toSchema);
      break;
    }
    case 'schema': {
      (ast.action === 'create' ? add : drop).push(ast.name);
      break;
    }
    case 'renameSchema': {
      drop.push(ast.from);
      add.push(ast.to);
      break;
    }
    case 'enum':
    case 'collation':
    case 'extension': {
      const schema = ast.schema ?? currentSchema;
      (ast.action === 'create' ? add : drop).push(`${schema}.${ast.name}`);
      deps.push(schema);
      break;
    }
    case 'enumValues':
    case 'renameEnumValues':
    case 'changeEnumValues': {
      const schema = ast.schema ?? currentSchema;
      deps.push(schema, `${schema}.${ast.name}`);
      break;
    }
    case 'domain': {
      const schema = ast.schema ?? currentSchema;
      (ast.action === 'create' ? add : drop).push(`${schema}.${ast.name}`);
      const column = ast.baseType;
      deps.push(schema, resolveType(column.dataType));
      if (column.data.collate) deps.push(column.data.collate);
      break;
    }
    case 'constraint': {
      const { tableSchema = currentSchema, tableName } = ast;
      const name = `${tableSchema}.${
        ast.name ?? getConstraintName(tableName, ast, config.snakeCase)
      }`;
      (ast.action === 'create' ? add : drop).push(name);
      deps.push(tableSchema, `${tableSchema}.${tableName}`);
      break;
    }
    case 'renameTableItem': {
      const { tableSchema = currentSchema, tableName } = ast;
      drop.push(ast.from);
      add.push(ast.to);
      deps.push(tableSchema, `${tableSchema}.${tableName}`);
      break;
    }
    case 'role': {
      deps.push(`role:${ast.name}`);
      break;
    }
    case 'changeRole': {
      deps.push(`role:${ast.name}`);
      break;
    }
    case 'renameRole': {
      drop.push(ast.from);
      add.push(ast.to);
      deps.push(`role:${ast.from}`, `role:${ast.to}`);
      break;
    }
    case 'defaultPrivilege': {
      if (ast.schema) deps.push(ast.schema);
      if (ast.owner) deps.push(`role:${ast.owner}`);
      deps.push(`role:${ast.grantee}`);
      break;
    }
    case 'tableRls': {
      const { schema = currentSchema } = ast;
      deps.push(schema, `${schema}.${ast.table}`);
      break;
    }
    case 'policy': {
      const defaultSchema = ast.schema ?? currentSchema;
      const [tableSchema = defaultSchema, tableName] =
        getSchemaAndTableFromName(defaultSchema, ast.table);
      deps.push(tableSchema, `${tableSchema}.${tableName}`);
      pushPolicyRoleDeps(deps, ast.to);

      if (ast.action === 'create') {
        add.push(`policy:${ast.name}`);
      } else {
        drop.push(`policy:${ast.name}`);
      }

      break;
    }
    case 'changePolicy': {
      const defaultSchema = ast.schema ?? currentSchema;
      const [tableSchema = defaultSchema, tableName] =
        getSchemaAndTableFromName(defaultSchema, ast.table);
      deps.push(tableSchema, `${tableSchema}.${tableName}`);

      const fromTable = ast.from.table ? ast.from.table : tableName;
      const fromName = ast.from.name ? ast.from.name : ast.name;
      const toTable = ast.to.table ? ast.to.table : tableName;
      const toName = ast.to.name ? ast.to.name : ast.name;

      const [fromSchema = tableSchema, fromTableName] =
        getSchemaAndTableFromName(tableSchema, fromTable);
      const [toSchema = tableSchema, toTableName] = getSchemaAndTableFromName(
        tableSchema,
        toTable,
      );
      deps.push(fromSchema, `${fromSchema}.${fromTableName}`);
      deps.push(toSchema, `${toSchema}.${toTableName}`);

      if (fromName !== toName) {
        drop.push(`policy:${fromName}`);
        add.push(`policy:${toName}`);
      }

      pushPolicyRoleDeps(deps, ast.from.to);
      pushPolicyRoleDeps(deps, ast.to.to);

      break;
    }
    case 'grant': {
      pushGrantDeps(currentSchema, deps, ast);
      break;
    }
    default:
      exhaustive(ast);
  }

  return {
    ast,
    add: new Set(add),
    drop: new Set(drop),
    deps: new Set(deps),
  };
};

/**
 * Checks if `changeTable` changes the column type or collation, which PostgreSQL
 * doesn't allow while a view reads the column.
 */
export const isColumnTypeChanged = ({
  from,
  to,
}: Pick<RakeDbAst.ChangeTableItem.Change, 'from' | 'to'>): boolean =>
  (from.type ?? from.column?.toSQL()) !== (to.type ?? to.column?.toSQL()) ||
  (from.collate ?? from.column?.data.collate) !==
    (to.collate ?? to.column?.data.collate);

const analyzeTableColumns = (
  config: RakeDbConfig,
  currentSchema: string,
  schema: string,
  table: string,
  deps: string[],
  resolveType: (type: string) => string,
  columns: TableColumn[],
) => {
  for (const [keys, name, change] of columns) {
    const { column } = change;
    if (column) {
      let c = column;

      while (c.dataType === 'array') {
        c = (
          column as ArrayColumn<
            ColumnTypeSchemaArg,
            ArrayColumnValue,
            unknown,
            unknown,
            unknown
          >
        ).data.item as Column;
      }

      let type: string;
      if (c.dataType === 'enum') {
        type = (
          c as EnumColumn<ColumnTypeSchemaArg, unknown, readonly string[]>
        ).enumName;
      } else {
        type = c.dataType;
      }

      deps.push(resolveType(type));
    } else if (change.type) {
      deps.push(resolveType(change.type));
    }

    const collate = change.column?.data.collate ?? change.collate;
    if (collate) deps.push(collate);

    const primaryKey = change.primaryKey || change.column?.data.primaryKey;
    if (primaryKey) {
      keys.push(`${table}_pkey`);
    }

    pushIndexOrExcludeKeys(change, keys, schema, table, name, 'indexes');
    pushIndexOrExcludeKeys(change, keys, schema, table, name, 'excludes');

    const foreignKeys = change.foreignKeys || change.column?.data.foreignKeys;
    if (foreignKeys) {
      for (const fkey of foreignKeys) {
        keys.push(
          fkey.options?.name
            ? `${schema}.${fkey.options.name}`
            : getConstraintName(
                table,
                {
                  references: { columns: [change.column?.data.name ?? name] },
                },
                config.snakeCase,
              ),
        );

        const [s = currentSchema, t] = getForeignKeyTable(
          currentSchema,
          fkey.fnOrTable,
        );
        const foreignTable = `${s}.${t}`;
        if (foreignTable !== table) {
          deps.push(foreignTable);
        }
      }
    }
  }
};

const pushIndexOrExcludeKeys = (
  change: RakeDbAst.ColumnChange,
  keys: string[],
  schema: string,
  table: string,
  name: string,
  key: 'indexes' | 'excludes',
) => {
  const items = change[key] || change.column?.data[key];
  if (items) {
    const getName = key === 'indexes' ? getIndexName : getExcludeName;
    for (const x of items) {
      keys.push(
        x.options.name
          ? `${schema}.${x.options.name}`
          : getName(table, [{ column: change.column?.data.name ?? name }]),
      );
    }
  }
};

const pushIndexesOrExcludesKeys = (
  keys: string[],
  schema: string,
  table: string,
  data: TableData,
  key: 'indexes' | 'excludes',
) => {
  const arr = data[key];
  if (arr) {
    const getName = key === 'indexes' ? getIndexName : getExcludeName;
    for (const x of arr) {
      keys.push(
        x.options.name
          ? `${schema}.${x.options.name}`
          : getName(table, x.columns),
      );
    }
  }
};

const analyzeTableData = (
  config: RakeDbConfig,
  currentSchema: string,
  schema: string,
  table: string,
  keys: string[],
  deps: string[],
  data: TableData,
) => {
  if (data.primaryKey) {
    const name = data.primaryKey.name;
    keys.push(name ? `${schema}.${name}` : `${table}_pkey`);
  }

  pushIndexesOrExcludesKeys(keys, schema, table, data, 'indexes');
  pushIndexesOrExcludesKeys(keys, schema, table, data, 'excludes');

  if (data.constraints) {
    for (const constraint of data.constraints) {
      keys.push(
        constraint.name
          ? `${schema}.${constraint.name}`
          : getConstraintName(table, constraint, config.snakeCase),
      );

      if (constraint.references) {
        const [s = currentSchema, t] = getForeignKeyTable(
          currentSchema,
          constraint.references.fnOrTable,
        );
        deps.push(`${s}.${t}`);
      }
    }
  }
};

const pushPolicyRoleDeps = (deps: string[], roles: string[] | undefined) => {
  if (!roles) return;

  deps.push(...roles.map((role) => `role:${role}`));
};

const grantConcreteTargetKeys = [
  'tables',
  'sequences',
  'routines',
  'types',
  'domains',
] as const;

const grantSchemaWideTargetKeys = [
  'allTablesIn',
  'allSequencesIn',
  'allRoutinesIn',
] as const;

const pushGrantDeps = (
  currentSchema: string,
  deps: string[],
  ast: RakeDbAst.Grant,
) => {
  deps.push(...ast.to.map((role) => `role:${role}`));

  if (ast.grantedBy) {
    deps.push(`role:${ast.grantedBy}`);
  }

  if (ast.schemas) {
    deps.push(...ast.schemas);
  }

  for (const key of grantSchemaWideTargetKeys) {
    const schemas = ast[key];
    if (schemas) {
      deps.push(...schemas);
    }
  }

  for (const key of grantConcreteTargetKeys) {
    const targets = ast[key];
    if (!targets) continue;

    for (const target of targets) {
      const [schema = currentSchema, name] = getSchemaAndTableFromName(
        currentSchema,
        target,
      );
      deps.push(schema, `${schema}.${name}`);
    }
  }
};
