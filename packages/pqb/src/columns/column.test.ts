import { Column } from './column';
import { profileData, userData } from '../test-utils/pqb.test-utils';
import { createDbWithAdapter } from '../query/db';
import { columnCode, ColumnToCodeCtx, referencesArgsToCode } from './code';
import { Code } from './code';
import {
  assertType,
  defineTable,
  expectSql,
  testAdapter,
  testColumnTypes as td,
  testZodColumnTypes as tz,
  testDb,
  testSchemaConfig,
  useTestDatabase,
  testZodColumnTypes as t,
  db,
  UserData,
  UserDefaultSelect,
  testJsonValue,
  testAdapterConfig,
} from 'test-utils';
import { raw } from '../query/expressions/raw-sql';
import { Operators } from './operators';
import { z, ZodLiteral, ZodNumber } from 'zod/v4';
import { assignDbDataToColumn } from './column-from-db.utils';
import { ColumnSchemaConfig } from './column-schema';

describe('column type', () => {
  useTestDatabase();
  afterAll(testDb.close);

  class TestColumn<Schema extends ColumnSchemaConfig> extends Column {
    dataType = 'test';
    declare __schema: Schema;
    declare __type: number | string;
    declare __inputType: number | string;
    declare inputSchema: ReturnType<Schema['unknown']>;
    declare __outputType: number | string;
    declare outputSchema: ReturnType<Schema['unknown']>;
    declare __queryType: number | string;
    declare querySchema: ReturnType<Schema['unknown']>;
    operators = Operators.any;

    constructor(schema: Schema) {
      super(schema, schema.unknown);
    }

    toCode(ctx: ColumnToCodeCtx, key: string): Code {
      return columnCode(this, ctx, key, 'column()');
    }
  }
  const column = new TestColumn(testSchemaConfig);

  const columnToCodeCtx: ColumnToCodeCtx = {
    t: 't',
    table: 'table',
    currentSchema: 'public',
  };

  describe('primaryKey', () => {
    it('should mark column as a primary key', () => {
      expect(column.data.primaryKey).toBe(undefined);
      expect(column.primaryKey().data.primaryKey).toBe(true);
    });

    it('should have toCode', () => {
      expect(column.primaryKey().toCode(columnToCodeCtx, 'key')).toBe(
        't.column().primaryKey()',
      );
    });
  });

  describe('setOnCreate, setOnUpdate, setOnSave', () => {
    useTestDatabase();

    it('should set values on create', async () => {
      let createColumns: string[] | undefined;
      let updateColumns: string[] | undefined;

      const User = testDb(
        'user',
        (t) => ({
          id: t.identity().primaryKey(),
          name: t.string().setOnCreate(({ columns }) => {
            createColumns = columns;
            return 'set on create';
          }),
          password: t.string().setOnUpdate(({ columns }) => {
            updateColumns = columns;
            return 'set on update';
          }),
          picture: t
            .string()
            .nullable()
            .setOnSave(() => 'set on save'),
        }),
        undefined,
        {
          schema: () => 'schema',
        },
      );

      const user = await User.create({
        name: 'name',
        password: 'password',
      });
      expect(user).toMatchObject({
        name: 'set on create',
        password: 'password',
        picture: 'set on save',
      });

      expect(createColumns).toEqual(['name', 'password']);
      expect(updateColumns).toBe(undefined);
    });

    it('should set values on update', async () => {
      let createColumns: string[] | undefined;
      let updateColumns: string[] | undefined;

      const User = testDb(
        'user',
        (t) => ({
          id: t.identity().primaryKey(),
          name: t.string().setOnCreate(({ columns }) => {
            createColumns = columns;
            return 'set on create';
          }),
          password: t.string().setOnUpdate(({ columns }) => {
            updateColumns = columns;
            return 'set on update';
          }),
          picture: t
            .string()
            .nullable()
            .setOnSave(() => 'set on save'),
        }),
        undefined,
        {
          schema: () => 'schema',
        },
      );

      const id = await testDb.query
        .get<number>`INSERT INTO "schema"."user"("name", "password") VALUES ('name', 'password') RETURNING "id"`;

      const updated = await User.find(id)
        .update({
          name: 'name',
          password: 'password',
          picture: 'picture',
        })
        .select('*', 'password');

      expect(updated).toMatchObject({
        name: 'name',
        password: 'set on update',
        picture: 'set on save',
      });

      expect(createColumns).toBe(undefined);
      expect(updateColumns).toEqual(['name', 'password', 'picture']);
    });

    it('should not override values when returning undefined', async () => {
      const User = testDb(
        'user',
        (t) => ({
          id: t.identity().primaryKey(),
          name: t.string().setOnCreate(() => undefined),
          password: t.string().setOnUpdate(() => undefined),
          picture: t
            .string()
            .nullable()
            .setOnSave(() => undefined),
        }),
        undefined,
        {
          schema: () => 'schema',
        },
      );

      const user = await User.create({
        name: 'name',
        password: 'password',
        picture: 'picture',
      });
      expect(user).toMatchObject({
        name: 'name',
        password: 'password',
        picture: 'picture',
      });

      const id = await testDb.query
        .get<number>`INSERT INTO "schema"."user"("name", "password") VALUES ('n', 'p') RETURNING "id"`;

      const updated = await User.find(id)
        .update({
          name: 'name',
          password: 'password',
          picture: 'picture',
        })
        .select('*', 'password');

      expect(updated).toMatchObject({
        name: 'name',
        password: 'password',
        picture: 'picture',
      });
    });
  });

  describe('foreignKey', () => {
    it('should have toCode', () => {
      class Table {
        readonly table = 'table';
        columns = { shape: { column: td.integer() } };
      }

      expect(
        column.foreignKey(() => Table, 'column').toCode(columnToCodeCtx, 'key'),
      ).toBe(`t.column().foreignKey(()=>Table, 'column')`);

      expect(
        column.foreignKey('table', 'column').toCode(columnToCodeCtx, 'key'),
      ).toBe(`t.column().foreignKey('table', 'column')`);

      expect(
        column
          .foreignKey('table', 'column', {
            name: 'name',
            match: 'FULL',
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE',
          })
          .toCode(columnToCodeCtx, 'key'),
      ).toEqual([
        `t.column().foreignKey('table', 'column', {`,
        [
          `name: 'name',`,
          `match: 'FULL',`,
          `onUpdate: 'CASCADE',`,
          `onDelete: 'CASCADE',`,
        ],
        '})',
      ]);
    });

    it('should use function-style table references in migration code', () => {
      const Table = defineTable('foreignTable', { schema: 'schema' }, (t) => ({
        id: t.integer(),
      }));

      expect(
        column
          .foreignKey(() => Table, 'id')
          .toCode({ ...columnToCodeCtx, migration: true }, 'key'),
      ).toBe(`t.column().foreignKey('schema.foreignTable', 'id')`);

      expect(
        referencesArgsToCode(
          {
            columns: ['key'],
            fnOrTable: () => Table,
            foreignColumns: ['id'],
          },
          false,
          true,
        ),
      ).toEqual([`['key'],`, `'schema.foreignTable',`, `['id'],`]);
    });
  });

  describe('select(false)', () => {
    it('should mark column as hidden', () => {
      expect(column.data.explicitSelect).toBe(undefined);
      expect(column.select(false).data.explicitSelect).toBe(true);
    });

    it('should have toCode', () => {
      expect(column.select(false).toCode(columnToCodeCtx, 'key')).toBe(
        't.column().select(false)',
      );
    });

    test('table with select(false) column should omit from select it by default', () => {
      const User = testDb(
        'user',
        (t) => ({
          id: t.serial().primaryKey(),
          name: t.text(),
          password: t.text().select(false),
        }),
        undefined,
        {
          schema: () => 'schema',
        },
      );

      const q = User.all();

      assertType<Awaited<typeof q>, (typeof User.__outputType)[]>();

      expectSql(
        q.toSQL(),
        `
          SELECT "id", "name" FROM "schema"."user"
        `,
      );
    });

    test('table with hidden column still allows to select it', () => {
      const User = testDb(
        'user',
        (t) => ({
          id: t.serial().primaryKey(),
          name: t.text(),
          password: t.text().select(false),
        }),
        undefined,
        {
          schema: () => 'schema',
        },
      );

      const q = User.select('id', 'name', 'password');

      assertType<
        Awaited<typeof q>,
        (typeof User.__outputType & { password: string })[]
      >();

      expectSql(
        q.toSQL(),
        `
          SELECT
            "user"."id",
            "user"."name",
            "user"."password"
          FROM "schema"."user"
        `,
      );
    });
  });

  describe('nullable', () => {
    it('should mark column as nullable', () => {
      expect(column.data.isNullable).toBe(undefined);
      expect(column.nullable().data.isNullable).toBe(true);
    });

    it('should have toCode', () => {
      expect(column.nullable().toCode(columnToCodeCtx, 'key')).toEqual(
        't.column().nullable()',
      );
    });
  });

  describe('encode', () => {
    it('should set a function to encode value for this column', () => {
      expect(column.data.encode).toBe(undefined);
      const fn = (input: number) => input.toString();
      const withEncode = column.encode(z.number(), fn);
      expect(withEncode.data.encode).toBe(fn);
      assertType<typeof withEncode.__inputType, number>();
    });
  });

  describe('parse', () => {
    it('should set a function to encode value for this column', () => {
      expect(column.data.parse).toBe(undefined);
      const fn = () => 123;
      const withEncode = column.parse(z.number(), fn);
      expect(withEncode.data.parse).toBe(fn);
      assertType<typeof withEncode.__outputType, number>();
    });

    it('should not override the type to search records with', () => {
      const table = testDb(
        'table',
        (t) => ({
          id: t.serial(),
          column: t.text().parse(parseInt).primaryKey(),
        }),
        undefined,
        {
          schema: () => 'schema',
        },
      );

      const q = table.findBy({ column: 'text' });
      assertType<Awaited<typeof q>, { id: number; column: number }>();
    });

    describe('parsing columns', () => {
      let user = {} as UserDefaultSelect;
      beforeEach(async () => {
        user = await db.user.create(UserData);
      });

      it('should return column data as returned from db if not set', async () => {
        const db = createDbWithAdapter({
          snakeCase: true,
          adapter: testAdapter,
        });

        const UserWithPlainTimestamp = db(
          'user',
          (t) => ({
            id: t.serial().primaryKey(),
            createdAt: t.timestampNoTZ(),
          }),
          undefined,
          {
            schema: () => 'schema',
          },
        );

        expect((await UserWithPlainTimestamp.take()).createdAt).toEqual(
          expect.any(testAdapterConfig?.dateParsedByDriver ? Date : String),
        );
      });

      it('should parse all columns', async () => {
        expect((await db.user.all())[0].createdAt).toEqual(expect.any(Date));
        expect((await db.user.take()).createdAt).toEqual(expect.any(Date));
        const idx = Object.keys(db.user.shape).indexOf('createdAt');
        expect((await db.user.rows())[0][idx]).toEqual(expect.any(Date));
      });

      it('should parse joined record columns', async () => {
        const ProfileWithoutTimestamps = testDb(
          'profile',
          (t) => ({
            id: t.identity().primaryKey(),
            userId: t.integer().foreignKey('user', 'id'),
            bio: t.text().nullable(),
          }),
          undefined,
          {
            schema: () => 'schema',
          },
        );

        await ProfileWithoutTimestamps.create({
          ...profileData,
          userId: user.Id,
        });

        const result = await ProfileWithoutTimestamps.join(
          db.user,
          'Id',
          'userId',
        )
          .select('*', { user: 'User.*' })
          .take();

        expect(result.user.createdAt).toBeInstanceOf(Date);
      });
    });
  });

  describe('parseNull', () => {
    it('should set nullType but not alter __outputType', () => {
      const c = column
        .parse(z.number(), () => 1)
        .parseNull(z.boolean(), () => true);

      const c2 = column
        .parseNull(z.boolean(), () => true)
        .parse(z.number(), () => 1);

      assertType<typeof c.__nullType | typeof c2.__nullType, boolean>();
      assertType<typeof c.__outputType | typeof c2.__outputType, number>();
    });

    it('should alter output type only for nullable column', () => {
      const c = column
        .parse(z.number(), () => 1)
        .parseNull(z.boolean(), () => true)
        .nullable();

      const c2 = column
        .parse(z.number(), () => 1)
        .nullable()
        .parseNull(z.boolean(), () => true);

      const c3 = column
        .nullable()
        .parseNull(z.boolean(), () => true)
        .parse(z.number(), () => 1);

      assertType<
        typeof c.__nullType | typeof c2.__nullType | typeof c3.__nullType,
        boolean
      >();
      assertType<
        typeof c.__outputType | typeof c2.__outputType | typeof c3.__outputType,
        number | boolean
      >();
    });

    it('should replace null at runtime', async () => {
      const result = await testDb.get(
        testDb.sql`NULL`.type(() =>
          t
            .integer()
            .parseNull(z.string(), () => 'parsed null')
            .nullable(),
        ),
      );

      expect(result).toBe('parsed null');
    });
  });

  describe('as', () => {
    const dbNoZod = createDbWithAdapter({
      snakeCase: true,
      adapter: testAdapter,
      columnTypes: (t) => ({
        ...t,
        numberTimestamp: () =>
          td
            .timestampNoTZ()
            .encode((input: number) => new Date(input))
            .parse(Date.parse)
            .as(td.integer()),
        dateTimestamp: () =>
          td.timestampNoTZ().parse((input) => new Date(input)),
      }),
    });

    const dbZod = createDbWithAdapter({
      snakeCase: true,
      adapter: testAdapter,
      schemaConfig: () => testSchemaConfig,
      columnTypes: (t) => ({
        ...t,
        numberTimestamp: () =>
          tz
            .timestampNoTZ()
            .encode(z.number(), (input: number) => new Date(input))
            .parse(z.number(), Date.parse)
            .as(tz.integer()),
        dateTimestamp: () =>
          tz.timestampNoTZ().parse(z.date(), (input) => new Date(input)),
      }),
    });

    const UserWithCustomTimestamps = dbNoZod(
      'user',
      (t) => ({
        id: t.serial().primaryKey(),
        name: t.text(),
        password: t.text(),
        createdAt: t.numberTimestamp(),
        updatedAt: t.dateTimestamp(),
      }),
      undefined,
      {
        schema: () => 'schema',
      },
    );

    const UserWithCustomTimestampsZod = dbZod(
      'user',
      (t) => ({
        id: t.serial().primaryKey(),
        name: t.text(),
        password: t.text(),
        createdAt: t.numberTimestamp(),
        updatedAt: t.dateTimestamp(),
      }),
      undefined,
      {
        schema: () => 'schema',
      },
    );

    const userColumnsSql =
      //
      UserWithCustomTimestamps.q.selectAllColumns!.join(', ');

    describe.each`
      schema
      ${'default'}
      ${'zod'}
    `('$schema schema', ({ schema }) => {
      const table =
        schema === 'default'
          ? UserWithCustomTimestamps
          : UserWithCustomTimestampsZod;

      it('should have toCode', () => {
        const t = schema === 'default' ? td : tz;

        expect(column.as(t.integer()).toCode(columnToCodeCtx, 'key')).toEqual(
          't.column().as(t.integer())',
        );
      });

      it('should return same column with `as` property in data', () => {
        let timestamp, integer;

        if (schema === 'default') {
          timestamp = td
            .timestampNoTZ()
            .encode((input: number) => new Date(input))
            .parse(Date.parse);

          integer = td.integer();
        } else {
          timestamp = tz
            .timestampNoTZ()
            .encode(z.number(), (input: number) => new Date(input))
            .parse(z.number(), Date.parse);

          integer = tz.integer();
        }

        const column = timestamp.as(integer);

        expect(column.dataType).toBe(timestamp.dataType);
        expect(column.data.as).toBe(integer);
      });

      it('should parse correctly', async () => {
        const id = await db.user.get('Id').create(UserData);

        const user = await table.find(id);

        expect(typeof user.createdAt).toBe('number');
        expect(user.updatedAt).toBeInstanceOf(Date);
      });

      it('should encode columns when creating', () => {
        const createdAt = Date.now();
        const updatedAt = new Date();

        const query = table.create({
          ...userData,
          createdAt,
          updatedAt,
        });

        expectSql(
          query.toSQL(),
          `
          INSERT INTO "schema"."user"("name", "password", "created_at", "updated_at")
          VALUES ($1, $2, $3, $4)
          RETURNING ${userColumnsSql}
        `,
          [userData.name, userData.password, new Date(createdAt), updatedAt],
        );
      });

      it('should encode columns for update', async () => {
        const id = await db.user.get('Id').create(UserData);
        const createdAt = Date.now();
        const updatedAt = new Date();

        const query = table.find(id).update({
          createdAt,
          updatedAt,
        });

        expectSql(
          query.toSQL(),
          `
          UPDATE "schema"."user"
          SET "created_at" = $1, "updated_at" = $2
          WHERE "user"."id" = $3
        `,
          [new Date(createdAt), updatedAt, id],
        );
      });
    });
  });

  describe.each`
    schema
    ${'default'}
    ${'zod'}
  `('asType for $schema schema', ({ schema }) => {
    it('should use custom type', () => {
      if (schema === 'default') {
        const type = td.string().asType((t) => t<'value'>());

        assertType<typeof type.__type, 'value'>();
        assertType<typeof type.__inputType, 'value'>();
        assertType<typeof type.__outputType, 'value'>();
        assertType<typeof type.__queryType, 'value'>();
      } else {
        const type = tz.string().asType({
          type: z.literal('value'),
        });

        assertType<typeof type.__type, 'value'>();
        assertType<typeof type.__inputType, 'value'>();
        assertType<typeof type.inputSchema, ZodLiteral<'value'>>();
        assertType<typeof type.__outputType, 'value'>();
        assertType<typeof type.outputSchema, ZodLiteral<'value'>>();
        assertType<typeof type.__queryType, 'value'>();
        assertType<typeof type.querySchema, ZodLiteral<'value'>>();
      }
    });

    it('should use custom type along with parse', () => {
      if (schema === 'default') {
        const type = td
          .string()
          .asType((t) => t<'value'>())
          .parse(() => 123);

        assertType<typeof type.__type, 'value'>();
        assertType<typeof type.__inputType, 'value'>();
        assertType<typeof type.__outputType, number>();
        assertType<typeof type.__queryType, 'value'>();
      } else {
        const type = tz
          .string()
          .asType({ type: z.literal('value') })
          .parse(z.number(), () => 123);

        assertType<typeof type.__type, 'value'>();
        assertType<typeof type.__inputType, 'value'>();
        assertType<typeof type.__outputType, number>();
        assertType<typeof type.outputSchema, ZodNumber>();
        assertType<typeof type.__queryType, 'value'>();
      }
    });

    it('should use custom type along with encode', () => {
      if (schema === 'default') {
        const type = td
          .string()
          .asType((t) => t<'value'>())
          .encode((value: number) => '' + value);

        assertType<typeof type.__type, 'value'>();
        assertType<typeof type.__inputType, number>();
        assertType<typeof type.__outputType, 'value'>();
        assertType<typeof type.__queryType, 'value'>();
      } else {
        const type = tz
          .string()
          .asType({ type: z.literal('value') })
          .encode(z.number(), (value: number) => '' + value);

        assertType<typeof type.__type, 'value'>();
        assertType<typeof type.__inputType, number>();
        assertType<typeof type.inputSchema, ZodNumber>();
        assertType<typeof type.__outputType, 'value'>();
        assertType<typeof type.__queryType, 'value'>();
      }
    });

    it('should use individual custom types', () => {
      if (schema === 'default') {
        const type = td
          .string()
          .asType((t) => t<'type', 'input', 'output', 'query'>());

        assertType<typeof type.__type, 'type'>();
        assertType<typeof type.__inputType, 'input'>();
        assertType<typeof type.__outputType, 'output'>();
        assertType<typeof type.__queryType, 'query'>();
      } else {
        const type = tz.string().asType({
          type: z.literal('type'),
          input: z.literal('input'),
          output: z.literal('output'),
          query: z.literal('query'),
        });

        assertType<typeof type.__type, 'type'>();
        assertType<typeof type.__inputType, 'input'>();
        assertType<typeof type.__outputType, 'output'>();
        assertType<typeof type.__queryType, 'query'>();
      }
    });
  });

  describe('default', () => {
    it('should accept `__inputType` that may be overridden by `encode`', () => {
      testDb(
        'user',
        (t) => ({
          id: t.identity().primaryKey(),
          balance: t
            .decimal()
            .encode((value: string | number) => '100' + String(value))
            // the column `type` is `string`, but default should accept `__inputType` = `string | number`
            .default(500),
        }),
        undefined,
        {
          schema: () => 'schema',
        },
      );
    });

    it('should have toCode', () => {
      expect(column.default(123).toCode(columnToCodeCtx, 'key')).toBe(
        `t.column().default(123)`,
      );

      expect(column.default('hello').toCode(columnToCodeCtx, 'key')).toBe(
        `t.column().default('hello')`,
      );

      expect(
        column
          .default(raw`sql`.values({ key: 'value' }))
          .toCode(columnToCodeCtx, 'key'),
      ).toBe(`t.column().default(t.sql\`sql\`.values({"key":"value"}))`);
    });

    describe('value is null', () => {
      it('should not be added by toCode', () => {
        const uuid = td.uuid().primaryKey();
        expect(uuid.default(null).toCode(columnToCodeCtx, 'key')).toBe(
          `t.uuid().primaryKey().default(null)`,
        );
      });
    });

    it('should encode lazy default value with the encoding function from the column', async () => {
      const User = testDb(
        'user',
        (t) => ({
          id: t.identity().primaryKey(),
          name: t.text(),
          password: t.text(),
          data: t.json().default(() => ['foo']),
        }),
        undefined,
        {
          schema: () => 'schema',
        },
      );

      const q = User.insert(userData);
      expectSql(
        q.toSQL(),
        `INSERT INTO "schema"."user"("name", "password", "data") VALUES ($1, $2, $3)`,
        [userData.name, userData.password, testJsonValue(['foo'])],
      );
    });
  });

  describe('hasDefault', () => {
    it('should allow omitting the column from create', () => {
      const User = testDb(
        'user',
        (t) => ({
          id: t.identity().primaryKey(),
          name: t.text().hasDefault(),
        }),
        undefined,
        {
          schema: () => 'schema',
        },
      );

      User.create({});
    });
  });

  describe('index', () => {
    it('should have toCode', () => {
      expect(
        column
          // @ts-expect-error name as argument is deprecated
          .index('name', {
            collate: 'collate',
            opclass: 'opclass',
            order: 'order',
            using: 'using',
            include: 'include',
            with: 'with',
            tablespace: 'tablespace',
            where: 'where',
          })
          .toCode(columnToCodeCtx, 'key'),
      ).toEqual([
        't.column().index({',
        [
          `name: 'name',`,
          `collate: 'collate',`,
          `opclass: 'opclass',`,
          `order: 'order',`,
          `using: 'using',`,
          `include: 'include',`,
          `with: 'with',`,
          `tablespace: 'tablespace',`,
          `where: 'where',`,
        ],
        '})',
      ]);

      expect(
        column
          .index({
            unique: true,
            deferrable: 'immediate',
            name: 'name',
            collate: 'collate',
            opclass: 'opclass',
            order: 'order',
            using: 'using',
            include: 'include',
            with: 'with',
            tablespace: 'tablespace',
            where: 'where',
          })
          .toCode(columnToCodeCtx, 'key'),
      ).toEqual([
        't.column().unique({',
        [
          `name: 'name',`,
          `collate: 'collate',`,
          `opclass: 'opclass',`,
          `order: 'order',`,
          `using: 'using',`,
          `include: 'include',`,
          `deferrable: 'immediate',`,
          `with: 'with',`,
          `tablespace: 'tablespace',`,
          `where: 'where',`,
        ],
        '})',
      ]);
    });
  });

  describe('unique', () => {
    it('should have toCode', () => {
      expect(column.unique().toCode(columnToCodeCtx, 'key')).toBe(
        't.column().unique()',
      );
    });

    it('should handle options', () => {
      expect(
        column
          // @ts-expect-error name as argument is deprecated
          .unique('name', {
            collate: 'collate',
            opclass: 'opclass',
            order: 'order',
            using: 'using',
            include: 'include',
            with: 'with',
            tablespace: 'tablespace',
            where: 'where',
          })
          .toCode(columnToCodeCtx, 'key'),
      ).toEqual([
        't.column().unique({',
        [
          `name: 'name',`,
          `collate: 'collate',`,
          `opclass: 'opclass',`,
          `order: 'order',`,
          `using: 'using',`,
          `include: 'include',`,
          `with: 'with',`,
          `tablespace: 'tablespace',`,
          `where: 'where',`,
        ],
        '})',
      ]);

      expect(
        column
          .unique({
            name: 'name',
            deferrable: 'deferred',
            collate: 'collate',
            opclass: 'opclass',
            order: 'order',
            using: 'using',
            include: 'include',
            with: 'with',
            tablespace: 'tablespace',
            where: 'where',
          })
          .toCode(columnToCodeCtx, 'key'),
      ).toEqual([
        't.column().unique({',
        [
          `name: 'name',`,
          `collate: 'collate',`,
          `opclass: 'opclass',`,
          `order: 'order',`,
          `using: 'using',`,
          `include: 'include',`,
          `deferrable: 'deferred',`,
          `with: 'with',`,
          `tablespace: 'tablespace',`,
          `where: 'where',`,
        ],
        '})',
      ]);
    });
  });

  describe('comment', () => {
    it('should have toCode', () => {
      expect(column.comment('comment').toCode(columnToCodeCtx, 'key')).toBe(
        `t.column().comment('comment')`,
      );
    });
  });

  describe('compression', () => {
    it('should have toCode', () => {
      expect(
        column.compression('compression').toCode(columnToCodeCtx, 'key'),
      ).toBe(`t.column().compression('compression')`);
    });
  });

  describe('collate', () => {
    it('should have toCode', () => {
      expect(column.collate('collate').toCode(columnToCodeCtx, 'key')).toBe(
        `t.column().collate('collate')`,
      );
    });
  });

  describe('modifyQuery', () => {
    it('should have toCode', () => {
      expect(
        column.modifyQuery((table) => table).toCode(columnToCodeCtx, 'key'),
      ).toBe('t.column().modifyQuery((table)=>table)');
    });
  });

  describe('fromDb', () => {
    it('should instantiate a column', () => {
      const params = {
        maxChars: 1,
        numericPrecision: 2,
        numericScale: 3,
        dateTimePrecision: 4,
        typmod: -1,
      };
      const column = assignDbDataToColumn(
        new TestColumn(testSchemaConfig),
        params,
      );
      expect(column).toBeInstanceOf(Column);
      expect(column.data).toMatchObject(params);
    });
  });

  describe('generated', () => {
    it('should have toSQL', () => {
      const values: unknown[] = [];

      //
      const sql = column.generated`1 + ${2}`.data.generated!.toSQL({
        values,
        snakeCase: undefined,
      });

      expect(sql).toBe('1 + $1');
      expect(values).toEqual([2]);
    });

    it('should have toCode', () => {
      //
      const sql = column.generated`1 + ${2}`.data.generated!;

      expect(sql.toCode()).toBe('.generated`1 + ${2}`');
    });

    it('should have toCode for raw argument', () => {
      //
      const sql = column.generated({ raw: 'raw' }).data.generated!;

      expect(sql.toCode()).toBe(".generated({ raw: 'raw' })");
    });

    it('should have toCode for raw argument with values', () => {
      const sql =
        //
        column.generated({ raw: 'raw', values: { num: 123 } }).data.generated!;

      expect(sql.toCode()).toBe(
        '.generated({ raw: \'raw\', values: {"num":123} })',
      );
    });

    it('should escape the raw argument in toCode', () => {
      const sql = column.generated({ raw: "a ~ '\\d'" }).data.generated!;

      expect(sql.toCode()).toBe(".generated({ raw: 'a ~ \\'\\\\d\\'' })");
    });

    const table = testDb(
      'table',
      (t) => ({
        id: t.identity().primaryKey(),
        col: t.integer().generated`123`,
      }),
      undefined,
      {
        schema: () => 'schema',
      },
    );

    it('should not be allowed in create', () => {
      expect(() =>
        table.create({
          // @ts-expect-error not allowed
          col: 123,
        }),
      ).toThrow('Trying to insert a readonly column');
    });

    it('should not be allowed in update', () => {
      expect(() =>
        table.all().update({
          // @ts-expect-error not allowed
          col: 123,
        }),
      ).toThrow('Trying to update a readonly column');
    });
  });
});
