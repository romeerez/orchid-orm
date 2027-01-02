import { toArray } from 'pqb/internal';
import { RakeDbAst } from '../ast';
import { astToGenerateItem, GenerateItem } from './ast-to-generate-items';
import { testConfig } from '../rake-db.test-utils';
import { dbStructureMockFactory } from './db-structure.mockFactory';
import { testDefaultColumnTypes } from 'test-utils';

const t = testDefaultColumnTypes;

const tableAst: RakeDbAst.Table = {
  type: 'table',
  action: 'create',
  name: 'tableName',
  shape: {},
  noPrimaryKey: 'error',
};

const changeTableAst: RakeDbAst.ChangeTable = {
  type: 'changeTable',
  name: 'tableName',
  shape: {},
  add: {},
  drop: {},
};

let item: RakeDbAst = {} as RakeDbAst;

const arrange = (ast: RakeDbAst) => {
  item = ast;
};

const arrangeTable = (ast: Partial<RakeDbAst.Table>) => {
  item = { ...tableAst, ...ast };
};

const arrangeChangeTable = (ast: Partial<RakeDbAst.ChangeTable>) => {
  item = { ...changeTableAst, ...ast };
};

type TableGenerateItem = [up: GenerateItem, down: GenerateItem];

const config = testConfig;

let result: GenerateItem | TableGenerateItem | undefined;
const act = () => {
  if ('action' in item) {
    result = [
      astToGenerateItem(
        config,
        { ...item, action: 'create' } as RakeDbAst,
        'public',
      ),
      astToGenerateItem(
        config,
        { ...item, action: 'drop' } as RakeDbAst,
        'public',
      ),
    ];
  } else {
    result = astToGenerateItem(config, item, 'public');
  }
};

const assertKeys = (keys: string[]) => {
  expect((result as TableGenerateItem)[0].add).toEqual(new Set(keys));
  expect((result as TableGenerateItem)[1].drop).toEqual(new Set(keys));
};

const assertKey = (key: string) => {
  if (Array.isArray(result)) {
    assertKeys([key]);
  } else {
    throw new Error('Expected add/drop result');
  }
};

const assertChange = ({
  add = [],
  drop = [],
}: {
  add?: string[];
  drop?: string[];
}) => {
  expect(result).toMatchObject({
    add: new Set(add),
    drop: new Set(drop),
  });
};

const assertDeps = (deps: string[]) => {
  if (Array.isArray(result)) {
    expect(result[0].deps).toEqual(result[1].deps);
    expect(result[0].deps).toEqual(new Set(deps));
  } else {
    expect((result as GenerateItem).deps).toEqual(new Set(deps));
  }
};

class SomeTable {
  table = 'some';
  columns = {
    shape: { id: t.integer() },
  };
}

class SomeTableWithSchema extends SomeTable {
  schema = 'schema';
}

