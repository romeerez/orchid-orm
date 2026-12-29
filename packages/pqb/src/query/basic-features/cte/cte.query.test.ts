import {
  expectSql,
  assertType,
  sql,
  useTestDatabase,
  db,
  Profile,
  ProfileSelectAll,
  UserData,
  UserDefaultSelect,
  UserSelectAll,
  testAdapter,
} from 'test-utils';
import { createDbWithAdapter } from '../../db';
import { CteOptions } from './cte.sql';
import { NotFoundError } from '../../errors';

const makeOptions = (
  select: string,
  columns?: string[],
): { options: CteOptions; sql: string }[] => {
  const sqlColumns = columns
    ? `(${columns.map((column) => `"${column}"`).join(', ')})`
    : '';
  return [
    {
      options: { columns: ['id', 'name'] },
      sql: `WITH "w"${
        sqlColumns ? sqlColumns : `("id", "name")`
      } AS (SELECT ${select} FROM "schema"."user" "User") SELECT * FROM "w"`,
    },
    {
      options: { recursive: true },
      sql: `WITH RECURSIVE "w"${sqlColumns} AS (SELECT ${select} FROM "schema"."user" "User") SELECT * FROM "w"`,
    },
    {
      options: { materialized: true },
      sql: `WITH "w"${sqlColumns} AS MATERIALIZED (SELECT ${select} FROM "schema"."user" "User") SELECT * FROM "w"`,
    },
    {
      options: { notMaterialized: true },
      sql: `WITH "w"${sqlColumns} AS NOT MATERIALIZED (SELECT ${select} FROM "schema"."user" "User") SELECT * FROM "w"`,
    },
  ];
};

const selectedOptions = makeOptions(UserSelectAll);

