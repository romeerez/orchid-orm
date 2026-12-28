import {
  expectQueryNotMutated,
  messageData,
} from '../../../test-utils/pqb.test-utils';
import { testWhere, testWhereExists } from '../where/test-where';
import { testJoin } from './test-join';
import {
  assertType,
  ChatData,
  db,
  expectSql,
  ProfileData,
  ProfileSelectAll,
  ProfileSelectAllWithTable,
  testDb,
  UserData,
  UserSelectAll,
  UserSelectAllWithTable,
  useTestDatabase,
} from 'test-utils';
import { isQueryNone } from '../../extra-features/none/none';
import { getSqlText, quoteTableWithSchemaAndAlias } from '../../sql/sql';

const Message = db.message.includeDeleted();

const quotedUser = quoteTableWithSchemaAndAlias(db.user);
const quotedMessage = quoteTableWithSchemaAndAlias(Message);
const quotedProfile = quoteTableWithSchemaAndAlias(db.profile);

const insertMessage = async () => {
  const userId = await db.user
    .get('Id')
    .insert({ ...UserData, UserKey: 'user-key' });
  const chatId = await db.chat.get('IdOfChat').insert(ChatData);
  await Message.insert({ ...messageData, AuthorId: userId, ChatId: chatId });
};

it('should not accept wrong column as join arg', () => {
  // @ts-expect-error wrong message column
  db.user.join(db.message, 'Message.wrong', 'User.Id');

  // @ts-expect-error wrong user column
  db.user.join(db.message, 'Message.id', 'User.wrong');
});

