import { userData } from '../../test-utils/pqb.test-utils';
import { TimestampColumn, TimestampTZColumn } from './date-time';
import {
  assertType,
  expectSql,
  testColumnTypes,
  testZodColumnTypes as t,
  testDb,
  testSchemaConfig,
  useTestDatabase,
  testAdapterName,
  testDefaultColumnTypes,
  db,
  UserData,
} from 'test-utils';
import { z } from 'zod/v4';
import { Column } from '../column';
import { ColumnToCodeCtx } from '../code';
import { Expression } from '../../query/expressions/expression';
import { PostgresInterval } from '../../adapters/driver-adapter-shared';

const ctx: ColumnToCodeCtx = {
  t: 't',
  table: 'table',
  currentSchema: 'public',
};

const testTimestampInput = (column: Column.Pick.Data) => {
  const date = new Date();
  const string = date.toISOString();
  expect(column.data.encode?.(string) as Date).toBe(string);

  const number = date.getTime();
  expect((column.data.encode?.(number) as Date)?.getTime()).toBe(number);

  expect(column.data.encode?.(date) as Date).toBe(date);
};

// a nested select returns the value as part of a JSON object
const selectNested = async (value: Expression) => {
  await db.user.create(UserData);

  const { nested } = await db.user.take().select({
    nested: () => db.user.take().select({ value: () => value }),
  });

  return nested.value;
};

