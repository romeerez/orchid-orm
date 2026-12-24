import {
  defineTable,
  sql,
  useGeneratorsTestUtils,
} from './generators.test-utils';
import { DbMigration } from 'rake-db';
import { DefaultColumnTypes, DefaultSchemaConfig, colors } from 'pqb/internal';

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

const { green, red, yellow } = colors;

describe('enums', () => {
  const { arrange, act, assert } = useGeneratorsTestUtils();

  it('should be able to remove enum values when there is a primary key referencing it', async () => {
    await arrange({
      async prepareDb(db) {
        await db.createEnum('status', ['active', 'inactive']);

        await db.createTable('table', (t) => ({
          status: t.enum('status').primaryKey(),
        }));
      },
      tables: [
        defineTable('table', { noPrimaryKey: true }, (t) => ({
          status: t.enum('status', ['active']).primaryKey(),
        })),
      ],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.dropEnumValues('status', ['inactive']);
});
`);

    assert.report(`${red('- remove values from enum')} status: inactive`);
  });

  it('should rename enum values after prompt', async () => {
    await arrange({
      async prepareDb(db) {
        await db.createEnum('my_enum', [
          'first',
          'second_old',
          'third_old',
          'fourth_old',
          'fifth',
        ]);

        await db.createTable('my_table', { noPrimaryKey: true }, (t) => ({
          myEnumCol: t.enum('my_enum'),
        }));
      },
      tables: [
        defineTable(
          'my_table',
          { noPrimaryKey: true, nameInDb: 'my_table' },
          (t) => ({
            myEnumCol: t.enum('my_enum', [
              'first',
              'second_new',
              'third_new',
              'fourth_new',
              'fifth',
            ]),
          }),
        ),
      ],
      selects: [1, 0, 2],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.renameEnumValues('my_enum', { second_old: 'second_new', fourth_old: 'fourth_new' });

  await db.changeEnumValues('my_enum', ['first', 'second_new', 'third_old', 'fourth_new', 'fifth'], ['first', 'second_new', 'third_new', 'fourth_new', 'fifth']);
});
`);

    assert.report(
      `${yellow('~ rename values in enum')} my_enum: second_old ${yellow(
        '=>',
      )} second_new, fourth_old ${yellow('=>')} fourth_new
${red('- remove values from enum')} my_enum: third_old
${green('+ add values to enum')} my_enum: third_new`,
    );
  });

  it('should rename an empty enum value after prompt', async () => {
    await arrange({
      async prepareDb(db) {
        await db.createEnum('my_enum', ['', 'done']);

        await db.createTable('my_table', { noPrimaryKey: true }, (t) => ({
          myEnumCol: t.enum('my_enum'),
        }));
      },
      tables: [
        defineTable(
          'my_table',
          { noPrimaryKey: true, nameInDb: 'my_table' },
          (t) => ({
            myEnumCol: t.enum('my_enum', ['ready', 'done']),
          }),
        ),
      ],
      selects: [1],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.renameEnumValues('my_enum', { '': 'ready' });
});
`);

    assert.report(
      `${yellow('~ rename values in enum')} my_enum:  ${yellow('=>')} ready`,
    );
  });

  it('should not recreate an index that is unrelated to the enum', async () => {
    await arrange({
      async prepareDb(db) {
        await db.createTable('table', { noPrimaryKey: true }, (t) => ({
          deleted: t
            .timestamp()
            .nullable()
            .index({ where: '"deleted" is null' })
            .asDate(),
        }));
      },
      tables: [
        defineTable('table', { noPrimaryKey: true }, (t) => ({
          enum: t.enum('enum_name', ['a', 'b']),
          deleted: t
            .timestamp()
            .nullable()
            .index({ where: '"deleted" is null' })
            .asDate(),
        })),
      ],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.createEnum('enum_name', ['a', 'b']);
});

change(async (db) => {
  await db.changeTable('table', (t) => ({
    enum: t.add(t.enum('enum_name')),
  }));
});
`);

    assert.report(`${green('+ create enum')} enum_name: (a, b)
${yellow('~ change table')} table:
  ${green('+ add column')} enum public.enum_name`);
  });

  it('should not recreate a check that is unrelated to the schema-qualified enum', async () => {
    await arrange({
      async prepareDb(db) {
        await db.createSchema('schema');

        await db.createEnum('schema.numbers', ['one', 'two']);

        await db.createTable('table', { noPrimaryKey: true }, (t) => ({
          numBers: t.enum('schema.numbers'),
          colUmn: t.integer().check(sql`"col_umn" = 42`),
        }));
      },
      tables: [
        defineTable('table', { noPrimaryKey: true }, (t) => ({
          numBers: t.enum('schema.numbers', ['one', 'two']),
          colUmn: t.integer().check(sql`"col_umn" = 42`),
        })),
      ],
    });

    await act();

    assert.migration();

    assert.report('No changes were detected');
  });

  it('should create a table with enum and a default value', async () => {
    await arrange({
      tables: [
        defineTable('table', { noPrimaryKey: true }, (t) => ({
          numBers: t.enum('numbers', ['one', 'two', 'three']).default('one'),
          numBersArr: t
            .array(t.enum('numbers', ['one', 'two', 'three']))
            .default(['one']),
        })),
      ],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.createEnum('numbers', ['one', 'two', 'three']);
});

change(async (db) => {
  await db.createTable(
    'table',
    {
      noPrimaryKey: true,
    },
    (t) => ({
      numBers: t.enum('numbers').default('one'),
      numBersArr: t.array(t.enum('numbers')).default(["one"]),
    }),
  );
});
`);

    assert.report(`${green('+ create enum')} numbers: (one, two, three)
${green('+ create table')} table (2 columns, no primary key)`);
  });

  it('should detect added default on enum column', async () => {
    await arrange({
      async prepareDb(db) {
        await db.createEnum('ui_language', ['en', 'nl']);

        await db.createTable('table', { noPrimaryKey: true }, (t) => ({
          language: t.enum('ui_language'),
        }));
      },
      tables: [
        defineTable('table', { noPrimaryKey: true }, (t) => ({
          language: t.enum('ui_language', ['en', 'nl']).default('en'),
        })),
      ],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.changeTable('table', (t) => ({
    language: t.change(t.enum('ui_language'), t.enum('ui_language').default('en')),
  }));
});
`);
  });

  it('should detect removed default on enum column', async () => {
    await arrange({
      async prepareDb(db) {
        await db.createEnum('ui_language', ['en', 'nl']);

        await db.createTable('table', { noPrimaryKey: true }, (t) => ({
          language: t.enum('ui_language').default('en'),
        }));
      },
      tables: [
        defineTable('table', { noPrimaryKey: true }, (t) => ({
          language: t.enum('ui_language', ['en', 'nl']),
        })),
      ],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.changeTable('table', (t) => ({
    language: t.change(t.enum('ui_language').default(t.sql\`'en'::ui_language\`), t.enum('ui_language')),
  }));
});
`);
  });

  it('should be able to change enum column to a text column without recreating it', async () => {
    await arrange({
      async prepareDb(db) {
        await db.createEnum('numbers', ['one', 'two', 'three']);

        await db.createTable('table', { noPrimaryKey: true }, (t) => ({
          numBers: t.enum('numbers'),
          numBersArr: t.array(t.enum('numbers')),
        }));
      },
      tables: [
        defineTable('table', { noPrimaryKey: true }, (t) => ({
          numBers: t.text(),
          numBersArr: t.array(t.text()),
        })),
      ],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.changeTable('table', (t) => ({
    numBers: t.change(t.enum('numbers'), t.text()),
    numBersArr: t.change(t.array(t.enum('numbers')), t.array(t.text())),
  }));
});

change(async (db) => {
  await db.dropEnum('numbers', ['one', 'two', 'three']);
});
`);

    assert.report(`${red('- drop enum')} numbers: (one, two, three)
${yellow('~ change table')} table:
  ${yellow('~ change column')} numBers:
    ${yellow('from')}: t.enum('numbers')
      ${yellow('to')}: t.text()
  ${yellow('~ change column')} numBersArr:
    ${yellow('from')}: t.array(t.enum('numbers'))
      ${yellow('to')}: t.array(t.text())`);
  });

  it('should not be dropped when ignored', async () => {
    await arrange({
      async prepareDb(db) {
        await db.createSchema('schema');
        await db.createEnum('schema.numbers', ['one', 'two', 'three']);
        await db.createEnum('strings', ['foo', 'bar']);
      },
      dbOptions: {
        generatorIgnore: {
          schemas: ['schema'],
          enums: ['strings'],
        },
      },
    });

    await act();

    assert.report('No changes were detected');
  });

  it('should create enum when creating a table', async () => {
    await arrange({
      tables: [
        defineTable('table', { noPrimaryKey: false }, (t) => ({
          iD: t.identity().primaryKey(),
          numBers: t.enum('numbers', ['one', 'two', 'three']),
          numBersArr: t.array(t.enum('numbers', ['one', 'two', 'three'])),
        })),
      ],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.createEnum('numbers', ['one', 'two', 'three']);
});

change(async (db) => {
  await db.createTable('table', (t) => ({
    iD: t.identity().primaryKey(),
    numBers: t.enum('numbers'),
    numBersArr: t.array(t.enum('numbers')),
  }));
});
`);

    assert.report(`${green('+ create enum')} numbers: (one, two, three)
${green('+ create table')} table (3 columns)`);
  });

  it('should drop unused enum', async () => {
    await arrange({
      async prepareDb(db) {
        await db.createEnum('numbers', ['one', 'two', 'three']);

        await db.createTable('table', { noPrimaryKey: true }, (t) => ({
          numBers: t.enum('numbers'),
          numBersArr: t.array(t.enum('numbers')),
        }));
      },
      tables: [defineTable('table', { noPrimaryKey: true }, () => ({}))],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.changeTable('table', (t) => ({
    numBers: t.drop(t.enum('numbers')),
    numBersArr: t.drop(t.array(t.enum('numbers'))),
  }));
});

change(async (db) => {
  await db.dropEnum('numbers', ['one', 'two', 'three']);
});
`);

    assert.report(`${red('- drop enum')} numbers: (one, two, three)
${yellow('~ change table')} table:
  ${red('- drop column')} numBers public.numbers
  ${red('- drop column')} numBersArr numbers[]`);
  });

  it('should change enum schema', async () => {
    await arrange({
      async prepareDb(db) {
        await db.createSchema('schema');

        await db.createEnum('numbers', ['one', 'two', 'three']);

        await db.createTable('table', { noPrimaryKey: true }, (t) => ({
          numBers: t.enum('numbers'),
          numBersArr: t.array(t.enum('numbers')),
        }));
      },
      tables: [
        defineTable('table', { noPrimaryKey: true }, (t) => ({
          numBers: t.enum('schema.numbers', ['one', 'two', 'three']),
          numBersArr: t.array(
            t.enum('schema.numbers', ['one', 'two', 'three']),
          ),
        })),
      ],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.changeTypeSchema('numbers', 'public', 'schema');
});
`);

    assert.report(
      `${yellow('~ change schema of type')} numbers ${yellow(
        '=>',
      )} schema.numbers`,
    );
  });

  it('should drop the old and create a new enum after prompt', async () => {
    await arrange({
      async prepareDb(db) {
        await db.createEnum('from', ['one', 'two', 'three']);

        await db.createTable('table', { noPrimaryKey: true }, (t) => ({
          colUmn: t.enum('from'),
          colUmnArr: t.array(t.enum('from')),
        }));
      },
      tables: [
        defineTable('table', { noPrimaryKey: true }, (t) => ({
          colUmn: t.enum('to', ['one', 'two', 'three']),
          colUmnArr: t.array(t.enum('to', ['one', 'two', 'three'])),
        })),
      ],
      selects: [0],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.createEnum('to', ['one', 'two', 'three']);
});

change(async (db) => {
  await db.changeTable('table', (t) => ({
    colUmn: t.change(t.enum('from'), t.enum('to')),
    colUmnArr: t.change(t.array(t.enum('from')), t.array(t.enum('to'))),
  }));
});

change(async (db) => {
  await db.dropEnum('from', ['one', 'two', 'three']);
});
`);

    assert.report(`${green('+ create enum')} to: (one, two, three)
${red('- drop enum')} from: (one, two, three)
${yellow('~ change table')} table:
  ${yellow('~ change column')} colUmn:
    ${yellow('from')}: t.enum('from')
      ${yellow('to')}: t.enum('to')
  ${yellow('~ change column')} colUmnArr:
    ${yellow('from')}: t.array(t.enum('from'))
      ${yellow('to')}: t.array(t.enum('to'))`);
  });

  it('should rename enum after prompt', async () => {
    await arrange({
      async prepareDb(db) {
        await db.createEnum('from', ['one', 'two', 'three']);

        await db.createTable('table', { noPrimaryKey: true }, (t) => ({
          colUmn: t.enum('from'),
          colUmnArr: t.array(t.enum('from')),
        }));
      },
      tables: [
        defineTable('table', { noPrimaryKey: true }, (t) => ({
          colUmn: t.enum('to', ['one', 'two', 'three']),
          colUmnArr: t.array(t.enum('to', ['one', 'two', 'three'])),
        })),
      ],
      selects: [1],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.renameType('from', 'to');
});
`);

    assert.report(`${yellow('~ rename type')} from ${yellow('=>')} to`);
  });

  it('should rename and change enum', async () => {
    await arrange({
      async prepareDb(db) {
        await db.createEnum('from', ['one', 'two', 'three']);

        await db.createTable('table', { noPrimaryKey: true }, (t) => ({
          colUmn: t.enum('from'),
          colUmnArr: t.array(t.enum('from')),
        }));
      },
      tables: [
        defineTable('table', { noPrimaryKey: true }, (t) => ({
          colUmn: t.enum('to', ['one', 'two', 'three', 'four']),
          colUmnArr: t.array(t.enum('to', ['one', 'two', 'three', 'four'])),
        })),
      ],
      selects: [1],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.renameType('from', 'to');
});

change(async (db) => {
  await db.addEnumValues('to', ['four']);
});
`);

    assert.report(
      `${yellow('~ rename type')} from ${yellow('=>')} to`,
      `${green('+ add values to enum')} to: four`,
    );
  });

  it('should rename schema without touching enum', async () => {
    await arrange({
      async prepareDb(db) {
        await db.createSchema('from');

        await db.createEnum('from.enum', ['one', 'two', 'three']);

        await db.createTable('table', { noPrimaryKey: true }, (t) => ({
          colUmn: t.enum('from.enum'),
          colUmnArr: t.array(t.enum('from.enum')),
        }));
      },
      tables: [
        defineTable('table', { noPrimaryKey: true }, (t) => ({
          colUmn: t.enum('to.enum', ['one', 'two', 'three']),
          colUmnArr: t.array(t.enum('to.enum', ['one', 'two', 'three'])),
        })),
      ],
      selects: [1],
    });

    await act();

    assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.renameSchema('from', 'to');
});
`);

    assert.report(`${yellow('~ rename schema')} from ${yellow('=>')} to`);
  });

  describe('recreating and renaming both schema and enum', () => {
    const arrangeData = () => ({
      async prepareDb(
        db: DbMigration<DefaultColumnTypes<DefaultSchemaConfig>>,
      ) {
        await db.createSchema('fromSchema');

        await db.createEnum('fromSchema.fromEnum', ['one', 'two', 'three']);

        await db.createTable('table', { noPrimaryKey: true }, (t) => ({
          colUmn: t.enum('fromSchema.fromEnum'),
          colUmnArr: t.array(t.enum('fromSchema.fromEnum')),
        }));
      },
      tables: [
        defineTable('table', { noPrimaryKey: true }, (t) => ({
          colUmn: t.enum('toSchema.toEnum', ['one', 'two', 'three']),
          colUmnArr: t.array(
            t.enum('toSchema.toEnum', ['one', 'two', 'three']),
          ),
        })),
      ],
    });

    it('should recreate schema and enum', async () => {
      await arrange({
        ...arrangeData(),
        selects: [0, 0],
      });

      await act();

      assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.createSchema('toSchema');
});

change(async (db) => {
  await db.createEnum('toSchema.toEnum', ['one', 'two', 'three']);
});

change(async (db) => {
  await db.changeTable('table', (t) => ({
    colUmn: t.change(t.enum('fromSchema.fromEnum'), t.enum('toSchema.toEnum')),
    colUmnArr: t.change(t.array(t.enum('fromSchema.fromEnum')), t.array(t.enum('toSchema.toEnum'))),
  }));
});

change(async (db) => {
  await db.dropEnum('fromSchema.fromEnum', ['one', 'two', 'three']);
});

change(async (db) => {
  await db.dropSchema('fromSchema');
});
`);

      assert.report(`${green('+ create schema')} toSchema
${red('- drop schema')} fromSchema
${green('+ create enum')} toSchema.toEnum: (one, two, three)
${red('- drop enum')} fromSchema.fromEnum: (one, two, three)
${yellow('~ change table')} table:
  ${yellow('~ change column')} colUmn:
    ${yellow('from')}: t.enum('fromSchema.fromEnum')
      ${yellow('to')}: t.enum('toSchema.toEnum')
  ${yellow('~ change column')} colUmnArr:
    ${yellow('from')}: t.array(t.enum('fromSchema.fromEnum'))
      ${yellow('to')}: t.array(t.enum('toSchema.toEnum'))`);
    });

    it('should recreate schema and rename enum', async () => {
      await arrange({
        ...arrangeData(),
        selects: [0, 1],
      });

      await act();

      assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.createSchema('toSchema');
});

change(async (db) => {
  await db.renameType('fromSchema.fromEnum', 'toSchema.toEnum');
});

change(async (db) => {
  await db.dropSchema('fromSchema');
});
`);

      assert.report(`${green('+ create schema')} toSchema
${red('- drop schema')} fromSchema
${yellow('~ change schema and rename type')} fromSchema.fromEnum ${yellow(
        '=>',
      )} toSchema.toEnum`);
    });

    it('should rename schema and recreate enum', async () => {
      await arrange({
        ...arrangeData(),
        selects: [1, 0],
      });

      await act();

      assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.renameSchema('fromSchema', 'toSchema');
});

change(async (db) => {
  await db.createEnum('toSchema.toEnum', ['one', 'two', 'three']);
});

change(async (db) => {
  await db.changeTable('table', (t) => ({
    colUmn: t.change(t.enum('toSchema.fromEnum'), t.enum('toSchema.toEnum')),
    colUmnArr: t.change(t.array(t.enum('toSchema.fromEnum')), t.array(t.enum('toSchema.toEnum'))),
  }));
});

change(async (db) => {
  await db.dropEnum('toSchema.fromEnum', ['one', 'two', 'three']);
});
`);

      assert.report(`${yellow('~ rename schema')} fromSchema ${yellow(
        '=>',
      )} toSchema
${green('+ create enum')} toSchema.toEnum: (one, two, three)
${red('- drop enum')} toSchema.fromEnum: (one, two, three)
${yellow('~ change table')} table:
  ${yellow('~ change column')} colUmn:
    ${yellow('from')}: t.enum('toSchema.fromEnum')
      ${yellow('to')}: t.enum('toSchema.toEnum')
  ${yellow('~ change column')} colUmnArr:
    ${yellow('from')}: t.array(t.enum('toSchema.fromEnum'))
      ${yellow('to')}: t.array(t.enum('toSchema.toEnum'))`);
    });

    it('should rename schema and enum', async () => {
      await arrange({
        ...arrangeData(),
        selects: [1, 1],
      });

      await act();

      assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.renameSchema('fromSchema', 'toSchema');
});

change(async (db) => {
  await db.renameType('toSchema.fromEnum', 'toSchema.toEnum');
});
`);

      assert.report(`${yellow('~ rename schema')} fromSchema ${yellow(
        '=>',
      )} toSchema
${yellow('~ rename type')} toSchema.fromEnum ${yellow('=>')} toSchema.toEnum`);
    });
  });

  describe('enum values', () => {
    const tableWithEnum = (values: [string, ...string[]]) =>
      defineTable('table', { noPrimaryKey: true }, (t) => ({
        numBers: t.enum('numbers', values),
        numBersArr: t.array(t.enum('numbers', values)),
      }));

    const prepareDb =
      (values: [string, ...string[]]) =>
      async (db: DbMigration<DefaultColumnTypes<DefaultSchemaConfig>>) => {
        await db.createEnum('numbers', values);

        await db.createTable('table', { noPrimaryKey: true }, (t) => ({
          numBers: t.enum('numbers'),
          numBersArr: t.array(t.enum('numbers')),
        }));
      };

    it('should add values to enum', async () => {
      await arrange({
        prepareDb: prepareDb(['one', 'four']),
        tables: [tableWithEnum(['one', 'two', 'three', 'four'])],
      });

      await act();

      assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.addEnumValues('numbers', ['two', 'three']);
});
`);

      assert.report(`${green('+ add values to enum')} numbers: two, three`);
    });

    it('should drop values from enum', async () => {
      await arrange({
        prepareDb: prepareDb(['one', 'two', 'three', 'four']),
        tables: [tableWithEnum(['one', 'four'])],
      });

      await act();

      assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.dropEnumValues('numbers', ['two', 'three']);
});
`);

      assert.report(`${red('- remove values from enum')} numbers: two, three`);
    });

    it('should recreate enum when values do not match', async () => {
      await arrange({
        prepareDb: prepareDb(['one', 'two']),
        tables: [tableWithEnum(['three', 'four'])],
      });

      await act();

      assert.migration(`import { change } from '../src/migrations/dbScript';

change(async (db) => {
  await db.changeEnumValues('numbers', ['one', 'two'], ['three', 'four']);
});
`);

      assert.report(
        `${red('- remove values from enum')} numbers: one, two
${green('+ add values to enum')} numbers: three, four`,
      );
    });

    it('should do nothing if enum was not changed even if the order was changed', async () => {
      await arrange({
        prepareDb: prepareDb(['one', 'two', 'three']),
        tables: [tableWithEnum(['one', 'three', 'two'])],
      });

      await act();

      assert.migration();
    });
  });

  it('should recognize nullable column', async () => {
    await arrange({
      async prepareDb(db) {
        await db.createEnum('x', ['one']);

        await db.createTable('table', { noPrimaryKey: true }, (t) => ({
          col: t.enum('x').nullable(),
        }));
      },
      tables: [
        defineTable('table', { noPrimaryKey: true }, (t) => ({
          col: t.enum('x', ['one']).nullable(),
        })),
      ],
    });

    await act();

    assert.migration();
  });
});