describe('using db', () => {
  useTestDatabase();

  it('should join by all columns of the object', async () => {
    const [id1, id2] = await db.user
      .pluck('Id')
      .insertMany([UserData, UserData]);
    await db.profile.insertMany([
      { UserId: id1, ProfileKey: UserData.UserKey },
      { UserId: id2, ProfileKey: 'other' },
    ]);

    // a cast, because the type requires all columns of the joined table (#1021)
    const on = {
      'Profile.UserId': 'User.Id',
      'Profile.ProfileKey': 'User.UserKey',
    } as unknown as true;

    const res = await db.user.join(db.profile, on).pluck('User.Id');

    expect(res).toEqual([id1]);
  });

  it('should ignore duplicated joins', async () => {
    await insertMessage();

    const q = db.user
      .join(Message, 'Message.AuthorId', 'User.Id')
      .join(Message, 'Message.AuthorId', 'User.Id')
      .select('Message.updatedAt');

    expectSql(
      q.toSQL(),
      `
        SELECT "Message"."updated_at" "updatedAt"
        FROM ${quotedUser}
        JOIN ${quotedMessage} ON "Message"."author_id" = "User"."id"
      `,
    );

    const res = await q;

    expect(res).toEqual([{ updatedAt: expect.any(Date) }]);
  });

  it('should ignore duplicated joins when only one has an empty filter', () => {
    expectSql(
      db.user
        .join(Message, (q) =>
          q.on('AuthorId', 'User.Id').orOn('Text', 'User.Name'),
        )
        .join(Message.where({ Text: undefined }), (q) =>
          q.on('AuthorId', 'User.Id').orOn('Text', 'User.Name'),
        )
        .select('Name')
        .toSQL(),
      `
        SELECT "User"."name" "Name"
        FROM ${quotedUser}
        JOIN ${quotedMessage}
          ON "Message"."author_id" = "User"."id" OR "Message"."text" = "User"."name"
      `,
    );
  });

  it('should properly reference de-duplicated join value in get', async () => {
    await insertMessage();

    const q = db.user
      .select({
        firstJoinName: (q) => q.messages.count(),
        messagesCount: (q) => q.messages.count(),
      })
      .get('messagesCount');

    expectSql(
      q.toSQL(),
      `
        SELECT "firstJoinName"."messagesCount" FROM ${quotedUser}
        LEFT JOIN LATERAL (
          SELECT count(*) "firstJoinName", count(*) "messagesCount"
          FROM "schema"."message" "messages"
          WHERE ("messages"."author_id" = "User"."id" AND "messages"."message_key" = "User"."user_key")
            AND ("messages"."deleted_at" IS NULL)
        ) "firstJoinName" ON true
        LIMIT 1
      `,
    );

    const res = await q;
    expect(res).toBe(0);
  });

  it('should parse a de-duplicated join value selected later', async () => {
    await insertMessage();

    const q = db.user
      .select({
        firstJoinName: (q) => q.messages.count(),
        messagesCount: (q) => q.messages.count(),
      })
      .select('messagesCount');

    expect(await q).toEqual([{ firstJoinName: 0, messagesCount: 0 }]);
  });

  it('should join a table-less query built with `fromSql`', async () => {
    const userId = await db.user.get('Id').insert(UserData);

    const q = db.user
      .join(
        testDb.fromSql`(SELECT ${userId}::int AS user_id, 10 AS points)`
          .select({
            userId: testDb.sql<number>`user_id`,
            points: testDb.sql<number>`points`,
          })
          .as('score'),
        'score.userId',
        'Id',
      )
      .select('Name', 'score.points');

    expectSql(
      q.toSQL(),
      `
        SELECT "User"."name" "Name", "score"."points"
        FROM ${quotedUser}
        JOIN (
          SELECT user_id "userId", points "points"
          FROM (SELECT $1::int AS user_id, 10 AS points) "score"
        ) "score" ON "score"."userId" = "User"."id"
      `,
      [userId],
    );

    expect(await q).toEqual([{ Name: UserData.Name, points: 10 }]);
  });

  it('should group `orWhere` conditions of the joined query (#956)', async () => {
    await db.user.insert({ ...UserData, Name: 'Ann' });
    const UserId = await db.user.get('Id').insert({ ...UserData, Name: 'Bob' });
    await db.profile.insert({ ...ProfileData, UserId, Bio: 'writer' });

    const profiles = db.profile
      .where({ Bio: 'actor' })
      .orWhere({ Bio: 'writer' });

    const q = db.user.join(profiles, 'UserId', 'User.Id').select('Name');

    expectSql(
      [
        q.toSQL(),
        db.user
          .join(profiles, (q) => q.on('UserId', 'User.Id'))
          .select('Name')
          .toSQL(),
      ],
      `
        SELECT "User"."name" "Name"
        FROM ${quotedUser}
        JOIN ${quotedProfile}
          ON "Profile"."user_id" = "User"."id"
         AND ("Profile"."bio" = $1 OR "Profile"."bio" = $2)
      `,
      ['actor', 'writer'],
    );

    expect(await q).toEqual([{ Name: 'Bob' }]);

    expect(
      await db.user
        .leftJoin(profiles, 'UserId', 'User.Id')
        .select('Name', 'Profile.Bio')
        .order('Name'),
    ).toEqual([
      { Name: 'Ann', Bio: null },
      { Name: 'Bob', Bio: 'writer' },
    ]);
  });

  it('should group `orOn` conditions of the callback with soft delete (#956)', async () => {
    await insertMessage();
    await db.message.all().delete();

    const q = db.user
      .join(db.message, (q) =>
        q.on('AuthorId', 'User.Id').orOn('Text', 'User.Name'),
      )
      .select('Name');

    expectSql(
      q.toSQL(),
      `
        SELECT "User"."name" "Name"
        FROM ${quotedUser}
        JOIN ${quotedMessage}
          ON ("Message"."author_id" = "User"."id" OR "Message"."text" = "User"."name")
         AND ("Message"."deleted_at" IS NULL)
      `,
    );

    expect(await q).toEqual([]);
  });
});

describe('join', () => {
  testJoin({
    method: 'join',
    joinTo: db.user,
    pkey: 'User.Id',
    joinTarget: Message,
    fkey: 'AuthorId',
    text: 'Text',
    selectFrom: `SELECT ${UserSelectAllWithTable} FROM ${quotedUser}`,
  });

  it('should join a union sub query by its selected column names', () => {
    const at = db.user.select({ at: 'updatedAt' });

    const q = db.user
      .join(at.unionAll(at).as('t'), 't.at', 'User.updatedAt')
      .select('t.at');

    expectSql(
      q.toSQL(),
      `
        SELECT "t"."at"
        FROM ${quotedUser}
        JOIN (
          (SELECT "User"."updated_at" "at" FROM ${quotedUser})
          UNION ALL
          (SELECT "User"."updated_at" "at" FROM ${quotedUser})
        ) "t" ON "t"."at" = "User"."updated_at"
      `,
    );
  });
});

