import { RakeDbAst } from '../ast';
import {
  Column,
  referencesArgsToCode,
  TimestampTZColumn,
  TimestampColumn,
  primaryKeyInnerToCode,
  indexInnerToCode,
  constraintInnerToCode,
  TableData,
  pushTableDataCode,
  excludeInnerToCode,
  codeToString,
  addCode,
  Code,
  backtickQuote,
  ColumnSchemaConfig,
  ColumnToCodeCtx,
  isRawSQL,
  quoteObjectKey,
  singleQuote,
  toArray,
  exhaustive,
  rawSqlToCode,
  templateLiteralSQLToCode,
} from 'pqb/internal';
import { quoteSchemaTable } from '../common';
import { astToGenerateItems, GenerateItem } from './ast-to-generate-items';
import { RakeDbConfig } from '../config/config';
import { DbStructure } from './db-structure';

/**
 * Converts `asts` to the code of a migration.
 *
 * The items are grouped into `change` calls by their dependencies.
 * Each view is created in its own `change`, when no other item can go first.
 * It isn't known what its SQL reads, and a single `change` runs in the same
 * order on rollback, so what it reads must be in an earlier `change`.
 * Views are created in the order of `asts`, unless their dependencies require a
 * different order.
 * Views are dropped before dropping the columns they read or changing their type.
 *
 * New policies wait for all views, because they can read them.
 * But if the migration creates a materialized view, only policies of new tables
 * wait: other tables can have data, and a policy can affect which rows
 * the materialized view contains.
 */