describe('cte', () => {
  useTestDatabase();

  it('should use a query, handle selection, parse values', async () => {
    const userId = await db.user.get('Id').insert(UserData);

    const q = db.user
      .with('w', db.user.select({ i: 'Id', u: 'updatedAt' }))
      .from('w');

    expectSql(
      q.toSQL(),
      `
        WITH "w" AS (SELECT "User"."id" "i", "User"."updated_at" "u" FROM "schema"."user" "User") SELECT * FROM "w"
      `,
    );

    const res = await q;

    assertType<typeof res, { i: number; u: Date }[]>();

    expect(res).toEqual([{ i: userId, u: expect.any(Date) }]);
  });

  it('should use query builder callback', async () => {
    await db.user.insert(UserData);

    const q = db.user
      .with('w', (q) =>
        q.select({ one: () => sql`'1'`.type((t) => t.text().parse(parseInt)) }),
      )
      .from('w');

    expectSql(
      q.toSQL(),
      `
        WITH "w" AS (SELECT '1' "one") SELECT * FROM "w"
      `,
    );

    const res = await q;

    assertType<Awaited<typeof q>, { one: number }[]>();

    expect(res).toEqual([{ one: 1 }]);
  });

  it('should work with join', () => {
    const q = db.user
      .with('w', db.user)
      .join('w', 'w.Id', 'User.Id')
      .select('w.Id');

    assertType<Awaited<typeof q>, { Id: number }[]>();

    expectSql(
      q.toSQL(),
      `
        WITH "w" AS (SELECT ${UserSelectAll} FROM "schema"."user" "User")
        SELECT "w"."Id" FROM "schema"."user" "User"
        JOIN "w" ON "w"."Id" = "User"."id"
      `,
    );
  });

  it('should work with join lateral', () => {
    const q = db.user
      .with('w', db.profile)
      .joinLateral('w', (q) => q.on('UserId', 'User.Id').where({ Bio: 'bio' }))
      .select('Name', 'w.*');

    assertType<Awaited<typeof q>, { Name: string; w: Profile }[]>();

    expectSql(
      q.toSQL(),
      `
        WITH "w" AS (SELECT ${ProfileSelectAll} FROM "schema"."profile" "Profile")
        SELECT "User"."name" "Name", row_to_json("w".*) "w"
        FROM "schema"."user" "User"
        JOIN LATERAL (
          SELECT *
          FROM "w"
          WHERE "w"."UserId" = "User"."id"
            AND "w"."Bio" = $1
        ) "w" ON true
      `,
      ['bio'],
    );
  });

  describe('options', () => {
    it('should support columns: true to list all columns', () => {
      const q = db.user.with('w', { columns: true }, db.user).from('w');

      assertType<Awaited<typeof q>, UserDefaultSelect[]>();

      expectSql(
        q.toSQL(),
        `
          WITH "w"(${Object.keys(db.user.shape)
            .map((c) => `"${c}"`)
            .join(
              ', ',
            )}) AS (SELECT ${UserSelectAll} FROM "schema"."user" "User") SELECT * FROM "w"
        `,
      );
    });

    it('should support all with options', () => {
      for (const { options: opts, sql } of selectedOptions) {
        const q = db.user.with('w', opts, db.user).from('w');

        assertType<Awaited<typeof q>, UserDefaultSelect[]>();

        expectSql(q.toSQL(), sql);
      }
    });
  });

  it('should allow using one CTE in another', () => {
    const q = db.user
      .with('a', () => db.user.where({ Id: 1 }))
      .with('b', (q) => q.from('a').where({ Name: 'name' }))
      .from('b')
      .where({ Active: true });

    assertType<Awaited<typeof q>, UserDefaultSelect[]>();

    expectSql(
      q.toSQL(),
      `
        WITH "a" AS (
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          WHERE "User"."id" = $1
        ), "b" AS (
          SELECT * FROM "a"
          WHERE "a"."Name" = $2
        )
        SELECT * FROM "b"
        WHERE "b"."Active" = $3
      `,
      [1, 'name', true],
    );
  });

  it('should declare a nested CTE before the CTE that reads it', async () => {
    await db.user.insertMany([
      { ...UserData, Name: 'active', Active: true },
      { ...UserData, Name: 'inactive', Active: false },
    ]);

    const active = db.user
      .with('active', db.user.where({ Active: true }).select('Name'))
      .from('active')
      .select('Name');

    const q = db.user.with('found', active).from('found');

    expectSql(
      q.toSQL(),
      `
        WITH
          "active" AS (
            SELECT "User"."name" "Name" FROM "schema"."user" "User"
            WHERE "User"."active" = $1
          ),
          "found" AS (SELECT "active"."Name" FROM "active")
        SELECT * FROM "found"
      `,
      [true],
    );
    expect(await q).toEqual([{ Name: 'active' }]);
  });

  it('should keep a CTE of a deeply nested query', async () => {
    const [activeId] = await db.user.pluck('Id').insertMany([
      { ...UserData, Name: 'active', Active: true },
      { ...UserData, Name: 'inactive', Active: false },
    ]);

    const active = db.user
      .with('found', db.user.where({ Active: true }).select('Id'))
      .from('found')
      .select('Id');

    const q = db.user
      .whereIn('Id', db.user.whereIn('Id', active).select('Id'))
      .select('Id');

    expectSql(
      q.toSQL(),
      `
        SELECT "User"."id" "Id" FROM "schema"."user" "User"
        WHERE "User"."id" IN (
          SELECT "User"."id" "Id" FROM "schema"."user" "User"
          WHERE "User"."id" IN (
            WITH "found" AS (
              SELECT "User"."id" "Id" FROM "schema"."user" "User"
              WHERE "User"."active" = $1
            )
            SELECT "found"."Id" FROM "found"
          )
        )
      `,
      [true],
    );
    expect(await q).toEqual([{ Id: activeId }]);
  });

  it('should reuse a CTE already visible to a nested query', async () => {
    const [activeId] = await db.user.pluck('Id').insertMany([
      { ...UserData, Name: 'active', Active: true },
      { ...UserData, Name: 'inactive', Active: false },
    ]);

    const active = db.user
      .with('found', db.user.where({ Active: true }).select('Id'))
      .from('found')
      .select('Id');

    const q = db.user
      .whereIn('Id', active)
      .whereIn('Id', db.user.whereIn('Id', active).select('Id'))
      .select('Id');

    expectSql(
      q.toSQL(),
      `
        WITH "found" AS (
          SELECT "User"."id" "Id" FROM "schema"."user" "User"
          WHERE "User"."active" = $1
        )
        SELECT "User"."id" "Id" FROM "schema"."user" "User"
        WHERE "User"."id" IN (SELECT "found"."Id" FROM "found")
          AND "User"."id" IN (
            SELECT "User"."id" "Id" FROM "schema"."user" "User"
            WHERE "User"."id" IN (SELECT "found"."Id" FROM "found")
          )
      `,
      [true],
    );
    expect(await q).toEqual([{ Id: activeId }]);
  });

  describe('CTE of a sub-query with the name of a table', () => {
    const dbWithoutSchema = createDbWithAdapter({ adapter: testAdapter });
    const table = dbWithoutSchema('user', (t) => ({
      id: t.identity().primaryKey(),
      name: t.text(),
      password: t.text(),
      active: t.boolean().nullable(),
    }));

    let activeId: number;
    let inactiveId: number;
    beforeEach(async () => {
      [activeId, inactiveId] = await db.user.pluck('Id').insertMany([
        { ...UserData, Name: 'active', Active: true },
        { ...UserData, Name: 'inactive', Active: false },
      ]);
      await dbWithoutSchema.query`SET LOCAL search_path TO "schema"`;
    });

    const active = table
      .with('user', table.where({ active: true }).select('id'))
      .from('user')
      .select('id');
    const inactive = table.where({ active: false }).select('id');

    it('should not hide the table from other sub-queries', async () => {
      const q = table.whereNotIn('id', active).whereIn('id', inactive);

      expectSql(
        q.select('id').toSQL(),
        `
          WITH "user#" AS (SELECT "user"."id" FROM "user" WHERE "user"."active" = $1)
          SELECT "user"."id" FROM "user"
          WHERE NOT "user"."id" IN (
            WITH "user" AS (SELECT * FROM "user#") SELECT "user"."id" FROM "user"
          ) AND "user"."id" IN (
            SELECT "user"."id" FROM "user" WHERE "user"."active" = $2
          )
        `,
        [true, false],
      );

      await q.delete();
      expect(await table.pluck('id')).toEqual([activeId]);
    });

    it('should not hide the table from a CTE of a deeply nested query', async () => {
      const nestedInactive = table
        .with('user', inactive)
        .from('user')
        .select('id');

      await table
        .whereIn('id', active)
        .whereNotIn('id', table.whereIn('id', nestedInactive).select('id'))
        .delete();

      expect(await table.pluck('id')).toEqual([inactiveId]);
    });

    it('should be read by `whereExists` instead of the table', async () => {
      await table
        .as('u')
        .whereExists(active, 'user.id', 'u.id')
        .orWhereIn('id', active)
        .delete();

      expect(await table.pluck('id')).toEqual([inactiveId]);
    });

    it('should not hide the table from conditions of the query in `whereExists`', async () => {
      const activeIds = table.where({ active: true }).select('id');

      const q = table
        .as('u')
        .whereExists(active.whereIn('id', activeIds), 'user.id', 'u.id');

      expect(await q.pluck('id')).toEqual([activeId]);
    });

    it('should not hide the table that the query in `whereExists` joins', async () => {
      const joined = active.join(
        table.as('other'),
        'other.id',
        '!=',
        'user.id',
      );

      for (const q of [
        table.as('u').whereExists(joined, 'user.id', 'u.id'),
        // `whereExists` is in a sub-query
        table.whereIn(
          'id',
          table.as('u').whereExists(joined, 'user.id', 'u.id').select('id'),
        ),
      ]) {
        expect(await q.pluck('id')).toEqual([activeId]);
      }
    });

    it('should be read by the next CTEs of `whereExists`', async () => {
      const users = table.with(
        'user',
        table.where({ active: true }).select('id'),
      );
      const u = table.as('u');

      for (const found of [
        users.with('found', table.select('id')),
        users.with(
          'found',
          table
            .fromSql((t) => ({ id: t.integer() }), sql`SELECT "id" FROM "user"`)
            .as('r')
            .select('id'),
        ),
      ]) {
        const exists = u.whereExists(found.from('found'), 'id', 'u.id');

        for (const q of [
          exists,
          exists.whereIn('id', found.from('found').select('id')),
          // `whereExists` is in a sub-query
          table.whereIn('id', exists.select('id')),
        ]) {
          expect(await q.pluck('id')).toEqual([activeId]);
        }
      }
    });

    it('should not be mixed up with a CTE of a nested `whereExists`', async () => {
      const users = table.with('user', table.select('id')).from('user');

      const q = table
        .as('u')
        .whereExists(
          users.whereExists(active.as('nested'), 'nested.id', 'user.id'),
          'user.id',
          'u.id',
        );

      expect(await q.pluck('id')).toEqual([activeId]);
    });

    it('should not hide the table when the CTE writes or must find a record', async () => {
      const found = table
        .with('user', table.find(activeId).select('id'))
        .from('user')
        .select('id');
      expect(
        await table
          .whereNotIn('id', found)
          .where({ active: false })
          .pluck('id'),
      ).toEqual([inactiveId]);

      const deleted = table
        .with('user', table.find(activeId).select('id').delete())
        .from('user')
        .select('id');
      expect(await table.whereNotIn('id', deleted).pluck('id')).toEqual([
        inactiveId,
      ]);
      expect(await table.pluck('id')).toEqual([inactiveId]);
    });

    it('should throw when a record required by the CTE is not found', async () => {
      const found = table
        .with('user', table.find(0).select('id'))
        .from('user')
        .select('id');

      await expect(table.whereNotIn('id', found).pluck('id')).rejects.toThrow(
        NotFoundError,
      );
    });

    it('should be visible to other CTEs of the same sub-query', async () => {
      const ids = table
        .with('user', table.where({ active: true }).select('id'))
        .with('ids', (q) => q.from('user').select('id'))
        .from('ids')
        .select('id');

      expect(await table.whereIn('id', ids).pluck('id')).toEqual([activeId]);
    });

    it('should be visible to raw SQL in another CTE of the same sub-query', async () => {
      const q = table.with('user', table.where({ active: true }).select('id'));

      const ids = q
        .withSql(
          'ids',
          (t) => ({ id: t.integer() }),
          () => sql`SELECT "id" FROM "user"`,
        )
        .from('ids')
        .select('id');
      expect(await table.whereIn('id', ids).pluck('id')).toEqual([activeId]);

      const deletedIds = q
        .withSql(
          'ids',
          (t) => ({ id: t.integer() }),
          () => sql`
            WITH "picked" AS (SELECT "id" FROM "user")
            DELETE FROM "user" WHERE "id" IN (SELECT "id" FROM "picked")
            RETURNING "id"
          `,
        )
        .from('ids')
        .select('id');
      await table.whereIn('id', deletedIds);
      expect(await table.pluck('id')).toEqual([inactiveId]);
    });

    it('should run once when a nested query uses it too', async () => {
      const created = table
        .with('user', table.select('id').insert({ name: 'new', password: '' }))
        .from('user')
        .select('id');

      await table
        .whereIn('id', created)
        .whereIn('id', table.whereIn('id', created).select('id'));

      expect(await table.count()).toBe(3);
    });

    it('should support a recursive CTE', async () => {
      const ids = table
        .withRecursive(
          'user',
          { union: 'UNION' },
          db.user.where({ Active: true }).select({ id: 'Id' }),
          (q) => q.from('user').select('id'),
        )
        .from('user')
        .select('id');

      expect(
        await table.whereNotIn('id', ids).whereIn('id', inactive).pluck('id'),
      ).toEqual([inactiveId]);
    });

    it('should support several sub-queries that have CTEs with this name', async () => {
      const nestedInactive = table
        .with('user', inactive)
        .from('user')
        .select('id');

      for (const [ids, expected] of [
        [active, [activeId]],
        [nestedInactive, []],
      ] as const) {
        const q = table.whereIn('id', active).whereIn('id', ids);

        expect(await q.pluck('id')).toEqual(expected);
      }
    });

    it('should be available to raw SQL of a sub-query when `whereExists` uses the same CTE', async () => {
      const q = table.with('user', table.where({ active: true }).select('id'));
      const users = q.from('user');
      const ids = q
        .withSql(
          'ids',
          (t) => ({ id: t.integer() }),
          () => sql`SELECT "id" FROM "user"`,
        )
        .from('ids')
        .select('id');

      // with the schema, this table can't be hidden by the CTE
      const u = table.withSchema('schema').as('u');
      for (const query of [
        u.whereExists(users, 'user.id', 'u.id').orWhereIn('id', ids),
        u.whereIn('id', ids).orWhereExists(users, 'user.id', 'u.id'),
      ]) {
        expect(await query.pluck('id')).toEqual([activeId]);
      }
    });

    it('should be rejected when the query given to `whereExists` uses this name in raw SQL', async () => {
      const q = table
        .as('found')
        .with('user', table.where({ active: true }).select('id'));
      const ids = sql<number>`(SELECT "id" FROM "user")`;
      const isFound = sql`"found"."id" IN ${ids}`.type((t) => t.boolean());
      const other = table
        .fromSql((t) => ({ id: t.integer() }), sql`SELECT "id" FROM "user"`)
        .as('other');

      for (const source of [
        q.whereSql`${isFound}`,
        q.where({ id: ids }),
        q.where({ id: { in: ids } }),
        q.whereIn('id', ids),
        q.where({ id: sql(() => ids) }),
        q.where({ id: sql.unsafe('(SELECT id FROM User LIMIT 1)') as never }),
        q.whereIn(
          'id',
          sql.join([sql`(SELECT "id" FROM`, sql.ref('user'), sql`)`], sql` `),
        ),
        q.where((q) => q.or(q.ref('id').equals(0), isFound)),
        q.join(table.as('joined'), 'joined.id', ids),
        q.whereIn('id', table.whereSql`"user"."id" IN ${ids}`.select('id')),
        q.whereIn(
          'id',
          table.select('id').group('id').havingSql`"id" IN ${ids}`,
        ),
        q.whereExists(other, 'other.id', 'found.id'),
        q
          .fromSql((t) => ({ id: t.integer() }), sql`SELECT "id" FROM "user"`)
          .as('found'),
        // @ts-expect-error JavaScript can pass an expression to `from`
        q.from(sql.ref('user')).as('found'),
        q
          .withSql(
            'ids',
            (t) => ({ id: t.integer() }),
            () => ids,
          )
          .from('ids')
          .as('found'),
      ]) {
        await expect(
          table.as('u').whereExists(source as typeof q, 'found.id', 'u.id'),
        ).rejects.toThrow(
          'Cannot use raw SQL in a query with CTEs that is passed to `whereExists`',
        );
      }
    });

    it('should be rejected with any raw SQL in the query given to `whereExists`, even if it does not read the CTE', async () => {
      const users = table
        .with('user', table.where({ active: true }).select('id'))
        .from('user');

      for (const source of [
        users.whereSql`"user"."id" > 0`,
        users.whereSql`"user"."id" IN (SELECT "id" FROM "schema"."user")`,
      ]) {
        await expect(
          table.as('u').whereExists(source, 'user.id', 'u.id'),
        ).rejects.toThrow(
          'Cannot use raw SQL in a query with CTEs that is passed to `whereExists`',
        );
      }
    });

    it('should be supported with raw SQL in the query given to `whereExists` when only its sub-query has the CTE', async () => {
      const users = table.whereIn('id', active).whereSql`"user"."id" > 0`;

      expect(
        await table.as('u').whereExists(users, 'user.id', 'u.id').pluck('id'),
      ).toEqual([activeId]);
    });

    it('should be supported with a condition that the query builder replaces with SQL', async () => {
      const users = table
        .with('user', table.where({ active: true }).select('id'))
        .from('user');
      const q = table
        .as('u')
        .whereExists(users.whereIn('id', []), 'user.id', 'u.id');
      expect(await q.pluck('id')).toEqual([]);
    });

    it('should be rejected when it hides the table from the query given to `whereExists`', async () => {
      const page = table.order('id').offset(1).limit(1).select('id');
      const inPage = table.as('u').with('user', page);
      const samePage = inPage.whereExists(
        table.with('user', page).from('user'),
        'user.id',
        'u.id',
      );

      const users = table.withSchema('schema').as('u');
      const q = table.with(
        'user',
        table.where({ active: false }).select('id', 'active'),
      );
      // raw SQL makes this CTE keep its name
      const rawIds = q
        .withSql(
          'ids',
          (t) => ({ id: t.integer() }),
          () => sql`SELECT "id" FROM "user"`,
        )
        .from('ids')
        .select('id');
      const firstPage = table.with('page', page).from('page');
      const joined = firstPage.join(table.as('joined'), 'joined.id', 'page.id');
      const joinedWithSameCte = q
        .with('page', page)
        .from('page')
        .join(table.as('joined'), 'joined.id', 'page.id');

      for (const query of [
        samePage,
        // `whereExists` is in a sub-query
        table.whereIn('id', samePage.select('id')),
        inPage.whereExists(firstPage, 'id', 'u.id'),
        users.whereIn('id', rawIds).whereNotExists(firstPage, 'id', 'u.id'),
        users.whereIn('id', rawIds).whereNotExists(joined, 'id', 'u.id'),
        users.whereNotExists(joined, 'id', 'u.id').whereIn('id', rawIds),
        users
          .whereIn('id', rawIds)
          .whereNotExists(joinedWithSameCte, 'id', 'u.id'),
        users
          .whereNotExists(joinedWithSameCte, 'id', 'u.id')
          .whereIn('id', rawIds),
      ]) {
        await expect(query).rejects.toThrow(
          'CTE "user" hides the table that `whereExists` reads',
        );
      }

      // the CTE that hides the table goes after the CTE of `whereExists`
      expect(
        await users
          .whereNotExists(firstPage, 'id', 'u.id')
          .whereIn('id', rawIds)
          .pluck('id'),
      ).toEqual([]);
    });

    it('should be rejected when it hides the table from the query given to `whereExists`, and the schema of the table is reset', async () => {
      const db = createDbWithAdapter({ adapter: testAdapter });
      const tableWithSchema = db(
        'user',
        (t) => ({
          id: t.identity().primaryKey(),
          password: t.text(),
          active: t.boolean().nullable(),
        }),
        undefined,
        { schema: 'schema' },
      );
      const table = tableWithSchema.withSchema(undefined);
      const inactive = table
        .with('user', table.where({ active: false }).select('id', 'active'))
        .from('user')
        .select('id');
      const active = table
        .with('found', table.where({ active: true }).select('id'))
        .from('found');
      const activeSql = table
        .withSql(
          'found',
          (t) => ({ id: t.integer() }),
          () => sql`SELECT "id" FROM "user" WHERE "active"`,
        )
        .from('found');
      const q = tableWithSchema.as('u').whereIn('id', inactive);

      await expect(q.whereNotExists(active, 'id', 'u.id')).rejects.toThrow(
        'CTE "user" hides the table that `whereExists` reads',
      );
      await expect(q.whereNotExists(activeSql, 'id', 'u.id')).rejects.toThrow(
        'Cannot use raw SQL in a query with CTEs that is passed to `whereExists`',
      );
    });

    it('should be rejected when several sub-queries have CTEs with this name, and one of them is used in raw SQL', async () => {
      const q = table.with('user', table.where({ active: true }).select('id'));
      const rawIds = q
        .withSql(
          'ids',
          (t) => ({ id: t.integer() }),
          () => sql`SELECT "id" FROM "user"`,
        )
        .from('ids')
        .select('id');

      for (const [ids1, ids2] of [
        [active, rawIds],
        [rawIds, active],
      ]) {
        await expect(
          table.whereIn('id', ids1).orWhereIn('id', ids2),
        ).rejects.toThrow('specified more than once');
      }
    });

    it.each(['query', 'raw SQL'])(
      'should be rejected when a write by %s in another CTE would run twice',
      async (kind) => {
        const written =
          kind === 'query'
            ? table.with(
                'written',
                db.user.select({ id: 'Id' }).create(UserData),
              )
            : table.withSql(
                'written',
                (t) => ({ id: t.integer() }),
                () =>
                  sql`UPDATE "schema"."user" SET "name" = 'new' RETURNING "id"`,
              );
        const created = written.from('written').select('id');
        const nested = table
          .with('active', table.where({ active: true }).select('id'))
          .with('created', created)
          .from('created')
          .join('active', 'active.id', 'created.id')
          .select('id');
        const u = table.as('u');

        const names = await table.order('id').pluck('name');
        const duplicate =
          'Cannot run the same CTE "written" in different scopes';
        await expect(
          u
            .whereExists(created, 'id', 'u.id')
            .orWhereExists(nested, 'id', 'u.id'),
        ).rejects.toThrow(duplicate);

        // here, raw SQL is after another CTE, and it's checked before the second write
        await expect(
          u
            .whereExists(nested, 'id', 'u.id')
            .orWhereExists(created, 'id', 'u.id'),
        ).rejects.toThrow(
          kind === 'query'
            ? duplicate
            : 'Cannot use raw SQL in a query with CTEs that is passed to `whereExists`',
        );
        expect(await table.order('id').pluck('name')).toEqual(names);
      },
    );

    it.each(['first', 'last'])(
      'should be rejected when CTEs that share a query give it different tables, when the CTE with this name is %s',
      async (order) => {
        const all = table
          .with('all', table.select('id'))
          .from('all')
          .select('id');
        const activeIds = table
          .with('user', table.where({ active: true }).select('id'))
          .with('ids', all)
          .from('ids')
          .select('id');

        const [ids1, ids2] =
          order === 'first' ? [activeIds, all] : [all, activeIds];
        await expect(
          table.whereIn('id', ids1).whereIn('id', ids2),
        ).rejects.toThrow('specified more than once');
      },
    );

    it('should be rejected when a CTE generated for a write has the same name', async () => {
      const tableQ = dbWithoutSchema('q', (t) => ({
        id: t.integer().primaryKey(),
      }));
      const ids = tableQ.with('q', tableQ.select('id')).from('q').select('id');
      const updated = table.find(activeId).select('id').update({ name: 'new' });

      for (const q of [
        table.whereIn('id', updated).whereNotIn('id', ids),
        table
          .with('active', active)
          .whereNotIn('id', ids)
          .whereIn('id', updated),
      ]) {
        await expect(q).rejects.toThrow(
          'WITH query name "q" specified more than once',
        );
      }
    });
  });

  it.each(['whereNotExists', 'whereNotIn'])(
    'should not save a write when a CTE of `%s` must find a record',
    async (method) => {
      const missing = db.user
        .with('missing', db.user.find(0).select('Id'))
        .from('missing');

      const q =
        method === 'whereNotExists'
          ? db.user.whereNotExists(missing, 'Id', 'User.Id')
          : db.user.whereNotIn('Id', missing.select('Id'));

      await expect(q.select('Id').delete()).rejects.toThrow(NotFoundError);

      // the query failed in the db, and not after its changes were saved
      await expect(db.user.count()).rejects.toThrow(
        'current transaction is aborted',
      );
    },
  );

  it('should not mix up CTEs with the same name in nested queries', async () => {
    const ids = await db.user.pluck('Id').insertMany([
      { ...UserData, Name: 'active', Active: true },
      { ...UserData, Name: 'inactive', Active: false },
    ]);

    const byActive = (Active: boolean) =>
      db.user
        .with('found', db.user.where({ Active }).select('Id'))
        .from('found')
        .select('Id');
    const nestedInactive = db.user.whereIn('Id', byActive(false)).select('Id');

    await db.user
      .whereIn('Id', byActive(true))
      .whereNotIn('Id', nestedInactive)
      .delete();

    expect(await db.user.pluck('Id')).toEqual([ids[1]]);
  });

  it('should not mix up CTEs with the same SQL that read different CTEs', async () => {
    const ids = await db.user.pluck('Id').insertMany([
      { ...UserData, Name: 'active', Active: true },
      { ...UserData, Name: 'inactive', Active: false },
    ]);

    const readSource = sql`SELECT "Id" FROM "source"`;
    const byActive = (Active: boolean) =>
      db.user
        .with('source', db.user.where({ Active }).select('Id'))
        .withSql(
          'found',
          (t) => ({ Id: t.integer() }),
          () => readSource,
        )
        .from('found')
        .select('Id');

    const q = db.user
      .whereIn('Id', byActive(true))
      .whereNotIn('Id', db.user.whereIn('Id', byActive(false)).select('Id'));

    expect(await q.pluck('Id')).toEqual([ids[0]]);
  });

  it('should reject writes and required records in CTEs of a deeply nested query', async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const nest = (q: any) => {
      const found = db.user.with('found', q).from('found').select('Id');
      return db.user.whereIn('Id', db.user.whereIn('Id', found).select('Id'));
    };
    const message = "in a sub-query's `WITH` clause";

    expect(() => nest(db.user.find(1).select('Id')).toSQL()).toThrow(message);
    expect(() =>
      nest(
        db.user
          .where({ Id: 1 })
          .select('Id')
          .afterDelete(['Id'], () => {})
          .delete(),
      ).toSQL(),
    ).toThrow(message);

    await expect(
      nest(db.user.where({ Id: 1 }).select('Id').delete()),
    ).rejects.toThrow('data-modifying statement must be at the top level');
  });

  it('should read a renamed union column through a second CTE', () => {
    const q = db.user
      .with('u', () =>
        db.user.select({ i: 'Id' }).unionAll(db.user.select({ i: 'Id' })),
      )
      .with('c', (q) => q.from('u').select({ renamed: 'u.i' }))
      .from('c');

    assertType<Awaited<typeof q>, { renamed: number }[]>();

    expectSql(
      q.toSQL(),
      `
        WITH "u" AS (
          (SELECT "User"."id" "i" FROM "schema"."user" "User")
          UNION ALL
          (SELECT "User"."id" "i" FROM "schema"."user" "User")
        ), "c" AS (
          SELECT "u"."i" "renamed" FROM "u"
        )
        SELECT * FROM "c"
      `,
    );
  });

  it('should parse columns of a union CTE by their selected keys', async () => {
    await db.user.insert(UserData);

    const res = await db.user
      .with('u', () =>
        db.user
          .select({ at: 'updatedAt' })
          .unionAll(db.user.select({ at: 'updatedAt' })),
      )
      .from('u');

    assertType<typeof res, { at: Date }[]>();

    expect(res).toEqual([{ at: expect.any(Date) }, { at: expect.any(Date) }]);
  });

  it('should expose RETURNING columns of a mutation chained after a union', () => {
    const q = db.user
      .with('d', () =>
        db.user
          .unionAll(db.user)
          .where({ Id: 1 })
          .delete()
          .select({ deletedAt: 'updatedAt' }),
      )
      .with('c', (q) => q.from('d').select({ renamed: 'd.deletedAt' }))
      .from('c');

    assertType<Awaited<typeof q>, { renamed: Date }[]>();

    expectSql(
      q.toSQL(),
      `
        WITH "d" AS (
          DELETE FROM "schema"."user" "User"
          WHERE "User"."id" = $1
          RETURNING "User"."updated_at" "deletedAt"
        ), "c" AS (
          SELECT "d"."deletedAt" "renamed" FROM "d"
        )
        SELECT * FROM "c"
      `,
      [1],
    );
  });
});

