import fs from 'node:fs/promises';
import {
  defineTable,
  defineView,
  GeneratorTestDb,
  sql,
  useGeneratorsTestUtils,
} from './generators.test-utils';
import { defineRls, setGrants } from '../../../orm-instance/orm-instance';
import { asMock } from 'test-utils';
import { ViewBlockers } from '../compose-migration';
import { recreateViews } from './recreate-views.generator';

jest.mock('rake-db', () => ({
  ...jest.requireActual('../../../../../rake-db/src'),
  migrate: jest.fn(),
  promptSelect: jest.fn(),
}));

jest.mock('node:fs/promises', () => ({
  readdir: jest.fn(() => Promise.resolve([])),
  mkdir: jest.fn(() => Promise.resolve()),
  writeFile: jest.fn(() => Promise.resolve()),
}));

describe('recreating views', () => {
  const { arrange, act, assert, defaultConfig } = useGeneratorsTestUtils();

  const getMigration = () =>
    asMock(fs.writeFile).mock.calls[0]?.[1] as string | undefined;

  /**
   * Returns calls of the migration without their details, grouped by `change`.
   */
  const getCalls = () =>
    (getMigration() ?? '')
      .split('\nchange(')
      .slice(1)
      .map((code) =>
        [...code.matchAll(/^ {2}await db\.(\w+)\(\s*(?:'([^']+)')?/gm)].map(
          ([, method, name]) => (name ? `${method} ${name}` : method),
        ),
      );

  const makeView = (
    name: string,
    sql: string,
    options?: { materialized?: true; schema?: string },
  ) =>
    defineView(name, { sql, ...options }, (t) => ({
      id: t.integer(),
      name: t.text(),
    }));

  const createUserTable = async (db: GeneratorTestDb) => {
    await db.createTable('user', (t) => ({
      id: t.identity().primaryKey(),
      name: t.text(),
      age: t.integer().nullable(),
    }));
  };

  const UserTable = defineTable('user', { noPrimaryKey: false }, (t) => ({
    id: t.identity().primaryKey(),
    name: t.varchar(100),
    age: t.integer().nullable(),
  }));

  const viewOptions = { columns: ['id', 'name'], securityInvoker: true };
  const userSql = `SELECT id, name FROM "user"`;
  const UserView = makeView('user_view', userSql);

  it('should recreate a view when changing type of a column that it reads', async () => {
    await arrange({
      async prepareDb(db) {
        await createUserTable(db);
        await db.createView('user_view', viewOptions, userSql);
      },
      tables: [UserTable],
      views: [UserView],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.dropView('user_view', {
    columns: ['id', 'name'],
    securityInvoker: true,
  }, \` SELECT id,
    name
   FROM "user";\`);
});

change(async (db) => {
  await db.changeTable('user', (t) => ({
    name: t.change(t.text(), t.varchar(100)),
  }));
});

change(async (db) => {
  await db.createView('user_view', {
    columns: ['id', 'name'],
    securityInvoker: true,
  }, \`SELECT id, name FROM "user"\`);
});
`);

    await assert.rollback();
  });

  it('should not recreate a view when the table changes do not conflict with it', async () => {
    await arrange({
      async prepareDb(db) {
        await createUserTable(db);
        await db.createView('user_view', viewOptions, userSql);
      },
      tables: [
        defineTable('user', { noPrimaryKey: false }, (t) => ({
          id: t.identity().primaryKey(),
          name: t.text().nullable().default('name'),
          age: t.bigint().nullable(),
          active: t.boolean(),
        })),
      ],
      views: [UserView],
    });

    await act();

    expect(getCalls()).toEqual([['changeTable user']]);

    await assert.rollback();
  });

  it('should drop a view before dropping the column that it reads', async () => {
    await arrange({
      async prepareDb(db) {
        await createUserTable(db);
        await db.createView('age_view', `SELECT age FROM "user"`);
        await db.createView('user_view', viewOptions, userSql);
      },
      tables: [
        defineTable('user', { noPrimaryKey: false }, (t) => ({
          id: t.identity().primaryKey(),
          name: t.text(),
        })),
      ],
      views: [UserView],
    });

    await act();

    expect(getCalls()).toEqual([['dropView age_view'], ['changeTable user']]);

    await assert.rollback();
  });

  it('should recreate a view when recreating a column that it reads', async () => {
    const sql = `SELECT id, 'name' AS name FROM "user" WHERE age IS NULL`;

    await arrange({
      async prepareDb(db) {
        await createUserTable(db);
        await db.createView('user_view', viewOptions, sql);
      },
      tables: [
        defineTable('user', { noPrimaryKey: false }, (t) => ({
          id: t.identity().primaryKey(),
          name: t.text(),
          age: t.date().nullable(),
        })),
      ],
      views: [makeView('user_view', sql)],
      // recreate the column
      selects: [0],
    });

    await act();

    expect(getCalls()).toEqual([
      ['dropView user_view'],
      ['changeTable user'],
      ['createView user_view'],
    ]);

    await assert.rollback();
  });

  it('should recreate views that read a recreated view', async () => {
    const view2Sql = 'SELECT id, name FROM user_view';
    const view3Sql = 'SELECT id, name FROM view2';

    await arrange({
      async prepareDb(db) {
        await createUserTable(db);
        await db.createView('user_view', viewOptions, userSql);
        await db.createView('view2', viewOptions, view2Sql);
        await db.createView('view3', viewOptions, view3Sql);
      },
      tables: [UserTable],
      views: [
        UserView,
        makeView('view2', view2Sql),
        makeView('view3', view3Sql),
      ],
    });

    await act();

    expect(getCalls()).toEqual([
      ['dropView view3'],
      ['dropView view2'],
      ['dropView user_view'],
      ['changeTable user'],
      ['createView user_view'],
      ['createView view2'],
      ['createView view3'],
    ]);

    await assert.rollback();
  });

  it('should recreate changed views when one reads the other', async () => {
    await arrange({
      async prepareDb(db) {
        await createUserTable(db);
        await db.createView('user_view', viewOptions, userSql);
        await db.createView(
          'view2',
          viewOptions,
          'SELECT id, name FROM user_view',
        );
      },
      tables: [UserTable],
      views: [
        makeView('user_view', `${userSql} WHERE id > 0`),
        makeView('view2', 'SELECT id, name FROM user_view WHERE id > 1'),
      ],
    });

    await act();

    expect(getCalls()).toEqual([
      ['dropView view2'],
      ['dropView user_view'],
      ['changeTable user'],
      ['createView user_view'],
      ['createView view2'],
    ]);

    await assert.rollback();
  });

  it.each([
    ['stays the same', userSql],
    ['changes too', `${userSql} WHERE id > 0`],
  ])(
    'should grant what the code has when the view definition %s',
    async (_, sql) => {
      await arrange({
        async prepareDb(db) {
          await createUserTable(db);
          await db.query`CREATE ROLE "default-reader"`;
          // PostgreSQL grants it on the new view too
          await db.query`ALTER DEFAULT PRIVILEGES GRANT SELECT ON TABLES TO "default-reader"`;
          await db.createView('user_view', viewOptions, userSql);
          await db.grant({
            to: 'app-user',
            tables: ['user_view'],
            privileges: ['SELECT', 'INSERT'],
            grantablePrivileges: ['UPDATE'],
          });
        },
        tables: [UserTable],
        views: [
          makeView('user_view', sql).grants(
            setGrants([
              {
                to: 'app-user',
                privileges: ['SELECT', 'INSERT'],
                grantablePrivileges: ['UPDATE'],
              },
            ]),
          ),
        ],
      });

      await act();

      expect(getCalls()).toEqual([
        ['revoke'],
        ['dropView user_view'],
        ['changeTable user'],
        ['createView user_view'],
        ['grant'],
      ]);
      expect(getMigration()).toContain(`
change(async (db) => {
  await db.grant({
    to: ['app-user'],
    tables: ['user_view'],
    privileges: ['SELECT', 'INSERT'],
    grantablePrivileges: ['UPDATE'],
  });
});
`);

      await assert.rollback();
    },
  );

  it('should recreate a view when the migration changes unrelated privileges', async () => {
    const SchemaView = makeView('user_view', userSql, { schema: 'schema' });

    await arrange({
      async prepareDb(db) {
        await createUserTable(db);
        await db.createSchema('schema');
        await db.createView('schema.user_view', viewOptions, userSql);
        await db.createView('user_view', viewOptions, 'SELECT 1, 2');
      },
      dbOptions: {
        roles: [
          {
            name: 'view-reader',
            defaultPrivileges: [
              { schema: 'schema', sequences: { privileges: ['USAGE'] } },
              { schema: 'public', tables: { privileges: ['SELECT'] } },
            ],
          },
        ],
      },
      tables: [UserTable],
      views: [
        SchemaView,
        makeView('user_view', 'SELECT 1, 2').grants(
          setGrants([{ to: 'app-user', privileges: ['SELECT'] }]),
        ),
      ],
    });

    await act();

    expect(getCalls().flat()).toEqual(
      expect.arrayContaining([
        'grant',
        'dropView schema.user_view',
        'createView schema.user_view',
      ]),
    );
  });

  it('should recreate a view when its table is renamed and changed', async () => {
    const sql = `SELECT id, name FROM "account"`;

    await arrange({
      async prepareDb(db) {
        await createUserTable(db);
        await db.createView('user_view', viewOptions, userSql);
      },
      tables: [
        defineTable('account', { noPrimaryKey: false }, (t) => ({
          id: t.identity().primaryKey(),
          name: t.varchar(100),
          age: t.integer().nullable(),
        })),
      ],
      views: [makeView('user_view', sql)],
      // rename the table
      selects: [1],
    });

    await act();

    expect(getCalls()).toEqual([
      ['dropView user_view'],
      ['renameTable user'],
      ['changeTable account'],
      ['createView user_view'],
    ]);

    await assert.rollback();
  });

  it('should recreate a view when the migration renames a column that a changed policy stops reading', async () => {
    await arrange({
      async prepareDb(db) {
        await db.createTable('user', (t) => ({
          id: t.identity().primaryKey(),
          name: t.text(),
          active: t.boolean(),
        }));
        await db.createView('user_view', viewOptions, userSql);
        await db.createPolicy('user', 'user_policy', {
          as: 'PERMISSIVE',
          for: 'SELECT',
          using: db.sql`active`,
        });
      },
      tables: [
        defineTable('user', { noPrimaryKey: false }, (t) => ({
          id: t.identity().primaryKey(),
          name: t.varchar(100),
          visible: t.boolean(),
        })).rls(
          defineRls({
            force: false,
            permit: [
              {
                name: 'user_policy',
                for: 'SELECT',
                to: 'public',
                using: sql`true`,
              },
            ],
          }),
        ),
      ],
      views: [UserView],
      // rename the column
      selects: [1],
    });

    await act();

    expect(getCalls()).toEqual([
      ['changePolicy user', 'dropView user_view'],
      ['changeTable user'],
      ['createView user_view'],
    ]);

    await assert.rollback();
  });

  it('should not recreate an ignored view', async () => {
    await arrange({
      async prepareDb(db) {
        await createUserTable(db);
        await db.createView('user_view', viewOptions, userSql);
      },
      tables: [UserTable],
      views: [UserView],
      dbOptions: { generatorIgnore: { views: ['user_view'] } },
    });

    await expect(act()).rejects.toThrow(
      'cannot alter type of a column used by a view or rule',
    );
  });

  describe('when recreating would lose something that is not in the code', () => {
    const grantSelect = `GRANT SELECT ON user_view TO "app-user"`;

    it.each([
      ['belongs to another role', `ALTER VIEW user_view OWNER TO "app-user"`],
      [
        'has trigger tr on view user_view',
        `CREATE FUNCTION pg_temp.fn() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RETURN NEW; END';
        CREATE TRIGGER tr INSTEAD OF UPDATE ON user_view FOR EACH ROW EXECUTE FUNCTION pg_temp.fn()`,
      ],
      [
        'has rule ru on view user_view',
        'CREATE RULE ru AS ON DELETE TO user_view DO INSTEAD NOTHING',
      ],
      ['has comments', `COMMENT ON VIEW user_view IS 'comment'`],
      ['has comments', `COMMENT ON COLUMN user_view.id IS 'comment'`],
      [
        'has default value for column name of view user_view',
        `ALTER VIEW user_view ALTER COLUMN name SET DEFAULT 'name'`,
      ],
      [
        'has sequence user_view_seq',
        'CREATE SEQUENCE user_view_seq OWNED BY user_view.id',
      ],
      [
        'is read by policy po on table "user"',
        'CREATE POLICY po ON "user" USING (id IN (SELECT id FROM user_view))',
      ],
      ['has column privileges', `GRANT SELECT (id) ON user_view TO "app-user"`],
      ['has privileges that differ from the code', grantSelect],
      [
        'has privileges that differ from the code',
        'REVOKE UPDATE ON user_view FROM CURRENT_USER',
      ],
      [
        'has privileges that were granted by another role',
        `${grantSelect} WITH GRANT OPTION;
        SET LOCAL ROLE "app-user";
        GRANT SELECT ON user_view TO PUBLIC;
        RESET ROLE`,
      ],
      [
        // the new view would get the privilege that was revoked from the old one
        'has privileges that differ from the code',
        'ALTER DEFAULT PRIVILEGES GRANT SELECT ON TABLES TO "app-user"',
      ],
    ])('should throw if the view %s: %s', async (problem, sql) => {
      await arrange({
        async prepareDb(db) {
          await createUserTable(db);
          await db.createView('user_view', viewOptions, userSql);
          for (const query of sql.split(/;\n/)) {
            await db.adapter.query(query);
          }
        },
        tables: [UserTable],
        views: [UserView],
      });

      await expect(act()).rejects.toThrow(`\n- user_view ${problem}\n`);
    });

    it('should throw if the view that reads the recreated view has it', async () => {
      const view2Sql = 'SELECT id, name FROM user_view';

      await arrange({
        async prepareDb(db) {
          await createUserTable(db);
          await db.createView('user_view', viewOptions, userSql);
          await db.createView('view2', viewOptions, view2Sql);
          await db.query`COMMENT ON VIEW view2 IS 'comment'`;
        },
        tables: [UserTable],
        views: [UserView, makeView('view2', view2Sql)],
      });

      await expect(act()).rejects.toThrow('\n- view2 has comments\n');
    });

    describe('when view definitions change too', () => {
      const view2Sql = 'SELECT id, name FROM user_view';
      const changedView = makeView('user_view', `${userSql} WHERE id > 0`);
      const changedView2 = makeView('view2', `${view2Sql} WHERE id > 0`);
      const SameUserTable = defineTable(
        'user',
        { noPrimaryKey: false },
        (t) => ({
          id: t.identity().primaryKey(),
          name: t.text(),
          age: t.integer().nullable(),
        }),
      );

      const createViews = async (db: GeneratorTestDb) => {
        await createUserTable(db);
        await db.createView('user_view', viewOptions, userSql);
        await db.createView('view2', viewOptions, view2Sql);
      };

      const addComment = (db: GeneratorTestDb, view: string) =>
        db.adapter.query(`COMMENT ON VIEW ${view} IS 'comment'`);

      it('should throw if a table change requires recreating the view', async () => {
        await arrange({
          async prepareDb(db) {
            await createUserTable(db);
            await db.createView(
              'user_view',
              { columns: ['id', 'name', 'age'], securityInvoker: true },
              `SELECT id, name, age FROM "user"`,
            );
            await addComment(db, 'user_view');
          },
          tables: [
            defineTable('user', { noPrimaryKey: false }, (t) => ({
              id: t.identity().primaryKey(),
              name: t.text(),
            })),
          ],
          views: [UserView],
        });

        await expect(act()).rejects.toThrow('\n- user_view has comments\n');
      });

      it.each([
        ['recreated', [UserView, changedView2]],
        ['removed', [makeView('view2', userSql)]],
      ])(
        'should throw if the view reads a view that is %s because of a table change',
        async (_, views) => {
          await arrange({
            async prepareDb(db) {
              await createViews(db);
              await addComment(db, 'view2');
            },
            tables: [UserTable],
            views,
          });

          await expect(act()).rejects.toThrow('\n- view2 has comments\n');
        },
      );

      it.each([
        ['user_view', 'changes', [changedView, changedView2]],
        [
          'user_view',
          'does not change',
          [changedView, makeView('view2', view2Sql)],
        ],
        ['user_view', 'is removed', [changedView]],
        ['view2', 'changes', [changedView, changedView2]],
      ])(
        'should throw because of a comment on %s when user_view changes and its reader view2 %s',
        async (view, _, views) => {
          await arrange({
            async prepareDb(db) {
              await createViews(db);
              await addComment(db, view);
            },
            tables: [SameUserTable],
            views,
          });

          await expect(act()).rejects.toThrow(`\n- ${view} has comments\n`);
        },
      );

      it('should throw if the view reads a changed view through a removed one', async () => {
        await arrange({
          async prepareDb(db) {
            await createViews(db);
            await db.createView(
              'view3',
              viewOptions,
              'SELECT id, name FROM view2',
            );
            await addComment(db, 'view3');
          },
          tables: [SameUserTable],
          views: [changedView, makeView('view3', view2Sql)],
        });

        await expect(act()).rejects.toThrow('\n- view3 has comments\n');
      });

      it.each([
        [
          'is materialized',
          true,
          makeView('user_view', `${userSql} WHERE id > 0`, {
            materialized: true,
          }),
          'is a materialized view',
        ],
        ['becomes regular', true, UserView, 'is a materialized view'],
        [
          'becomes materialized',
          false,
          makeView('user_view', userSql, { materialized: true }),
          'becomes a materialized view',
        ],
      ])(
        'should throw if a table change requires recreating a view that %s',
        async (_, isMaterialized, view, problem) => {
          await arrange({
            async prepareDb(db) {
              await createUserTable(db);
              if (isMaterialized) {
                await db.createMaterializedView(
                  'user_view',
                  { columns: ['id', 'name'] },
                  userSql,
                );
              } else {
                await db.createView('user_view', viewOptions, userSql);
              }
            },
            tables: [UserTable],
            views: [view],
          });

          await expect(act()).rejects.toThrow(`\n- user_view ${problem}\n`);
        },
      );

      it.each([
        ['adds', []],
        ['removes', [`GRANT SELECT ON user_view TO "app-user"`]],
      ])(
        'should throw if the same migration %s a grant of the view',
        async (action, queries) => {
          await arrange({
            async prepareDb(db) {
              await createUserTable(db);
              await db.createView('user_view', viewOptions, userSql);
              for (const query of queries) await db.adapter.query(query);
            },
            tables: [SameUserTable],
            views: [
              makeView('user_view', `${userSql} WHERE id > 0`).grants(
                setGrants([
                  action === 'adds'
                    ? { to: 'app-user', privileges: ['SELECT'] }
                    : { to: 'app-user', privileges: [] },
                ]),
              ),
            ],
          });

          await expect(act()).rejects.toThrow(
            '\n- user_view has privileges that change in the same migration\n',
          );
        },
      );

      it.each([
        ['recreate the view', false],
        ['report the view comment', true],
      ])(
        'should %s when granting EXECUTE on a routine with the same name',
        async (_, hasComment) => {
          await arrange({
            async prepareDb(db) {
              await createUserTable(db);
              await db.createView('user_view', viewOptions, userSql);
              await db.query`CREATE FUNCTION user_view() RETURNS integer LANGUAGE SQL AS 'SELECT 1'`;
              if (hasComment) await addComment(db, 'user_view');
            },
            tables: [SameUserTable],
            views: [changedView],
            dbOptions: {
              grants: [
                {
                  to: 'app-user',
                  routines: ['user_view'],
                  privileges: ['EXECUTE'],
                },
              ],
            },
          });

          if (hasComment) {
            await expect(act()).rejects.toThrow(
              ':\n- user_view has comments\nWrite',
            );
            return;
          }

          await act();

          expect(getCalls()).toEqual([
            ['dropView user_view'],
            ['createView user_view'],
            ['grant'],
          ]);

          await assert.rollback();
        },
      );

      it.each([
        [
          'the view that it reads stays the same',
          [UserView, changedView2],
          [['dropView view2'], ['createView view2']],
        ],
        [
          'the view that it reads is removed',
          [makeView('view2', userSql)],
          [['dropView view2'], ['dropView user_view'], ['createView view2']],
        ],
      ])(
        'should not check a view when only its definition changes, and %s',
        async (_, views, calls) => {
          await arrange({
            async prepareDb(db) {
              await createViews(db);
              await addComment(db, 'view2');
            },
            tables: [SameUserTable],
            views,
          });

          await act();

          expect(getCalls()).toEqual(calls);

          await assert.rollback();
        },
      );
    });

    it('should ask about the changes that cause it first', async () => {
      await arrange({
        async prepareDb(db) {
          await createUserTable(db);
          await db.createView('user_view', viewOptions, userSql);
          await db.query`COMMENT ON VIEW user_view IS 'comment'`;
        },
        tables: [
          defineTable('user', { noPrimaryKey: false }, (t) => ({
            id: t.identity().primaryKey(),
            fullName: t.text(),
            age: t.integer().nullable(),
          })),
        ],
        views: [UserView],
      });

      await expect(act(['--non-interactive'])).rejects.toThrow('--rename');
    });

    it('should throw if the same migration changes grants of the view', async () => {
      await arrange({
        async prepareDb(db) {
          await createUserTable(db);
          await db.createView('user_view', viewOptions, userSql);
        },
        tables: [UserTable],
        views: [
          UserView.grants(
            setGrants([{ to: 'app-user', privileges: ['SELECT'] }]),
          ),
        ],
      });

      await expect(act()).rejects.toThrow(
        '\n- user_view has privileges that change in the same migration\n',
      );
    });

    it('should throw if `transactionSearchPath` is set', async () => {
      await arrange({
        config: { ...defaultConfig, transactionSearchPath: 'other' },
        async prepareDb(db) {
          await createUserTable(db);
          await db.createSchema('schema');
          await db.createView('schema.user_view', viewOptions, userSql);
        },
        tables: [UserTable],
        views: [makeView('user_view', userSql, { schema: 'schema' })],
      });

      await expect(act()).rejects.toThrow(
        /\n- schema\.user_view .* because of `transactionSearchPath`\n/,
      );
    });

    it('should throw if the view is materialized', async () => {
      await arrange({
        async prepareDb(db) {
          await createUserTable(db);
          await db.createMaterializedView(
            'user_view',
            { columns: ['id', 'name'] },
            userSql,
          );
        },
        tables: [UserTable],
        views: [makeView('user_view', userSql, { materialized: true })],
      });

      await expect(act()).rejects.toThrow(
        '\n- user_view is a materialized view\n',
      );
    });

    describe('with fake databases', () => {
      const makeAdapter = (
        database: string,
        problems: string[],
        schema?: string,
      ) => ({
        getSchema: () => schema,
        query: async () => ({
          rows: [{ database, problems, grants: [], defaultGrants: [] }],
        }),
      });

      const recreate = (
        adapters: unknown[],
        schema?: string,
      ): Promise<void> => {
        const view = {
          type: 'view',
          schema,
          name: 'user_view',
          deps: [{ schemaName: 'public', name: 'user', columns: ['name'] }],
        };
        const viewBlockers = new ViewBlockers();
        viewBlockers.add({ schema: 'public', name: 'user' }, 'name');

        return recreateViews(
          [],
          {} as never,
          {} as never,
          { currentSchema: 'public', internal: {}, adapters } as never,
          [{ from: view, to: view }] as never,
          viewBlockers,
        );
      };

      it('should check all databases', async () => {
        await expect(
          recreate([
            makeAdapter('db1', []),
            makeAdapter('db2', ['has comments']),
          ]),
        ).rejects.toThrow('\n- user_view has comments in the database db2\n');
      });

      it('should throw if the databases have different default schemas and the view has no schema', async () => {
        const adapters = [
          makeAdapter('db1', []),
          makeAdapter('db2', [], 'two'),
        ];

        await expect(recreate(adapters)).rejects.toThrow(
          '\n- user_view is in the default schema, which is different in the databases\n',
        );

        await recreate(adapters, 'schema');
      });
    });
  });
});