export const astToMigration = (
  currentSchema: string,
  config: RakeDbConfig,
  asts: RakeDbAst[],
): string | undefined => {
  const items = astToGenerateItems(config, asts, currentSchema);

  const toBeAdded = new Set<string>();
  const toBeDropped = new Set<string>();
  const remainingDeps = new Map<string, number>();
  const added = new Set<string>();
  const dropped = new Set<string>();
  const groups: RakeDbAst[][] = [[]];

  for (const item of items) {
    for (const add of item.add) {
      toBeAdded.add(add);
    }

    for (const drop of item.drop) {
      // `toBeDropped` contains only those items that are dropped and added in separate asts.
      // Skip it from `toBeDropped` if, for example, primary key is dropped and added inside a single table change.
      if (!item.add.has(drop)) {
        toBeDropped.add(drop);
      }
    }
  }

  let len = items.length;
  if (!len) return;

  const createdTables = new Set<string>();
  const recreatedViews = new Set<string>();
  let createsMaterializedView = false;
  let viewsLeft = 0;
  for (const ast of asts) {
    if (ast.type === 'table' && ast.action === 'create') {
      createdTables.add(`${ast.schema ?? currentSchema}.${ast.name}`);
    } else if (isCreateView(ast)) {
      viewsLeft++;
      if (ast.type === 'materializedView') createsMaterializedView = true;

      const view = `${ast.schema ?? currentSchema}.${ast.name}`;
      if (toBeDropped.has(view)) recreatedViews.add(view);
    }
  }

  for (const { ast, deps } of items) {
    for (const dep of deps) {
      // depends on the new view, don't let it hold dropping the old one
      if (recreatedViews.has(dep) && !isRemoval(ast)) continue;

      remainingDeps.set(dep, (remainingDeps.get(dep) ?? 0) + 1);
    }
  }

  const isWaitingForViews = ({ ast, deps }: GenerateItem) => {
    if (!viewsLeft || ast.type !== 'policy' || ast.action !== 'create') {
      return false;
    }
    if (!createsMaterializedView) return true;

    for (const dep of deps) {
      if (createdTables.has(dep)) return true;
    }
    return false;
  };

  let isViewTurn = false;

  for (;;) {
    const cycleAdd = new Set<string>();
    const cycleDrop = new Set<string>();
    const cycleDeps = new Map<string, number>();

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (isCreateView(item.ast) !== isViewTurn || isWaitingForViews(item)) {
        continue;
      }

      let satisfied = true;
      for (const dep of item.deps) {
        // depends on the old view, don't wait for the new one
        if (recreatedViews.has(dep) && isRemoval(item.ast)) continue;

        if (toBeAdded.has(dep) && !added.has(dep) && !item.add.has(dep)) {
          satisfied = false;
          break;
        }
      }

      if (satisfied) {
        for (const dep of item.drop) {
          const selfRef = item.deps.has(dep);
          const depsLeft = remainingDeps.get(dep);
          if (depsLeft && depsLeft > (selfRef ? 1 : 0)) {
            satisfied = false;
            break;
          }
        }
      }

      if (satisfied) {
        // When the same thing is dropped and then added in a single migration,
        // make it to first drop and then add at a separate section to preserve the correct `down` order.
        for (const key of item.add) {
          if (toBeDropped.has(key) && !dropped.has(key)) {
            satisfied = false;
            break;
          }
        }
      }

      if (satisfied) {
        for (const key of item.add) {
          cycleAdd.add(key);
        }

        for (const key of item.drop) {
          cycleDrop.add(key);
        }

        for (const key of item.deps) {
          cycleDeps.set(key, (cycleDeps.get(key) ?? 0) + 1);
        }

        items.splice(i, 1);
        i--;
        groups[groups.length - 1].push(item.ast);

        if (isViewTurn) {
          viewsLeft--;
          break;
        }
      }
    }

    if (len === items.length) {
      if (!isViewTurn) {
        isViewTurn = true;
        continue;
      }

      throw Object.assign(
        new Error(
          `Cannot satisfy migration dependencies: ${JSON.stringify(
            items.map((item) => ({
              ast: item.ast,
              add: [...item.add.values()],
              drop: [...item.drop.values()],
              deps: [...item.deps.values()],
            })),
            null,
            2,
          )}`,
        ),
      );
    }

    isViewTurn = false;

    for (const add of cycleAdd) {
      added.add(add);
    }

    for (const drop of cycleDrop) {
      dropped.add(drop);
    }

    for (const [key, num] of cycleDeps) {
      const set = (remainingDeps.get(key) ?? num) - num;
      if (set) remainingDeps.set(key, set);
      else remainingDeps.delete(key);
    }

    len = items.length;
    if (!len) break;

    groups.push([]);
  }

  if (!groups[0].length) return;

  let code = '';
  for (const group of groups) {
    code += `
change(async (db) => {
${group
  .map((ast) =>
    codeToString(
      (
        astEncoders as {
          [K: string]: (
            ast: RakeDbAst,
            config: RakeDbConfig,
            currentSchema: string,
          ) => Code;
        }
      )[ast.type](ast, config, currentSchema),
      '  ',
      '  ',
    ),
  )
  .join('\n\n')}
});
`;
  }

  return code;
};

const isCreateView = (
  ast: RakeDbAst,
): ast is RakeDbAst.View | RakeDbAst.MaterializedView =>
  (ast.type === 'view' || ast.type === 'materializedView') &&
  ast.action === 'create';

/**
 * Checks if the item removes something, so when a view is recreated, the item
 * belongs to the old view rather than to the new one.
 */
const isRemoval = (ast: RakeDbAst): boolean =>
  'action' in ast && (ast.action === 'drop' || ast.action === 'revoke');

