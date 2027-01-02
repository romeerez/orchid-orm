import { astToMigration } from './ast-to-migration';
import { raw, TableData } from 'pqb/internal';
import { RakeDbAst } from '../ast';
import { makeRakeDbConfig } from '../config/config.public';
import { dbStructureMockFactory } from './db-structure.mockFactory';
import { testDefaultColumnTypes } from 'test-utils';

const t = testDefaultColumnTypes;

const config = makeRakeDbConfig({
  migrationsPath: 'migrations',
  import: (path) => import(path),
});

const act = (ast: RakeDbAst[]) => astToMigration('public', config, ast);

const template = (content: string) => `import { change } from '../dbScript';

change(async (db) => {
${content}
});
`;

const schema: RakeDbAst.Schema = {
  type: 'schema',
  action: 'create',
  name: 'schemaName',
};

const extension: RakeDbAst.Extension = {
  type: 'extension',
  action: 'create',
  name: 'extensionName',
};

const enumType: RakeDbAst.Enum = {
  type: 'enum',
  action: 'create',
  name: 'mood',
  values: ['sad', 'ok', 'happy'],
};

const table: RakeDbAst.Table = {
  type: 'table',
  action: 'create',
  schema: 'schema',
  name: 'table',
  noPrimaryKey: 'error',
  indexes: [],
  excludes: [],
  constraints: [],
  shape: {
    id: t.identity().primaryKey(),
  },
};

const domain: RakeDbAst.Domain = {
  type: 'domain',
  action: 'create',
  schema: 'schema',
  name: 'domainName',
  baseType: t
    .integer()
    .collate('C')
    .default(raw`123`)
    .check(raw`VALUE = 42`),
};

const collation: RakeDbAst.Collation = {
  type: 'collation',
  action: 'create',
  schema: 'schema',
  name: 'collationName',
  locale: 'locale',
  lcCollate: 'lcCollate',
  lcCType: 'lcCType',
  provider: 'provider',
  deterministic: true,
  version: '123',
};

const foreignKey: RakeDbAst.Constraint & { references: TableData.References } =
  {
    type: 'constraint',
    action: 'create',
    tableName: 'table',
    references: {
      columns: ['otherId'],
      fnOrTable: 'otherTable',
      foreignColumns: ['id'],
      options: {},
    },
  };

const check: RakeDbAst.Constraint & { check: TableData.Check } = {
  type: 'constraint',
  action: 'create',
  tableName: 'table',
  check: raw({ raw: 'sql' }),
};

const view: RakeDbAst.View = {
  type: 'view',
  action: 'create',
  schema: 'custom',
  name: 'view',
  shape: {
    id: t.integer(),
  },
  sql: raw({ raw: 'sql' }),
  options: {
    recursive: true,
    columns: ['id', 'name'],
    checkOption: 'LOCAL',
    securityBarrier: true,
    securityInvoker: true,
  },
  deps: [],
};

const materializedView: RakeDbAst.MaterializedView = {
  type: 'materializedView',
  action: 'create',
  schema: 'custom',
  name: 'materializedView',
  shape: {
    id: t.integer(),
  },
  sql: raw({ raw: 'sql' }),
  options: {
    columns: ['id', 'name'],
    withData: false,
  },
  deps: [],
};

const role: RakeDbAst.Role = {
  type: 'role',
  action: 'create',
  ...dbStructureMockFactory.role(),
};

const expectResult = (code: string | undefined, expected: string) => {
  expect(`import { change } from '../dbScript';\n${code}`).toBe(expected);
};

