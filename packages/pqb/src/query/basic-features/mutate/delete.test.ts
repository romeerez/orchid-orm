import { expectQueryNotMutated } from '../../../test-utils/pqb.test-utils';
import {
  assertType,
  db,
  expectSql,
  ProfileData,
  sql,
  useTestDatabase,
  UserData,
  UserDefaultSelect,
  UserSelectAll,
  UserSelectAllWithTable,
} from 'test-utils';

describe('delete', () => {
  useTestDatabase();

  it('should prevent deleting all with TS error', () => {
    // @ts-expect-error update should have where condition or forceAll flag
    expect(() => db.user.delete()).toThrow(
      'Dangerous delete without conditions',
    );
  });

  it('should allow deleting all records after using `all` method', () => {
    db.user.all().delete();
  });

  it('should throw when deleting with an empty effective where filter', () => {
    expect(() => db.user.where({}).delete().toSQL()).toThrow(
      'Dangerous delete without conditions',
    );

    expect(() => db.user.where({ Id: undefined }).delete().toSQL()).toThrow(
      'Dangerous delete without conditions',
    );

    expect(() => db.user.whereNotIn('Id', []).delete().toSQL()).toThrow(
      'Dangerous delete without conditions',
    );

    expect(() =>
      db.user.where({ Id: 1 }).orWhereNotIn('Id', []).delete().toSQL(),
    ).toThrow('Dangerous delete without conditions');

    expect(() =>
      db.user.whereNotIn('Id', []).orWhere({ Id: 1 }).delete().toSQL(),
    ).toThrow('Dangerous delete without conditions');

    expect(() =>
      db.user
        .whereNotIn('Id', [])
        .where({ Name: undefined })
        .orWhere({ Id: 1 })
        .delete()
        .toSQL(),
    ).toThrow('Dangerous delete without conditions');

    expect(() =>
      db.user
        .where({ Id: { notIn: [] } })
        .delete()
        .toSQL(),
    ).toThrow('Dangerous delete without conditions');

    expect(() =>
      db.user
        .where({ Id: 1 })
        .orWhere({ Name: undefined, Id: { notIn: [] } })
        .delete()
        .toSQL(),
    ).toThrow('Dangerous delete without conditions');

    class EmptyNotIn {
      notIn: number[] = [];
    }

    expect(() =>
      db.user.where({ Id: new EmptyNotIn() }).delete().toSQL(),
    ).toThrow('Dangerous delete without conditions');
  });

  it('should allow deleting after explicit all with an empty effective where filter', () => {
    expectSql(
      db.user.all().where({ Id: undefined }).delete().toSQL(),
      `
        DELETE FROM "schema"."user" "User"
      `,
    );
  });

  it('should allow deleting after explicit all with an empty `notIn` list', () => {
    expectSql(
      db.user
        .all()
        .where({ Id: { notIn: [] } })
        .delete()
        .toSQL(),
      `
        DELETE FROM "schema"."user" "User"
        WHERE true
      `,
    );
  });

  it('should delete by other conditions next to an empty `notIn` list', () => {
    expectSql(
      db.user
        .where({ Name: 'name', Id: { notIn: [] } })
        .delete()
        .toSQL(),
      `
        DELETE FROM "schema"."user" "User"
        WHERE "User"."name" = $1 AND true
      `,
      ['name'],
    );
  });

  it('should delete records, returning value', async () => {
    const id = await db.user.get('Id').create(UserData);
    const q = db.user.all();

    const query = q.find(id).get('Id').delete();
    expectSql(
      query.toSQL(),
      `
        DELETE FROM "schema"."user" "User" WHERE "User"."id" = $1
        RETURNING "User"."id"
      `,
      [id],
    );

    const result = await query;
    expect(result).toBe(id);

    assertType<typeof result, number>();

    expectQueryNotMutated(q);
  });

  it('should delete records, returning deleted rows count', async () => {
    const rowsCount = 3;

    for (let i = 0; i < rowsCount; i++) {
      await db.user.create(UserData);
    }

    const q = db.user.all();

    const query = q.where({ Id: { gte: 1 } }).delete();
    expectSql(
      query.toSQL(),
      'DELETE FROM "schema"."user" "User" WHERE "User"."id" >= $1',
      [1],
    );

    const result = await query;
    expect(result).toBe(rowsCount);

    assertType<typeof result, number>();

    expectQueryNotMutated(q);
  });

  it('should delete records, returning all columns', () => {
    const q = db.user.all();

    const query = q.selectAll().where({ Id: 1 }).delete();
    expectSql(
      query.toSQL(),
      `DELETE FROM "schema"."user" "User" WHERE "User"."id" = $1 RETURNING ${UserSelectAll}`,
      [1],
    );

    assertType<Awaited<typeof query>, UserDefaultSelect[]>();

    expectQueryNotMutated(q);
  });

  it('should support appending selectAll', async () => {
    const user = await db.user.create(UserData);

    const result = await db.user.where({ Id: user.Id }).delete().selectAll();

    assertType<typeof result, UserDefaultSelect[]>();

    expect(result).toEqual([user]);
  });

  it('should selectAll when deleting a single record', async () => {
    const user = await db.user.create(UserData);

    const result = await db.user.find(user.Id).selectAll().delete();

    assertType<typeof result, UserDefaultSelect>();

    expect(result).toEqual(user);
  });

  it('should support appending selectAll when deleting a single record', async () => {
    const user = await db.user.create(UserData);

    const result = await db.user.find(user.Id).delete().selectAll();

    assertType<typeof result, UserDefaultSelect>();

    expect(result).toEqual(user);
  });

  it('should delete records, returning specified columns', () => {
    const q = db.user.all();

    const query = q.select('Id', 'Name').where({ Id: 1 }).delete();
    expectSql(
      query.toSQL(),
      `DELETE FROM "schema"."user" "User" WHERE "User"."id" = $1 RETURNING "User"."id" "Id", "User"."name" "Name"`,
      [1],
    );

    assertType<Awaited<typeof query>, { Id: number; Name: string }[]>();

    expectQueryNotMutated(q);
  });

  it('should support appending select', async () => {
    const user = await db.user.select('Id', 'Name').create(UserData);

    const result = await db.user
      .where({ Id: user.Id })
      .delete()
      .select('Id', 'Name');

    assertType<typeof result, { Id: number; Name: string }[]>();

    expect(result).toEqual([user]);
  });

  it('should select column when deleting a single record', async () => {
    const user = await db.user.select('Id', 'Name').create(UserData);

    const result = await db.user.find(user.Id).select('Id', 'Name').delete();

    assertType<typeof result, { Id: number; Name: string }>();

    expect(result).toEqual(user);
  });

  it('should support appending select when deleting a single record', async () => {
    const user = await db.user.select('Id', 'Name').create(UserData);

    const result = await db.user.find(user.Id).delete().select('Id', 'Name');

    assertType<typeof result, { Id: number; Name: string }>();

    expect(result).toEqual(user);
  });

  it('should support where and join statements', () => {
    const q = db.user.all();

    const query = q
      .selectAll()
      .where({ Id: 1 })
      .join(db.profile, 'UserId', '=', 'Id')
      .delete();

    expectSql(
      query.toSQL(),
      `
        DELETE FROM "schema"."user" "User"
        USING "schema"."profile" "Profile"
        WHERE "User"."id" = $1 AND ("Profile"."user_id" = "User"."id")
        RETURNING ${UserSelectAllWithTable}
      `,
      [1],
    );

    assertType<Awaited<typeof query>, UserDefaultSelect[]>();

    expectQueryNotMutated(q);
  });

  describe('join with `OR` conditions (#956)', () => {
    beforeEach(async () => {
      for (const [Name, Bio] of [
        ['Ann', 'actor'],
        ['Bob', 'writer'],
      ]) {
        const UserId = await db.user.get('Id').insert({ ...UserData, Name });
        await db.profile.insert({ ...ProfileData, UserId, Bio });
      }
    });

    it('should group conditions of the main query and of the joined query', async () => {
      const q = db.profile
        .where({ Bio: 'actor' })
        .orWhere({ Bio: 'writer' })
        .join(
          db.user.where({ Name: 'Carl' }).orWhere({ Name: 'Bob' }),
          'Id',
          'Profile.UserId',
        )
        .select('Bio')
        .delete();

      expectSql(
        q.toSQL(),
        `
          DELETE FROM "schema"."profile" "Profile"
          USING "schema"."user" "User"
          WHERE ("Profile"."bio" = $3 OR "Profile"."bio" = $4)
            AND (
              "User"."id" = "Profile"."user_id"
              AND ("User"."name" = $1 OR "User"."name" = $2)
            )
          RETURNING "Profile"."bio" "Bio"
        `,
        ['Carl', 'Bob', 'actor', 'writer'],
      );

      expect(await q).toEqual([{ Bio: 'writer' }]);
      expect(await db.profile.pluck('Bio')).toEqual(['actor']);
    });

    it('should group conditions of the callback', async () => {
      const q = db.profile
        .where({ Bio: 'actor' })
        .join(db.user, (q) =>
          q.on('Id', 'Profile.UserId').orOn('UserKey', 'Profile.ProfileKey'),
        )
        .select('Bio')
        .delete();

      expectSql(
        q.toSQL(),
        `
          DELETE FROM "schema"."profile" "Profile"
          USING "schema"."user" "User"
          WHERE "Profile"."bio" = $1
            AND ("User"."id" = "Profile"."user_id" OR "User"."user_key" = "Profile"."profile_key")
          RETURNING "Profile"."bio" "Bio"
        `,
        ['actor'],
      );

      expect(await q).toEqual([{ Bio: 'actor' }]);
      expect(await db.profile.pluck('Bio')).toEqual(['writer']);
    });

    it('should group conditions of several joins', async () => {
      const q = db.profile
        .all()
        .join(db.user, (q) =>
          q.on('Id', 'Profile.UserId').orOn('UserKey', 'Profile.ProfileKey'),
        )
        .join(
          db.user.as('other').where({ Name: 'Bob' }),
          'other.Id',
          'Profile.UserId',
        )
        .select('Bio')
        .delete();

      expectSql(
        q.toSQL(),
        `
          DELETE FROM "schema"."profile" "Profile"
          USING "schema"."user" "User", "schema"."user" "other"
          WHERE ("User"."id" = "Profile"."user_id" OR "User"."user_key" = "Profile"."profile_key")
            AND ("other"."id" = "Profile"."user_id" AND "other"."name" = $1)
          RETURNING "Profile"."bio" "Bio"
        `,
        ['Bob'],
      );

      expect(await q).toEqual([{ Bio: 'writer' }]);
      expect(await db.profile.pluck('Bio')).toEqual(['actor']);
    });

    it('should group raw SQL of a join', async () => {
      const q = db.profile
        .where({ Bio: 'actor' })
        .join(
          db.user,
          sql`"User"."id" = "Profile"."user_id" OR "User"."name" = 'Bob'`,
        )
        .delete();

      expectSql(
        q.toSQL(),
        `
          DELETE FROM "schema"."profile" "Profile"
          USING "schema"."user" "User"
          WHERE "Profile"."bio" = $1
            AND ("User"."id" = "Profile"."user_id" OR "User"."name" = 'Bob')
        `,
        ['actor'],
      );

      expect(await q).toBe(1);
      expect(await db.profile.pluck('Bio')).toEqual(['writer']);
    });

    it('should group raw SQL of several joins', async () => {
      const q = db.profile
        .join(
          db.user,
          sql`"User"."id" = "Profile"."user_id" AND "User"."name" = 'Ann' OR "User"."name" = 'Carl'`,
        )
        .join(
          db.user.as('other'),
          sql`"other"."id" = "Profile"."user_id" OR "other"."name" = 'Bob'`,
        )
        .all()
        .delete();

      expect(await q).toBe(1);
      expect(await db.profile.pluck('Bio')).toEqual(['writer']);
    });

    it('should not add parentheses to the only condition', () => {
      expectSql(
        db.profile
          .all()
          .join(db.user, (q) =>
            q.on('Id', 'Profile.UserId').orOn('UserKey', 'Profile.ProfileKey'),
          )
          .delete()
          .toSQL(),
        `
          DELETE FROM "schema"."profile" "Profile"
          USING "schema"."user" "User"
          WHERE "User"."id" = "Profile"."user_id" OR "User"."user_key" = "Profile"."profile_key"
        `,
      );
    });

    it('should group conditions of the callback for a CTE', async () => {
      const q = db.profile
        .with('w', db.user.select('Id', 'UserKey'))
        .where({ Bio: 'actor' })
        .join('w', (q) =>
          q
            .on('w.Id', 'Profile.UserId')
            .orOn('w.UserKey', 'Profile.ProfileKey'),
        )
        .select('Bio')
        .delete();

      expectSql(
        q.toSQL(),
        `
          WITH "w" AS (
            SELECT "User"."id" "Id", "User"."user_key" "UserKey"
            FROM "schema"."user" "User"
          )
          DELETE FROM "schema"."profile" "Profile"
          USING "w"
          WHERE "Profile"."bio" = $1
            AND ("w"."Id" = "Profile"."user_id" OR "w"."UserKey" = "Profile"."profile_key")
          RETURNING "Profile"."bio" "Bio"
        `,
        ['actor'],
      );

      expect(await q).toEqual([{ Bio: 'actor' }]);
      expect(await db.profile.pluck('Bio')).toEqual(['writer']);
    });
  });

  it('should be supported in `WITH` expressions', () => {
    const q = db.user
      .with('a', db.user.find(1).select('Name').delete())
      .with('b', (q) =>
        db.user
          .select('Id')
          .whereIn('Name', q.from('a').pluck('Name'))
          .delete(),
      )
      .from('b');

    assertType<Awaited<typeof q>, { Id: number }[]>();

    expectSql(
      q.toSQL(),
      `
        WITH "a" AS (
          DELETE FROM "schema"."user" "User" WHERE "User"."id" = $1 RETURNING "User"."name" "Name"
        ), "b" AS (
          DELETE FROM "schema"."user" "User"
          WHERE "User"."name" IN (SELECT "a"."Name" FROM "a")
          RETURNING "User"."id" "Id"
        )
        (SELECT *, NULL FROM "b")
        UNION ALL
        SELECT NULL, json_build_object('a', (SELECT json_agg(row_to_json("a".*)) FROM "a"))
      `,
      [1],
    );
  });

  // DELETE FROM ... USING LATERAL does not support referencing the table under deletion.
  it('should throw when deleting after joining a complex query (limit in this case)', () => {
    expect(() =>
      db.user
        .where({ Id: 1 })
        .join(db.profile, (q) => q.on('UserId', 'User.Id').limit(5))
        .delete(),
    ).toThrow('Cannot join a complex query in delete');
  });

  it('should throw when joining a complex query after delete statement (limit in this case)', () => {
    expect(() =>
      db.user
        .where({ Id: 1 })
        .delete()
        .join(db.profile, (q) => q.on('UserId', 'User.Id').limit(5)),
    ).toThrow('Cannot join a complex query in delete');
  });

  it('should throw NotFoundError when no records to delete for a `one` query kind', async () => {
    const q = db.user.find(1).delete();

    await expect(q).rejects.toThrow('Record is not found');
  });
});