const astEncoders: {
  [K in RakeDbAst['type']]: (
    ast: RakeDbAst & { type: K },
    config: RakeDbConfig,
    currentSchema: string,
  ) => Code;
} = {
  table(ast, config, currentSchema) {
    let code: Code[] = [];
    const result = code;

    const hasOptions = Boolean(ast.comment || ast.noPrimaryKey === 'ignore');
    const hasTableData = Boolean(
      ast.primaryKey ||
      ast.indexes?.length ||
      ast.excludes?.length ||
      ast.constraints?.length,
    );
    const isShifted = hasOptions || hasTableData;

    if (isShifted) {
      addCode(code, `await db.${ast.action}Table(`);

      const inner: Code[] = [`${quoteSchemaTable(ast, currentSchema)},`];
      code.push(inner);
      code = inner;

      if (hasOptions) {
        const options: string[] = [];
        if (ast.comment)
          options.push(`comment: ${JSON.stringify(ast.comment)},`);
        if (ast.noPrimaryKey === 'ignore') options.push(`noPrimaryKey: true,`);

        code.push('{', options, '},');
      }

      code.push('(t) => ({');
    } else {
      addCode(
        code,
        `await db.${ast.action}Table(${quoteSchemaTable(
          ast,
          currentSchema,
        )}, (t) => ({`,
      );
    }

    const timestamps = getHasTimestamps(
      ast.shape.createdAt,
      ast.shape.updatedAt,
    );

    const toCodeCtx: ColumnToCodeCtx = {
      t: 't',
      table: ast.name,
      currentSchema,
      migration: true,
      snakeCase: config.snakeCase,
    };

    for (const key in ast.shape) {
      if (
        timestamps.hasAnyTimestamps &&
        (key === 'createdAt' || key === 'updatedAt')
      )
        continue;

      const line: Code[] = [`${quoteObjectKey(key, config.snakeCase)}: `];
      const columnCode = ast.shape[key].toCode(toCodeCtx, key);
      for (const part of columnCode) {
        addCode(line, part);
      }
      addCode(line, ',');
      code.push(line);
    }

    if (timestamps.hasAnyTimestamps) {
      code.push([`...${timestampsToCode(timestamps)},`]);
    }

    if (isShifted) {
      addCode(code, '}),');

      if (hasTableData) pushTableDataCode(code, ast);

      addCode(result, ');');
    } else {
      addCode(result, '}));');
    }

    return result;
  },
  changeTable(ast, config, currentSchema) {
    let code: Code[] = [];
    const result = code;

    const schemaTable = quoteSchemaTable({
      schema: ast.schema === currentSchema ? undefined : ast.schema,
      name: ast.name,
    });

    const { comment } = ast;
    if (comment !== undefined) {
      addCode(code, `await db.changeTable(`);

      const inner: Code[] = [
        `${schemaTable},`,
        `{ comment: ${JSON.stringify(ast.comment)} },`,
        '(t) => ({',
      ];
      code.push(inner);
      code = inner;
    } else {
      addCode(code, `await db.changeTable(${schemaTable}, (t) => ({`);
    }

    const [addTimestamps, dropTimestamps] = (['add', 'drop'] as const).map(
      (type) =>
        getHasTimestamps(
          ast.shape.createdAt &&
            'type' in ast.shape.createdAt &&
            ast.shape.createdAt?.type === type
            ? ast.shape.createdAt.item
            : undefined,
          ast.shape.updatedAt &&
            'type' in ast.shape.updatedAt &&
            ast.shape.updatedAt?.type === type
            ? ast.shape.updatedAt.item
            : undefined,
        ),
    );

    const toCodeCtx: ColumnToCodeCtx = {
      t: 't',
      table: ast.name,
      currentSchema,
      migration: true,
      snakeCase: config.snakeCase,
    };

    for (const key in ast.shape) {
      const changes = toArray(ast.shape[key]);
      for (const change of changes) {
        if (change.type === 'add' || change.type === 'drop') {
          if (
            (addTimestamps.hasAnyTimestamps ||
              dropTimestamps.hasAnyTimestamps) &&
            (key === 'createdAt' || key === 'updatedAt')
          )
            continue;

          const recreate = changes.length > 1;
          const line: Code[] = [
            recreate
              ? `...t.${change.type}(t.name(${singleQuote(
                  change.item.data.name ?? key,
                )})`
              : `${quoteObjectKey(key, config.snakeCase)}: t.${change.type}(`,
          ];

          const columnCode = change.item.toCode(toCodeCtx, key);

          for (let i = 0; i < columnCode.length; i++) {
            let part = columnCode[i];
            if (recreate && !i) part = part.slice(1);
            addCode(line, part);
          }
          addCode(line, '),');
          code.push(line);
        } else if (change.type === 'change') {
          if (!change.from.column || !change.to.column) continue;

          const line: Code[] = [
            `${quoteObjectKey(key, config.snakeCase)}: t${
              change.name ? `.name(${singleQuote(change.name)})` : ''
            }.change(`,
          ];

          const fromCode = change.from.column.toCode(
            {
              t: 't',
              table: ast.name,
              currentSchema,
              migration: true,
              snakeCase: config.snakeCase,
            },
            key,
          );
          for (const part of fromCode) {
            addCode(line, part);
          }

          addCode(line, ', ');

          const toCode = change.to.column.toCode(toCodeCtx, key);
          for (const part of toCode) {
            addCode(line, part);
          }

          if (change.using) {
            addCode(line, ', {');
            const u: string[] = [];
            if (change.using.usingUp) {
              u.push(`usingUp: ${rawSqlToCode(change.using.usingUp, 't')},`);
            }
            if (change.using.usingDown) {
              u.push(
                `usingDown: ${rawSqlToCode(change.using.usingDown, 't')},`,
              );
            }
            addCode(line, u);
            addCode(line, '}');
          }

          addCode(line, '),');
          code.push(line);
        } else if (change.type === 'rename') {
          code.push([
            `${quoteObjectKey(key, config.snakeCase)}: t.rename(${singleQuote(
              change.name,
            )}),`,
          ]);
        } else {
          exhaustive(change.type);
        }
      }
    }

    for (const key of ['drop', 'add'] as const) {
      const timestamps = key === 'add' ? addTimestamps : dropTimestamps;
      if (timestamps.hasAnyTimestamps) {
        addCode(code, [`...t.${key}(${timestampsToCode(timestamps)}),`]);
      }

      const { primaryKey, indexes, excludes, constraints } = ast[key];

      if (primaryKey) {
        addCode(code, [
          `...t.${key}(${primaryKeyInnerToCode(primaryKey, 't')}),`,
        ]);
      }

      if (indexes) {
        for (const item of indexes) {
          addCode(code, [`...t.${key}(`, indexInnerToCode(item, 't'), '),']);
        }
      }

      if (excludes) {
        for (const item of excludes) {
          addCode(code, [`...t.${key}(`, excludeInnerToCode(item, 't'), '),']);
        }
      }

      if (constraints) {
        for (const item of constraints) {
          addCode(code, [
            `...t.${key}(`,
            constraintInnerToCode(item, 't', true),
            '),',
          ]);
        }
      }
    }

    if (ast.comment !== undefined) {
      addCode(code, '}),');
      addCode(result, ');');
    } else {
      addCode(result, '}));');
    }

    return result;
  },
  renameType(ast, _, currentSchema) {
    const code: Code[] = [];
    const kind = ast.kind === 'TABLE' ? 'Table' : 'Type';

    if (ast.from === ast.to) {
      addCode(
        code,
        `await db.change${kind}Schema(${singleQuote(ast.to)}, ${singleQuote(
          ast.fromSchema ?? currentSchema,
        )}, ${singleQuote(ast.toSchema ?? currentSchema)});`,
      );
    } else {
      addCode(
        code,
        `await db.rename${kind}(${quoteSchemaTable({
          schema: ast.fromSchema === currentSchema ? undefined : ast.fromSchema,
          name: ast.from,
        })}, ${quoteSchemaTable({
          schema: ast.toSchema === currentSchema ? undefined : ast.toSchema,
          name: ast.to,
        })});`,
      );
    }

    return code;
  },
  schema(ast) {
    return `await db.${
      ast.action === 'create' ? 'createSchema' : 'dropSchema'
    }(${singleQuote(ast.name)});`;
  },
  renameSchema(ast) {
    return `await db.renameSchema(${singleQuote(ast.from)}, ${singleQuote(
      ast.to,
    )});`;
  },
  extension(ast, _, currentSchema) {
    const code: Code[] = [
      `await db.${ast.action}Extension(${quoteSchemaTable(ast, currentSchema)}`,
    ];
    if (ast.version) {
      addCode(code, ', {');
      code.push([`version: ${singleQuote(ast.version)},`], '}');
    }
    addCode(code, ');');
    return code;
  },
  enum(ast, _, currentSchema) {
    return `await db.${
      ast.action === 'create' ? 'createEnum' : 'dropEnum'
    }(${quoteSchemaTable(ast, currentSchema)}, [${ast.values
      .map(singleQuote)
      .join(', ')}]);`;
  },
  enumValues(ast, _, currentSchema) {
    return `await db.${ast.action}EnumValues(${quoteSchemaTable(
      ast,
      currentSchema,
    )}, [${ast.values.map(singleQuote).join(', ')}]);`;
  },
  renameEnumValues(ast, _, currentSchema) {
    return `await db.renameEnumValues(${quoteSchemaTable(
      ast,
      currentSchema,
    )}, { ${Object.entries(ast.values)
      .map(([from, to]) => `${quoteObjectKey(from, false)}: ${singleQuote(to)}`)
      .join(', ')} });`;
  },
  changeEnumValues(ast, _, currentSchema) {
    return `await db.changeEnumValues(${quoteSchemaTable(
      ast,
      currentSchema,
    )}, [${ast.fromValues.map(singleQuote).join(', ')}], [${ast.toValues
      .map(singleQuote)
      .join(', ')}]);`;
  },
  domain(ast, _, currentSchema) {
    return `await db.${ast.action}Domain(${quoteSchemaTable(
      ast,
      currentSchema,
    )}, (t) => ${ast.baseType.toCode(
      { t: 't', table: ast.name, currentSchema },
      ast.baseType.data.name ?? '',
    )});`;
  },
  collation(ast, _, currentSchema) {
    const params: string[] = [];
    if (ast.locale) params.push(`locale: '${ast.locale}',`);
    if (ast.lcCollate) params.push(`lcCollate: '${ast.lcCollate}',`);
    if (ast.lcCType) params.push(`lcCType: '${ast.lcCType}',`);
    if (ast.provider) params.push(`provider: '${ast.provider}',`);
    if (ast.deterministic) params.push(`deterministic: ${ast.deterministic},`);
    if (ast.version) params.push(`version: '${ast.version}',`);

    return [
      `await db.createCollation(${quoteSchemaTable(ast, currentSchema)}, {`,
      params,
      '});',
    ];
  },
  constraint(ast) {
    const table = quoteSchemaTable({
      schema: ast.tableSchema,
      name: ast.tableName,
    });

    if (ast.references) {
      return [
        `await db.addForeignKey(`,
        [`${table},`, ...referencesArgsToCode(ast.references, ast.name, true)],
        ');',
      ];
    }

    const check = ast.check as TableData.Check;

    return [
      `await db.addCheck(${table}, ${rawSqlToCode(check, 't')}${
        ast.name ? `, ${singleQuote(ast.name)}` : ''
      });`,
    ];
  },
  renameTableItem(ast) {
    return [
      `await db.rename${
        ast.kind === 'INDEX' ? 'Index' : 'Constraint'
      }(${quoteSchemaTable({
        schema: ast.tableSchema,
        name: ast.tableName,
      })}, ${singleQuote(ast.from)}, ${singleQuote(ast.to)});`,
    ];
  },
  view(ast, _, currentSchema) {
    const code: Code[] = [
      `await db.${ast.action}View(${quoteSchemaTable(ast, currentSchema)}`,
    ];

    const options: Code[] = [];
    const { options: astOptions } = ast;
    if (astOptions.createOrReplace !== undefined)
      options.push(`createOrReplace: ${astOptions.createOrReplace},`);
    if (astOptions.dropIfExists !== undefined)
      options.push(`dropIfExists: ${astOptions.dropIfExists},`);
    if (astOptions.dropMode)
      options.push(`dropMode: '${astOptions.dropMode}',`);
    if (astOptions.temporary !== undefined)
      options.push(`temporary: ${astOptions.temporary},`);
    if (astOptions.recursive !== undefined)
      options.push(`recursive: ${astOptions.recursive},`);
    if (astOptions.columns)
      options.push(
        `columns: [${astOptions.columns.map(singleQuote).join(', ')}],`,
      );

    if (astOptions.checkOption)
      options.push(`checkOption: '${astOptions.checkOption}',`);
    if (astOptions.securityBarrier !== undefined)
      options.push(`securityBarrier: ${astOptions.securityBarrier},`);
    if (astOptions.securityInvoker !== undefined)
      options.push(`securityInvoker: ${astOptions.securityInvoker},`);

    if (options.length) {
      addCode(code, ', {');
      code.push(options, '}');
    }

    addCode(code, ', ');

    addViewSqlCode(code, ast.sql);

    addCode(code, ');');
    return code;
  },
  materializedView(ast, _, currentSchema) {
    const code: Code[] = [
      `await db.${ast.action}MaterializedView(${quoteSchemaTable(
        ast,
        currentSchema,
      )}`,
    ];

    const options: Code[] = [];
    const { options: astOptions } = ast;
    if (astOptions.dropIfExists !== undefined)
      options.push(`dropIfExists: ${astOptions.dropIfExists},`);
    if (astOptions.dropMode)
      options.push(`dropMode: '${astOptions.dropMode}',`);
    if (astOptions.columns)
      options.push(
        `columns: [${astOptions.columns.map(singleQuote).join(', ')}],`,
      );
    if (astOptions.withData !== undefined)
      options.push(`withData: ${astOptions.withData},`);

    if (options.length) {
      addCode(code, ', {');
      code.push(options, '}');
    }

    addCode(code, ', ');
    addViewSqlCode(code, ast.sql);

    addCode(code, ');');
    return code;
  },
  role(ast) {
    const params = roleParams(ast.name, ast);

    const arr: Code = [
      `await db.${ast.action}Role(${singleQuote(ast.name)}${
        params.length ? ', {' : ');'
      }`,
    ];

    if (params.length) {
      arr.push(params);
      arr.push('});');
    }

    return arr;
  },
  renameRole(ast) {
    return `await db.renameRole(${singleQuote(ast.from)}, ${singleQuote(
      ast.to,
    )});`;
  },
  changeRole(ast) {
    const from = roleParams(ast.name, ast.from, ast.to);
    const to = roleParams(ast.name, ast.to, ast.from, true);

    return [
      `await db.changeRole(${singleQuote(ast.name)}, {`,
      [...(from.length ? ['from: {', from, '},'] : []), 'to: {', to, '},'],
      '});',
    ];
  },
  defaultPrivilege(ast) {
    const code: Code[] = [`await db.changeDefaultPrivileges({`];

    const props: Code[] = [];

    if (ast.owner) {
      props.push(`owner: ${singleQuote(ast.owner)},`);
    }

    props.push(`grantee: ${singleQuote(ast.grantee)},`);
    if (ast.schema) {
      props.push(`schema: ${singleQuote(ast.schema)},`);
    }

    const objectConfigToCode = (
      config: RakeDbAst.DefaultPrivilege['grant'],
    ): Code[] => {
      const result: Code[] = [];
      for (const key of [
        'tables',
        'sequences',
        'functions',
        'types',
        'schemas',
        'largeObjects',
      ] as const) {
        const value = config?.[key];
        if (!value) continue;

        const { privileges, grantablePrivileges } = value;
        const hasPrivileges = privileges?.length;
        const hasGrantable = grantablePrivileges?.length;

        if (!hasPrivileges && !hasGrantable) continue;

        // Opening brace as string (current level)
        result.push(`${key}: {`);

        // Content as array (+1 indentation level)
        const lines: string[] = [];
        if (hasPrivileges) {
          lines.push(
            `privileges: [${privileges.map(singleQuote).join(', ')}],`,
          );
        }
        if (hasGrantable) {
          lines.push(
            `grantablePrivileges: [${grantablePrivileges
              .map(singleQuote)
              .join(', ')}],`,
          );
        }
        result.push(lines);

        // Closing brace as string (current level)
        result.push(`},`);
      }
      return result;
    };

    if (ast.grant) {
      const grantCode = objectConfigToCode(ast.grant);
      if (grantCode.length) {
        props.push('grant: {');
        props.push(grantCode);
        props.push('},');
      }
    }

    if (ast.revoke) {
      const revokeCode = objectConfigToCode(ast.revoke);
      if (revokeCode.length) {
        props.push('revoke: {');
        props.push(revokeCode);
        props.push('},');
      }
    }

    code.push(props);
    addCode(code, '});');
    return code;
  },
  tableRls(ast, _config, currentSchema) {
    const table = quoteSchemaTable(
      { schema: ast.schema, name: ast.table },
      currentSchema,
    );

    const method =
      ast.action === 'enable'
        ? 'enableRls'
        : ast.action === 'disable'
          ? 'disableRls'
          : ast.action === 'force'
            ? 'forceRls'
            : 'noForceRls';

    return `await db.${method}(${table});`;
  },
  policy(ast, _config, currentSchema) {
    const table = quoteSchemaTable(
      { schema: ast.schema, name: ast.table },
      currentSchema,
    );
    return [
      `await db.${ast.action}Policy(${table}, ${singleQuote(ast.name)}, {`,
      policyDefinitionToCode(ast),
      '});',
    ];
  },
  changePolicy(ast, _config, currentSchema) {
    const table = quoteSchemaTable(
      { schema: ast.schema, name: ast.table },
      currentSchema,
    );

    return [
      `await db.changePolicy(${table}, ${singleQuote(ast.name)}, {`,
      [
        'from: {',
        policyChangeDefinitionToCode(ast.from),
        '},',
        'to: {',
        policyChangeDefinitionToCode(ast.to),
        '},',
      ],
      '});',
    ];
  },
  grant(ast) {
    const props: string[] = [];

    props.push(`to: [${ast.to.map(singleQuote).join(', ')}],`);

    for (const key of grantTargetKeys) {
      const values = ast[key];
      if (values?.length) {
        props.push(`${key}: [${values.map(singleQuote).join(', ')}],`);
      }
    }

    if (ast.privileges?.length) {
      props.push(
        `privileges: [${ast.privileges.map(singleQuote).join(', ')}],`,
      );
    }

    if (ast.grantablePrivileges?.length) {
      props.push(
        `grantablePrivileges: [${ast.grantablePrivileges
          .map(singleQuote)
          .join(', ')}],`,
      );
    }

    if (ast.grantedBy) {
      props.push(`grantedBy: ${singleQuote(ast.grantedBy)},`);
    }

    if (ast.revokeMode) {
      props.push(`revokeMode: ${singleQuote(ast.revokeMode)},`);
    }

    return [`await db.${ast.action}({`, props, '});'];
  },
};