describe('astToMigration', () => {
  beforeEach(jest.clearAllMocks);

  it('should return undefined when ast is empty', () => {
    const result = act([]);

    expect(result).toBe(undefined);
  });

  it('should put schema, extension, enum to first change, tables to separate changes, foreignKeys in last change', () => {
    const result = act([
      schema,
      extension,
      enumType,
      {
        ...table,
        shape: {
          id: t.uuid().primaryKey(),
          enum: t.enum(enumType.name, enumType.values),
        },
      },
      { ...table, name: 'other' },
      foreignKey,
    ]);

    expectResult(
      result,
      `import { change } from '../dbScript';

change(async (db) => {
  await db.createSchema('schemaName');

  await db.createExtension('extensionName');

  await db.createEnum('mood', ['sad', 'ok', 'happy']);

  await db.createTable('schema.other', (t) => ({
    id: t.identity().primaryKey(),
  }));

  await db.addForeignKey(
    'table',
    ['otherId'],
    'otherTable',
    ['id'],
  );
});

change(async (db) => {
  await db.createTable('schema.table', (t) => ({
    id: t.uuid().primaryKey(),
    enum: t.enum('mood'),
  }));
});
`,
    );
  });

  it('should create schema', () => {
    const result = act([schema]);

    expectResult(result, template(`  await db.createSchema('schemaName');`));
  });

  it('should create extension', () => {
    const result = act([
      {
        ...extension,
        version: '123',
      },
    ]);

    expectResult(
      result,
      template(`  await db.createExtension('extensionName', {
    version: '123',
  });`),
    );
  });

  describe('enum', () => {
    it('should create enum', () => {
      const result = act([
        {
          ...enumType,
          schema: 'schema',
        },
      ]);

      expectResult(
        result,
        template(
          `  await db.createEnum('schema.mood', ['sad', 'ok', 'happy']);`,
        ),
      );
    });

    it.each(['add', 'drop'] as const)('should %s enum values', (action) => {
      const result = act([
        {
          type: 'enumValues',
          action,
          schema: 'schema',
          name: 'mood',
          values: ['ok', 'happy'],
        },
      ]);

      expectResult(
        result,
        template(
          `  await db.${action}EnumValues('schema.mood', ['ok', 'happy']);`,
        ),
      );
    });

    it('should rename enum values', () => {
      const result = act([
        {
          type: 'renameEnumValues',
          schema: 'schema',
          name: 'enum',
          values: { a: 'b', c: 'd' },
        },
      ]);

      expectResult(
        result,
        template(
          `  await db.renameEnumValues('schema.enum', { a: 'b', c: 'd' });`,
        ),
      );
    });
  });

  describe('table', () => {
    it('should create table', () => {
      const result = act([table]);

      expectResult(
        result,
        template(`  await db.createTable('schema.table', (t) => ({
    id: t.identity().primaryKey(),
  }));`),
      );
    });

    it('should add columns with indexes, excludes, and foreignKeys', () => {
      const result = act([
        {
          ...table,
          shape: {
            someId: t
              .integer()
              // @ts-expect-error name as argument is deprecated
              .unique('indexName', { nullsNotDistinct: true })
              // @ts-expect-error name as argument is deprecated
              .exclude('=', 'excludeName', { order: 'ASC' })
              .foreignKey('otherTable', 'otherId', {
                name: 'fkey',
                match: 'FULL',
                onUpdate: 'CASCADE',
                onDelete: 'CASCADE',
              }),
            someId2: t
              .integer()
              .unique({ name: 'indexName', nullsNotDistinct: true })
              .exclude('=', { name: 'excludeName', order: 'ASC' }),
          },
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.createTable('schema.table', (t) => ({
    someId: t.integer().foreignKey('otherTable', 'otherId', {
      name: 'fkey',
      match: 'FULL',
      onUpdate: 'CASCADE',
      onDelete: 'CASCADE',
    }).unique({
      name: 'indexName',
      nullsNotDistinct: true,
    }).exclude('=', {
      name: 'excludeName',
      order: 'ASC',
    }),
    someId2: t.integer().unique({
      name: 'indexName',
      nullsNotDistinct: true,
    }).exclude('=', {
      name: 'excludeName',
      order: 'ASC',
    }),
  }));
});
`,
      );
    });

    it('should add composite primaryKeys, indexes, excludes, foreignKeys', () => {
      const result = act([
        {
          ...table,
          shape: {
            id: t.identity().primaryKey(),
          },
          primaryKey: { columns: ['id', 'name'], name: 'pkey' },
          indexes: [
            {
              columns: [{ column: 'id' }, { column: 'name' }],
              options: { name: 'index', unique: true, nullsNotDistinct: true },
            },
          ],
          excludes: [
            {
              columns: [
                { column: 'id', with: '=' },
                { column: 'name', with: '!=' },
              ],
              options: {
                name: 'exclude',
                where: 'whe',
              },
            },
          ],
          constraints: [
            {
              references: {
                columns: ['id', 'name'],
                fnOrTable: 'otherTable',
                foreignColumns: ['otherId', 'otherName'],
                options: {
                  name: 'fkey',
                  match: 'FULL',
                  onUpdate: 'CASCADE',
                  onDelete: 'CASCADE',
                },
              },
            },
          ],
        },
      ]);

      expectResult(
        result,
        template(`  await db.createTable(
    'schema.table',
    (t) => ({
      id: t.identity().primaryKey(),
    }),
    (t) => [
      t.primaryKey(['id', 'name'], 'pkey'),
      t.unique(['id', 'name'], {
        name: 'index',
        nullsNotDistinct: true,
      }),
      t.exclude(
        [
          {
            column: 'id',
            with: '=',
          },
          {
            column: 'name',
            with: '!=',
          },
        ],
        {
          name: 'exclude',
          where: 'whe',
        },
      ),
      t.foreignKey(
        ['id', 'name'],
        'otherTable',
        ['otherId', 'otherName'],
        {
          name: 'fkey',
          match: 'FULL',
          onUpdate: 'CASCADE',
          onDelete: 'CASCADE',
        },
      ),
    ],
  );`),
      );
    });

    it('should change table comment', () => {
      const result = act([
        {
          type: 'changeTable',
          schema: 'schema',
          name: 'table',
          comment: ['from', 'two'],
          shape: {},
          add: {},
          drop: {},
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.changeTable(
    'schema.table',
    { comment: ["from","two"] },
    (t) => ({}),
  );
});
`,
      );
    });

    it('should add, drop, change columns', () => {
      const result = act([
        {
          type: 'changeTable',
          schema: 'schema',
          name: 'table',
          shape: {
            add: {
              type: 'add',
              item: t.integer(),
            },
            drop: {
              type: 'drop',
              item: t.text(),
            },
            change: {
              type: 'change',
              name: 'name',
              from: { column: t.boolean() },
              to: { column: t.timestamp() },
              using: {
                usingUp: t.sql`up`,
                usingDown: t.sql`down`,
              },
            },
          },
          add: {},
          drop: {},
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.changeTable('schema.table', (t) => ({
    add: t.add(t.integer()),
    drop: t.drop(t.text()),
    change: t.name('name').change(t.boolean(), t.timestamp(), {
      usingUp: t.sql\`up\`,
      usingDown: t.sql\`down\`,
    }),
  }));
});
`,
      );
    });

    it('should add timestamps', () => {
      const result = act([
        {
          type: 'changeTable',
          schema: 'schema',
          name: 'table',
          shape: {
            createdAt: {
              type: 'add',
              item: t.timestamp().default(raw({ raw: 'now()' })),
            },
            updatedAt: {
              type: 'add',
              item: t.timestamp().default(raw({ raw: 'now()' })),
            },
          },
          add: {},
          drop: {},
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.changeTable('schema.table', (t) => ({
    ...t.add(t.timestamps()),
  }));
});
`,
      );
    });

    it('should drop timestamps', () => {
      const result = act([
        {
          type: 'changeTable',
          schema: 'schema',
          name: 'table',
          shape: {
            createdAt: {
              type: 'drop',
              item: t.timestamp().default(raw`now()`),
            },
            updatedAt: {
              type: 'drop',
              item: t.timestamp().default(raw`now()`),
            },
          },
          add: {},
          drop: {},
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.changeTable('schema.table', (t) => ({
    ...t.drop(t.timestamps()),
  }));
});
`,
      );
    });

    it('should add and drop primary key', () => {
      const primaryKey: TableData.PrimaryKey = {
        columns: ['one', 'two'],
        name: 'pkey',
      };

      const result = act([
        {
          type: 'changeTable',
          schema: 'schema',
          name: 'table',
          shape: {},
          add: {
            primaryKey,
          },
          drop: {
            primaryKey,
          },
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.changeTable('schema.table', (t) => ({
    ...t.drop(t.primaryKey(['one', 'two'], 'pkey')),
    ...t.add(t.primaryKey(['one', 'two'], 'pkey')),
  }));
});
`,
      );
    });

    it('should add and drop index', () => {
      const index: TableData.Index = {
        columns: [
          {
            column: 'column',
            collate: 'collate',
            opclass: 'opclass',
            order: 'order',
            weight: 'A',
          },
          { expression: 'expression' },
        ],
        options: {
          name: 'idx',
          unique: true,
          using: 'using',
          nullsNotDistinct: true,
          include: ['include'],
          with: 'with',
          tablespace: 'tablespace',
          where: 'where',
          language: 'language',
          languageColumn: 'languageColumn',
          tsVector: true,
          dropMode: 'CASCADE',
        },
      };

      const result = act([
        {
          type: 'changeTable',
          schema: 'schema',
          name: 'table',
          shape: {},
          add: {
            indexes: [index],
          },
          drop: {
            indexes: [index],
          },
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.changeTable('schema.table', (t) => ({
    ...t.drop(
      t.searchIndex(
        [
          {
            column: 'column',
            collate: 'collate',
            opclass: 'opclass',
            order: 'order',
            weight: 'A',
          },
          {
            expression: 'expression',
          },
        ],
        {
          unique: true,
          name: 'idx',
          using: 'using',
          nullsNotDistinct: true,
          include: ['include'],
          with: 'with',
          tablespace: 'tablespace',
          where: 'where',
          language: 'language',
          languageColumn: 'languageColumn',
          dropMode: 'CASCADE',
        },
      ),
    ),
    ...t.add(
      t.searchIndex(
        [
          {
            column: 'column',
            collate: 'collate',
            opclass: 'opclass',
            order: 'order',
            weight: 'A',
          },
          {
            expression: 'expression',
          },
        ],
        {
          unique: true,
          name: 'idx',
          using: 'using',
          nullsNotDistinct: true,
          include: ['include'],
          with: 'with',
          tablespace: 'tablespace',
          where: 'where',
          language: 'language',
          languageColumn: 'languageColumn',
          dropMode: 'CASCADE',
        },
      ),
    ),
  }));
});
`,
      );
    });

    it('should add and drop exclude', () => {
      const item: TableData.Exclude = {
        columns: [
          {
            column: 'column',
            with: '=',
            collate: 'collate',
            opclass: 'opclass',
            order: 'order',
          },
          {
            expression: 'expression',
            with: '&&',
          },
        ],
        options: {
          name: 'exc',
          using: 'using',
          include: ['include'],
          with: 'with',
          tablespace: 'tablespace',
          where: 'where',
          dropMode: 'CASCADE',
        },
      };

      const result = act([
        {
          type: 'changeTable',
          schema: 'schema',
          name: 'table',
          shape: {},
          add: {
            excludes: [item],
          },
          drop: {
            excludes: [item],
          },
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.changeTable('schema.table', (t) => ({
    ...t.drop(
      t.exclude(
        [
          {
            column: 'column',
            collate: 'collate',
            opclass: 'opclass',
            order: 'order',
            with: '=',
          },
          {
            expression: 'expression',
            with: '&&',
          },
        ],
        {
          name: 'exc',
          using: 'using',
          include: ['include'],
          with: 'with',
          tablespace: 'tablespace',
          where: 'where',
          dropMode: 'CASCADE',
        },
      ),
    ),
    ...t.add(
      t.exclude(
        [
          {
            column: 'column',
            collate: 'collate',
            opclass: 'opclass',
            order: 'order',
            with: '=',
          },
          {
            expression: 'expression',
            with: '&&',
          },
        ],
        {
          name: 'exc',
          using: 'using',
          include: ['include'],
          with: 'with',
          tablespace: 'tablespace',
          where: 'where',
          dropMode: 'CASCADE',
        },
      ),
    ),
  }));
});
`,
      );
    });

    it('should rename a column', () => {
      const result = act([
        {
          type: 'changeTable',
          name: 'table',
          shape: {
            from: {
              type: 'rename',
              name: 'to',
            },
          },
          add: {},
          drop: {},
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.changeTable('table', (t) => ({
    from: t.rename('to'),
  }));
});
`,
      );
    });
  });

  describe('foreignKey', () => {
    it('should add standalone foreignKey', () => {
      const result = act([
        {
          ...foreignKey,
          tableSchema: 'custom',
          name: 'fkey',
          references: {
            ...foreignKey.references,
            options: {
              match: 'FULL',
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
          },
        },
      ]);

      expectResult(
        result,
        template(`  await db.addForeignKey(
    'custom.table',
    ['otherId'],
    'otherTable',
    ['id'],
    {
      name: 'fkey',
      match: 'FULL',
      onUpdate: 'CASCADE',
      onDelete: 'CASCADE',
    },
  );`),
      );
    });

    it('should create a table with a self-referencing foreign key', () => {
      const result = act([
        {
          ...table,
          shape: {
            id: t.uuid().primaryKey(),
            selfId: t
              .integer()
              .foreignKey(`${table.schema}.${table.name}`, 'id'),
          },
        },
      ]);

      expectResult(
        result,
        template(`  await db.createTable('schema.table', (t) => ({
    id: t.uuid().primaryKey(),
    selfId: t.integer().foreignKey('schema.table', 'id'),
  }));`),
      );
    });

    it('should create a table with a self-referencing composite foreign key', () => {
      const result = act([
        {
          ...table,
          shape: {
            id: t.identity(),
            name: t.text(),
          },
          primaryKey: { columns: ['id', 'name'] },
          constraints: [
            {
              references: {
                columns: ['id', 'name'],
                fnOrTable: 'schema.table',
                foreignColumns: ['id', 'name'],
              },
            },
          ],
        },
      ]);

      expectResult(
        result,
        template(`  await db.createTable(
    'schema.table',
    (t) => ({
      id: t.identity(),
      name: t.text(),
    }),
    (t) => [
      t.primaryKey(['id', 'name']),
      t.foreignKey(
        ['id', 'name'],
        'schema.table',
        ['id', 'name'],
      ),
    ],
  );`),
      );
    });

    it('should drop a table with a self-referencing foreign key', () => {
      const result = act([
        {
          ...table,
          action: 'drop',
          shape: {
            id: t.uuid().primaryKey(),
            selfId: t
              .integer()
              .foreignKey(`${table.schema}.${table.name}`, 'id'),
          },
        },
      ]);

      expectResult(
        result,
        template(`  await db.dropTable('schema.table', (t) => ({
    id: t.uuid().primaryKey(),
    selfId: t.integer().foreignKey('schema.table', 'id'),
  }));`),
      );
    });
  });

  it('should drop a table with a self-referencing composite foreign key', () => {
    const result = act([
      {
        ...table,
        action: 'drop',
        shape: {
          id: t.identity(),
          name: t.text(),
        },
        primaryKey: { columns: ['id', 'name'] },
        constraints: [
          {
            references: {
              columns: ['id', 'name'],
              fnOrTable: 'schema.table',
              foreignColumns: ['id', 'name'],
            },
          },
        ],
      },
    ]);

    expectResult(
      result,
      template(`  await db.dropTable(
    'schema.table',
    (t) => ({
      id: t.identity(),
      name: t.text(),
    }),
    (t) => [
      t.primaryKey(['id', 'name']),
      t.foreignKey(
        ['id', 'name'],
        'schema.table',
        ['id', 'name'],
      ),
    ],
  );`),
    );
  });

  describe('check', () => {
    it('should add column check', () => {
      const result = act([
        {
          ...table,
          shape: {
            id: table.shape.id
              .check(raw({ raw: 'column > 10' }))
              .check(raw({ raw: 'column < 20' })),
          },
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.createTable('schema.table', (t) => ({
    id: t.identity().primaryKey().check(t.sql\`column > 10\`).check(t.sql\`column < 20\`),
  }));
});
`,
      );
    });

    it('should add table check', () => {
      const result = act([
        {
          ...table,
          constraints: [
            {
              check: raw({ raw: 'sql' }),
            },
          ],
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.createTable(
    'schema.table',
    (t) => ({
      id: t.identity().primaryKey(),
    }),
    (t) => t.check(t.sql\`sql\`),
  );
});
`,
      );
    });

    it('should add check', () => {
      const result = act([check]);

      expectResult(
        result,
        template(`  await db.addCheck('table', t.sql\`sql\`);`),
      );
    });
  });

  describe('renameConstraint', () => {
    it('should rename a constraint', () => {
      const result = act([
        {
          type: 'renameTableItem',
          kind: 'CONSTRAINT',
          tableSchema: 'schema',
          tableName: 'table',
          from: 'from',
          to: 'to',
        },
      ]);

      expectResult(
        result,
        template(`  await db.renameConstraint('schema.table', 'from', 'to');`),
      );
    });
  });

  describe('renameIndex', () => {
    it('should rename an index', () => {
      const result = act([
        {
          type: 'renameTableItem',
          kind: 'INDEX',
          tableSchema: 'schema',
          tableName: 'table',
          from: 'from',
          to: 'to',
        },
      ]);

      expectResult(
        result,
        template(`  await db.renameIndex('schema.table', 'from', 'to');`),
      );
    });
  });

  describe('domain', () => {
    it('should add domain', () => {
      const result = act([domain]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.createDomain('schema.domainName', (t) => t.integer().default(t.sql\`123\`).check(t.sql\`VALUE = 42\`).collate('C'));
});
`,
      );
    });
  });

  describe('collation', () => {
    it('should add collation', () => {
      const result = act([collation]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.createCollation('schema.collationName', {
    locale: 'locale',
    lcCollate: 'lcCollate',
    lcCType: 'lcCType',
    provider: 'provider',
    deterministic: true,
    version: '123',
  });
});
`,
      );
    });
  });

  describe('identity', () => {
    it('should add identity columns', () => {
      const result = act([
        {
          ...table,
          shape: {
            identity: t.smallint().identity(),
            identityAlways: t.identity({
              always: true,
              increment: 2,
              start: 3,
              min: 4,
              max: 5,
              cache: 6,
              cycle: true,
            }),
          },
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.createTable('schema.table', (t) => ({
    identity: t.smallint().identity(),
    identityAlways: t.identity({
      always: true,
      increment: 2,
      start: 3,
      min: 4,
      max: 5,
      cache: 6,
      cycle: true,
    }),
  }));
});
`,
      );
    });
  });

  describe('view', () => {
    it('should create view', () => {
      const result = act([view]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.createView('custom.view', {
    recursive: true,
    columns: ['id', 'name'],
    checkOption: 'LOCAL',
    securityBarrier: true,
    securityInvoker: true,
  }, \`sql\`);
});
`,
      );
    });

    it('should create each view in its own change after the items that do not depend on it', () => {
      const makeView = (name: string): RakeDbAst.View => ({
        ...view,
        schema: undefined,
        name,
        options: {},
      });

      const result = act([
        makeView('view1'),
        makeView('view2'),
        {
          type: 'grant',
          action: 'grant',
          to: ['app_user'],
          tables: ['view1'],
          privileges: ['SELECT'],
        },
        table,
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.createTable('schema.table', (t) => ({
    id: t.identity().primaryKey(),
  }));
});

change(async (db) => {
  await db.createView('view1', \`sql\`);
});

change(async (db) => {
  await db.grant({
    to: ['app_user'],
    tables: ['view1'],
    privileges: ['SELECT'],
  });
});

change(async (db) => {
  await db.createView('view2', \`sql\`);
});
`,
      );
    });

    it('should create a view after the view it depends on', () => {
      const result = act([
        {
          ...view,
          schema: undefined,
          name: 'view1',
          options: {},
          deps: [{ schemaName: 'public', name: 'view2' }],
        },
        { ...view, schema: undefined, name: 'view2', options: {} },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.createView('view2', \`sql\`);
});

change(async (db) => {
  await db.createView('view1', \`sql\`);
});
`,
      );
    });

    it('should recreate views, one of which reads the other, around changing what they read', () => {
      const view1 = { ...view, schema: undefined, name: 'view1', options: {} };
      const view2 = { ...view1, name: 'view2' };
      const grant: RakeDbAst.Grant = {
        type: 'grant',
        action: 'grant',
        to: ['app_user'],
        tables: ['view1'],
        privileges: ['SELECT'],
      };

      const result = act([
        {
          type: 'changeTable',
          name: 'table',
          shape: { name: { type: 'drop', item: t.text() } },
          add: {},
          drop: {},
        },
        grant,
        { ...grant, action: 'revoke', privileges: ['INSERT'] },
        {
          ...view1,
          action: 'drop',
          deps: [{ schemaName: 'public', name: 'table', columns: ['name'] }],
        },
        view1,
        {
          ...view2,
          action: 'drop',
          deps: [{ schemaName: 'public', name: 'view1', columns: ['id'] }],
        },
        view2,
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.revoke({
    to: ['app_user'],
    tables: ['view1'],
    privileges: ['INSERT'],
  });

  await db.dropView('view2', \`sql\`);
});

change(async (db) => {
  await db.dropView('view1', \`sql\`);
});

change(async (db) => {
  await db.changeTable('table', (t) => ({
    name: t.drop(t.text()),
  }));
});

change(async (db) => {
  await db.createView('view1', \`sql\`);
});

change(async (db) => {
  await db.grant({
    to: ['app_user'],
    tables: ['view1'],
    privileges: ['SELECT'],
  });
});

change(async (db) => {
  await db.createView('view2', \`sql\`);
});
`,
      );
    });

    it('should wait for dropping a view to change collation of a column that it reads', () => {
      const result = act([
        {
          type: 'changeTable',
          name: 'table',
          shape: {
            name: {
              type: 'change',
              from: { column: t.text() },
              to: { column: t.text().collate('C') },
            },
          },
          add: {},
          drop: {},
        },
        {
          ...view,
          schema: undefined,
          options: {},
          action: 'drop',
          deps: [{ schemaName: 'public', name: 'table', columns: ['name'] }],
        },
      ]);

      expect(result).toMatch(/db\.dropView[^]*\nchange\([^]*db\.changeTable/);
    });

    it('should not wait for dropping a view when it does not block changes of the table', () => {
      const result = act([
        {
          type: 'changeTable',
          name: 'table',
          shape: {
            name: {
              type: 'change',
              from: { column: t.text() },
              to: { column: t.text().nullable() },
            },
            added: { type: 'add', item: t.text() },
          },
          add: {},
          drop: {},
        },
        {
          ...view,
          schema: undefined,
          options: {},
          action: 'drop',
          deps: [{ schemaName: 'public', name: 'table', columns: ['name'] }],
        },
      ]);

      expect(result?.match(/\nchange\(/g)).toHaveLength(1);
      expect(result).toMatch(/db\.changeTable[^]*db\.dropView/);
    });

    it('should create a materialized view before policies of new tables and after policies of other tables', () => {
      const makePolicy = (table: string): RakeDbAst.Policy => ({
        type: 'policy',
        action: 'create',
        table,
        name: `${table}Policy`,
        as: 'PERMISSIVE',
        using: 'true',
      });

      const result = act([
        {
          ...table,
          schema: undefined,
          name: 'new',
          constraints: [
            {
              // must not be confused with the table of the same name
              name: 'existing',
              references: {
                columns: ['id'],
                fnOrTable: 'existing',
                foreignColumns: ['id'],
              },
            },
          ],
        },
        makePolicy('new'),
        makePolicy('existing'),
        {
          ...materializedView,
          schema: undefined,
          sql: raw({ raw: 'SELECT id FROM existing' }),
          options: {},
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.createTable(
    'new',
    (t) => ({
      id: t.identity().primaryKey(),
    }),
    (t) => 
      t.foreignKey(
        ['id'],
        'existing',
        ['id'],
        {
          name: 'existing',
        },
      ),
  );
});

change(async (db) => {
  await db.createPolicy('existing', 'existingPolicy', {
    as: 'PERMISSIVE',
    using: db.sql\`true\`,
  });
});

change(async (db) => {
  await db.createMaterializedView('materializedView', \`SELECT id FROM existing\`);
});

change(async (db) => {
  await db.createPolicy('new', 'newPolicy', {
    as: 'PERMISSIVE',
    using: db.sql\`true\`,
  });
});
`,
      );
    });

    it('should escape view SQL and preserve interpolations', () => {
      const result = act([
        {
          ...view,
          options: {},
          sql: raw`SELECT '\\d\`\${x}' LIMIT ${1}`,
        },
      ]);

      expectResult(
        result,
        template(
          "  await db.createView('custom.view', `SELECT '\\\\d\\`\\${x}' LIMIT ${1}`);",
        ),
      );
    });

    it('should create view with sql values', () => {
      const result = act([
        { ...view, sql: raw({ raw: '$a' }).values({ a: 1 }) },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.createView('custom.view', {
    recursive: true,
    columns: ['id', 'name'],
    checkOption: 'LOCAL',
    securityBarrier: true,
    securityInvoker: true,
  }, db.sql({ raw: '$a' }).values({"a":1}));
});
`,
      );
    });

    it('should drop view', () => {
      const result = act([{ ...view, action: 'drop' }]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.dropView('custom.view', {
    recursive: true,
    columns: ['id', 'name'],
    checkOption: 'LOCAL',
    securityBarrier: true,
    securityInvoker: true,
  }, \`sql\`);
});
`,
      );
    });
  });

  describe('materialized view', () => {
    it('should create materialized view', () => {
      const result = act([materializedView]);

      expectResult(
        result,
        template(`  await db.createMaterializedView('custom.materializedView', {
    columns: ['id', 'name'],
    withData: false,
  }, \`sql\`);`),
      );
    });

    it('should create materialized view with sql values', () => {
      const result = act([
        { ...materializedView, sql: raw({ raw: '$a' }).values({ a: 1 }) },
      ]);

      expectResult(
        result,
        template(`  await db.createMaterializedView('custom.materializedView', {
    columns: ['id', 'name'],
    withData: false,
  }, db.sql({ raw: '$a' }).values({"a":1}));`),
      );
    });

    it('should drop materialized view', () => {
      const result = act([
        {
          ...materializedView,
          action: 'drop',
          options: {
            ...materializedView.options,
            dropIfExists: true,
            dropMode: 'CASCADE',
            withData: true,
          },
        },
      ]);

      expectResult(
        result,
        template(`  await db.dropMaterializedView('custom.materializedView', {
    dropIfExists: true,
    dropMode: 'CASCADE',
    columns: ['id', 'name'],
    withData: true,
  }, \`sql\`);`),
      );
    });

    it('should create materialized view after its table and before its index', () => {
      const result = act([
        {
          ...table,
          schema: undefined,
          name: 'sales',
          shape: {
            id: t.identity().primaryKey(),
            total: t.integer(),
          },
        },
        {
          ...materializedView,
          schema: undefined,
          name: 'monthlySales',
          deps: [{ schemaName: 'public', name: 'sales' }],
        },
        {
          type: 'changeTable',
          name: 'monthlySales',
          shape: {},
          add: {
            indexes: [
              {
                columns: [{ column: 'id' }],
                options: { name: 'monthlySalesIdIdx' },
              },
            ],
          },
          drop: {},
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.createTable('sales', (t) => ({
    id: t.identity().primaryKey(),
    total: t.integer(),
  }));
});

change(async (db) => {
  await db.createMaterializedView('monthlySales', {
    columns: ['id', 'name'],
    withData: false,
  }, \`sql\`);
});

change(async (db) => {
  await db.changeTable('monthlySales', (t) => ({
    ...t.add(
      t.index(['id'], {
        name: 'monthlySalesIdIdx',
      })
    ),
  }));
});
`,
      );
    });
  });

  describe('role', () => {
    it('should create role', () => {
      const result = act([role]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.createRole('name');
});
`,
      );
    });

    it('should ignore -1 connLimit', () => {
      const result = act([{ ...role, connLimit: -1 }]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.createRole('name');
});
`,
      );
    });

    it('should create role with options', () => {
      const now = new Date();

      const result = act([
        {
          ...role,
          super: true,
          inherit: true,
          createRole: true,
          createDb: true,
          canLogin: true,
          replication: true,
          connLimit: 10,
          validUntil: now,
          bypassRls: true,
          config: {
            a: '1',
            b: '2',
          },
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.createRole('name', {
    super: true,
    inherit: true,
    createRole: true,
    createDb: true,
    canLogin: true,
    replication: true,
    connLimit: 10,
    validUntil: '${now.toISOString()}',
    bypassRls: true,
    config: {"a":"1","b":"2"},
  });
});
`,
      );
    });
  });

  describe('renameRole', () => {
    it('should rename role', () => {
      const result = act([
        {
          type: 'renameRole',
          from: 'from',
          to: 'to',
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.renameRole('from', 'to');
});
`,
      );
    });
  });

  describe('changeRole', () => {
    it('should rename role', () => {
      const role = dbStructureMockFactory.role();

      const result = act([
        {
          type: 'changeRole',
          name: 'from-name',
          from: {
            ...role,
            name: 'from-name',
          },
          to: {
            name: 'to-name',
          },
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.changeRole('from-name', {
    to: {
      name: 'to-name',
    },
  });
});
`,
      );
    });

    it('should change role', () => {
      const now = new Date();

      const result = act([
        {
          type: 'changeRole',
          name: 'from-name',
          from: {
            name: 'from-name',
            super: false,
            inherit: false,
            createRole: false,
            createDb: false,
            canLogin: false,
            replication: false,
            connLimit: -1,
            validUntil: now,
            bypassRls: false,
            config: {
              a: '1',
            },
          },
          to: {
            name: 'to-name',
            super: true,
            inherit: true,
            createRole: true,
            createDb: true,
            canLogin: true,
            replication: true,
            connLimit: 10,
            validUntil: undefined,
            bypassRls: true,
            config: {
              b: '2',
            },
          },
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.changeRole('from-name', {
    from: {
      super: false,
      inherit: false,
      createRole: false,
      createDb: false,
      canLogin: false,
      replication: false,
      connLimit: -1,
      validUntil: '${now.toISOString()}',
      bypassRls: false,
      config: {"a":"1"},
    },
    to: {
      name: 'to-name',
      super: true,
      inherit: true,
      createRole: true,
      createDb: true,
      canLogin: true,
      replication: true,
      connLimit: 10,
      validUntil: undefined,
      bypassRls: true,
      config: {"b":"2"},
    },
  });
});
`,
      );
    });
  });

  describe('defaultPrivilege', () => {
    it('should generate default privilege with grant only', () => {
      const result = act([
        {
          type: 'defaultPrivilege',
          grantee: 'some_role',
          schema: 'some_schema',
          grant: {
            tables: {
              privileges: ['SELECT', 'INSERT'],
            },
          },
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.changeDefaultPrivileges({
    grantee: 'some_role',
    schema: 'some_schema',
    grant: {
      tables: {
        privileges: ['SELECT', 'INSERT'],
      },
    },
  });
});
`,
      );
    });

    it('should generate default privilege with grantor, grant and revoke', () => {
      const result = act([
        {
          type: 'defaultPrivilege',
          owner: 'some_user',
          grantee: 'some_role',
          schema: 'some_schema',
          grant: {
            tables: {
              privileges: ['SELECT', 'INSERT'],
              grantablePrivileges: ['UPDATE', 'DELETE'],
            },
            sequences: {
              privileges: ['USAGE'],
            },
          },
          revoke: {
            functions: {
              grantablePrivileges: ['EXECUTE'],
            },
          },
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.changeDefaultPrivileges({
    owner: 'some_user',
    grantee: 'some_role',
    schema: 'some_schema',
    grant: {
      tables: {
        privileges: ['SELECT', 'INSERT'],
        grantablePrivileges: ['UPDATE', 'DELETE'],
      },
      sequences: {
        privileges: ['USAGE'],
      },
    },
    revoke: {
      functions: {
        grantablePrivileges: ['EXECUTE'],
      },
    },
  });
});
`,
      );
    });

    it('should generate global default privilege without schema', () => {
      const result = act([
        {
          type: 'defaultPrivilege',
          grantee: 'some_role',
          grant: {
            tables: {
              privileges: ['SELECT'],
            },
          },
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.changeDefaultPrivileges({
    grantee: 'some_role',
    grant: {
      tables: {
        privileges: ['SELECT'],
      },
    },
  });
});
`,
      );
    });

    it('should generate default privilege with schemas and largeObjects', () => {
      const result = act([
        {
          type: 'defaultPrivilege',
          grantee: 'some_role',
          grant: {
            schemas: {
              privileges: ['USAGE'],
            },
            largeObjects: {
              privileges: ['SELECT'],
            },
          },
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.changeDefaultPrivileges({
    grantee: 'some_role',
    grant: {
      schemas: {
        privileges: ['USAGE'],
      },
      largeObjects: {
        privileges: ['SELECT'],
      },
    },
  });
});
`,
      );
    });
  });

  describe('grant', () => {
    it('should generate grant with target keys, roles, privileges, and grantor', () => {
      const result = act([
        {
          type: 'grant',
          action: 'grant',
          to: ['app_user', 'readonly'],
          tables: ['public.project', 'public.task'],
          privileges: ['SELECT'],
          grantablePrivileges: ['REFERENCES'],
          grantedBy: 'app_owner',
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.grant({
    to: ['app_user', 'readonly'],
    tables: ['public.project', 'public.task'],
    privileges: ['SELECT'],
    grantablePrivileges: ['REFERENCES'],
    grantedBy: 'app_owner',
  });
});
`,
      );
    });

    it('should generate revoke with grant option and revoke mode', () => {
      const result = act([
        {
          type: 'grant',
          action: 'revoke',
          to: ['readonly'],
          schemas: ['public'],
          grantablePrivileges: ['USAGE'],
          revokeMode: 'CASCADE',
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.revoke({
    to: ['readonly'],
    schemas: ['public'],
    grantablePrivileges: ['USAGE'],
    revokeMode: 'CASCADE',
  });
});
`,
      );
    });

    it('should order grants after target creation and before target drops', () => {
      const result = act([
        {
          type: 'grant',
          action: 'revoke',
          to: ['readonly'],
          tables: ['app.project'],
          privileges: ['SELECT'],
        },
        {
          ...table,
          action: 'drop',
          schema: 'app',
          name: 'project',
        },
        {
          type: 'grant',
          action: 'grant',
          to: ['app_user'],
          tables: ['app.task'],
          privileges: ['SELECT'],
        },
        {
          ...table,
          action: 'create',
          schema: 'app',
          name: 'task',
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.revoke({
    to: ['readonly'],
    tables: ['app.project'],
    privileges: ['SELECT'],
  });

  await db.createTable('app.task', (t) => ({
    id: t.identity().primaryKey(),
  }));
});

change(async (db) => {
  await db.dropTable('app.project', (t) => ({
    id: t.identity().primaryKey(),
  }));

  await db.grant({
    to: ['app_user'],
    tables: ['app.task'],
    privileges: ['SELECT'],
  });
});
`,
      );
    });
  });

  describe('tableRls', () => {
    it('should generate enableRls for current schema table', () => {
      const result = act([
        {
          type: 'tableRls',
          action: 'enable',
          table: 'project',
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.enableRls('project');
});
`,
      );
    });

    it('should generate forceRls for schema-qualified table', () => {
      const result = act([
        {
          type: 'tableRls',
          action: 'force',
          schema: 'app',
          table: 'project',
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.forceRls('app.project');
});
`,
      );
    });
  });

  describe('policy', () => {
    it('should generate createPolicy for current schema table', () => {
      const result = act([
        {
          type: 'policy',
          action: 'create',
          table: 'project',
          name: 'project_select_same_tenant',
          as: 'PERMISSIVE',
          for: 'SELECT',
          to: ['app_user', 'app_admin'],
          using: "tenant_id = current_setting('app.tenant_id', true)::uuid",
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.createPolicy('project', 'project_select_same_tenant', {
    as: 'PERMISSIVE',
    for: 'SELECT',
    to: ['app_user', 'app_admin'],
    using: db.sql\`tenant_id = current_setting('app.tenant_id', true)::uuid\`,
  });
});
`,
      );
    });

    it('should generate dropPolicy for schema-qualified table', () => {
      const result = act([
        {
          type: 'policy',
          action: 'drop',
          schema: 'app',
          table: 'project',
          name: 'project_insert_same_tenant',
          as: 'RESTRICTIVE',
          for: 'INSERT',
          to: ['app_user'],
          withCheck: "tenant_id = current_setting('app.tenant_id', true)::uuid",
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.dropPolicy('app.project', 'project_insert_same_tenant', {
    as: 'RESTRICTIVE',
    for: 'INSERT',
    to: ['app_user'],
    withCheck: db.sql\`tenant_id = current_setting('app.tenant_id', true)::uuid\`,
  });
});
`,
      );
    });

    it('should generate changePolicy', () => {
      const result = act([
        {
          type: 'changePolicy',
          table: 'project',
          name: 'project_select_same_tenant',
          from: {
            name: 'project_select_same_tenant',
            to: ['app_user'],
            using: "tenant_id = current_setting('app.tenant_id', true)::uuid",
          },
          to: {
            name: 'project_select_same_tenant_v2',
            to: ['app_user', 'app_admin'],
            using:
              "tenant_id = current_setting('app.tenant_id', true)::uuid AND archived_at IS NULL",
          },
        },
      ]);

      expectResult(
        result,
        `import { change } from '../dbScript';

change(async (db) => {
  await db.changePolicy('project', 'project_select_same_tenant', {
    from: {
      name: 'project_select_same_tenant',
      to: ['app_user'],
      using: db.sql\`tenant_id = current_setting('app.tenant_id', true)::uuid\`,
    },
    to: {
      name: 'project_select_same_tenant_v2',
      to: ['app_user', 'app_admin'],
      using: db.sql\`tenant_id = current_setting('app.tenant_id', true)::uuid AND archived_at IS NULL\`,
    },
  });
});
`,
      );
    });
  });
});