describe('astToGenerateItem', () => {
  describe('table', () => {
    describe('keys', () => {
      const assertTableKey = (...keys: string[]) =>
        assertKeys([
          `public.${
            ((result as TableGenerateItem)[0].ast as RakeDbAst.Table).name
          }`,
          ...keys,
        ]);

      it('should have a table name key', () => {
        arrangeTable({});

        act();

        assertTableKey('public.tableName');
      });

      it('should have a column pkey key', () => {
        arrangeTable({
          shape: {
            id: t.uuid().primaryKey(),
          },
        });

        act();

        assertTableKey('public.tableName_pkey');
      });

      it('should have a composite pkey key', () => {
        arrangeTable({
          primaryKey: {
            columns: [],
          },
        });

        act();

        assertTableKey('public.tableName_pkey');
      });

      it('should have a custom composite pkey key', () => {
        arrangeTable({
          primaryKey: {
            columns: [],
            name: 'pkeyName',
          },
        });

        act();

        assertTableKey('public.pkeyName');
      });

      describe('index', () => {
        it('should have a column index key', () => {
          arrangeTable({
            shape: {
              name: t.string().index(),
            },
          });

          act();

          assertTableKey('public.tableName_name_idx');
        });

        it('should have a custom column index key', () => {
          arrangeTable({
            shape: {
              name: t.string().index({ name: 'indexName' }),
            },
          });

          act();

          assertTableKey('public.indexName');
        });

        it('should have a composite index key', () => {
          arrangeTable({
            indexes: [
              {
                columns: [{ column: 'one' }, { column: 'two' }],
                options: {},
              },
            ],
          });

          act();

          assertTableKey('public.tableName_one_two_idx');
        });

        it('should have a custom composite index key', () => {
          arrangeTable({
            indexes: [
              {
                columns: [],
                options: { name: 'indexName' },
              },
            ],
          });

          act();

          assertTableKey('public.indexName');
        });
      });

      describe('exclude', () => {
        it('should have a column exclude key', () => {
          arrangeTable({
            shape: {
              name: t.string().exclude('='),
            },
          });

          act();

          assertTableKey('public.tableName_name_exclude');
        });

        it('should have a custom column exclude key', () => {
          arrangeTable({
            shape: {
              // @ts-expect-error name as argument is deprecated
              name: t.string().exclude('=', 'excludeName'),
              name2: t.string().exclude('=', { name: 'excludeName2' }),
            },
          });

          act();

          assertTableKey('public.excludeName', 'public.excludeName2');
        });

        it('should have a composite exclude key', () => {
          arrangeTable({
            excludes: [
              {
                columns: [
                  { column: 'one', with: '=' },
                  { column: 'two', with: '=' },
                ],
                options: {},
              },
            ],
          });

          act();

          assertTableKey('public.tableName_one_two_exclude');
        });

        it('should have a custom composite exclude key', () => {
          arrangeTable({
            excludes: [
              {
                columns: [],
                options: {
                  name: 'excludeName',
                },
              },
            ],
          });

          act();

          assertTableKey('public.excludeName');
        });
      });

      it('should have a column fkey key', () => {
        arrangeTable({
          shape: {
            someId: t.integer().foreignKey('some', 'id'),
          },
        });

        act();

        assertTableKey('public.tableName_some_id_fkey');
      });

      it('should have a custom column fkey key', () => {
        arrangeTable({
          shape: {
            someId: t.integer().foreignKey('some', 'id', { name: 'fkeyName' }),
          },
        });

        act();

        assertTableKey('public.fkeyName');
      });

      it('should have a constraint references key', () => {
        arrangeTable({
          constraints: [
            {
              references: {
                columns: ['one', 'two'],
                fnOrTable: '',
                foreignColumns: [],
              },
            },
          ],
        });

        act();

        assertTableKey('public.tableName_one_two_fkey');
      });

      it('should have a custom constraint key', () => {
        arrangeTable({
          constraints: [
            {
              name: 'constraintName',
            },
          ],
        });

        act();

        assertTableKey('public.constraintName');
      });
    });

    const origAssertDeps = assertDeps;
    describe('deps', () => {
      const assertDeps = (...deps: string[]) =>
        origAssertDeps([
          ((result as TableGenerateItem)[0].ast as RakeDbAst.Table).schema ??
            'public',
          ...deps,
        ]);

      it('should have a schema dep', () => {
        arrangeTable({});

        act();

        assertDeps('public');
      });

      it('should have a column fkey dep', () => {
        arrangeTable({
          shape: {
            someId: t.integer().foreignKey('some', 'id'),
          },
        });

        act();

        assertDeps('public.some', 'public.int4');
      });

      it('should have a column fkey dep with schema', () => {
        arrangeTable({
          shape: {
            someId: t.integer().foreignKey('schema.some', 'id'),
          },
        });

        act();

        assertDeps('schema.some', 'public.int4');
      });

      it('should have a column fn fkey dep', () => {
        arrangeTable({
          shape: {
            someId: t.integer().foreignKey(() => SomeTable, 'id'),
          },
        });

        act();

        assertDeps('public.some', 'public.int4');
      });

      it('should have a column fn fkey dep with schema', () => {
        arrangeTable({
          shape: {
            someId: t.integer().foreignKey(() => SomeTableWithSchema, 'id'),
          },
        });

        act();

        assertDeps('schema.some', 'public.int4');
      });

      it('should have a composite fkey dep', () => {
        arrangeTable({
          constraints: [
            {
              references: {
                columns: [],
                fnOrTable: 'some',
                foreignColumns: [],
              },
            },
          ],
        });

        act();

        assertDeps('public.some');
      });

      it('should have a composite fkey dep with schema', () => {
        arrangeTable({
          constraints: [
            {
              references: {
                columns: [],
                fnOrTable: 'schema.some',
                foreignColumns: [],
              },
            },
          ],
        });

        act();

        assertDeps('schema.some');
      });

      it('should have a composite fn fkey dep', () => {
        arrangeTable({
          constraints: [
            {
              references: {
                columns: [],
                fnOrTable: () => SomeTable,
                foreignColumns: [],
              },
            },
          ],
        });

        act();

        assertDeps('public.some');
      });

      it('should have a composite fn fkey dep with schema', () => {
        arrangeTable({
          constraints: [
            {
              references: {
                columns: [],
                fnOrTable: () => SomeTableWithSchema,
                foreignColumns: [],
              },
            },
          ],
        });

        act();

        assertDeps('schema.some');
      });

      it('should have collation deps', () => {
        arrangeTable({
          shape: {
            name: t.string().collate('customCollation'),
          },
        });

        act();

        assertDeps('public.varchar', 'customCollation');
      });

      it('should have enum deps', () => {
        arrangeTable({
          shape: {
            column: t.enum('enumName', ['one', 'two']),
          },
        });

        act();

        assertDeps('public.enumName');
      });
    });
  });

  describe('changeTable', () => {
    const origAssertChange = assertChange;
    describe('keys', () => {
      const assertChange = ({
        add,
        drop = [],
      }: Parameters<typeof origAssertChange>[0]) => {
        const { shape } = item as RakeDbAst.ChangeTable;
        const isDropped =
          shape.column && toArray(shape.column)[0].type === 'drop';

        origAssertChange({
          add,
          drop: isDropped
            ? // waits for dropping views that read the column
              ['read:public.tableName.column', ...drop]
            : drop,
        });
      };

      describe.each(['add', 'drop'] as const)('%s', (action) => {
        it('should have column pkey key', () => {
          arrangeChangeTable({
            shape: {
              column: {
                type: action,
                item: t.integer().primaryKey(),
              },
            },
          });

          act();

          assertChange({
            [action]: ['public.tableName_pkey'],
          });
        });

        it('should have composite pkey key', () => {
          arrangeChangeTable({
            [action]: {
              primaryKey: {
                columns: [],
              },
            },
          });

          act();

          assertChange({
            [action]: ['public.tableName_pkey'],
          });
        });

        describe('index', () => {
          it('should have column index key', () => {
            arrangeChangeTable({
              shape: {
                column: {
                  type: action,
                  item: t.integer().index(),
                },
              },
            });

            act();

            assertChange({
              [action]: ['public.tableName_column_idx'],
            });
          });

          it('should have composite index key', () => {
            arrangeChangeTable({
              [action]: {
                indexes: [
                  {
                    columns: [{ column: 'one' }, { column: 'two' }],
                    options: {},
                  },
                ],
              },
            });

            act();

            assertChange({
              [action]: ['public.tableName_one_two_idx'],
            });
          });
        });

        describe('exclude', () => {
          it('should have column exclude key', () => {
            arrangeChangeTable({
              shape: {
                column: {
                  type: action,
                  item: t.integer().exclude('='),
                },
              },
            });

            act();

            assertChange({
              [action]: ['public.tableName_column_exclude'],
            });
          });

          it('should have composite exclude key', () => {
            arrangeChangeTable({
              [action]: {
                excludes: [
                  {
                    columns: [
                      { column: 'one', with: '=' },
                      { column: 'two', with: '=' },
                    ],
                    options: {},
                  },
                ],
              },
            });

            act();

            assertChange({
              [action]: ['public.tableName_one_two_exclude'],
            });
          });
        });

        it('should have column fkey key', () => {
          arrangeChangeTable({
            shape: {
              column: {
                type: action,
                item: t.integer().foreignKey('some', 'id'),
              },
            },
          });

          act();

          assertChange({
            [action]: ['public.tableName_column_fkey'],
          });
        });

        it('should have composite fkey key', () => {
          arrangeChangeTable({
            [action]: {
              constraints: [
                {
                  references: {
                    columns: ['one', 'two'],
                    fnOrTable: 'some',
                    foreignColumns: ['three', 'four'],
                  },
                },
              ],
            },
          });

          act();

          assertChange({
            [action]: ['public.tableName_one_two_fkey'],
          });
        });
      });

      describe.each(['object', 'column'] as const)('change with %s', (type) => {
        it('should have change column pkey key', () => {
          arrangeChangeTable({
            shape: {
              column: {
                type: 'change',
                from:
                  type === 'object'
                    ? { primaryKey: false }
                    : { column: t.integer() },
                to:
                  type === 'object'
                    ? { primaryKey: true }
                    : { column: t.integer().primaryKey() },
              },
            },
          });

          act();

          assertChange({
            add: ['public.tableName_pkey'],
          });
        });

        it('should have change column index key', () => {
          arrangeChangeTable({
            shape: {
              column: {
                type: 'change',
                from:
                  type === 'object' ? { indexes: [] } : { column: t.integer() },
                to:
                  type === 'object'
                    ? { indexes: [{ options: {} }] }
                    : { column: t.integer().index() },
              },
            },
          });

          act();

          assertChange({
            add: ['public.tableName_column_idx'],
          });
        });

        it('should have change column exclude key', () => {
          arrangeChangeTable({
            shape: {
              column: {
                type: 'change',
                from:
                  type === 'object'
                    ? { excludes: [] }
                    : { column: t.integer() },
                to:
                  type === 'object'
                    ? { excludes: [{ with: '=', options: {} }] }
                    : { column: t.integer().exclude('=') },
              },
            },
          });

          act();

          assertChange({
            add: ['public.tableName_column_exclude'],
          });
        });

        it('should have change column fkey key', () => {
          arrangeChangeTable({
            shape: {
              column: {
                type: 'change',
                from:
                  type === 'object'
                    ? { foreignKeys: [] }
                    : { column: t.integer() },
                to:
                  type === 'object'
                    ? {
                        foreignKeys: [
                          { fnOrTable: 'some', foreignColumns: ['id'] },
                        ],
                      }
                    : { column: t.integer().foreignKey('some', 'id') },
              },
            },
          });

          act();

          assertChange({
            add: ['public.tableName_column_fkey'],
          });
        });
      });
    });

    const origAssertDeps = assertDeps;
    describe('deps', () => {
      const assertDeps = (...deps: string[]) => {
        const ast = (result as GenerateItem).ast as RakeDbAst.ChangeTable;
        origAssertDeps([`${ast.schema ?? 'public'}.${ast.name}`, ...deps]);
      };

      it('should have a table dep', () => {
        arrangeChangeTable({});

        act();

        assertDeps('public.tableName');
      });

      describe.each(['add', 'drop'] as const)('%s', (action) => {
        describe.each([
          'table',
          'table with schema',
          'fn',
          'fn with schema',
        ] as const)('%s', (type) => {
          const table =
            type === 'table'
              ? 'some'
              : type === 'table with schema'
                ? 'schema.some'
                : type === 'fn'
                  ? () => SomeTable
                  : () => SomeTableWithSchema;

          it('should have a column fkey dep', () => {
            arrangeChangeTable({
              shape: {
                column: {
                  type: action,
                  item: t.integer().foreignKey(table as never, 'id'),
                },
              },
            });

            act();

            assertDeps(
              `${type.includes('schema') ? 'schema' : 'public'}.some`,
              'public.int4',
            );
          });

          it('should have a composite fkey dep', () => {
            arrangeChangeTable({
              [action]: {
                constraints: [
                  {
                    references: {
                      fnOrTable: table,
                      columns: [],
                      foreignColumns: [],
                    },
                  },
                ],
              },
            });

            act();

            assertDeps(`${type.includes('schema') ? 'schema' : 'public'}.some`);
          });
        });
      });

      describe.each(['object', 'column'] as const)('change with %s', (type) => {
        it('should have change column fkey', () => {
          arrangeChangeTable({
            shape: {
              column: {
                type: 'change',
                from:
                  type === 'object'
                    ? { type: 'int4', foreignKeys: [] }
                    : { column: t.integer() },
                to:
                  type === 'object'
                    ? {
                        type: 'varchar',
                        foreignKeys: [
                          { fnOrTable: 'some', foreignColumns: [] },
                        ],
                      }
                    : { column: t.string().foreignKey('some', 'id') },
              },
            },
          });

          act();

          assertDeps('public.some', 'public.int4', 'public.varchar');
        });
      });
    });
  });

  describe('renameTable', () => {
    it('should drop old table name and add a new one', () => {
      arrange({
        type: 'renameType',
        kind: 'TABLE',
        fromSchema: 'fromSchema',
        from: 'fromTable',
        toSchema: 'toSchema',
        to: 'toTable',
      });

      act();

      assertChange({
        drop: ['fromSchema.fromTable'],
        add: ['toSchema.toTable'],
      });
    });

    it('should drop old table name and add a new one with default schema', () => {
      arrange({
        type: 'renameType',
        kind: 'TABLE',
        from: 'fromTable',
        to: 'toTable',
      });

      act();

      assertChange({
        drop: ['public.fromTable'],
        add: ['public.toTable'],
      });
    });

    it('should add schemas to deps', () => {
      arrange({
        type: 'renameType',
        kind: 'TABLE',
        fromSchema: 'fromSchema',
        from: 'fromTable',
        toSchema: 'toSchema',
        to: 'toTable',
      });

      act();

      assertDeps(['fromSchema', 'toSchema']);
    });

    it('should add default schema to deps', () => {
      arrange({
        type: 'renameType',
        kind: 'TABLE',
        from: 'fromTable',
        to: 'toTable',
      });

      act();

      assertDeps(['public']);
    });
  });

  describe('schema', () => {
    it.each(['add', 'drop'] as const)(
      'should %s schema key and have no deps',
      (action) => {
        arrange({
          type: 'schema',
          action: action === 'add' ? 'create' : 'drop',
          name: 'schema',
        });

        act();

        assertKey('schema');
        assertDeps([]);
      },
    );
  });

  describe('renameSchema', () => {
    it('should drop old schema key and add new one and have no deps', () => {
      arrange({
        type: 'renameSchema',
        from: 'from',
        to: 'to',
      });

      act();

      assertChange({
        drop: ['from'],
        add: ['to'],
      });
      assertDeps([]);
    });
  });

  describe.each(['extension', 'enum', 'collation'] as const)('%s', (type) => {
    it.each(['add', 'drop'] as const)(
      `should %s ${type} key and have a default schema dep`,
      (action) => {
        arrange({
          type: type as 'extension',
          action: action === 'add' ? 'create' : 'drop',
          name: 'name',
        });

        act();

        assertKey('public.name');
        assertDeps(['public']);
      },
    );

    it.each(['add', 'drop'] as const)(
      `should %s ${type} key with schema`,
      (action) => {
        arrange({
          type: type as 'extension',
          action: action === 'add' ? 'create' : 'drop',
          name: 'name',
          schema: 'schema',
        });

        act();

        assertKey('schema.name');
        assertDeps(['schema']);
      },
    );
  });

  describe.each(['enumValues', 'renameEnumValues', 'changeEnumValues'])(
    '%s',
    (type) => {
      it('should have schema dep', () => {
        arrange({
          type,
          schema: 'schema',
          name: 'name',
        } as RakeDbAst);

        act();

        assertDeps(['schema', 'schema.name']);
      });
    },
  );

  describe.each(['add', 'drop'] as const)('%s domain', (action) => {
    it(`should have domain key and have a default schema dep`, () => {
      arrange({
        type: 'domain',
        action: action === 'add' ? 'create' : 'drop',
        name: 'domain',
        baseType: t.integer(),
      });

      act();

      assertKey('public.domain');
      assertDeps(['public', 'public.int4']);
    });

    it(`should have domain key with schema`, () => {
      arrange({
        type: 'domain',
        action: action === 'add' ? 'create' : 'drop',
        name: 'domain',
        schema: 'schema',
        baseType: t.integer(),
      });

      act();

      assertKey('schema.domain');
      assertDeps(['schema', 'public.int4']);
    });

    it('should have collation deps', () => {
      arrange({
        type: 'domain',
        action: action === 'add' ? 'create' : 'drop',
        name: 'domain',
        baseType: t.integer().collate('customCollation'),
      });

      act();

      assertDeps(['public', 'public.int4', 'customCollation']);
    });
  });

  describe.each(['add', 'drop'] as const)('%s constraint', (action) => {
    describe.each(['default', 'custom'] as const)('%s schema', (schema) => {
      const tableSchema = schema === 'default' ? undefined : schema;
      const expectSchema = schema === 'default' ? 'public' : schema;

      it(`should have check constraint key and have a default schema dep`, () => {
        arrange({
          type: 'constraint',
          action: action === 'add' ? 'create' : 'drop',
          tableSchema,
          tableName: 'tableName',
          check: t.sql`check`,
        });

        act();

        assertKey(`${expectSchema}.tableName_check`);
        assertDeps([`${expectSchema}`, `${expectSchema}.tableName`]);
      });

      it(`should have identity constraint key and have a default schema dep`, () => {
        arrange({
          type: 'constraint',
          action: action === 'add' ? 'create' : 'drop',
          tableSchema,
          tableName: 'tableName',
          identity: {},
        });

        act();

        assertKey(`${expectSchema}.tableName_identity`);
        assertDeps([`${expectSchema}`, `${expectSchema}.tableName`]);
      });

      it(`should have foreign key constraint key and have a default schema dep`, () => {
        arrange({
          type: 'constraint',
          action: action === 'add' ? 'create' : 'drop',
          tableSchema,
          tableName: 'tableName',
          references: {
            columns: ['one', 'two'],
            fnOrTable: 'some',
            foreignColumns: [],
          },
        });

        act();

        assertKey(`${expectSchema}.tableName_one_two_fkey`);
        assertDeps([`${expectSchema}`, `${expectSchema}.tableName`]);
      });
    });

    it('should use a given name for the key', () => {
      arrange({
        type: 'constraint',
        action: action === 'add' ? 'create' : 'drop',
        tableName: 'tableName',
        name: 'constraintName',
      });

      act();

      assertKey('public.constraintName');
      assertDeps(['public', 'public.tableName']);
    });
  });

  describe.each(['renameConstraint', 'renameIndex'])('%s', (action) => {
    it('should have schema and table dep', () => {
      arrange({
        type: 'renameTableItem',
        kind: action === 'renameConstraint' ? 'CONSTRAINT' : 'INDEX',
        tableSchema: 'schema',
        tableName: 'table',
        from: 'from',
        to: 'to',
      });

      act();

      assertChange({
        drop: ['from'],
        add: ['to'],
      });
      assertDeps(['schema', 'schema.table']);
    });
  });

  describe.each(['add', 'drop'] as const)('%s view', (action) => {
    describe.each(['default', 'custom'] as const)('%s schema', (schema) => {
      const viewSchema = schema === 'default' ? undefined : schema;
      const expectSchema = schema === 'default' ? 'public' : schema;

      it('should have view key, and have schema, tables, column types, collation deps', () => {
        arrange({
          type: 'view',
          action: action === 'add' ? 'create' : 'drop',
          schema: viewSchema,
          name: 'viewName',
          shape: {
            name: t.string().collate('collationName'),
          },
          sql: t.sql`sql`,
          options: {},
          deps: [
            { schemaName: 'public', name: 'table', columns: ['one', 'two'] },
          ],
        });

        act();

        assertKey(`${expectSchema}.viewName`);
        const deps = [
          expectSchema,
          'public.table',
          'public.varchar',
          'collationName',
        ];
        const [create, drop] = result as TableGenerateItem;
        expect(create.deps).toEqual(new Set(deps));
        expect(drop.deps).toEqual(
          new Set([...deps, 'read:public.table.one', 'read:public.table.two']),
        );
      });
    });
  });

  describe.each(['add', 'drop'] as const)('%s materialized view', (action) => {
    describe.each(['default', 'custom'] as const)('%s schema', (schema) => {
      const viewSchema = schema === 'default' ? undefined : schema;
      const expectSchema = schema === 'default' ? 'public' : schema;

      it('should have materialized view key, and have schema, tables, column types, collation deps', () => {
        arrange({
          type: 'materializedView',
          action: action === 'add' ? 'create' : 'drop',
          schema: viewSchema,
          name: 'viewName',
          shape: {
            name: t.string().collate('collationName'),
          },
          sql: t.sql`sql`,
          options: {},
          deps: [
            { schemaName: 'public', name: 'table', columns: ['one', 'two'] },
          ],
        });

        act();

        assertKey(`${expectSchema}.viewName`);
        const deps = [
          expectSchema,
          'public.table',
          'public.varchar',
          'collationName',
        ];
        const [create, drop] = result as TableGenerateItem;
        expect(create.deps).toEqual(new Set(deps));
        expect(drop.deps).toEqual(
          new Set([...deps, 'read:public.table.one', 'read:public.table.two']),
        );
      });
    });
  });

  it('should handle role', () => {
    const role = dbStructureMockFactory.role();

    arrange({
      type: 'role',
      action: 'create',
      ...role,
    });

    act();

    assertKeys([]);
    assertDeps(['role:name']);
  });

  it('should handle changeRole', () => {
    arrange({
      type: 'changeRole',
      name: 'roleName',
      from: {},
      to: { createDb: true },
    });

    act();

    assertChange({ add: [], drop: [] });
    assertDeps(['role:roleName']);
  });

  it('should handle renameRole', () => {
    arrange({
      type: 'renameRole',
      from: 'oldName',
      to: 'newName',
    });

    act();

    assertChange({
      drop: ['oldName'],
      add: ['newName'],
    });
    assertDeps(['role:oldName', 'role:newName']);
  });

  it('should handle defaultPrivilege', () => {
    arrange({
      type: 'defaultPrivilege',
      owner: 'grantorRole',
      grantee: 'granteeRole',
      schema: 'mySchema',
      grant: {
        tables: {
          privileges: ['SELECT'],
        },
      },
    });

    act();

    assertChange({ add: [], drop: [] });
    assertDeps(['mySchema', 'role:grantorRole', 'role:granteeRole']);
  });

  it('should handle defaultPrivilege without grantor', () => {
    arrange({
      type: 'defaultPrivilege',
      grantee: 'granteeRole',
      schema: 'mySchema',
      revoke: {
        sequences: {
          privileges: ['USAGE'],
        },
      },
    });

    act();

    assertChange({ add: [], drop: [] });
    assertDeps(['mySchema', 'role:granteeRole']);
  });

  it('should handle tableRls', () => {
    arrange({
      type: 'tableRls',
      action: 'enable',
      schema: 'mySchema',
      table: 'myTable',
    });

    act();

    assertKeys([]);
    assertDeps(['mySchema', 'mySchema.myTable']);
  });

  it('should handle create policy', () => {
    arrange({
      type: 'policy',
      action: 'create',
      schema: 'mySchema',
      table: 'myTable',
      name: 'policyName',
      as: 'PERMISSIVE',
      for: 'SELECT',
      to: ['app_user', 'app_admin'],
      using: "tenant_id = current_setting('app.tenant_id', true)::uuid",
    });

    result = astToGenerateItem(config, item, 'public');

    assertChange({ add: ['policy:policyName'] });
    assertDeps([
      'mySchema',
      'mySchema.myTable',
      'role:app_user',
      'role:app_admin',
    ]);
  });

  it('should handle drop policy', () => {
    arrange({
      type: 'policy',
      action: 'drop',
      schema: 'mySchema',
      table: 'myTable',
      name: 'policyName',
      as: 'RESTRICTIVE',
      for: 'INSERT',
      to: ['app_user'],
      withCheck: "tenant_id = current_setting('app.tenant_id', true)::uuid",
    });

    result = astToGenerateItem(config, item, 'public');

    assertChange({ drop: ['policy:policyName'] });
    assertDeps(['mySchema', 'mySchema.myTable', 'role:app_user']);
  });

  it('should handle policy rename in change action', () => {
    arrange({
      type: 'changePolicy',
      schema: 'mySchema',
      table: 'myTable',
      name: 'policyName',
      from: {
        name: 'policyName',
        to: ['app_user'],
      },
      to: {
        name: 'policyNameV2',
        to: ['app_admin'],
      },
    });

    result = astToGenerateItem(config, item, 'public');

    assertChange({
      add: ['policy:policyNameV2'],
      drop: ['policy:policyName'],
    });
    assertDeps([
      'mySchema',
      'mySchema.myTable',
      'role:app_user',
      'role:app_admin',
    ]);
  });
});
