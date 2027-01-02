import {
  defineTable,
  defineView,
  GeneratorTestDb,
  sql,
  useGeneratorsTestUtils,
} from './generators.test-utils';
import { defineRls, setGrants } from '../../../orm-instance/orm-instance';
import { colors } from 'pqb/internal';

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

const { green, red } = colors;

describe('views', () => {
  const { arrange, act, assert } = useGeneratorsTestUtils();

  const SourceTable = defineTable(
    'source',
    { noPrimaryKey: false, nameInDb: 'source' },
    (t) => ({
      id: t.identity().primaryKey(),
      active: t.boolean(),
    }),
  );

  const createSourceTable = async (db: GeneratorTestDb) => {
    await db.createTable('source', (t) => ({
      id: t.identity().primaryKey(),
      active: t.boolean(),
    }));
  };

  const ActiveView = defineView(
    'active_view',
    {
      checkOption: 'CASCADED',
      securityBarrier: true,
      securityInvoker: false,
      sql: sql`SELECT id, active FROM "source" WHERE active = true`,
    },
    (t) => ({
      id: t.integer(),
      active: t.boolean(),
    }),
  );

  const RecursiveView = defineView(
    'recursive_view',
    {
      recursive: true,
      sql: sql`
      WITH RECURSIVE nums(id) AS (
        VALUES (1)
        UNION ALL
        SELECT id + 1 FROM nums WHERE id < 2
      )
      SELECT id FROM nums
    `,
    },
    (t) => ({
      id: t.integer(),
    }),
  );

  const GrantView = defineView(
    'grant_view',
    { sql: sql`SELECT id FROM "source"` },
    (t) => ({
      id: t.integer(),
    }),
  ).grants(
    setGrants([
      {
        to: 'app-user',
        privileges: ['SELECT'],
      },
    ]),
  );

  it('should create view', async () => {
    await arrange({
      async prepareDb(db) {
        await createSourceTable(db);
      },
      dbOptions: {
        generatorIgnore: {
          tables: ['source'],
        },
      },
      views: [ActiveView, RecursiveView],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.createView('active_view', {
    columns: ['id', 'active'],
    checkOption: 'CASCADED',
    securityBarrier: true,
    securityInvoker: false,
  }, \`SELECT id, active FROM "source" WHERE active = true\`);
});

change(async (db) => {
  await db.createView('recursive_view', {
    recursive: true,
    columns: ['id'],
    securityInvoker: true,
  }, \`
      WITH RECURSIVE nums(id) AS (
        VALUES (1)
        UNION ALL
        SELECT id + 1 FROM nums WHERE id < 2
      )
      SELECT id FROM nums
    \`);
});
`);

    assert.report(
      `${green('+ create view')} active_view`,
      `${green('+ create view')} recursive_view`,
    );
  });

  it('should match code view aliases by their database names', async () => {
    const ActiveAliasView = defineView(
      'ActiveAlias',
      { sql: sql`SELECT id FROM "source"` },
      (t) => ({
        id: t.integer(),
      }),
    );

    const ExplicitAliasView = defineView(
      'ExplicitAlias',
      { nameInDb: 'explicit_view', sql: sql`SELECT id FROM "source"` },
      (t) => ({
        id: t.integer(),
      }),
    );

    await arrange({
      async prepareDb(db) {
        await createSourceTable(db);
        await db.createView('active_alias', 'SELECT id FROM "source"');
        await db.createView('explicit_view', 'SELECT id FROM "source"');
      },
      dbOptions: {
        generatorIgnore: {
          tables: ['source'],
        },
      },
      views: [ActiveAliasView, ExplicitAliasView],
    });

    await act();

    assert.migration();
    assert.report('No changes were detected');
  });

  it('should create view with query assigned in init', async () => {
    const InitQueryView = defineView('init_query_view', (t) => ({
      id: t.integer(),
      active: t.boolean(),
    })).query(
      (db) =>
        db.table0.select('id', 'active').whereSql`"source"."active" = true`,
    );

    await arrange({
      async prepareDb(db) {
        await createSourceTable(db);
      },
      dbOptions: {
        generatorIgnore: {
          tables: ['source'],
        },
      },
      tables: [SourceTable],
      views: [InitQueryView],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.createView('init_query_view', {
    columns: ['id', 'active'],
    securityInvoker: true,
  }, \`SELECT "source"."id", "source"."active" FROM "source" WHERE ("source"."active" = true)\`);
});
`);

    assert.report(`${green('+ create view')} init_query_view`);
  });

  it('should require sql or query unless view is ignored', async () => {
    const MissingDefinitionView = defineView(
      'missing_definition_view',
      (t) => ({
        id: t.integer(),
      }),
    );

    await arrange({
      views: [MissingDefinitionView],
    });

    await expect(act()).rejects.toThrow(
      'Either sql or query is required for view missing_definition_view',
    );
  });

  it('should allow ignored view without sql or query', async () => {
    const IgnoredMissingDefinitionView = defineView(
      'ignored_missing_definition_view',
      { generatorIgnore: true },
      (t) => ({
        id: t.integer(),
      }),
    );

    await arrange({
      views: [IgnoredMissingDefinitionView],
    });

    await act();

    assert.migration();
    assert.report('No changes were detected');
  });

  it('should drop view', async () => {
    const IgnoredOptInView = defineView(
      'ignored_opt_in_view',
      { sql: sql`SELECT id FROM "source"` },
      (t) => ({
        id: t.integer(),
      }),
    );

    await arrange({
      async prepareDb(db) {
        await createSourceTable(db);
        await db.createView(
          'dropped_view',
          {
            columns: ['id', 'active'],
            checkOption: 'CASCADED',
            securityBarrier: true,
            securityInvoker: false,
          },
          `SELECT id, active FROM "source" WHERE active = true`,
        );
        await db.createView(
          'dropped_recursive_view',
          { recursive: true, columns: ['id'], securityInvoker: true },
          `
            WITH RECURSIVE nums(id) AS (
              VALUES (1)
              UNION ALL
              SELECT id + 1 FROM nums WHERE id < 2
            )
            SELECT id FROM nums
          `,
        );
      },
      dbOptions: {
        generatorIgnore: {
          tables: ['source'],
          views: ['ignored_opt_in_view'],
        },
      },
      views: [IgnoredOptInView],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.dropView('dropped_recursive_view', {
    columns: ['id'],
    securityInvoker: true,
  }, \` WITH RECURSIVE dropped_recursive_view(id) AS (
         WITH RECURSIVE nums(id) AS (
                 VALUES (1)
                UNION ALL
                 SELECT (nums_1.id + 1)
                   FROM nums nums_1
                  WHERE (nums_1.id < 2)
                )
         SELECT nums.id
           FROM nums
        )
 SELECT id
   FROM dropped_recursive_view;\`);

  await db.dropView('dropped_view', {
    columns: ['id', 'active'],
    checkOption: 'CASCADED',
    securityBarrier: true,
    securityInvoker: false,
  }, \` SELECT id,
    active
   FROM source
  WHERE (active = true);\`);
});
`);

    assert.report(
      `${red('- drop view')} dropped_recursive_view`,
      `${red('- drop view')} dropped_view`,
    );

    await assert.rollback();
  });

  it('should preserve options of a dropped view that were set with raw SQL', async () => {
    await arrange({
      async prepareDb(db) {
        await createSourceTable(db);
        await db.query`
          CREATE VIEW dropped_view
            WITH (security_invoker = on, security_barrier = 1)
            AS SELECT id FROM "source" WHERE active
            WITH LOCAL CHECK OPTION
        `;
      },
      dbOptions: {
        generatorIgnore: {
          tables: ['source'],
          views: ['active_view'],
        },
      },
      views: [ActiveView],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.dropView('dropped_view', {
    columns: ['id'],
    checkOption: 'LOCAL',
    securityBarrier: true,
    securityInvoker: true,
  }, \` SELECT id
   FROM source
  WHERE active;\`);
});
`);
  });

  it('should alter all view properties', async () => {
    const ChangedView = defineView(
      'changed_view',
      {
        schema: 'custom',
        checkOption: 'CASCADED',
        securityBarrier: true,
        securityInvoker: false,
        sql: sql`SELECT id, active FROM "custom"."source" WHERE active = true`,
      },
      (t) => ({
        id: t.integer(),
        active: t.boolean(),
      }),
    );

    const RecursiveView = defineView(
      'recursive_view',
      {
        schema: 'custom',
        recursive: true,
        sql: sql`
        WITH RECURSIVE nums(id) AS (
          VALUES (1)
          UNION ALL
          SELECT id + 1 FROM nums WHERE id < 2
        )
        SELECT id FROM nums
      `,
      },
      (t) => ({
        id: t.integer(),
      }),
    );

    await arrange({
      async prepareDb(db) {
        await db.createSchema('custom');
        await db.createTable('custom.source', (t) => ({
          id: t.integer().primaryKey(),
          active: t.boolean(),
        }));
        await db.createView(
          'custom.changed_view',
          {
            columns: ['id'],
            checkOption: 'LOCAL',
            securityBarrier: false,
            securityInvoker: true,
          },
          `SELECT id FROM "custom"."source"`,
        );
        await db.createView('custom.recursive_view', `SELECT 1 AS id`);
      },
      dbOptions: {
        generatorIgnore: {
          tables: ['custom.source'],
        },
      },
      views: [ChangedView, RecursiveView],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.dropView('custom.changed_view', {
    columns: ['id'],
    checkOption: 'LOCAL',
    securityInvoker: true,
  }, \` SELECT id
   FROM custom.source;\`);

  await db.dropView('custom.recursive_view', {
    columns: ['id'],
    securityInvoker: true,
  }, \` SELECT 1 AS id;\`);
});

change(async (db) => {
  await db.createView('custom.changed_view', {
    columns: ['id', 'active'],
    checkOption: 'CASCADED',
    securityBarrier: true,
    securityInvoker: false,
  }, \`SELECT id, active FROM "custom"."source" WHERE active = true\`);
});

change(async (db) => {
  await db.createView('custom.recursive_view', {
    recursive: true,
    columns: ['id'],
    securityInvoker: true,
  }, \`
        WITH RECURSIVE nums(id) AS (
          VALUES (1)
          UNION ALL
          SELECT id + 1 FROM nums WHERE id < 2
        )
        SELECT id FROM nums
      \`);
});
`);

    assert.report(
      `${red('- drop view')} custom.changed_view`,
      `${green('+ create view')} custom.changed_view`,
      `${red('- drop view')} custom.recursive_view`,
      `${green('+ create view')} custom.recursive_view`,
    );

    await assert.rollback();
  });

  it('should not generate migration if no view property changed', async () => {
    await arrange({
      async prepareDb(db) {
        await createSourceTable(db);
        await db.createView(
          'active_view',
          {
            columns: ['id', 'active'],
            checkOption: 'CASCADED',
            securityBarrier: true,
            securityInvoker: false,
          },
          `SELECT id, active FROM "source" WHERE active = true`,
        );
        await db.createView(
          'recursive_view',
          { recursive: true, columns: ['id'], securityInvoker: true },
          `
            WITH RECURSIVE nums(id) AS (
              VALUES (1)
              UNION ALL
              SELECT id + 1 FROM nums WHERE id < 2
            )
            SELECT id FROM nums
          `,
        );
      },
      dbOptions: {
        generatorIgnore: {
          tables: ['source'],
        },
      },
      views: [ActiveView, RecursiveView],
    });

    await act();

    assert.report('No changes were detected');
  });

  describe('outside of a transaction', () => {
    const commitDb = async (db: GeneratorTestDb) => {
      for (const name of ['committed_view1', 'committed_view2']) {
        await db.createView(name, { dropIfExists: true }, 'SELECT 1 AS id');
      }
    };

    const View1 = defineView(
      'committed_view1',
      { sql: sql`SELECT 1 AS id` },
      (t) => ({ id: t.integer() }),
    );

    it('should not generate a migration if no view changed', async () => {
      const View2 = defineView(
        'committed_view2',
        { sql: sql`SELECT 1 AS id` },
        (t) => ({ id: t.integer() }),
      );

      await arrange({ commitDb, views: [View1, View2] });

      await act();

      assert.migration();
      assert.report('No changes were detected');
    });

    it('should recreate only the view that reads a new table', async () => {
      const View2 = defineView(
        'committed_view2',
        { sql: sql`SELECT id FROM "source"` },
        (t) => ({ id: t.integer() }),
      );

      await arrange({
        commitDb,
        tables: [SourceTable],
        views: [View1, View2],
      });

      await act();

      assert.report(
        `${green('+ create table')} source (2 columns)`,
        `${red('- drop view')} committed_view2`,
        `${green('+ create view')} committed_view2`,
      );
    });
  });

  it('should ignore definition-side generator ignored views', async () => {
    await arrange({
      async prepareDb(db) {
        await createSourceTable(db);
        await db.createView('changed_ignored_view', `SELECT id FROM "source"`);
      },
      dbOptions: {
        generatorIgnore: {
          tables: ['source'],
        },
      },
      views: [
        defineView(
          'changed_ignored_view',
          {
            generatorIgnore: true,
            sql: sql`SELECT id, active FROM "source" WHERE active = true`,
          },
          (t) => ({
            id: t.integer(),
            active: t.boolean(),
          }),
        ),
      ],
    });

    await act();

    assert.migration();
    assert.report('No changes were detected');
  });

  it('should preserve grants for definition-side generator ignored views', async () => {
    const IgnoredGrantView = defineView(
      'grant_view',
      {
        generatorIgnore: true,
        sql: sql`SELECT id FROM "source"`,
      },
      (t) => ({
        id: t.integer(),
      }),
    ).grants(
      setGrants([
        {
          to: 'app-user',
          privileges: ['SELECT'],
        },
      ]),
    );

    await arrange({
      async prepareDb(db) {
        await createSourceTable(db);
        await db.createView('grant_view', `SELECT id FROM "source"`);
      },
      dbOptions: {
        generatorIgnore: {
          tables: ['source'],
        },
      },
      views: [IgnoredGrantView],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.grant({
    to: ['app-user'],
    tables: ['grant_view'],
    privileges: ['SELECT'],
  });
});
`);

    assert.report(
      `${green('+ grant privileges')} SELECT on tables grant_view to app-user`,
    );
  });

  it('should generate grants from view-local metadata', async () => {
    await arrange({
      async prepareDb(db) {
        await createSourceTable(db);
        await db.createView('grant_view', `SELECT id FROM "source"`);
      },
      dbOptions: {
        generatorIgnore: {
          tables: ['source'],
        },
      },
      views: [GrantView],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.grant({
    to: ['app-user'],
    tables: ['grant_view'],
    privileges: ['SELECT'],
  });
});
`);

    assert.report(
      `${green('+ grant privileges')} SELECT on tables grant_view to app-user`,
    );
  });

  it('should not generate migration if view-local grants match db', async () => {
    await arrange({
      async prepareDb(db) {
        await createSourceTable(db);
        await db.createView('grant_view', `SELECT id FROM "source"`);
        await db.grant({
          to: 'app-user',
          tables: ['grant_view'],
          privileges: ['SELECT'],
        });
      },
      dbOptions: {
        generatorIgnore: {
          tables: ['source'],
        },
      },
      views: [GrantView],
    });

    await act();

    assert.report('No changes were detected');
  });

  it('should revoke view grants missing from view-local metadata', async () => {
    await arrange({
      async prepareDb(db) {
        await createSourceTable(db);
        await db.createView('grant_view', `SELECT id FROM "source"`);
        await db.grant({
          to: 'app-user',
          tables: ['grant_view'],
          privileges: ['SELECT', 'UPDATE'],
        });
      },
      dbOptions: {
        generatorIgnore: {
          tables: ['source'],
        },
      },
      views: [GrantView],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.revoke({
    to: ['app-user'],
    tables: ['grant_view'],
    privileges: ['UPDATE'],
  });
});
`);

    assert.report(
      `${red('- revoke privileges')} UPDATE on tables grant_view from app-user`,
    );
  });

  it('should change view grants from view-local metadata', async () => {
    await arrange({
      async prepareDb(db) {
        await createSourceTable(db);
        await db.createView('grant_view', `SELECT id FROM "source"`);
        await db.grant({
          to: 'app-user',
          tables: ['grant_view'],
          privileges: ['INSERT'],
        });
      },
      dbOptions: {
        generatorIgnore: {
          tables: ['source'],
        },
      },
      views: [GrantView],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.grant({
    to: ['app-user'],
    tables: ['grant_view'],
    privileges: ['SELECT'],
  });

  await db.revoke({
    to: ['app-user'],
    tables: ['grant_view'],
    privileges: ['INSERT'],
  });
});
`);

    assert.report(
      `${green('+ grant privileges')} SELECT on tables grant_view to app-user`,
      `${red('- revoke privileges')} INSERT on tables grant_view from app-user`,
    );
  });

  it('should recreate view when its old table is dropped and new table is created', async () => {
    const NewSourceTable = defineTable(
      'new_source',
      { noPrimaryKey: false, nameInDb: 'new_source' },
      (t) => ({
        id: t.integer().primaryKey(),
        active: t.boolean(),
      }),
    );

    const ChangedSourceView = defineView(
      'changed_source_view',
      { sql: sql`SELECT id, active FROM "new_source" WHERE active = true` },
      (t) => ({
        id: t.integer(),
        active: t.boolean(),
      }),
    );

    await arrange({
      async prepareDb(db) {
        await db.createTable('old_source', (t) => ({
          id: t.integer().primaryKey(),
          active: t.boolean(),
        }));
        await db.createView(
          'changed_source_view',
          { columns: ['id', 'active'] },
          `SELECT id, active FROM "old_source" WHERE active = true`,
        );
      },
      tables: [NewSourceTable],
      views: [ChangedSourceView],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.createTable('new_source', (t) => ({
    id: t.integer().primaryKey(),
    active: t.boolean(),
  }));

  await db.dropView('changed_source_view', {
    columns: ['id', 'active'],
    securityInvoker: true,
  }, \` SELECT id,
    active
   FROM old_source
  WHERE (active = true);\`);
});

change(async (db) => {
  await db.dropTable('old_source', (t) => ({
    id: t.integer().primaryKey(),
    active: t.boolean(),
  }));
});

change(async (db) => {
  await db.createView('changed_source_view', {
    columns: ['id', 'active'],
    securityInvoker: true,
  }, \`SELECT id, active FROM "new_source" WHERE active = true\`);
});
`);

    assert.report(
      `${green('+ create table')} new_source (2 columns)`,
      `${red('- drop table')} old_source (2 columns)`,
      `${red('- drop view')} changed_source_view`,
      `${green('+ create view')} changed_source_view`,
    );

    await assert.rollback();
  });

  describe('order of creation', () => {
    const makeView = (name: string, sql: string, materialized?: true) =>
      defineView(name, { sql, materialized }, (t) => ({
        id: t.integer(),
      }));

    it('should create a view after its table that waits for another new table', async () => {
      const PostTable = defineTable('post', { noPrimaryKey: false }, (t) => ({
        id: t.identity().primaryKey(),
        sourceId: t.integer().foreignKey(() => SourceTable, 'id'),
      }));

      await arrange({
        async prepareDb() {},
        tables: [PostTable, SourceTable],
        views: [makeView('post_view', 'SELECT id FROM post')],
      });

      await act();

      assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.createTable('source', (t) => ({
    id: t.identity().primaryKey(),
    active: t.boolean(),
  }));
});

change(async (db) => {
  await db.createTable('post', (t) => ({
    id: t.identity().primaryKey(),
    sourceId: t.integer().foreignKey('source', 'id'),
  }));
});

change(async (db) => {
  await db.createView('post_view', {
    columns: ['id'],
    securityInvoker: true,
  }, \`SELECT id FROM post\`);
});
`);

      await assert.rollback();
    });

    it('should create a view after adding a column that it reads', async () => {
      await arrange({
        prepareDb: createSourceTable,
        tables: [
          defineTable('source', { noPrimaryKey: false }, (t) => ({
            id: t.identity().primaryKey(),
            active: t.boolean(),
            count: t.integer(),
          })),
        ],
        views: [makeView('count_view', 'SELECT count FROM source')],
      });

      await act();

      assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.changeTable('source', (t) => ({
    count: t.add(t.integer()),
  }));
});

change(async (db) => {
  await db.createView('count_view', {
    columns: ['id'],
    securityInvoker: true,
  }, \`SELECT count FROM source\`);
});
`);

      await assert.rollback();
    });

    it('should create new, recreated, and materialized views in the order of `views`', async () => {
      await arrange({
        async prepareDb(db) {
          await createSourceTable(db);
          await db.createView(
            'view1',
            { columns: ['id'], securityInvoker: true },
            'SELECT 1 id',
          );
        },
        tables: [SourceTable],
        views: [
          makeView('view1', 'SELECT id FROM source'),
          makeView('view2', 'SELECT id FROM view1', true),
          makeView('view3', 'SELECT id FROM view2'),
        ],
      });

      await act();

      assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.dropView('view1', {
    columns: ['id'],
    securityInvoker: true,
  }, \` SELECT 1 AS id;\`);
});

change(async (db) => {
  await db.createView('view1', {
    columns: ['id'],
    securityInvoker: true,
  }, \`SELECT id FROM source\`);
});

change(async (db) => {
  await db.createMaterializedView('view2', {
    columns: ['id'],
  }, \`SELECT id FROM view1\`);
});

change(async (db) => {
  await db.createView('view3', {
    columns: ['id'],
    securityInvoker: true,
  }, \`SELECT id FROM view2\`);
});
`);

      await assert.rollback();
    });

    it.each([
      ['a new', async () => {}],
      [
        'an existing',
        async (db: GeneratorTestDb) => {
          await db.createTable('doc', (t) => ({
            id: t.identity().primaryKey(),
          }));
        },
      ],
    ])(
      'should create a policy of %s table after the view it reads',
      async (_, prepareDb) => {
        await arrange({
          prepareDb,
          tables: [
            defineTable('doc', { noPrimaryKey: false }, (t) => ({
              id: t.identity().primaryKey(),
            })).rls(
              defineRls({
                permit: [
                  {
                    name: 'policy',
                    for: 'SELECT',
                    to: 'public',
                    using: sql`id IN (SELECT id FROM allowed_view)`,
                  },
                ],
              }),
            ),
          ],
          views: [makeView('allowed_view', 'SELECT 1 id')],
        });

        await act();

        await assert.rollback();
      },
    );
  });

  it('should ignore views existing in db with generatorIgnore', async () => {
    const KeptView = defineView(
      'kept_view',
      { sql: sql`SELECT id FROM "source"` },
      (t) => ({
        id: t.integer(),
      }),
    );

    await arrange({
      async prepareDb(db) {
        await createSourceTable(db);
        await db.createView('kept_view', `SELECT id FROM "source"`);
        await db.createView('legacy_view', `SELECT id FROM "source"`);
        await db.createView('external_view', `SELECT id FROM "source"`);
      },
      dbOptions: {
        generatorIgnore: {
          tables: ['source'],
          views: ['legacy_view', /^external_/],
        },
      },
      views: [KeptView],
    });

    await act();

    assert.report('No changes were detected');
  });
});
