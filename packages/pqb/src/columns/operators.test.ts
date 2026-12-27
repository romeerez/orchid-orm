import {
  assertType,
  testDefaultColumnTypes,
  db,
  expectSql,
  sql,
  testDb,
  testJsonValue,
  UserData,
  UserSelectAll,
  useTestDatabase,
  UserDataType,
} from 'test-utils';

const t = testDefaultColumnTypes;

describe('operators', () => {
  it('should ignore undefined values', () => {
    const q = db.user.where({ Name: { equals: undefined } });
    expectSql(q.toSQL(), `SELECT ${UserSelectAll} FROM "schema"."user" "User"`);
  });

  it('should use the cached values for a sub-query if query sql was cached', () => {
    const q = db.user.whereIn('Id', db.user.find(1).pluck('Id'));

    expect(q.count().toSQL()).toMatchObject({ values: [1] });
    expect(q.toSQL()).toMatchObject({ values: [1] });
  });

  describe('equals', () => {
    it('should handle value', () => {
      expectSql(
        db.user.where({ Name: { equals: 'name' } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" = $1
        `,
        ['name'],
      );
    });

    it('should handle sub query', () => {
      expectSql(
        db.user
          .where({ Name: { equals: db.user.select('Name').take() } })
          .toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" = (SELECT "User"."name" "Name" FROM "schema"."user" "User" LIMIT 1)
        `,
      );
    });

    it('should handle raw query', () => {
      expectSql(
        db.user.where({ Name: { equals: testDb.sql`'name'` } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" = 'name'
        `,
      );
    });
  });

  describe('values parsed from JSON', () => {
    // looks like a query, and has everything that is needed to compile it to SQL
    const makeQueryLike = () =>
      JSON.parse(
        `{
          "__isQuery": true,
          "toSQL": {},
          "table": "profile",
          "q": { "select": ["id"], "selectShape": {} },
          "baseQuery": {},
          "internal": {},
          "shape": {}
        }`,
      );

    const table = testDb('table', (t) => ({
      id: t.identity().primaryKey(),
      name: t.text(),
      data: t.json(),
      tags: t.array(t.text()),
    }));

    const where = (column: string, condition: unknown) =>
      table.where({ [column]: condition } as never).toSQL();

    it.each([
      ['equals', '"table"."id" = $1'],
      ['not', '"table"."id" <> $1'],
      ['isDistinctFrom', '"table"."id" IS DISTINCT FROM $1'],
      ['isNotDistinctFrom', '"table"."id" IS NOT DISTINCT FROM $1'],
      ['in', '"table"."id" IN $1'],
      ['notIn', 'NOT "table"."id" IN $1'],
      ['lt', '"table"."id" < $1'],
      ['lte', '"table"."id" <= $1'],
      ['gt', '"table"."id" > $1'],
      ['gte', '"table"."id" >= $1'],
    ])('should bind a query-like object in `%s`', (operator, sql) => {
      const value = makeQueryLike();

      expectSql(
        where('id', { [operator]: value }),
        `SELECT * FROM "schema"."table" WHERE ${sql}`,
        [JSON.stringify(value)],
      );
    });

    it('should bind query-like objects nested in arrays', () => {
      const value = makeQueryLike();

      expectSql(
        where('id', { in: [value, 1], between: [value, value] }),
        `
          SELECT * FROM "schema"."table"
          WHERE "table"."id" IN ($1, $2)
            AND "table"."id" BETWEEN $3 AND $4
        `,
        [value, 1, JSON.stringify(value), JSON.stringify(value)],
      );
    });

    it.each([
      'contains',
      'containsSensitive',
      'startsWith',
      'startsWithSensitive',
      'endsWith',
      'endsWithSensitive',
    ])('should reject a query-like object in `%s`', (operator) => {
      expect(() => where('name', { [operator]: makeQueryLike() })).toThrow(
        TypeError,
      );
    });

    it.each([
      ['has', '$1 = ANY("table"."tags")'],
      ['hasEvery', '"table"."tags" @> $1'],
      ['hasSome', '"table"."tags" && $1'],
      ['containedIn', '"table"."tags" <@ $1'],
    ])('should bind a query-like object in array `%s`', (operator, sql) => {
      const value = makeQueryLike();

      expectSql(
        where('tags', { [operator]: value }),
        `SELECT * FROM "schema"."table" WHERE ${sql}`,
        [JSON.stringify(value)],
      );
    });

    it.each([
      ['equals', '"table"."data" = $1'],
      ['not', '"table"."data" != $1'],
      ['isDistinctFrom', '"table"."data" IS DISTINCT FROM $1'],
      ['isNotDistinctFrom', '"table"."data" IS NOT DISTINCT FROM $1'],
      ['in', '"table"."data" IN $1'],
      ['notIn', 'NOT "table"."data" IN $1'],
      ['jsonSupersetOf', '"table"."data" @> $1'],
      ['jsonSubsetOf', '"table"."data" <@ $1'],
    ])('should bind a query-like object in JSON `%s`', (operator, sql) => {
      const value = makeQueryLike();

      expectSql(
        where('data', { [operator]: value }),
        `SELECT * FROM "schema"."table" WHERE ${sql}`,
        [testJsonValue(value)],
      );
    });

    it.each([
      ['jsonSet', 'jsonb_set("table"."data", $1, $2)'],
      ['jsonReplace', 'jsonb_set("table"."data", $1, $2, false)'],
      ['jsonInsert', 'jsonb_insert("table"."data", $1, $2)'],
    ] as const)('should bind a query-like object in `%s`', (method, sql) => {
      const value = makeQueryLike();

      expectSql(
        table
          .find(1)
          .update({ data: (q) => q.get('data')[method](['key'], value) })
          .toSQL(),
        `
          UPDATE "schema"."table" SET "data" = ${sql}
          WHERE "table"."id" = $3
        `,
        ['{"key"}', JSON.stringify(value), 1],
      );
    });
  });

  describe('chaining with base operators', () => {
    it('should support isDistinctFrom', () => {
      const q = db.user.get('Name').isDistinctFrom('name');

      assertType<Awaited<typeof q>, boolean>();

      expectSql(
        q.toSQL(),
        `
          SELECT "User"."name" IS DISTINCT FROM $1
          FROM "schema"."user" "User"
          LIMIT 1
        `,
        ['name'],
      );
    });
  });

  describe('not', () => {
    it('should handle value', () => {
      expectSql(
        db.user.where({ Name: { not: 'name' } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" <> $1
        `,
        ['name'],
      );
    });

    it('should handle sub query', () => {
      expectSql(
        db.user.where({ Name: { not: db.user.select('Name').take() } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" <> (SELECT "User"."name" "Name" FROM "schema"."user" "User" LIMIT 1)
        `,
      );
    });

    it('should handle raw query', () => {
      expectSql(
        db.user.where({ Name: { not: testDb.sql`'name'` } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" <> 'name'
        `,
      );
    });
  });

  describe('isDistinctFrom', () => {
    it('should handle value', () => {
      expectSql(
        db.user.where({ Name: { isDistinctFrom: 'name' } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" IS DISTINCT FROM $1
        `,
        ['name'],
      );
    });

    it('should handle null', () => {
      expectSql(
        db.user.where({ Picture: { isDistinctFrom: null } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."picture" IS DISTINCT FROM $1
        `,
        [null],
      );
    });

    it('should handle sub query', () => {
      expectSql(
        db.user
          .where({ Name: { isDistinctFrom: db.user.select('Name').take() } })
          .toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" IS DISTINCT FROM (SELECT "User"."name" "Name" FROM "schema"."user" "User" LIMIT 1)
        `,
      );
    });

    it('should handle raw query', () => {
      expectSql(
        db.user.where({ Name: { isDistinctFrom: testDb.sql`'name'` } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" IS DISTINCT FROM 'name'
        `,
      );
    });

    it('should keep structural negation', () => {
      expectSql(
        [
          db.user.where({ NOT: { Name: { isDistinctFrom: 'name' } } }).toSQL(),
          db.user.whereNot({ Name: { isDistinctFrom: 'name' } }).toSQL(),
        ],
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE NOT "User"."name" IS DISTINCT FROM $1
        `,
        ['name'],
      );
    });
  });

  describe('isNotDistinctFrom', () => {
    it('should handle value', () => {
      expectSql(
        db.user.where({ Name: { isNotDistinctFrom: 'name' } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" IS NOT DISTINCT FROM $1
        `,
        ['name'],
      );
    });

    it('should handle null', () => {
      expectSql(
        db.user.where({ Picture: { isNotDistinctFrom: null } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."picture" IS NOT DISTINCT FROM $1
        `,
        [null],
      );
    });

    it('should handle sub query', () => {
      expectSql(
        db.user
          .where({
            Name: { isNotDistinctFrom: db.user.select('Name').take() },
          })
          .toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" IS NOT DISTINCT FROM (SELECT "User"."name" "Name" FROM "schema"."user" "User" LIMIT 1)
        `,
      );
    });

    it('should handle raw query', () => {
      expectSql(
        db.user
          .where({ Name: { isNotDistinctFrom: testDb.sql`'name'` } })
          .toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" IS NOT DISTINCT FROM 'name'
        `,
      );
    });
  });

  describe('in', () => {
    it('should handle value', () => {
      expectSql(
        db.user.where({ Name: { in: ['a', 'b'] } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" IN ($1, $2)
        `,
        ['a', 'b'],
      );
    });

    it('should handle sub query', () => {
      expectSql(
        db.user.where({ Name: { in: db.user.select('Name') } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" IN (SELECT "User"."name" "Name" FROM "schema"."user" "User")
        `,
      );
    });

    it('should handle raw query', () => {
      expectSql(
        db.user.where({ Name: { in: testDb.sql`('a', 'b')` } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" IN ('a', 'b')
        `,
      );
    });

    it('should use `WHERE false` for empty array', () => {
      expectSql(
        db.user.where({ Name: { in: [] } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE false
        `,
      );
    });
  });

  describe('notIn', () => {
    it('should handle value', () => {
      expectSql(
        db.user.where({ Name: { notIn: ['a', 'b'] } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE NOT "User"."name" IN ($1, $2)
        `,
        ['a', 'b'],
      );
    });

    it('should handle sub query', () => {
      expectSql(
        db.user.where({ Name: { notIn: db.user.select('Name') } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE NOT "User"."name" IN (SELECT "User"."name" "Name" FROM "schema"."user" "User")
        `,
      );
    });

    it('should handle raw query', () => {
      expectSql(
        db.user.where({ Name: { notIn: testDb.sql`('a', 'b')` } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE NOT "User"."name" IN ('a', 'b')
        `,
      );
    });

    it('should use `WHERE true` for empty array', () => {
      expectSql(
        db.user.where({ Name: { notIn: [] } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE true
        `,
      );
    });

    it('should use `true` for empty array in a nested condition', () => {
      expectSql(
        db.user.whereNot((q) => q.where({ Name: { notIn: [] } })).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE NOT (true)
        `,
      );
    });
  });

  describe('lt', () => {
    it('should handle value', () => {
      expectSql(
        db.user.where({ Id: { lt: 5 } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."id" < $1
        `,
        [5],
      );
    });

    it('should handle sub query', () => {
      expectSql(
        db.user.where({ Id: { lt: db.user.select('Id').take() } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."id" < (SELECT "User"."id" "Id" FROM "schema"."user" "User" LIMIT 1)
        `,
      );
    });

    it('should handle raw query', () => {
      expectSql(
        db.user.where({ Id: { lt: testDb.sql`5` } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."id" < 5
        `,
      );
    });
  });

  describe('lte', () => {
    it('should handle value', () => {
      expectSql(
        db.user.where({ Id: { lte: 5 } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."id" <= $1
        `,
        [5],
      );
    });

    it('should handle sub query', () => {
      expectSql(
        db.user.where({ Id: { lte: db.user.select('Id').take() } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."id" <= (SELECT "User"."id" "Id" FROM "schema"."user" "User" LIMIT 1)
        `,
      );
    });

    it('should handle raw query', () => {
      expectSql(
        db.user.where({ Id: { lte: testDb.sql`5` } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."id" <= 5
        `,
      );
    });
  });

  describe('gt', () => {
    it('should handle value', () => {
      expectSql(
        db.user.where({ Id: { gt: 5 } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."id" > $1
        `,
        [5],
      );
    });

    it('should handle sub query', () => {
      expectSql(
        db.user.where({ Id: { gt: db.user.select('Id').take() } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."id" > (SELECT "User"."id" "Id" FROM "schema"."user" "User" LIMIT 1)
        `,
      );
    });

    it('should handle raw query', () => {
      expectSql(
        db.user.where({ Id: { gt: testDb.sql`5` } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."id" > 5
        `,
      );
    });
  });

  describe('gte', () => {
    it('should handle value', () => {
      expectSql(
        db.user.where({ Id: { gte: 5 } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."id" >= $1
        `,
        [5],
      );
    });

    it('should handle sub query', () => {
      expectSql(
        db.user.where({ Id: { gte: db.user.select('Id').take() } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."id" >= (SELECT "User"."id" "Id" FROM "schema"."user" "User" LIMIT 1)
        `,
      );
    });

    it('should handle raw query', () => {
      expectSql(
        db.user.where({ Id: { gte: testDb.sql`5` } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."id" >= 5
        `,
      );
    });
  });

  describe('contains', () => {
    it('should handle value', () => {
      expectSql(
        db.user.where({ Name: { contains: 'ko%' } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" ILIKE '%' || $1 || '%'
        `,
        ['ko\\%'],
      );
    });

    it('should handle sub query', () => {
      expectSql(
        db.user
          .where({ Name: { contains: db.user.select('Name').take() } })
          .toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" ILIKE '%' || replace(replace((SELECT "User"."name" "Name" FROM "schema"."user" "User" LIMIT 1), '%', '\\\\%'), '_', '\\\\_') || '%'
        `,
      );
    });

    it('should handle raw query', () => {
      expectSql(
        db.user.where({ Name: { contains: testDb.sql`'ko'` } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" ILIKE '%' || 'ko' || '%'
        `,
      );
    });
  });

  describe('containsSensitive', () => {
    it('should handle value', () => {
      expectSql(
        db.user.where({ Name: { containsSensitive: 'ko%' } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" LIKE '%' || $1 || '%'
        `,
        ['ko\\%'],
      );
    });

    it('should handle sub query', () => {
      expectSql(
        db.user
          .where({
            Name: { containsSensitive: db.user.select('Name').take() },
          })
          .toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" LIKE '%' || replace(replace((SELECT "User"."name" "Name" FROM "schema"."user" "User" LIMIT 1), '%', '\\\\%'), '_', '\\\\_') || '%'
        `,
      );
    });

    it('should handle raw query', () => {
      expectSql(
        db.user
          .where({ Name: { containsSensitive: testDb.sql`'ko'` } })
          .toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" LIKE '%' || 'ko' || '%'
        `,
      );
    });
  });

  describe('startsWith', () => {
    it('should handle value', () => {
      expectSql(
        db.user.where({ Name: { startsWith: 'ko%' } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" ILIKE $1 || '%'
        `,
        ['ko\\%'],
      );
    });

    it('should handle sub query', () => {
      expectSql(
        db.user
          .where({
            Name: { startsWith: db.user.select('Name').take() },
          })
          .toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" ILIKE replace(replace((SELECT "User"."name" "Name" FROM "schema"."user" "User" LIMIT 1), '%', '\\\\%'), '_', '\\\\_') || '%'
        `,
      );
    });

    it('should handle raw query', () => {
      expectSql(
        db.user.where({ Name: { startsWith: testDb.sql`'ko'` } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" ILIKE 'ko' || '%'
        `,
      );
    });
  });

  describe('startsWithSensitive', () => {
    it('should handle value', () => {
      expectSql(
        db.user.where({ Name: { startsWithSensitive: 'ko%' } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" LIKE $1 || '%'
        `,
        ['ko\\%'],
      );
    });

    it('should handle sub query', () => {
      expectSql(
        db.user
          .where({
            Name: { startsWithSensitive: db.user.select('Name').take() },
          })
          .toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" LIKE replace(replace((SELECT "User"."name" "Name" FROM "schema"."user" "User" LIMIT 1), '%', '\\\\%'), '_', '\\\\_') || '%'
        `,
      );
    });

    it('should handle raw query', () => {
      expectSql(
        db.user
          .where({
            Name: { startsWithSensitive: testDb.sql`'ko'` },
          })
          .toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" LIKE 'ko' || '%'
        `,
      );
    });
  });

  describe('endsWith', () => {
    it('should handle value', () => {
      expectSql(
        db.user.where({ Name: { endsWith: 'ko%' } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" ILIKE '%' || $1
        `,
        ['ko\\%'],
      );
    });

    it('should handle sub query', () => {
      expectSql(
        db.user
          .where({
            Name: { endsWith: db.user.select('Name').take() },
          })
          .toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" ILIKE '%' || replace(replace((SELECT "User"."name" "Name" FROM "schema"."user" "User" LIMIT 1), '%', '\\\\%'), '_', '\\\\_')
        `,
      );
    });

    it('should handle raw query', () => {
      expectSql(
        db.user.where({ Name: { endsWith: testDb.sql`'ko'` } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" ILIKE '%' || 'ko'
        `,
      );
    });
  });

  describe('endsWithSensitive', () => {
    it('should handle value', () => {
      expectSql(
        db.user.where({ Name: { endsWithSensitive: 'ko%' } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" LIKE '%' || $1
        `,
        ['ko\\%'],
      );
    });

    it('should handle sub query', () => {
      expectSql(
        db.user
          .where({
            Name: { endsWithSensitive: db.user.select('Name').take() },
          })
          .toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" LIKE '%' || replace(replace((SELECT "User"."name" "Name" FROM "schema"."user" "User" LIMIT 1), '%', '\\\\%'), '_', '\\\\_')
        `,
      );
    });

    it('should handle raw query', () => {
      expectSql(
        db.user
          .where({ Name: { endsWithSensitive: testDb.sql`'ko'` } })
          .toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."name" LIKE '%' || 'ko'
        `,
      );
    });
  });

  describe('between', () => {
    it('should handle value', () => {
      expectSql(
        db.user.where({ Id: { between: [1, 10] } }).toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."id" BETWEEN $1 AND $2
        `,
        [1, 10],
      );
    });

    it('should handle sub query', () => {
      expectSql(
        db.user
          .where({
            Id: {
              between: [
                db.user.select('Id').take(),
                db.user.select('Id').take(),
              ],
            },
          })
          .toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."id"
          BETWEEN (SELECT "User"."id" "Id" FROM "schema"."user" "User" LIMIT 1)
              AND (SELECT "User"."id" "Id" FROM "schema"."user" "User" LIMIT 1)
        `,
      );
    });

    it('should handle raw query', () => {
      expectSql(
        db.user
          .where({
            Id: { between: [testDb.sql`1`, testDb.sql`10`] },
          })
          .toSQL(),
        `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."id" BETWEEN 1 AND 10
        `,
      );
    });
  });

  describe('json operators', () => {
    useTestDatabase();

    const jsonTable = testDb('user', (t) => ({
      id: t.identity().primaryKey(),
      name: t.text(),
      password: t.text(),
      data: t.json<unknown>(),
    }));

    describe('jsonSet', () => {
      it('should select jsonSet', () => {
        const q = db.user.get('Data').jsonSet('key', 'value');

        assertType<Awaited<typeof q>, UserDataType | null>();

        expectSql(
          q.toSQL(),
          `
            SELECT jsonb_set("User"."data", $1, $2)
            FROM "schema"."user" "User"
            LIMIT 1
          `,
          ['{"key"}', '"value"'],
        );
      });

      it('should support sql', () => {
        const q = db.user.get('Data').jsonSet('name', sql`sql`);

        assertType<Awaited<typeof q>, UserDataType | null>();

        expectSql(
          q.toSQL(),
          `
            SELECT jsonb_set("User"."data", $1, to_jsonb(sql))
            FROM "schema"."user" "User"
            LIMIT 1
          `,
          ['{"name"}'],
        );
      });

      it('should update with jsonSet', () => {
        const q = db.user.find(1).update({
          Data: (q) => q.get('Data').jsonSet('key', 'value'),
        });

        expectSql(
          q.toSQL(),
          `
            UPDATE "schema"."user" "User"
            SET
              "data" = jsonb_set("User"."data", $1, $2),
              "updated_at" = now()
            WHERE "User"."id" = $3
          `,
          ['{"key"}', '"value"', 1],
        );
      });

      it('should work with untyped json', () => {
        const table = testDb(
          'table',
          (t) => ({
            id: t.identity().primaryKey(),
            daTa: t.json(),
          }),
          undefined,
          {
            snakeCase: true,
          },
        );

        const q = table.find(1).update({
          daTa: (q) => q.get('daTa').jsonSet('key', 'value'),
        });

        expectSql(
          q.toSQL(),
          `
            UPDATE "schema"."table"
            SET "da_ta" = jsonb_set("table"."da_ta", $1, $2)
            WHERE "table"."id" = $3
          `,
          ['{"key"}', '"value"', 1],
        );
      });
    });

    describe('jsonReplace', () => {
      it('should select jsonReplace to do json_set with false to only replace existing', () => {
        const q = db.user.get('Data').jsonReplace('key', 'value');

        assertType<Awaited<typeof q>, UserDataType | null>();

        expectSql(
          q.toSQL(),
          `
            SELECT jsonb_set("User"."data", $1, $2, false)
            FROM "schema"."user" "User"
            LIMIT 1
          `,
          ['{"key"}', '"value"'],
        );
      });

      it('should support sql', () => {
        const q = db.user.get('Data').jsonReplace('name', sql`sql`);

        assertType<Awaited<typeof q>, UserDataType | null>();

        expectSql(
          q.toSQL(),
          `
            SELECT jsonb_set("User"."data", $1, to_jsonb(sql), false)
            FROM "schema"."user" "User"
            LIMIT 1
          `,
          ['{"name"}'],
        );
      });

      it('should update with jsonReplace', () => {
        const q = db.user.find(1).update({
          Data: (q) => q.get('Data').jsonReplace('key', 'value'),
        });

        expectSql(
          q.toSQL(),
          `
            UPDATE "schema"."user" "User"
            SET
              "data" = jsonb_set("User"."data", $1, $2, false),
              "updated_at" = now()
            WHERE "User"."id" = $3
          `,
          ['{"key"}', '"value"', 1],
        );
      });
    });

    describe('jsonInsert', () => {
      it('should select jsonInsert', () => {
        const q = db.user.get('Data').jsonInsert('key', 'value');

        assertType<Awaited<typeof q>, UserDataType | null>();

        expectSql(
          q.toSQL(),
          `
            SELECT jsonb_insert("User"."data", $1, $2)
            FROM "schema"."user" "User"
            LIMIT 1
          `,
          ['{"key"}', '"value"'],
        );
      });

      it('should support sql', () => {
        const q = db.user.get('Data').jsonInsert('name', sql`sql`);

        assertType<Awaited<typeof q>, UserDataType | null>();

        expectSql(
          q.toSQL(),
          `
            SELECT jsonb_insert("User"."data", $1, to_jsonb(sql))
            FROM "schema"."user" "User"
            LIMIT 1
          `,
          ['{"name"}'],
        );
      });

      it('should update with jsonInsert', () => {
        const q = db.user.find(1).update({
          Data: (q) => q.get('Data').jsonInsert('key', 'value'),
        });

        expectSql(
          q.toSQL(),
          `
            UPDATE "schema"."user" "User"
            SET
              "data" = jsonb_insert("User"."data", $1, $2),
              "updated_at" = now()
            WHERE "User"."id" = $3
          `,
          ['{"key"}', '"value"', 1],
        );
      });

      it('should select jsonInsert with after: true', () => {
        const q = db.user.get('Data').jsonInsert('key', 'value', {
          after: true,
        });

        assertType<Awaited<typeof q>, UserDataType | null>();

        expectSql(
          q.toSQL(),
          `
            SELECT jsonb_insert("User"."data", $1, $2, true)
            FROM "schema"."user" "User"
            LIMIT 1
          `,
          ['{"key"}', '"value"'],
        );
      });

      it('should update with jsonInsert with after: true', () => {
        const q = db.user.find(1).update({
          Data: (q) =>
            q.get('Data').jsonInsert('key', 'value', { after: true }),
        });

        expectSql(
          q.toSQL(),
          `
            UPDATE "schema"."user" "User"
            SET
              "data" = jsonb_insert("User"."data", $1, $2, true),
              "updated_at" = now()
            WHERE "User"."id" = $3
          `,
          ['{"key"}', '"value"', 1],
        );
      });
    });

    describe('jsonRemove', () => {
      it('should select jsonRemove', () => {
        const q = db.user.get('Data').jsonRemove('key');

        assertType<Awaited<typeof q>, UserDataType | null>();

        expectSql(
          q.toSQL(),
          `
            SELECT ("User"."data" #- $1)
            FROM "schema"."user" "User"
            LIMIT 1
          `,
          ['{"key"}'],
        );
      });

      it('should update with jsonRemove', () => {
        const q = db.user.find(1).update({
          Data: (q) => q.get('Data').jsonRemove('key'),
        });

        expectSql(
          q.toSQL(),
          `
            UPDATE "schema"."user" "User"
            SET
              "data" = ("User"."data" #- $1),
              "updated_at" = now()
            WHERE "User"."id" = $2
          `,
          ['{"key"}', 1],
        );
      });
    });

    describe('json path', () => {
      const keys = ['a,b', 'say "hi"', 'x}', '\\', '', 'null', ' a '];

      it('should set values by keys with special characters', async () => {
        const id = await jsonTable.get('id').insert({
          name: 'name',
          password: 'password',
          data: {},
        });

        await jsonTable.find(id).update({
          data: (q) =>
            keys.reduce(
              (data, key) => data.jsonSet([key], true),
              q.get('data'),
            ),
        });

        const data = await jsonTable.find(id).get('data');
        expect(Object.keys(data as object).sort()).toEqual([...keys].sort());
      });

      it('should remove a value by a nested path of keys with special characters', async () => {
        const id = await jsonTable.get('id').insert({
          name: 'name',
          password: 'password',
          data: { 'a,b': { 'say "hi"': 1, a: 2 } },
        });

        await jsonTable.find(id).update({
          data: (q) => q.get('data').jsonRemove(['a,b', 'say "hi"']),
        });

        expect(await jsonTable.find(id).get('data')).toEqual({
          'a,b': { a: 2 },
        });
      });

      it('should use a number as an array index', async () => {
        const id = await jsonTable.get('id').insert({
          name: 'name',
          password: 'password',
          data: { tags: ['one', 'two'] },
        });

        await jsonTable.find(id).update({
          data: (q) => q.get('data').jsonRemove(['tags', 0]),
        });

        expect(await jsonTable.find(id).get('data')).toEqual({
          tags: ['two'],
        });
      });
    });

    describe('jsonPathQueryFirst', () => {
      it('should not throw NotFoundError if the resolved value is null', async () => {
        await jsonTable.insert({
          name: 'name',
          password: 'password',
          data: { name: null },
        });

        const res = await jsonTable.take().select({
          name: (q) =>
            q.get('data').jsonPathQueryFirst('$.name', {
              type: (t) => t.string().nullable(),
            }),
        });

        expect(res).toEqual({ name: null });
      });

      it('should select json property', async () => {
        await db.user.insert({
          ...UserData,
          Data: { name: new Date().toISOString(), tags: ['one'] },
        });

        const q = db.user.get('Data').jsonPathQueryFirst('$.name', {
          type: (q) => q.date().asDate(),
        });

        expectSql(
          q.toSQL(),
          `
            SELECT jsonb_path_query_first("User"."data", $1)
            FROM "schema"."user" "User"
            LIMIT 1
          `,
          ['$.name'],
        );

        const result = await q;

        assertType<typeof result, Date>();

        expect(result).toBeInstanceOf(Date);
      });

      it('should support `vars`', () => {
        const q = db.user.get('Data').jsonPathQueryFirst('$.name', {
          vars: { key: 'value' },
        });

        expectSql(
          q.toSQL(),
          `
            SELECT jsonb_path_query_first("User"."data", $1, $2)
            FROM "schema"."user" "User"
            LIMIT 1
          `,
          ['$.name', '{"key":"value"}'],
        );
      });

      it('should support `silent`', () => {
        const q = db.user.get('Data').jsonPathQueryFirst('$.name', {
          silent: true,
        });

        expectSql(
          q.toSQL(),
          `
            SELECT jsonb_path_query_first("User"."data", $1, NULL, true)
            FROM "schema"."user" "User"
            LIMIT 1
          `,
          ['$.name'],
        );
      });

      it('should support `vars` and `silent`', () => {
        const q = db.user.get('Data').jsonPathQueryFirst('$.name', {
          vars: { key: 'value' },
          silent: true,
        });

        expectSql(
          q.toSQL(),
          `
            SELECT jsonb_path_query_first("User"."data", $1, $2, true)
            FROM "schema"."user" "User"
            LIMIT 1
          `,
          ['$.name', '{"key":"value"}'],
        );
      });

      it('should be usable in where', async () => {
        await db.user.insert({
          ...UserData,
          Data: { name: 'name', tags: [] },
        });

        const q = db.user
          .where((q) =>
            q.get('Data').jsonPathQueryFirst('$.name').equals('name'),
          )
          .exists();

        expectSql(
          q.toSQL(),
          `
            SELECT true FROM "schema"."user" "User"
            WHERE jsonb_path_query_first("User"."data", $1) = $2
            LIMIT 1
          `,
          ['$.name', testJsonValue('name')],
        );

        const res = await q;
        expect(res).toBe(true);
      });

      it('should be usable in where with a sub query', () => {
        const q = db.user.where((q) =>
          q
            .get('Data')
            .jsonPathQueryFirst('$.name')
            .equals(db.user.select('Name').get('Name')),
        );

        expectSql(
          q.toSQL(),
          `
            SELECT ${UserSelectAll} FROM "schema"."user" "User"
            WHERE jsonb_path_query_first("User"."data", $1) = to_jsonb((
              SELECT "User"."name" FROM "schema"."user" "User" LIMIT 1
            ))
          `,
          ['$.name'],
        );
      });

      it('should be usable in where with raw sql', () => {
        const q = db.user.where((q) =>
          q
            .get('Data')
            .jsonPathQueryFirst('$.name')
            .equals(testDb.sql`'name'`),
        );

        expectSql(
          q.toSQL(),
          `
            SELECT ${UserSelectAll} FROM "schema"."user" "User"
            WHERE jsonb_path_query_first("User"."data", $1) = to_jsonb('name')
          `,
          ['$.name'],
        );
      });

      it('should allow to use an arbitrary operator on a jsonb column', () => {
        const q = db.user.where((q) =>
          q
            .get('Data')
            .jsonPathQueryFirst('$.name', { type: (t) => t.text() })
            .contains('string'),
        );

        expectSql(
          q.toSQL(),
          `
            SELECT ${UserSelectAll} FROM "schema"."user" "User"
            WHERE jsonb_path_query_first("User"."data", $1)::text ILIKE '%' || $2 || '%'
          `,
          ['$.name', 'string'],
        );
      });
    });

    describe('operators on json', () => {
      describe('equals', () => {
        it('should compare json column with a string value', async () => {
          await jsonTable.insert({
            name: 'name',
            password: 'password',
            data: 'foo',
          });

          const q = jsonTable.where({ data: { equals: 'foo' } }).get('data');

          expectSql(
            q.toSQL(),
            `SELECT "user"."data" FROM "schema"."user" WHERE "user"."data" = $1 LIMIT 1`,
            [testJsonValue('foo')],
          );

          const res = await q;
          expect(res).toBe('foo');
        });

        it('should compare json column with array value', async () => {
          await jsonTable.insert({
            name: 'name',
            password: 'password',
            data: ['foo', 'bar'],
          });

          const q = jsonTable.where({ data: { equals: ['foo', 'bar'] } });

          expectSql(
            q.toSQL(),
            `
                SELECT * FROM "schema"."user"
                WHERE "user"."data" = $1
              `,
            [testJsonValue(['foo', 'bar'])],
          );

          const res = await q;
          expect(res).toHaveLength(1);
        });

        it('should load a boolean', async () => {
          await jsonTable.insert({
            name: 'name',
            password: 'password',
            data: { name: 'name' },
          });

          const q = db.user
            .get('Data')
            .jsonPathQueryFirst('$.name')
            .equals('name');

          expectSql(
            q.toSQL(),
            `
                SELECT jsonb_path_query_first("User"."data", $1) = $2
                FROM "schema"."user" "User"
                LIMIT 1
              `,
            ['$.name', testJsonValue('name')],
          );

          const res = await q;
          assertType<typeof res, boolean>();
          expect(res).toBe(true);
        });

        it('should account for json null and "not set" when comparing with null', () => {
          const q = db.user
            .get('Data')
            .jsonPathQueryFirst('$.name')
            .equals(null);

          expectSql(
            q.toSQL(),
            `
                SELECT nullif(jsonb_path_query_first("User"."data", $1), 'null'::jsonb) IS NULL
                FROM "schema"."user" "User"
                LIMIT 1
              `,
            ['$.name'],
          );
        });
      });

      describe('not', () => {
        it('should compare json column with array value', async () => {
          await jsonTable.insert({
            name: 'name',
            password: 'password',
            data: ['foo', 'bar'],
          });

          const q = jsonTable.where({ data: { not: ['foo', 'bar'] } });

          expectSql(
            q.toSQL(),
            `
                SELECT * FROM "schema"."user"
                WHERE "user"."data" != $1
              `,
            [testJsonValue(['foo', 'bar'])],
          );

          const res = await q;
          expect(res).toHaveLength(0);
        });

        it('should load a boolean', async () => {
          await jsonTable.insert({
            name: 'name',
            password: 'password',
            data: { name: 'lala' },
          });

          const q = db.user
            .get('Data')
            .jsonPathQueryFirst('$.name')
            .not('name');

          expectSql(
            q.toSQL(),
            `
                SELECT jsonb_path_query_first("User"."data", $1) != $2
                FROM "schema"."user" "User"
                LIMIT 1
              `,
            ['$.name', testJsonValue('name')],
          );

          const res = await q;
          assertType<typeof res, boolean>();
          expect(res).toBe(true);
        });

        it('should account for json null and "not set" when comparing with null', () => {
          const q = db.user.get('Data').jsonPathQueryFirst('$.name').not(null);

          expectSql(
            q.toSQL(),
            `
                SELECT nullif(jsonb_path_query_first("User"."data", $1), 'null'::jsonb) IS NOT NULL
                FROM "schema"."user" "User"
                LIMIT 1
              `,
            ['$.name'],
          );
        });
      });

      describe('isDistinctFrom', () => {
        it('should compare json column with array value', async () => {
          await jsonTable.insert({
            name: 'name',
            password: 'password',
            data: ['foo', 'bar'],
          });

          const q = jsonTable.where({
            data: { isDistinctFrom: ['foo', 'bar'] },
          });

          expectSql(
            q.toSQL(),
            `
                SELECT * FROM "schema"."user"
                WHERE "user"."data" IS DISTINCT FROM $1
              `,
            [testJsonValue(['foo', 'bar'])],
          );

          const res = await q;
          expect(res).toHaveLength(0);
        });
      });

      describe('in', () => {
        it('should compare json column with array values', async () => {
          await jsonTable.insert({
            name: 'name',
            password: 'password',
            data: ['foo', 'bar'],
          });

          const q = jsonTable.where({
            data: {
              in: [['foo', 'bar'], ['baz']],
            },
          });

          expectSql(
            q.toSQL(),
            `
                SELECT * FROM "schema"."user"
                WHERE "user"."data" IN ($1, $2)
              `,
            [testJsonValue(['foo', 'bar']), testJsonValue(['baz'])],
          );

          const res = await q;
          expect(res).toHaveLength(1);
        });

        it('should not cast params to jsonb', async () => {
          await db.user.insert({
            ...UserData,
            Data: { name: 'name', tags: [] },
          });

          const q = db.user
            .get('Data')
            .jsonPathQueryFirst('$.name')
            .in(['name']);

          expectSql(
            q.toSQL(),
            `
                SELECT jsonb_path_query_first("User"."data", $1) IN ($2)
                FROM "schema"."user" "User"
                LIMIT 1
              `,
            ['$.name', testJsonValue('name')],
          );

          const res = await q;
          expect(res).toBe(true);
        });

        it('should use `false` for empty array', () => {
          const q = db.user.get('Data').jsonPathQueryFirst('$.name').in([]);

          expectSql(
            q.toSQL(),
            `
                SELECT false
                FROM "schema"."user" "User"
                LIMIT 1
              `,
            ['$.name'],
          );
        });
      });

      describe('notIn', () => {
        it('should compare json column with array values', async () => {
          await jsonTable.insert({
            name: 'name',
            password: 'password',
            data: ['foo', 'bar'],
          });

          const q = jsonTable.where({
            data: {
              notIn: [['foo', 'bar'], ['baz']],
            },
          });

          expectSql(
            q.toSQL(),
            `
                SELECT * FROM "schema"."user"
                WHERE NOT "user"."data" IN ($1, $2)
              `,
            [testJsonValue(['foo', 'bar']), testJsonValue(['baz'])],
          );

          const res = await q;
          expect(res).toHaveLength(0);
        });

        it('should not cast params to jsonb', async () => {
          await db.user.insert({
            ...UserData,
            Data: { name: 'name', tags: [] },
          });

          const q = db.user
            .get('Data')
            .jsonPathQueryFirst('$.name')
            .notIn(['name']);

          expectSql(
            q.toSQL(),
            `
                SELECT NOT jsonb_path_query_first("User"."data", $1) IN ($2)
                FROM "schema"."user" "User"
                LIMIT 1
              `,
            ['$.name', testJsonValue('name')],
          );

          const res = await q;
          expect(res).toBe(false);
        });

        it('should use `true` for empty array', () => {
          const q = db.user.get('Data').jsonPathQueryFirst('$.name').notIn([]);

          expectSql(
            q.toSQL(),
            `
                SELECT true
                FROM "schema"."user" "User"
                LIMIT 1
              `,
            ['$.name'],
          );
        });
      });
    });

    describe('json operators chaining', () => {
      it('should select a chain of json operators', () => {
        const q = db.user
          .get('Data')
          .jsonSet('a', 1)
          .jsonReplace('b', 2)
          .jsonInsert('c', 3)
          .jsonInsert('d', 4, { after: true })
          .jsonRemove('e');

        assertType<Awaited<typeof q>, UserDataType | null>();

        expectSql(
          q.toSQL(),
          `
            SELECT (
              jsonb_insert(
                jsonb_insert(
                  jsonb_set(
                    jsonb_set(
                      "User"."data",
                      $1,
                      $2
                    ),
                    $3,
                    $4,
                    false
                  ),
                  $5,
                  $6
                ),
                $7,
                $8,
                true
              ) #- $9
            )
            FROM "schema"."user" "User"
            LIMIT 1
          `,
          ['{"a"}', '1', '{"b"}', '2', '{"c"}', '3', '{"d"}', '4', '{"e"}'],
        );
      });

      it('should update record with a chain of json operators', () => {
        const q = db.user.find(1).update({
          Data: (q) =>
            q
              .get('Data')
              .jsonSet('a', 1)
              .jsonReplace('b', 2)
              .jsonInsert('c', 3)
              .jsonInsert('d', 4, { after: true })
              .jsonRemove('e'),
        });

        expectSql(
          q.toSQL(),
          `
            UPDATE "schema"."user" "User"
            SET "data" = (
              jsonb_insert(
                jsonb_insert(
                  jsonb_set(
                    jsonb_set(
                      "User"."data",
                      $1,
                      $2
                    ),
                    $3,
                    $4,
                    false
                  ),
                  $5,
                  $6
                ),
                $7,
                $8,
                true
              ) #- $9
            ), "updated_at" = now()
            WHERE "User"."id" = $10
          `,
          ['{"a"}', '1', '{"b"}', '2', '{"c"}', '3', '{"d"}', '4', '{"e"}', 1],
        );
      });
    });

    describe.each`
      method              | sql
      ${'jsonSupersetOf'} | ${'@>'}
      ${'jsonSubsetOf'}   | ${'<@'}
    `('$method', ({ method, sql }) => {
      it('should handle value', () => {
        expectSql(
          db.user.where({ Data: { [method]: { a: 'b' } } }).toSQL(),
          `
            SELECT ${UserSelectAll} FROM "schema"."user" "User"
            WHERE "User"."data" ${sql} $1
          `,
          [testJsonValue({ a: 'b' })],
        );
      });

      it('should compare JSON values', async () => {
        const value = { a: 'b' };

        await jsonTable.insert({
          name: 'name',
          password: 'password',
          data: value,
        });

        const count = await jsonTable
          .where({
            data: { [method]: value },
          })
          .count();

        expect(count).toBe(1);
      });

      it('should handle sub query', () => {
        expectSql(
          db.user
            .where({
              Data: { [method]: db.user.select('Data').take() },
            })
            .toSQL(),
          `
            SELECT ${UserSelectAll} FROM "schema"."user" "User"
            WHERE "User"."data" ${sql} (SELECT "User"."data" "Data" FROM "schema"."user" "User" LIMIT 1)
          `,
        );
      });

      it('should handle raw query', () => {
        expectSql(
          db.user
            .where({
              Data: { [method]: testDb.sql`'{"a":"b"}'` },
            })
            .toSQL(),
          `
            SELECT ${UserSelectAll} FROM "schema"."user" "User"
            WHERE "User"."data" ${sql} '{"a":"b"}'
          `,
        );
      });
    });
  });

  describe('date operators', () => {
    it('should accept Date object', () => {
      const now = new Date();

      const q = db.user.where({ createdAt: { gt: now } });

      expectSql(
        q.toSQL(),
        `SELECT ${UserSelectAll} FROM "schema"."user" "User" WHERE "User"."created_at" > $1
        `,
        [now],
      );
    });

    it('should accept string', () => {
      const now = new Date().toISOString();

      const q = db.user.where({ createdAt: { gt: now } });

      expectSql(
        q.toSQL(),
        `SELECT ${UserSelectAll} FROM "schema"."user" "User" WHERE "User"."created_at" > $1
        `,
        [now],
      );
    });
  });

  describe('ordinal operators', () => {
    /**
     * To get a list of types that support `<`, `>`, `<=`, `>=`
     *
     * SELECT DISTINCT t.typname AS type_name
     * FROM pg_type t
     * JOIN pg_opclass c ON t.oid = c.opcintype
     * JOIN pg_am am ON am.oid = c.opcmethod
     * WHERE am.amname = 'btree'
     * ORDER BY t.typname;
     */
    it(`should be available for various types`, () => {
      for (const type of [
        t.bit(1),
        t.bitVarying(),
        t.boolean(),
        t.json(),
        // arrays
        t.array(t.string()),
        t.bytea(),
        // strings
        t.enum('enum', ['value']),
        t.citext(),
        t.uuid(),
        t.money(),
        t.inet(),
        t.macaddr(),
        t.macaddr8(),
        t.text(),
        t.string(),
        t.varchar(),
        // dates
        t.date(),
        t.interval(),
        t.time(),
        t.timestamp(),
        t.timestampNoTZ(),
        // numbers
        t.smallint(),
        t.integer(),
        t.bigint(),
        t.numeric(),
        t.decimal(),
        t.real(),
        t.doublePrecision(),
        t.smallSerial(),
        t.serial(),
        t.bigSerial(),
        // search
        t.tsvector(),
        t.tsquery(),
      ]) {
        expect(type.operators).toHaveProperty('lt');
      }
    });
  });
});