const grantTargetKeys = [
  'schemas',
  'tables',
  'sequences',
  'routines',
  'types',
  'domains',
  'databases',
  'allTablesIn',
  'allSequencesIn',
  'allRoutinesIn',
] as const;

const policyDefinitionToCode = (policy: RakeDbAst.PolicyDefinition): Code[] => {
  const code: Code[] = [`as: ${singleQuote(policy.as)},`];

  if (policy.for) {
    code.push(`for: ${singleQuote(policy.for)},`);
  }

  if (policy.to?.length) {
    code.push(`to: [${policy.to.map(singleQuote).join(', ')}],`);
  }

  if (policy.using) {
    code.push(`using: ${rawSqlStringToCode(policy.using)},`);
  }

  if (policy.withCheck) {
    code.push(`withCheck: ${rawSqlStringToCode(policy.withCheck)},`);
  }

  return code;
};

const policyChangeDefinitionToCode = (
  policy: RakeDbAst.PolicyChangeDefinition,
): Code[] => {
  const code: Code[] = [];

  if ('table' in policy && policy.table) {
    code.push(`table: ${singleQuote(policy.table)},`);
  }

  if (policy.name) {
    code.push(`name: ${singleQuote(policy.name)},`);
  }

  if (isPolicyRecreateDefinition(policy)) {
    code.push(...policyDefinitionToCode(policy));
  } else {
    if (policy.to?.length) {
      code.push(`to: [${policy.to.map(singleQuote).join(', ')}],`);
    }

    if (policy.using) {
      code.push(`using: ${rawSqlStringToCode(policy.using)},`);
    }

    if (policy.withCheck) {
      code.push(`withCheck: ${rawSqlStringToCode(policy.withCheck)},`);
    }
  }

  return code;
};