describe.each`
  method         | sql
  ${'join'}      | ${'JOIN'}
  ${'leftJoin'}  | ${'LEFT JOIN'}
  ${'rightJoin'} | ${'RIGHT JOIN'}
  ${'fullJoin'}  | ${'FULL JOIN'}
`('$method', ({ method, sql }) => {
  it('should call _join with proper join type', () => {
    const q = db.user.clone();
    q.clone = (() => q) as unknown as typeof q.clone;

    const args = ['AuthorId', 'Id'] as const;

    q[method as 'join'](Message, ...args);

    expect(q.q.join).toMatchObject([{ type: sql }]);
  });
});

describe('join callback with query builder', () => {
  it('should have .on and .onOr properly working', () => {
    const q = db.user.all();

    const expectedSql = `
      SELECT ${UserSelectAllWithTable} FROM ${quotedUser}
      JOIN ${quotedMessage}
        ON "Message"."author_id" = "User"."id"
        OR "Message"."text" = "User"."name"
    `;

    expectSql(
      q
        .join(Message, (q) =>
          q.on('Message.AuthorId', 'User.Id').orOn('Message.Text', 'User.Name'),
        )
        .toSQL(),
      expectedSql,
    );

    expectSql(
      q
        .join(Message, (q) =>
          q
            .on('Message.AuthorId', '=', 'User.Id')
            .orOn('Message.Text', '=', 'User.Name'),
        )
        .toSQL(),
      expectedSql,
    );

    expectQueryNotMutated(q);
  });

  it('should have .onJsonPathEquals method', () => {
    expectSql(
      db.user
        .join(db.user.as('otherUser'), (q) =>
          q.onJsonPathEquals('otherUser.Data', '$.name', 'User.Data', '$.name'),
        )
        .toSQL(),
      `
        SELECT ${UserSelectAllWithTable} FROM ${quotedUser}
        JOIN "schema"."user" "otherUser"
          ON jsonb_path_query_first("otherUser"."data", $1) = jsonb_path_query_first("User"."data", $2)
      `,
      ['$.name', '$.name'],
    );
  });

  describe('where methods', () => {
    describe('using main table columns', () => {
      const sql = `SELECT ${UserSelectAllWithTable} FROM ${quotedUser} JOIN ${quotedMessage} ON `;

      it('should use main table column in .where', () => {
        const q = db.user.join(Message, (q) =>
          q.where({ 'User.Name': 'name' }),
        );

        expectSql(q.toSQL(), sql + `"User"."name" = $1`, ['name']);
      });

      it('should use main table column in .whereNot', () => {
        const q = db.user.join(Message, (q) =>
          q.whereNot({ 'User.Name': 'name' }),
        );

        expectSql(q.toSQL(), sql + `NOT "User"."name" = $1`, ['name']);
      });

      it('should use main table column in .or', () => {
        const q = db.user.join(Message, (q) =>
          q.orWhere({ 'User.Name': 'name' }, { 'User.Age': 20 }),
        );

        expectSql(q.toSQL(), sql + `"User"."name" = $1 OR "User"."age" = $2`, [
          'name',
          20,
        ]);
      });

      it('should use main table column in .orWhereNot', () => {
        const q = db.user.join(Message, (q) =>
          q.orWhereNot({ 'User.Name': 'name' }, { 'User.Age': 20 }),
        );

        expectSql(
          q.toSQL(),
          sql + `NOT "User"."name" = $1 OR NOT "User"."age" = $2`,
          ['name', 20],
        );
      });

      it('should use main table column in .whereIn', () => {
        const q = db.user.join(Message, (q) =>
          q.whereIn('User.Name', ['name']),
        );

        expectSql(q.toSQL(), sql + `"User"."name" IN ($1)`, ['name']);
      });

      it('should use main table column in .orWhereIn', () => {
        const q = db.user.join(Message, (q) =>
          q.where({ 'User.Age': 20 }).orWhereIn('User.Name', ['name']),
        );

        expectSql(
          q.toSQL(),
          sql + `"User"."age" = $1 OR "User"."name" IN ($2)`,
          [20, 'name'],
        );
      });

      it('should use main table column in .whereNotIn', () => {
        const q = db.user.join(Message, (q) =>
          q.whereNotIn('User.Name', ['name']),
        );

        expectSql(q.toSQL(), sql + `NOT "User"."name" IN ($1)`, ['name']);
      });

      it('should use main table column in .orWhereNotIn', () => {
        const q = db.user.join(Message, (q) =>
          q.where({ 'User.Age': 20 }).orWhereNotIn('User.Name', ['name']),
        );

        expectSql(
          q.toSQL(),
          sql + `"User"."age" = $1 OR NOT "User"."name" IN ($2)`,
          [20, 'name'],
        );
      });
    });

    it('should refer to the joined `with` query in nested conditions', () => {
      for (const name of ['one', 'two'] as const) {
        const q = db.profile
          .with(name, db.user.select('Id'))
          .join(name, (q) => q.where((q) => q.where({ Id: 1 })))
          .select('Id');

        expectSql(
          q.toSQL(),
          `
            WITH "${name}" AS (SELECT "User"."id" "Id" FROM "schema"."user" "User")
            SELECT "Profile"."id" "Id" FROM "schema"."profile" "Profile"
            JOIN "${name}" ON ("${name}"."Id" = $1)
          `,
          [1],
        );
      }
    });

    describe('join sub query', () => {
      it('should join a sub query with named columns', () => {
        const q = db.user
          .join(
            db.profile
              .select('Bio', 'UserId')
              .where({
                Bio: 'bio',
              })
              .as('t'),
            'UserId',
            'Id',
          )
          .where({
            't.UserId': 1,
          })
          .select({
            bio: 't.Bio',
            userId: 't.UserId',
          });

        expectSql(
          q.toSQL(),
          `
            SELECT
              "t"."Bio" "bio",
              "t"."UserId" "userId"
            FROM ${quotedUser}
            JOIN
              (
                SELECT
                  "t"."bio" "Bio",
                  "t"."user_id" "UserId"
                FROM "schema"."profile" "t"
                WHERE "t"."bio" = $1
              ) "t"
              ON "t"."UserId" = "User"."id"
            WHERE "t"."UserId" = $2
          `,
          ['bio', 1],
        );
      });
    });

    testWhere(
      (cb) => db.profile.join(db.user, cb as never).toSQL(),
      `SELECT ${ProfileSelectAllWithTable} FROM ${quotedProfile} JOIN ${quotedUser} ON`,
      {
        model: db.user,
        pkey: 'User.Id',
        nullable: 'Picture',
        text: 'Name',
      },
    );

    testWhereExists({
      joinTo: db.user,
      pkey: 'User.Id',
      joinTarget: db.profile,
      fkey: 'UserId',
      text: 'Bio',
      selectFrom: `SELECT ${UserSelectAll} FROM ${quotedUser}`,
    });

    testWhere(
      (cb) => db.user.join(db.profile, cb as never).toSQL(),
      `SELECT ${UserSelectAllWithTable} FROM ${quotedUser} JOIN ${quotedProfile} ON`,
      {
        model: db.profile,
        pkey: 'Profile.UserId',
        nullable: 'Bio',
        text: 'Bio',
      },
    );

    testWhereExists({
      joinTo: db.profile,
      pkey: 'Profile.UserId',
      joinTarget: db.user,
      fkey: 'Id',
      text: 'Name',
      selectFrom: `SELECT ${ProfileSelectAll} FROM ${quotedProfile}`,
    });
  });

  // for https://github.com/romeerez/orchid-orm/issues/247
  it('should have a proper table type in the callback', () => {
    db.user.join(db.message, (q) => {
      assertType<typeof q.table, 'Message'>();
      return q;
    });
  });

  describe('join `none` sub-query', () => {
    it('should handle `none` sub-query', () => {
      const q = db.user.join(db.message.none(), (q) => q);

      expect(isQueryNone(q)).toBe(true);
    });

    it('should handle 1st callback `none`', () => {
      const q = db.user.join(
        () => db.message.none(),
        (q) => q,
      );

      expect(isQueryNone(q)).toBe(true);
    });

    it('should handle 2nd callback `none`', () => {
      const q = db.user.join(db.message, (q) => q.none());

      expect(isQueryNone(q)).toBe(true);
    });
  });

  describe('left join `none` sub-query', () => {
    it('should join with `where false`', () => {
      const q = db.user.leftJoin(db.message.none(), (q) => q);

      expect(isQueryNone(q)).toBe(false);

      expectSql(
        q.toSQL(),
        `
          SELECT ${UserSelectAllWithTable}
          FROM ${quotedUser}
          LEFT JOIN ${quotedMessage} ON ((false)) AND ("Message"."deleted_at" IS NULL)`,
      );
    });

    it('should join with `where false` for 2nd callback `none`', () => {
      const q = db.user.leftJoin(db.message, (q) => q.none());

      expect(isQueryNone(q)).toBe(false);

      expectSql(
        q.toSQL(),
        `
          SELECT ${UserSelectAllWithTable}
          FROM ${quotedUser}
          LEFT JOIN ${quotedMessage} ON (false) AND ("Message"."deleted_at" IS NULL)
        `,
      );
    });
  });
});