describe('withRecursive', () => {
  useTestDatabase();

  it('should work with custom sql statements', () => {
    const q = db.user
      .withRecursive(
        't',
        { union: 'UNION' },
        (q) => q.select({ n: () => sql`1`.type((t) => t.integer()) }),
        (q) =>
          q
            .from('t')
            .select({ n: () => sql<number>`n + 1` })
            .where({ n: { lt: 100 } }),
      )
      .from('t')
      .where({ n: { gt: 10 } });

    assertType<Awaited<typeof q>, { n: number }[]>();

    expectSql(
      q.toSQL(),
      `
        WITH RECURSIVE "t" AS (
          (
            SELECT 1 "n"
          )  
          UNION
          (
            SELECT n + 1 "n"
            FROM "t"
            WHERE "t"."n" < $1
          )
        )
        SELECT * FROM "t"
        WHERE "t"."n" > $2
      `,
      [100, 10],
    );
  });

  it('should work with queries', () => {
    const q = db.profile
      .withRecursive('rec', db.profile.select('Id', 'UserId').find(1), (q) =>
        q
          .from(db.profile)
          .select('Id', 'UserId')
          .join('rec', 'rec.Id', 'Profile.UserId'),
      )
      .from('rec');

    expectSql(
      q.toSQL(),
      `
        WITH RECURSIVE "rec" AS (
          (
            SELECT "Profile"."id" "Id", "Profile"."user_id" "UserId"
            FROM "schema"."profile" "Profile"
            WHERE "Profile"."id" = $1
            LIMIT 1
          )  
          UNION ALL
          (
            SELECT "Profile"."Id", "Profile"."UserId"
            FROM (SELECT ${ProfileSelectAll} FROM "schema"."profile" "Profile") "Profile"
            JOIN "rec" ON "rec"."Id" = "Profile"."UserId"
          )
        )
        SELECT * FROM "rec"
      `,
      [1],
    );
  });

  it('should work inside of another CTE', async () => {
    await db.user.insertMany([
      { ...UserData, Name: 'first' },
      { ...UserData, Name: 'second' },
    ]);

    const names = db.user
      .withRecursive(
        'rec',
        db.user.select('Name').where({ Name: 'first' }),
        (q) => q.from('rec').select('Name').where({ Name: 'none' }),
      )
      .from('rec')
      .select('Name');

    const q = db.user
      .with('other', db.user.select('Id'))
      .with('names', names)
      .from('names');

    expect(await q).toEqual([{ Name: 'first' }]);
  });
});