const isPolicyRecreateDefinition = (
  policy: RakeDbAst.PolicyChangeDefinition,
): policy is RakeDbAst.PolicyDefinition => {
  return (
    policy.as !== undefined ||
    policy.for !== undefined ||
    policy.table !== undefined
  );
};

const rawSqlStringToCode = (sql: string) => {
  return `db.sql${backtickQuote(sql)}`;
};

const addViewSqlCode = (
  code: Code[],
  sqlAst: RakeDbAst.View['sql'] | RakeDbAst.MaterializedView['sql'],
) => {
  if (!sqlAst._values) {
    const sql = sqlAst._sql;
    addCode(
      code,
      typeof sql === 'string'
        ? backtickQuote(sql)
        : templateLiteralSQLToCode(sql),
    );
  } else {
    addCode(code, rawSqlToCode(sqlAst, 'db'));
  }
};

const roleParams = (
  name: string,
  ast: Partial<DbStructure.Role>,
  compare?: Partial<DbStructure.Role>,
  to?: boolean,
): string[] => {
  const params: string[] = [];

  for (const key of [
    'name',
    'super',
    'inherit',
    'createRole',
    'createDb',
    'canLogin',
    'replication',
    'connLimit',
    'validUntil',
    'bypassRls',
    'config',
  ] as const) {
    if (key === 'name' && (!to || ast.name === name)) continue;

    let value: unknown = ast[key];
    if (!compare && (!value || (key === 'connLimit' && value === -1))) {
      continue;
    }

    value =
      value instanceof Date
        ? `'${value.toISOString()}'`
        : key === 'config'
          ? JSON.stringify(value)
          : typeof value === 'string'
            ? singleQuote(value)
            : value;

    if (compare) {
      const a = value === -1 || value === false ? undefined : value;
      const other = compare[key];
      const b = other === -1 || other === false ? undefined : other;
      if (a === b) {
        continue;
      }
    }

    params.push(`${key}: ${value},`);
  }

  return params;
};