describe('implicit lateral joins', () => {
  useTestDatabase();

  it(`should disallow selecting joined columns that weren't selected inside join`, () => {
    db.user
      .join(db.message, (q) => q.on('AuthorId', 'User.Id').select('Text'))
      .select('Message.Text')
      .select(
        // @ts-expect-error the column is not selected inside join
        'Message.Id',
      );
  });

  it('should work when joining a table', async () => {
    await insertMessage();

    const q = db.user
      .join(db.message, (q) =>
        q
          .on('Message.AuthorId', 'User.Id')
          .where({ Text: messageData.Text })
          .limit(5),
      )
      .select('Message.updatedAt');

    expectSql(
      q.toSQL(),
      `
        SELECT "Message"."updated_at" "updatedAt"
        FROM ${quotedUser}
        JOIN LATERAL (
          SELECT "Message".*
          FROM ${quotedMessage}
          WHERE ("Message"."author_id" = "User"."id" AND "Message"."text" = $1)
            AND ("Message"."deleted_at" IS NULL)
          LIMIT $2
        ) "Message" ON true
      `,
      [messageData.Text, 5],
    );

    const res = await q;

    expect(res).toEqual([{ updatedAt: expect.any(Date) }]);
  });

  it('should work when joining a sub-query', () => {
    const q = db.user
      .join(
        () => db.message.limit(5),
        (q) =>
          q
            .on('Message.Id', 'User.Id')
            .where({ Text: 'text' })
            .limit(5)
            .offset(10),
      )
      .select('Message.AuthorId');

    expectSql(
      q.toSQL(),
      `
        SELECT "Message"."author_id" "AuthorId"
        FROM ${quotedUser}
        JOIN LATERAL (
          SELECT "Message".*
          FROM ${quotedMessage}
          WHERE ("Message"."id" = "User"."id" AND "Message"."text" = $1)
            AND ("Message"."deleted_at" IS NULL)
          LIMIT $2
          OFFSET $3
        ) "Message" ON true
      `,
      ['text', 5, 10],
    );
  });

  it('should work when joining with statement', () => {
    const q = db.user
      .with('p', db.profile)
      .join('p', (q) => q.on('UserId', 'User.Id').limit(5).offset(10));

    expectSql(
      q.toSQL(),
      `
        WITH "p" AS (SELECT ${ProfileSelectAll} FROM ${quotedProfile})
        SELECT ${UserSelectAllWithTable}
        FROM ${quotedUser}
        JOIN LATERAL (
          SELECT *
          FROM "p"
          WHERE "p"."UserId" = "User"."id"
          LIMIT $1
          OFFSET $2
        ) "p" ON true
      `,
      [5, 10],
    );
  });

  it('should not resolve column names inside join closure if nothing was selected explicitly', () => {
    const q = db.user
      .join(db.profile, (q) => q.on('Profile.UserId', 'User.Id').limit(1))
      .where({
        'Profile.Bio': 'bio',
      })
      .select('Profile.Bio');

    expectSql(
      q.toSQL(),
      `
        SELECT "Profile"."bio" "Bio"
        FROM ${quotedUser}
        JOIN LATERAL (
          SELECT "Profile".*
          FROM ${quotedProfile}
          WHERE "Profile"."user_id" = "User"."id"
          LIMIT $1
        ) "Profile" ON true
        WHERE "Profile"."bio" = $2
      `,
      [1, 'bio'],
    );
  });

  it('should use resolved column names outside of join closure when names are resolved inside', () => {
    const q = db.user
      .join(db.profile, (q) =>
        q.on('Profile.UserId', 'User.Id').select('Profile.Bio'),
      )
      .where({
        'Profile.Bio': 'bio',
      })
      .select('Profile.Bio');

    expectSql(
      q.toSQL(),
      `
        SELECT "Profile"."Bio"
        FROM ${quotedUser}
        JOIN LATERAL (
          SELECT "Profile"."bio" "Bio"
          FROM ${quotedProfile}
          WHERE "Profile"."user_id" = "User"."id"
        ) "Profile" ON true
        WHERE "Profile"."Bio" = $1
      `,
      ['bio'],
    );
  });
});