describe('withSql', () => {
  useTestDatabase();

  it('should use raw sql', async () => {
    const q = db.user
      .withSql(
        'w',
        (t) => ({
          one: t.text().parse(parseInt),
          two: t.text(),
        }),
        () => sql`(VALUES ('1', 'two'))`,
      )
      .from('w');

    expectSql(
      q.toSQL(),
      `
        WITH "w"("one", "two") AS ((VALUES ('1', 'two'))) SELECT * FROM "w"
      `,
    );

    const res = await q;

    assertType<typeof res, { one: number; two: string }[]>();

    expect(res).toEqual([{ one: 1, two: 'two' }]);
  });

  describe('named column', () => {
    const withNamed = () =>
      db.user.withSql(
        'w',
        (t) => ({
          authorId: t.name('author_id').text().parse(parseInt),
          points: t.integer(),
        }),
        () => sql`SELECT '1', 10`,
      );

    it('should reference a named column by its key', async () => {
      const q = withNamed()
        .from('w')
        .select('authorId', 'points')
        .where({ authorId: '1' });

      expectSql(
        q.toSQL(),
        `
          WITH "w"("authorId", "points") AS (SELECT '1', 10)
          SELECT "w"."authorId", "w"."points"
          FROM "w"
          WHERE "w"."authorId" = $1
        `,
        ['1'],
      );

      expect(await q).toEqual([{ authorId: 1, points: 10 }]);
    });

    it('should return and parse a named column by its key when selecting all', async () => {
      const res = await withNamed().from('w');

      expect(res).toEqual([{ authorId: 1, points: 10 }]);
    });

    it('should expose a named column by its key to another CTE', async () => {
      const res = await withNamed()
        .with('v', (q) => q.from('w'))
        .from('v')
        .select('authorId');

      expect(res).toEqual([{ authorId: 1 }]);
    });

    it('should not change the shape returned from the shape callback', () => {
      db.user.withSql(
        'w',
        () => db.user.shape,
        () => sql`SELECT * FROM "schema"."user"`,
      );

      expectSql(
        db.user.select('UserKey').toSQL(),
        `SELECT "User"."user_key" "UserKey" FROM "schema"."user" "User"`,
      );
    });
  });

  it('should support all with options', () => {
    for (const { options: opts, sql: s } of makeOptions('*', ['id', 'name'])) {
      const q = db.user
        .withSql(
          'w',
          opts,
          (t) => ({
            id: t.integer(),
            name: t.text(),
          }),
          () => sql`SELECT * FROM "schema"."user" "User"`,
        )
        .from('w');

      expectSql(q.toSQL(), s);
    }
  });

  it('should work in join', () => {
    const q = db.user
      .withSql(
        'test',
        (t) => ({ id: t.integer() }),
        () => sql`select 1 as id`,
      )
      .join('test')
      .select('test.id');

    expectSql(
      q.toSQL(),
      `
        WITH "test"("id") AS (select 1 as id)
        SELECT "test"."id"
        FROM "schema"."user" "User"
        JOIN "test" ON true
      `,
    );
  });
});