const isTimestamp = (
  column: Column | undefined,
  type:
    | typeof TimestampTZColumn<ColumnSchemaConfig>
    | typeof TimestampColumn<ColumnSchemaConfig>,
): boolean => {
  if (!column) return false;

  const { default: def } = column.data;
  return Boolean(
    column instanceof type &&
    !column.data.isNullable &&
    def &&
    typeof def === 'object' &&
    isRawSQL(def) &&
    (typeof def._sql === 'object' ? def._sql[0][0] : def._sql) === 'now()',
  );
};

interface AnyTimestampsInfo {
  hasTZTimestamps: boolean;
  hasAnyTimestamps: boolean;
}

const getHasTimestamps = (
  createdAt: Column | undefined,
  updatedAt: Column | undefined,
): AnyTimestampsInfo => {
  const timestamps = getTimestampsInfo(createdAt, updatedAt, TimestampTZColumn);
  const timestampsNoTZ = getTimestampsInfo(
    createdAt,
    updatedAt,
    TimestampColumn,
  );

  return {
    hasTZTimestamps: timestamps,
    hasAnyTimestamps: timestamps || timestampsNoTZ,
  };
};

const getTimestampsInfo = (
  createdAt: Column | undefined,
  updatedAt: Column | undefined,
  type:
    | typeof TimestampTZColumn<ColumnSchemaConfig>
    | typeof TimestampColumn<ColumnSchemaConfig>,
): boolean => {
  return (
    isTimestamp(createdAt, type) &&
    isTimestamp(updatedAt, type) &&
    (!createdAt?.data.name || createdAt?.data.name === 'created_at') &&
    (!updatedAt?.data.name || updatedAt?.data.name === 'updated_at')
  );
};

const timestampsToCode = ({ hasTZTimestamps }: AnyTimestampsInfo): string => {
  const key = hasTZTimestamps ? 'timestamps' : 'timestampsNoTZ';
  return `t.${key}()`;
};