describe('joinData', () => {
  useTestDatabase();

  it('should join a on-the-fly constructed table containing user-provided data', async () => {
    const userId = await db.user.get('Id').insert(UserData);

    const now = new Date();

    const q = db.user
      .joinData(
        'data',
        (t) => ({
          foo: t.integer().name('f'),
          bar: t.timestamp().asDate().name('b').nullable(),
        }),
        [{ foo: 1, bar: now.getTime() }, { foo: 2 }],
      )
      .where({ 'data.foo': { gte: 1 } })
      .select('Id', 'data.foo', 'data.bar');

    const result = await q.order('data.foo');

    assertType<
      typeof result,
      { Id: number; foo: number; bar: Date | null }[]
    >();

    expect(result).toEqual([
      { Id: userId, foo: 1, bar: now },
      { Id: userId, foo: 2, bar: null },
    ]);

    expectSql(
      q.toSQL(),
      `
        SELECT "User"."id" "Id", "data"."f" "foo", "data"."b" "bar"
        FROM ${quotedUser}
        JOIN (VALUES ($1::int4, $2::timestamptz), ($3::int4, $4::timestamptz)) "data"("f", "b") ON true
        WHERE "data"."f" >= $5
      `,
      [1, now, 2, null, 1],
    );
  });

  it('should join enum and array values (#950)', async () => {
    await testDb.query`CREATE TYPE join_mood AS ENUM ('happy', 'sad')`;
    await db.user.insert(UserData);

    const q = db.user
      .joinData(
        'data',
        (t) => ({
          id: t.integer(),
          mood: t.enum('join_mood', ['happy', 'sad']).nullable(),
          tags: t.array(t.varchar(3)),
        }),
        [
          { id: 1, tags: ['long', 'b'] },
          { id: 2, mood: 'sad', tags: [] },
        ],
      )
      .order('data.id')
      .select('data.mood', 'data.tags');

    const result = await q;

    assertType<
      typeof result,
      { mood: 'happy' | 'sad' | null; tags: string[] }[]
    >();

    expect(result).toEqual([
      { mood: null, tags: ['long', 'b'] },
      { mood: 'sad', tags: [] },
    ]);

    expect(getSqlText(q.toSQL())).toContain(
      '(VALUES ($1::int4, $2::"join_mood", $3::varchar[]), ',
    );
  });
});