describe('date time columns', () => {
  useTestDatabase();

  describe('date', () => {
    it('should output string', async () => {
      const result = await testDb.get(
        testDb.sql`'1999-01-08'::date`.type(() =>
          testDefaultColumnTypes.date(),
        ),
      );

      expect(result).toBe('1999-01-08');

      assertType<typeof result, string>();
    });

    it('should output the same string in a nested select', async () => {
      const result = await selectNested(
        testDb.sql`'1999-01-08'::date`.type(() =>
          testDefaultColumnTypes.date(),
        ),
      );

      expect(result).toBe('1999-01-08');
    });

    it('should output null', async () => {
      const value = testDb.sql`null::date`.type(() =>
        testDefaultColumnTypes.date().nullable(),
      );

      expect(await testDb.get(value)).toBe(null);
      expect(await selectNested(value)).toBe(null);
    });

    it('should output a year of more than 4 digits', async () => {
      const result = await testDb.get(
        testDb.sql`'12026-01-02'::date`.type(() =>
          testDefaultColumnTypes.date(),
        ),
      );

      expect(result).toBe(
        testAdapterName === 'bun' ? '+012026-01-02' : '12026-01-02',
      );
    });

    it('should encode number, but not encode string and date', () => {
      const num = new Date().getTime();
      expect(t.date().data.encode?.(num)).toEqual(new Date(num));

      const string = '2000-10-20';
      expect(t.date().data.encode?.(string)).toBe(string);

      const date = new Date();
      expect(t.date().data.encode?.(date)).toBe(date);
    });

    it('should have toCode', () => {
      const column = t.date();
      expect(column.toCode(ctx, 'key')).toBe('t.date()');

      const now = new Date();
      const s = now.toISOString();
      expect(
        column
          .min(now, 'min message')
          .max(now, 'max message')
          .toCode(ctx, 'key'),
      ).toBe(
        `t.date()` +
          `.min(new Date('${s}'), 'min message')` +
          `.max(new Date('${s}'), 'max message')`,
      );
    });
  });

  describe('timestamp without time zone', () => {
    it('should accept string, number, and Date', async () => {
      testTimestampInput(t.timestampNoTZ());
    });

    it('should output string', async () => {
      const result = await testDb.get(
        testDb.sql`'1999-01-08 04:05:06'::timestamp`.type(() =>
          testDefaultColumnTypes.timestampNoTZ(),
        ),
      );

      if (testAdapterName === 'bun') {
        expect(result).toBe('1999-01-08T04:05:06.000Z');
      } else {
        expect(result).toBe('1999-01-08 04:05:06');
      }

      assertType<typeof result, string>();
    });

    it('should output string in a nested select', async () => {
      const result = await selectNested(
        testDb.sql`'1999-01-08 04:05:06'::timestamp`.type(() =>
          testDefaultColumnTypes.timestampNoTZ(),
        ),
      );

      expect(result).toBe('1999-01-08T04:05:06');
    });

    it('should encode number, but not encode string and Date', () => {
      const num = new Date().getTime();
      expect(t.timestampNoTZ().data.encode?.(num)).toEqual(new Date(num));

      const string = new Date().toISOString();
      expect(t.timestampNoTZ().data.encode?.(string)).toBe(string);

      const date = new Date();
      expect(t.timestampNoTZ().data.encode?.(date)).toBe(date);
    });

    it('should have toCode, ignore default precision', () => {
      expect(new TimestampColumn(testSchemaConfig).toCode(ctx, 'key')).toBe(
        't.timestampNoTZ()',
      );

      expect(new TimestampColumn(testSchemaConfig, 10).toCode(ctx, 'key')).toBe(
        't.timestampNoTZ(10)',
      );

      expect(new TimestampColumn(testSchemaConfig, 6).toCode(ctx, 'key')).toBe(
        't.timestampNoTZ()',
      );

      const now = new Date();
      const s = now.toISOString();
      const timestamp = t.timestampNoTZ();
      delete timestamp.data.parse;

      expect(
        timestamp
          .min(now, 'min message')
          .max(now, 'max message')
          .toCode(ctx, 'key'),
      ).toBe(
        `t.timestampNoTZ()` +
          `.min(new Date('${s}'), 'min message')` +
          `.max(new Date('${s}'), 'max message')`,
      );
    });
  });

  describe('timestamp with time zone', () => {
    it('should accept string, number, and Date', async () => {
      testTimestampInput(t.timestamp());
    });

    it('should output string', async () => {
      const result = await testDb.get(
        testDb.sql`'1999-01-08 04:05:06 +0'::timestamptz AT TIME ZONE 'UTC'`.type(
          () => testDefaultColumnTypes.timestamp(),
        ),
      );

      if (testAdapterName === 'bun') {
        expect(result).toBe('1999-01-08T04:05:06.000Z');
      } else {
        expect(result).toBe('1999-01-08 04:05:06');
      }

      assertType<typeof result, string>();
    });

    it('should output string in a nested select', async () => {
      const result = await selectNested(
        testDb.sql`'1999-01-08 04:05:06 +0'::timestamptz`.type(() =>
          testDefaultColumnTypes.timestamp(),
        ),
      );

      // the offset depends on the time zone of the database
      const json = await testDb.get(
        testDb.sql`to_json('1999-01-08 04:05:06 +0'::timestamptz) #>> '{}'`.type(
          () => testDefaultColumnTypes.text(),
        ),
      );
      expect(result).toBe(json);
    });

    it('should output null', async () => {
      const value = testDb.sql`null::timestamptz`.type(() =>
        testDefaultColumnTypes.timestamp().nullable(),
      );

      expect(await testDb.get(value)).toBe(null);
      expect(await selectNested(value)).toBe(null);
    });

    it('should encode number, but not encode string and Date', () => {
      const num = new Date().getTime();
      expect(t.timestamp().data.encode?.(num)).toEqual(new Date(num));

      const string = new Date().toISOString();
      expect(t.timestamp().data.encode?.(string)).toBe(string);

      const date = new Date();
      expect(t.timestamp().data.encode?.(date)).toBe(date);
    });

    it('should have toCode, ignore default precision', () => {
      expect(new TimestampTZColumn(testSchemaConfig).toCode(ctx, 'key')).toBe(
        't.timestamp()',
      );

      expect(
        new TimestampTZColumn(testSchemaConfig, 6).toCode(ctx, 'key'),
      ).toBe('t.timestamp()');

      expect(
        new TimestampTZColumn(testSchemaConfig, 10).toCode(ctx, 'key'),
      ).toBe('t.timestamp(10)');

      const now = new Date();
      const s = now.toISOString();

      const timestamp = t.timestamp();
      delete timestamp.data.parse;

      expect(
        timestamp
          .min(now, 'min message')
          .max(now, 'max message')
          .toCode(ctx, 'key'),
      ).toBe(
        `t.timestamp()` +
          `.min(new Date('${s}'), 'min message')` +
          `.max(new Date('${s}'), 'max message')`,
      );
    });
  });

  describe('time', () => {
    it('should output string', async () => {
      const result = await testDb.get(
        testDb.sql`'12:00'::time`.type(() => t.time()),
      );
      expect(result).toBe('12:00:00');

      assertType<typeof result, string>();
    });

    it('should have toCode', () => {
      expect(t.time().toCode(ctx, 'key')).toBe('t.time()');
      expect(t.time(10).toCode(ctx, 'key')).toBe('t.time(10)');
    });
  });

  describe('interval', () => {
    it('should output string', async () => {
      const result = await testDb.get(
        testDb.sql`'1 year 2 months 3 days 4 hours 5 minutes 6 seconds 7 milliseconds'::interval`.type(
          (t) => t.interval(),
        ),
      );

      expect(result).toEqual({
        years: 1,
        months: 2,
        days: 3,
        hours: 4,
        minutes: 5,
        seconds: 6,
        milliseconds: 7,
      });

      assertType<typeof result, PostgresInterval>();
    });

    it('should have toCode', () => {
      expect(t.interval().toCode(ctx, 'key')).toBe('t.interval()');
      expect(t.interval('fields').toCode(ctx, 'key')).toBe(
        "t.interval('fields')",
      );
      expect(t.interval('fields', 10).toCode(ctx, 'key')).toBe(
        "t.interval('fields', 10)",
      );
    });
  });

  describe('asNumber', () => {
    it('should accept string, number, and Date', () => {
      const { __inputType } = t.timestamp().asNumber();
      assertType<typeof __inputType, string | number | Date>();
    });

    it('should parse and encode timestamp as a number', async () => {
      const UserWithNumberTimestamp = testDb(
        'user',
        (t) => ({
          id: t.serial().primaryKey(),
          name: t.text(),
          password: t.text(),
          createdAt: t.timestamp().asNumber(),
          updatedAt: t.timestamp().asNumber(),
        }),
        undefined,
        {
          schema: () => 'schema',
        },
      );

      const userColumnsSql =
        UserWithNumberTimestamp.q.selectAllColumns!.join(', ');

      const now = Date.now();

      const createQuery = UserWithNumberTimestamp.create({
        ...userData,
        createdAt: now,
        updatedAt: now,
      });

      expectSql(
        createQuery.toSQL(),
        `
          INSERT INTO "schema"."user"("name", "password", "created_at", "updated_at")
          VALUES ($1, $2, $3, $4)
          RETURNING ${userColumnsSql}
        `,
        [userData.name, userData.password, new Date(now), new Date(now)],
      );

      const { id } = await createQuery;
      const user = await UserWithNumberTimestamp.select(
        'createdAt',
        'updatedAt',
      ).find(id);

      assertType<typeof user, { createdAt: number; updatedAt: number }>();

      expect(typeof user.createdAt).toBe('number');
      expect(typeof user.updatedAt).toBe('number');

      const updateQuery = UserWithNumberTimestamp.find(id).update({
        createdAt: now,
        updatedAt: now,
      });

      expectSql(
        updateQuery.toSQL(),
        `
          UPDATE "schema"."user"
          SET "created_at" = $1, "updated_at" = $2
          WHERE "user"."id" = $3
        `,
        [new Date(now), new Date(now), id],
      );
    });
  });

  describe('asDate', () => {
    it('should accept string, number, and Date', () => {
      const { __inputType } = t.timestamp().asDate();
      assertType<typeof __inputType, string | number | Date>();
    });

    it('should keep the default type', () => {
      const column = testColumnTypes.timestamp().default(() => new Date());
      const asDate = column.asDate();

      assertType<typeof column.data.default, typeof asDate.data.default>();
    });

    it('should parse and encode timestamp as a number', async () => {
      t.text()
        .encode(z.number(), (input: number) => input)
        .parse(z.number(), (text) => parseInt(text))
        .as(t.integer());

      const UserWithNumberTimestamp = testDb(
        'user',
        (t) => ({
          id: t.serial().primaryKey(),
          name: t.text(),
          password: t.text(),
          createdAt: t.timestampNoTZ().asDate(),
          updatedAt: t.timestampNoTZ().asDate(),
        }),
        undefined,
        {
          schema: () => 'schema',
        },
      );

      const userColumnsSql =
        UserWithNumberTimestamp.q.selectAllColumns!.join(', ');

      const now = new Date();

      const createQuery = UserWithNumberTimestamp.create({
        ...userData,
        createdAt: now,
        updatedAt: now,
      });

      expectSql(
        createQuery.toSQL(),
        `
          INSERT INTO "schema"."user"("name", "password", "created_at", "updated_at")
          VALUES ($1, $2, $3, $4)
          RETURNING ${userColumnsSql}
        `,
        [userData.name, userData.password, new Date(now), new Date(now)],
      );

      const { id } = await createQuery;
      const user = await UserWithNumberTimestamp.select(
        'createdAt',
        'updatedAt',
      ).find(id);

      assertType<typeof user, { createdAt: Date; updatedAt: Date }>();

      expect(user.createdAt).toEqual(expect.any(Date));
      expect(user.updatedAt).toEqual(expect.any(Date));

      const updateQuery = UserWithNumberTimestamp.find(id).update({
        createdAt: now,
        updatedAt: now,
      });

      expectSql(
        updateQuery.toSQL(),
        `
          UPDATE "schema"."user"
          SET "created_at" = $1, "updated_at" = $2
          WHERE "user"."id" = $3
        `,
        [now, now, id],
      );
    });
  });
});