describe('adding relations of relations to the context', () => {
  it('should work for a 2st arg callback', () => {
    const q = db.user
      .join('messages', (q) => q.as('m'))
      .join('m.chat')
      .select('chat.IdOfChat');

    assertType<Awaited<typeof q>, { IdOfChat: number }[]>();

    expectSql(
      q.toSQL(),
      `
        SELECT "chat"."id_of_chat" "IdOfChat"
        FROM ${quotedUser}
        JOIN "schema"."message" "m"
          ON (
            "m"."author_id" = "User"."id"
            AND "m"."message_key" = "User"."user_key"
          ) AND ("m"."deleted_at" IS NULL)
        JOIN "schema"."chat"
          ON "chat"."id_of_chat" = "m"."chat_id"
         AND "chat"."chat_key" = "m"."message_key"
      `,
    );
  });

  it('should work for a 1st arg query object', () => {
    const q = db.user
      .join(db.message, 'Message.AuthorId', 'User.Id')
      .join('Message.chat')
      .select('chat.IdOfChat');

    assertType<Awaited<typeof q>, { IdOfChat: number }[]>();

    expectSql(
      q.toSQL(),
      `
        SELECT "chat"."id_of_chat" "IdOfChat"
        FROM ${quotedUser}
        JOIN ${quotedMessage}
          ON "Message"."author_id" = "User"."id"
         AND ("Message"."deleted_at" IS NULL)
        JOIN "schema"."chat"
          ON "chat"."id_of_chat" = "Message"."chat_id"
         AND "chat"."chat_key" = "Message"."message_key"
      `,
    );
  });

  it('should work for a 1st arg relation name', () => {
    const q = db.user
      .join('messages')
      .join('messages.chat')
      .select('chat.IdOfChat');

    assertType<Awaited<typeof q>, { IdOfChat: number }[]>();

    expectSql(
      q.toSQL(),
      `
        SELECT "chat"."id_of_chat" "IdOfChat"
        FROM ${quotedUser}
        JOIN "schema"."message" "messages"
          ON (
            "messages"."author_id" = "User"."id"
            AND "messages"."message_key" = "User"."user_key"
          ) AND ("messages"."deleted_at" IS NULL)
        JOIN "schema"."chat"
          ON "chat"."id_of_chat" = "messages"."chat_id"
         AND "chat"."chat_key" = "messages"."message_key"
      `,
    );
  });

  it('should work for a 1st arg function returning a query', () => {
    const q = db.user
      .join((q) => q.messages)
      .join('messages.chat')
      .select('chat.IdOfChat');

    assertType<Awaited<typeof q>, { IdOfChat: number }[]>();

    expectSql(
      q.toSQL(),
      `
        SELECT "chat"."id_of_chat" "IdOfChat"
        FROM ${quotedUser}
        JOIN "schema"."message" "messages"
          ON (
            "messages"."author_id" = "User"."id"
            AND "messages"."message_key" = "User"."user_key"
          ) AND ("messages"."deleted_at" IS NULL)
        JOIN "schema"."chat"
          ON "chat"."id_of_chat" = "messages"."chat_id"
         AND "chat"."chat_key" = "messages"."message_key"
      `,
    );
  });

  it('should work for a 1st arg function returning a query', () => {
    const q = db.user
      .join((q) => q.messages)
      .join('messages.chat')
      .select('chat.IdOfChat');

    assertType<Awaited<typeof q>, { IdOfChat: number }[]>();

    expectSql(
      q.toSQL(),
      `
        SELECT "chat"."id_of_chat" "IdOfChat"
        FROM ${quotedUser}
        JOIN "schema"."message" "messages"
          ON (
            "messages"."author_id" = "User"."id"
            AND "messages"."message_key" = "User"."user_key"
          ) AND ("messages"."deleted_at" IS NULL)
        JOIN "schema"."chat"
          ON "chat"."id_of_chat" = "messages"."chat_id"
         AND "chat"."chat_key" = "messages"."message_key"
      `,
    );
  });

  it('should work in rightJoin when the main table data becomes optional', () => {
    const q = db.user
      .rightJoin('messages')
      .rightJoin('messages.chat')
      .select('Id', 'chat.IdOfChat');

    assertType<Awaited<typeof q>, { Id: number | null; IdOfChat: number }[]>();

    expectSql(
      q.toSQL(),
      `
        SELECT "User"."id" "Id", "chat"."id_of_chat" "IdOfChat"
        FROM ${quotedUser}
        RIGHT JOIN "schema"."message" "messages"
          ON (
            "messages"."author_id" = "User"."id"
            AND "messages"."message_key" = "User"."user_key"
          ) AND ("messages"."deleted_at" IS NULL)
        RIGHT JOIN "schema"."chat"
          ON "chat"."id_of_chat" = "messages"."chat_id"
         AND "chat"."chat_key" = "messages"."message_key"
      `,
    );
  });

  it('should work in leftJoin when the joined table data becomes optional', () => {
    const q = db.user
      .leftJoin('messages')
      .leftJoin('messages.chat')
      .select('Id', 'chat.IdOfChat');

    assertType<Awaited<typeof q>, { Id: number; IdOfChat: number | null }[]>();

    expectSql(
      q.toSQL(),
      `
        SELECT "User"."id" "Id", "chat"."id_of_chat" "IdOfChat"
        FROM ${quotedUser}
        LEFT JOIN "schema"."message" "messages"
          ON (
            "messages"."author_id" = "User"."id"
            AND "messages"."message_key" = "User"."user_key"
          ) AND ("messages"."deleted_at" IS NULL)
        LEFT JOIN "schema"."chat"
          ON "chat"."id_of_chat" = "messages"."chat_id"
         AND "chat"."chat_key" = "messages"."message_key"
      `,
    );
  });
});
