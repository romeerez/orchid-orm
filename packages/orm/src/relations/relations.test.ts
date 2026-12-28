import {
  assertType,
  expectSql,
  defineTable,
  db,
  Profile,
  PostData,
  MessageData,
  ChatData,
  ProfileData,
  UserData,
  ProfileSelectAll,
  sql,
} from 'test-utils';
import {
  categorySelectAll,
  messageJSONBuildObject,
  messageSelectAll,
  useTestORM,
} from '../test-utils/orm.test-utils';
import { orchidORMWithAdapter } from '../orm-instance/orm-instance';
import { createTableFactory } from '../orm-table/table';

const ormParams = {
  db: db.$qb,
};

describe('relations', () => {
  useTestORM();

  it('should select multiple relations', () => {
    const query = db.user.select({
      profile: (q) => q.profile.where({ Bio: 'bio' }),
      messages: (q) => q.messages.where({ Text: 'text' }),
    });

    query.then((res) => res);

    expectSql(
      query.toSQL(),
      `
        SELECT
          row_to_json("profile".*) "profile",
          COALESCE("messages"."messages", '[]') "messages"
        FROM "schema"."user" "User"
        LEFT JOIN LATERAL (
          SELECT ${ProfileSelectAll} FROM "schema"."profile"
          WHERE "profile"."bio" = $1
            AND "profile"."user_id" = "User"."id"
            AND "profile"."profile_key" = "User"."user_key"
        ) "profile" ON true
        LEFT JOIN LATERAL (
          SELECT json_agg(${messageJSONBuildObject('t')}) "messages"
          FROM (
            SELECT ${messageSelectAll} FROM "schema"."message" "messages"
            WHERE ("messages"."text" = $2 AND "messages"."author_id" = "User"."id" AND "messages"."message_key" = "User"."user_key")
              AND ("messages"."deleted_at" IS NULL)
          ) "t"
        ) "messages" ON true
      `,
      ['bio', 'text'],
    );
  });

  it('should correctly type nested selects', () => {
    const q = db.user.select({
      profile: (q) => q.profile.select({ bio: 'profile.Bio' }),
    });

    assertType<Awaited<typeof q>, { profile: { bio: string | null } }[]>();
  });

  it('should handle sub query pluck', async () => {
    const ChatId = await db.chat.get('IdOfChat').create(ChatData);
    const AuthorId = await db.user.get('Id').create(UserData);

    const data = {
      ChatId,
      AuthorId,
      ...MessageData,
    };

    const ids = await db.message.pluck('Id').createMany([data, data]);

    const q = db.user
      .select({
        ids: (q) => q.messages.pluck('Id'),
        dates: (q) => q.messages.pluck('createdAt'),
      })
      .take();

    expectSql(
      q.toSQL(),
      `
        SELECT
          COALESCE("ids"."ids", '[]') "ids",
          COALESCE("dates"."dates", '[]') "dates"
        FROM "schema"."user" "User"
        LEFT JOIN LATERAL (
          SELECT json_agg("t"."Id") "ids"
          FROM (
            SELECT "messages"."id" "Id"
            FROM "schema"."message" "messages"
            WHERE ("messages"."author_id" = "User"."id" AND "messages"."message_key" = "User"."user_key")
              AND ("messages"."deleted_at" IS NULL)
          ) "t"
        ) "ids" ON true
        LEFT JOIN LATERAL (
          SELECT json_agg("t"."createdAt") "dates"
          FROM (
            SELECT "messages"."created_at" "createdAt"
            FROM "schema"."message" "messages"
            WHERE ("messages"."author_id" = "User"."id" AND "messages"."message_key" = "User"."user_key")
              AND ("messages"."deleted_at" IS NULL)
          ) "t"
        ) "dates" ON true
        LIMIT 1
      `,
    );

    const res = await q;

    expect(res).toEqual({
      ids,
      dates: [expect.any(Date), expect.any(Date)],
    });
  });

  it('should handle sub query pluck with empty results', async () => {
    await db.user.insert(UserData);

    const query = db.user
      .select({
        ids: (q) => q.messages.pluck('Id'),
      })
      .take();

    const result = await query;
    expect(result).toEqual({ ids: [] });
  });

  it('should load nested relations, parse columns correctly', async () => {
    await db.message.create({
      Text: 'text',
      chat: {
        create: ChatData,
      },
      sender: {
        create: {
          ...UserData,
          profile: {
            create: ProfileData,
          },
        },
      },
    });

    const q = db.message.select('createdAt', {
      chatUser: (q) =>
        q.sender.select('createdAt', {
          userProfile: (q) =>
            q.profile.as('p').where({ Bio: 'bio' }).select('createdAt'),
        }),
    });

    expectSql(
      q.toSQL(),
      `
        SELECT
          "Message"."created_at" "createdAt",
          row_to_json("chatUser".*) "chatUser"
        FROM "schema"."message" "Message"
        LEFT JOIN LATERAL (
          SELECT
            "sender"."created_at" "createdAt",
            row_to_json("userProfile".*) "userProfile"
          FROM "schema"."user" "sender"
          LEFT JOIN LATERAL (
            SELECT
              "p"."created_at" "createdAt"
            FROM "schema"."profile" "p"
            WHERE "p"."bio" = $1
              AND "p"."user_id" = "sender"."id"
              AND "p"."profile_key" = "sender"."user_key"
          ) "userProfile" ON true
          WHERE "sender"."id" = "Message"."author_id"
            AND "sender"."user_key" = "Message"."message_key"
        ) "chatUser" ON true
        WHERE ("Message"."deleted_at" IS NULL)
      `,
      ['bio'],
    );

    const res = await q;
    expect(res).toEqual([
      {
        createdAt: expect.any(Date),
        chatUser: {
          createdAt: expect.any(Date),
          userProfile: {
            createdAt: expect.any(Date),
          },
        },
      },
    ]);
  });

  it('should load nested relations with the same name and properly differentiate them', () => {
    const q = db.category.as('category').select({
      category: (q) => q.category,
    });

    expectSql(
      q.toSQL(),
      `
        SELECT row_to_json("category2".*) "category"
        FROM "schema"."category"
        LEFT JOIN LATERAL (
          SELECT ${categorySelectAll}
          FROM "schema"."category" "category2"
          WHERE "category2"."category_name" = "category"."parent_name"
        ) "category2" ON true
      `,
    );
  });

  describe.each(['decimal', 'selectSql'] as const)(
    'selecting a relation back to the table of the main query when it has a `%s` column (#1119)',
    (kind) => {
      const { defineTable } = createTableFactory({ schema: 'schema' });

      const UserTable = defineTable('user', (t) => ({
        Id: t.name('id').identity().primaryKey(),
        Name: t.name('name').text(),
        balance:
          kind === 'decimal'
            ? t.decimal().nullable()
            : t
                .integer()
                .nullable()
                .selectSql((column) => sql`abs(${column})`),
      })).relations((user) => ({
        profile: user('Id').hasOne(() => ProfileTable('UserId')),
        profiles: user('Id').hasMany(() => ProfileTable('UserId')),
      }));

      const ProfileTable = defineTable('profile', (t) => ({
        Id: t.name('id').identity().primaryKey(),
        UserId: t.name('user_id').integer().nullable(),
        Bio: t.name('bio').text().nullable(),
      })).relations((profile) => ({
        user: profile('UserId').belongsTo(() => UserTable('Id')),
      }));

      const local = orchidORMWithAdapter(
        { db: db.$qb },
        { user: UserTable, profile: ProfileTable },
      );

      let userId: number;
      beforeEach(async () => {
        const ids = await db.user.pluck('Id').createMany([
          { ...UserData, Name: 'Ann', Balance: '1' },
          { ...UserData, Name: 'Bob', Balance: '1' },
        ]);
        userId = ids[0];

        await db.profile.createMany(
          ids.map((UserId) => ({ ...ProfileData, UserId })),
        );
      });

      it('should select it in a `hasOne` relation', async () => {
        const q = local.user
          .select({
            profile: (q) =>
              q.profile.select('Bio', { user: (q) => q.user.select('Name') }),
          })
          .order('Id');

        expectSql(
          q.toSQL(),
          `
            SELECT row_to_json("profile".*) "profile"
            FROM "schema"."user"
            LEFT JOIN LATERAL (
              SELECT "profile"."bio" "Bio", row_to_json("user2".*) "user"
              FROM "schema"."profile"
              LEFT JOIN LATERAL (
                SELECT "user2"."name" "Name"
                FROM "schema"."user" "user2"
                WHERE "user2"."id" = "profile"."user_id"
              ) "user2" ON true
              WHERE "profile"."user_id" = "user"."id"
            ) "profile" ON true
            ORDER BY "user"."id" ASC
          `,
        );

        const res = await q;

        assertType<
          typeof res,
          {
            profile:
              | { Bio: string | null; user: { Name: string } | undefined }
              | undefined;
          }[]
        >();

        expect(res).toEqual([
          { profile: { Bio: ProfileData.Bio, user: { Name: 'Ann' } } },
          { profile: { Bio: ProfileData.Bio, user: { Name: 'Bob' } } },
        ]);
      });

      it('should select it in a `hasMany` relation', async () => {
        const q = local.user
          .select({
            profiles: (q) =>
              q.profiles.select({ user: (q) => q.user.select('Name') }),
          })
          .order('Id');

        expectSql(
          q.toSQL(),
          `
            SELECT COALESCE("profiles"."profiles", '[]') "profiles"
            FROM "schema"."user"
            LEFT JOIN LATERAL (
              SELECT json_agg(row_to_json(t.*)) "profiles"
              FROM (
                SELECT row_to_json("user2".*) "user"
                FROM "schema"."profile" "profiles"
                LEFT JOIN LATERAL (
                  SELECT "user2"."name" "Name"
                  FROM "schema"."user" "user2"
                  WHERE "user2"."id" = "profiles"."user_id"
                ) "user2" ON true
                WHERE "profiles"."user_id" = "user"."id"
              ) "t"
            ) "profiles" ON true
            ORDER BY "user"."id" ASC
          `,
        );

        expect(await q).toEqual([
          { profiles: [{ user: { Name: 'Ann' } }] },
          { profiles: [{ user: { Name: 'Bob' } }] },
        ]);
      });

      it('should select it under a key that differs from the name of the main table', async () => {
        const q = local.user.find(userId).select({
          profile: (q) =>
            q.profile.select({ owner: (q) => q.user.select('Name') }),
        });

        expectSql(
          q.toSQL(),
          `
            SELECT row_to_json("profile".*) "profile"
            FROM "schema"."user"
            LEFT JOIN LATERAL (
              SELECT row_to_json("owner".*) "owner"
              FROM "schema"."profile"
              LEFT JOIN LATERAL (
                SELECT "user2"."name" "Name"
                FROM "schema"."user" "user2"
                WHERE "user2"."id" = "profile"."user_id"
              ) "owner" ON true
              WHERE "profile"."user_id" = "user"."id"
            ) "profile" ON true
            WHERE "user"."id" = $1
            LIMIT 1
          `,
          [userId],
        );

        expect(await q).toEqual({ profile: { owner: { Name: 'Ann' } } });
      });

      it('should select all its columns', async () => {
        const q = local.user.find(userId).select({
          profile: (q) => q.profile.select({ user: (q) => q.user }),
        });

        const { userJson, balance } =
          kind === 'decimal'
            ? {
                userJson: `
                  CASE WHEN to_jsonb("user2") IS NULL THEN NULL
                  ELSE json_build_object(
                    'Id', "user2"."Id",
                    'Name', "user2"."Name",
                    'balance', "user2"."balance"::text
                  ) END
                `,
                balance: '"balance"',
              }
            : {
                userJson: 'row_to_json("user2".*)',
                balance: '(abs("user2"."balance")) "balance"',
              };

        expectSql(
          q.toSQL(),
          `
            SELECT row_to_json("profile".*) "profile"
            FROM "schema"."user"
            LEFT JOIN LATERAL (
              SELECT ${userJson} "user"
              FROM "schema"."profile"
              LEFT JOIN LATERAL (
                SELECT
                  "id" "Id",
                  "name" "Name",
                  ${balance}
                FROM "schema"."user" "user2"
                WHERE "user2"."id" = "profile"."user_id"
              ) "user2" ON true
              WHERE "profile"."user_id" = "user"."id"
            ) "profile" ON true
            WHERE "user"."id" = $1
            LIMIT 1
          `,
          [userId],
        );

        expect(await q).toEqual({
          profile: {
            user: {
              Id: userId,
              Name: 'Ann',
              balance: kind === 'decimal' ? '1' : 1,
            },
          },
        });
      });

      it('should select it in a query chained from the main table', async () => {
        const q = local.user
          .find(userId)
          .chain('profile')
          .select({ user: (q) => q.user.select('Name') });

        expectSql(
          q.toSQL(),
          `
            SELECT row_to_json("user2".*) "user"
            FROM "schema"."profile"
            LEFT JOIN LATERAL (
              SELECT "user2"."name" "Name"
              FROM "schema"."user" "user2"
              WHERE "user2"."id" = "profile"."user_id"
            ) "user2" ON true
            WHERE EXISTS (
              SELECT 1
              FROM "schema"."user"
              WHERE "user"."id" = $1 AND "user"."id" = "profile"."user_id"
            )
          `,
          [userId],
        );

        expect(await q).toEqual([{ user: { Name: 'Ann' } }]);
      });

      it('should order by its column', async () => {
        const q = local.user
          .chain('profile')
          .select({ user: (q) => q.user.select('Name') })
          .order({ 'user.Name': 'DESC' });

        expectSql(
          q.toSQL(),
          `
            SELECT row_to_json("user2".*) "user"
            FROM "schema"."profile"
            LEFT JOIN LATERAL (
              SELECT "user2"."name" "Name"
              FROM "schema"."user" "user2"
              WHERE "user2"."id" = "profile"."user_id"
            ) "user2" ON true
            WHERE EXISTS (
              SELECT 1
              FROM "schema"."user"
              WHERE "user"."id" = "profile"."user_id"
            )
            ORDER BY "user2"."Name" DESC
          `,
        );

        expect(await q).toEqual([
          { user: { Name: 'Bob' } },
          { user: { Name: 'Ann' } },
        ]);
      });
    },
  );

  it('should apply `selectSql` only once when selecting a single related record (#1131)', async () => {
    const { defineTable } = createTableFactory({ schema: 'schema' });

    const UserTable = defineTable('user', (t) => ({
      Id: t.name('id').identity().primaryKey(),
    })).relations((user) => ({
      profile: user('Id').hasOne(() => ProfileTable('UserId')),
    }));

    const ProfileTable = defineTable('profile', (t) => ({
      Id: t.name('id').identity().primaryKey(),
      UserId: t.name('user_id').integer().nullable(),
      Bio: t
        .name('bio')
        .text()
        .nullable()
        .selectSql((column) => sql`${column} || '!'`),
      profile_key: t
        .text()
        .nullable()
        .selectSql((column) =>
          sql`length(${column})::decimal`.type((t) => t.decimal()),
        ),
    }));

    const local = orchidORMWithAdapter(
      { db: db.$qb },
      { user: UserTable, profile: ProfileTable },
    );

    const UserId = await db.user.get('Id').create(UserData);
    await db.profile.create({
      ...ProfileData,
      UserId,
      Bio: 'bio',
      ProfileKey: 'key',
    });

    const q = local.user.find(UserId).select({
      profile: (q) =>
        q.profile.select('Bio', { about: 'Bio', keyLength: 'profile_key' }),
    });

    expectSql(
      q.toSQL(),
      `
        SELECT
          CASE WHEN to_jsonb("profile") IS NULL THEN NULL
          ELSE json_build_object(
            'Bio', "profile"."Bio",
            'about', "profile"."about",
            'keyLength', "profile"."keyLength"::text
          ) END "profile"
        FROM "schema"."user"
        LEFT JOIN LATERAL (
          SELECT
            ("profile"."bio" || '!') "Bio",
            ("profile"."bio" || '!') "about",
            (length("profile"."profile_key")::decimal) "keyLength"
          FROM "schema"."profile"
          WHERE "profile"."user_id" = "user"."id"
        ) "profile" ON true
        WHERE "user"."id" = $1
        LIMIT 1
      `,
      [UserId],
    );

    expect(await q).toEqual({
      profile: { Bio: 'bio!', about: 'bio!', keyLength: '3' },
    });
  });

  it('should select and order by relation count', () => {
    const q = db.user
      .select({
        messagesCount: (q) => q.messages.count(),
      })
      .order({ messagesCount: 'DESC' });

    assertType<Awaited<typeof q>, { messagesCount: number }[]>();

    expectSql(
      q.toSQL(),
      `
        SELECT "messagesCount"."messagesCount" "messagesCount"
        FROM "schema"."user" "User"
        LEFT JOIN LATERAL (
          SELECT count(*) "messagesCount"
          FROM "schema"."message" "messages"
          WHERE ("messages"."author_id" = "User"."id" AND "messages"."message_key" = "User"."user_key")
            AND ("messages"."deleted_at" IS NULL)
        ) "messagesCount" ON true
        ORDER BY "messagesCount"."messagesCount" DESC
      `,
    );
  });

  it('should select and order by relation value', () => {
    const q = db.user
      .select({
        bio: (q) => q.profile.get('Bio'),
      })
      .order({ bio: 'DESC' });

    assertType<Awaited<typeof q>, { bio: string | null }[]>();

    expectSql(
      q.toSQL(),
      `
        SELECT "bio"."bio" "bio"
        FROM "schema"."user" "User"
        LEFT JOIN LATERAL (
          SELECT array["profile"."bio"] "bio"
          FROM "schema"."profile"
          WHERE "profile"."user_id" = "User"."id"
            AND "profile"."profile_key" = "User"."user_key"
        ) "bio" ON true
        ORDER BY "bio"."bio"[1] DESC
      `,
    );
  });

  it('should support require() when selecting relation for an INNER join', () => {
    const q = db.user.select({
      profile: (q) => {
        // console.log(Object.keys(q.profile.q.joinedShapes));
        return q.profile.require();
      },
    });

    assertType<Awaited<typeof q>, { profile: Profile }[]>();

    expectSql(
      q.toSQL(),
      `
        SELECT row_to_json("profile".*) "profile"
        FROM "schema"."user" "User"
        JOIN LATERAL (
          SELECT ${ProfileSelectAll}
          FROM "schema"."profile"
          WHERE "profile"."user_id" = "User"."id"
            AND "profile"."profile_key" = "User"."user_key"
        ) "profile" ON true
      `,
    );
  });

  it('should support nested where with count conditions', async () => {
    const q = db.user.count().where((q) =>
      q.posts
        .where((q) => q.postTags.where({ Tag: 'tag' }).exists())
        .count()
        .gt(3),
    );

    expectSql(
      q.toSQL(),
      `
        SELECT count(*)
        FROM "schema"."user" "User"
        WHERE (
          SELECT count(*) > $1
          FROM "schema"."post" "posts"
          WHERE (
            SELECT true
            FROM "schema"."post_tag" "postTags"
            WHERE "postTags"."tag" = $2
              AND "postTags"."post_id" = "posts"."id"
            LIMIT 1
          )
          AND "posts"."user_id" = "User"."id"
          AND "posts"."title" = "User"."user_key"
        )
      `,
      [3, 'tag'],
    );
  });

  it('should ignore duplicated joins', () => {
    const q = db.user.select('Id').join('posts').join('posts');

    expectSql(
      q.toSQL(),
      `
        SELECT "User"."id" "Id"
        FROM "schema"."user" "User"
        JOIN "schema"."post" "posts"
          ON "posts"."user_id" = "User"."id"
         AND "posts"."title" = "User"."user_key"
      `,
    );
  });

  it('should support implicit lateral join', () => {
    const q = db.user
      .select('Id')
      .join('messages', (q) => q.limit(5))
      .where({ 'messages.Text': 'text' });

    expectSql(
      q.toSQL(),
      `
        SELECT "User"."id" "Id"
        FROM "schema"."user" "User"
        JOIN LATERAL (
          SELECT "message".*
          FROM "schema"."message" "messages"
          WHERE ("messages"."author_id" = "User"."id" AND "messages"."message_key" = "User"."user_key")
            AND ("messages"."deleted_at" IS NULL)
          LIMIT $1
        ) "messages" ON true
        WHERE "messages"."text" = $2
      `,
      [5, 'text'],
    );
  });

  it('should support implicit lateral join with select inside', () => {
    const q = db.user
      .select('Id')
      .join('messages', (q) => q.select('Text'))
      .where({ 'messages.Text': 'text' });

    expectSql(
      q.toSQL(),
      `
        SELECT "User"."id" "Id"
        FROM "schema"."user" "User"
        JOIN LATERAL (
          SELECT "messages"."text" "Text"
          FROM "schema"."message" "messages"
          WHERE ("messages"."author_id" = "User"."id" AND "messages"."message_key" = "User"."user_key")
            AND ("messages"."deleted_at" IS NULL)
        ) "messages" ON true
        WHERE "messages"."Text" = $1
      `,
      ['text'],
    );
  });

  it('should select related records count and use it in `where`', () => {
    const q = db.user
      .select({
        postsCount: (q) => q.posts.count(),
      })
      .where({ postsCount: { gt: 10 } })
      .order({ postsCount: 'DESC' });

    expectSql(
      q.toSQL(),
      `
        SELECT "postsCount"."postsCount" "postsCount"
        FROM "schema"."user" "User"
        LEFT JOIN LATERAL (
          SELECT count(*) "postsCount"
          FROM "schema"."post" "posts"
          WHERE "posts"."user_id" = "User"."id" AND "posts"."title" = "User"."user_key"
        ) "postsCount" ON true
        WHERE "postsCount"."postsCount" > $1
        ORDER BY "postsCount"."postsCount" DESC
      `,
      [10],
    );
  });

  it('should support joining aliased relation', () => {
    const q = db.user.select('Id').join((q) => q.profile.as('p'));

    expectSql(
      q.toSQL(),
      `
        SELECT "User"."id" "Id"
        FROM "schema"."user" "User"
        JOIN "schema"."profile"  "p"
          ON "p"."user_id" = "User"."id"
         AND "p"."profile_key" = "User"."user_key"
      `,
    );
  });

  it('should not fail because of unexpected caching bug', async () => {
    const q = db.user.select({
      profile: (q) => q.profile.where({ Bio: 'bio' }),
      messages: (q) => q.messages,
    });

    await q.count();
    await q;
  });

  describe('sub-select `none` queries', () => {
    it('should handle empty, undefined, null results', async () => {
      await db.user.create({ ...UserData, posts: { create: [PostData] } });

      const q = db.user.select({
        posts: (q) => q.posts.none().select('Id'),
        postsCount: (q) => q.posts.none().count(),
        firstPost: (q) => q.posts.none().select('Id').takeOptional(),
        firstPostTitle: (q) => q.posts.none().getOptional('Title'),
        pluckPostTitles: (q) => q.posts.none().pluck('Title'),
      });

      const res = await q;

      assertType<
        typeof res,
        {
          posts: { Id: number }[];
          postsCount: number;
          firstPost: { Id: number } | undefined;
          firstPostTitle: string | undefined;
          pluckPostTitles: string[];
        }[]
      >();

      expect(res).toEqual([
        {
          posts: [],
          postsCount: 0,
          firstPost: undefined,
          firstPostTitle: undefined,
          pluckPostTitles: [],
        },
      ]);
    });

    it('should throw when sub-query result is required', async () => {
      await db.user.create({ ...UserData, posts: { create: [PostData] } });

      const one = db.user.select({
        firstPost: (q) => q.posts.none().select('Id').take(),
      });

      await expect(one).rejects.toThrow('Record is not found');

      const get = db.user.select({
        firstPostTitle: (q) => q.posts.none().get('Title'),
      });

      await expect(get).rejects.toThrow('Record is not found');
    });

    it('should return no records when sub-select is joined', async () => {
      await db.user.create({ ...UserData, posts: { create: [PostData] } });

      const q = db.user.select({
        firstPost: (q) => q.posts.require().none().select('Id').take(),
      });

      const res = await q;
      expect(res).toEqual([]);
    });
  });

  describe('`orWhere` in a relation query (#845)', () => {
    const createUsers = () =>
      db.user.createMany(
        ['one', 'two'].map((name) => ({
          ...UserData,
          Name: name,
          profile: { create: { ...ProfileData, Bio: name } },
          posts: { create: [{ ...PostData, Body: name }] },
          chats: { create: [{ ...ChatData, Title: name }] },
        })),
      );

    it('should not bypass the relation condition in `select`', async () => {
      await createUsers();

      const users = await db.user.order('Name').select('Name', {
        posts: (q) =>
          q.posts
            .where({ Body: 'none' })
            .orWhere({ Body: 'two' })
            .pluck('Body'),
        postsCount: (q) => q.posts.orWhere({ Body: 'two' }).count(),
        // an empty `orWhereNotIn` list matches all posts of the user
        allPosts: (q) => q.posts.orWhereNotIn('Id', []).pluck('Body'),
        profile: (q) =>
          q.profile
            .where({ Bio: 'none' })
            .orWhere({ Bio: 'two' })
            .getOptional('Bio'),
        chats: (q) =>
          q.chats
            .where({ Title: 'none' })
            .orWhere({ Title: 'two' })
            .pluck('Title'),
      });

      expect(users).toEqual([
        {
          Name: 'one',
          posts: [],
          postsCount: 0,
          allPosts: ['one'],
          profile: undefined,
          chats: [],
        },
        {
          Name: 'two',
          posts: ['two'],
          postsCount: 1,
          allPosts: ['two'],
          profile: 'two',
          chats: ['two'],
        },
      ]);

      const profiles = await db.profile.order('Bio').select('Bio', {
        user: (q) =>
          q.user
            .where({ Name: 'none' })
            .orWhere({ Name: 'two' })
            .getOptional('Name'),
        posts: (q) =>
          q.posts
            .where({ Body: 'none' })
            .orWhere({ Body: 'two' })
            .pluck('Body'),
      });

      expect(profiles).toEqual([
        { Bio: 'one', user: undefined, posts: [] },
        { Bio: 'two', user: 'two', posts: ['two'] },
      ]);
    });

    it('should not bypass the relation condition in `whereExists` and `join`', async () => {
      await createUsers();

      const exists = await db.user
        .whereExists('posts', (q) =>
          q.where({ Body: 'none' }).orWhere({ Body: 'two' }),
        )
        .pluck('Name');

      const joined = await db.user
        .join('posts', (q) =>
          q.where({ Body: 'none' }).orWhere({ Body: 'two' }),
        )
        .pluck('Name');

      expect({ exists, joined }).toEqual({ exists: ['two'], joined: ['two'] });
    });

    it('should not bypass conditions of the relation definition', async () => {
      await db.user.create({
        ...UserData,
        posts: { create: [{ ...PostData, Body: 'inactive', Active: false }] },
      });

      const users = await db.user.select({
        posts: (q) =>
          q.activePosts
            .where({ Body: 'none' })
            .orWhere({ Body: 'inactive' })
            .pluck('Body'),
      });

      expect(users).toEqual([{ posts: [] }]);
    });

    it('should not bypass the relation condition of `queryRelated`', async () => {
      const [one] = await createUsers();

      const posts = await db.user
        .queryRelated('posts', one)
        .where({ Body: 'none' })
        .orWhere({ Body: 'two' })
        .pluck('Body');

      expect(posts).toEqual([]);
    });

    it('should not bypass the relation condition when `where` adds no condition (#850)', async () => {
      const [one] = await createUsers();

      const posts = await db.user
        .queryRelated('posts', one)
        .where({ Body: undefined })
        .orWhere({ Body: { in: ['one', 'two'] } })
        .pluck('Body');

      expect(posts).toEqual(['one']);
    });

    it('should permit a mutation by the relation condition when `orWhere` matches all records', async () => {
      const [one] = await createUsers();

      await db.user
        .queryRelated('posts', one)
        .orWhere({ Body: { notIn: [] } })
        .update({ Body: 'updated' });

      const bodies = await db.post.order('Body').pluck('Body');
      expect(bodies).toEqual(['two', 'updated']);
    });

    it('should not bypass the relation condition and the soft-delete scope', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);
      const [one, two] = await db.user.createMany([UserData, UserData]);
      await db.message.createMany([
        { ...MessageData, ChatId, AuthorId: one.Id, Text: 'one' },
        {
          ...MessageData,
          ChatId,
          AuthorId: one.Id,
          Text: 'deleted',
          DeletedAt: new Date(),
        },
        { ...MessageData, ChatId, AuthorId: two.Id, Text: 'two' },
      ]);

      const texts = await db.user
        .queryRelated('messages', one)
        .where({ Text: 'none' })
        .orWhere({ Text: { in: ['one', 'deleted', 'two'] } })
        .pluck('Text');

      expect(texts).toEqual(['one']);
    });

    it('should keep the relation conditions after `clear`', async () => {
      await db.user.create({
        ...UserData,
        posts: { create: [{ ...PostData, Body: 'inactive', Active: false }] },
      });
      await db.user.create({
        ...UserData,
        posts: { create: [{ ...PostData, Body: 'other', Active: true }] },
      });

      const users = await db.user.order('Id').select({
        posts: (q) =>
          q.activePosts.where({ Body: 'none' }).clear('where').pluck('Body'),
      });

      expect(users).toEqual([{ posts: [] }, { posts: ['other'] }]);
    });
  });

  describe('columns of a query that has sub-queries (#1109)', () => {
    const { defineTable } = createTableFactory({ schema: 'schema' });

    const UserTable = defineTable('user', (t) => ({
      Id: t.name('id').identity().primaryKey(),
      Name: t.name('name').text(),
      Id2: t.name('password').text(),
    })).relations((user) => ({
      profile: user('Id').hasOne(() => ProfileTable('UserId')),
    }));

    const ProfileTable = defineTable('profile', (t) => ({
      Id: t.name('id').identity().primaryKey(),
      UserId: t.name('user_id').integer().nullable(),
      Bio: t.name('bio').text().nullable(),
    })).computed((q) => ({
      IdAndBio: q.computeAtRuntime(
        ['Id', 'Bio'],
        (profile) => `${profile.Id} ${profile.Bio}`,
      ),
    }));

    const local = orchidORMWithAdapter(
      { db: db.$qb },
      { user: UserTable, profile: ProfileTable },
    );

    let userId: number;
    let profileId: number;
    beforeEach(async () => {
      userId = await db.user.get('Id').create(UserData);
      profileId = await db.profile
        .get('Id')
        .create({ ...ProfileData, UserId: userId, Bio: 'bio' });
    });

    it('should keep a selected column when a computed column of a relation depends on a column with the same name', async () => {
      const users = await local.user
        .where({ Id: userId })
        .select('Id', 'Name', {
          profile: (q) => q.profile.select('IdAndBio'),
        });

      expect(users).toEqual([
        {
          Id: userId,
          Name: UserData.Name,
          profile: { IdAndBio: `${profileId} bio` },
        },
      ]);
    });

    it('should return only the selected columns of an update when `where` uses a table with an `after` hook', async () => {
      const profile = local.profile.afterUpdate(['Id'], () => {});

      const user = await local.user
        .find(userId)
        .select('Name')
        .where({ Id: { in: profile.pluck('UserId') } })
        .update({ profile: { update: { Bio: 'new' } } });

      expect(user).toEqual({ Name: UserData.Name });
    });

    it('should return only the selected columns of an update that selects a value of a relation', async () => {
      const user = await local.user
        .find(userId)
        .select('Name', { bio: (q) => q.profile.get('Bio') })
        .update({ profile: { update: { Bio: 'new' } } });

      expect(user).toEqual({ Name: UserData.Name, bio: 'new' });
    });

    it('should update a relation and select its value under the name of the primary key', async () => {
      const user = await local.user
        .find(userId)
        .select('Name', { Id: (q) => q.profile.get('Bio') })
        .update({ profile: { update: { Bio: 'new' } } });

      expect(user).toEqual({ Name: UserData.Name, Id: 'new' });
    });

    it('should update a relation and select its value as `Id` together with the column `Id2`', async () => {
      const user = await local.user
        .find(userId)
        .select('Id2', { Id: (q) => q.profile.get('Bio') })
        .update({ profile: { update: { Bio: 'new' } } });

      expect(user).toEqual({ Id2: UserData.Password, Id: 'new' });
    });

    it('should update a relation and select its value as `Id` when the primary key is `Id2` and `Id`', async () => {
      const UserTable = defineTable('user', (t) => ({
        Id: t.name('id').identity(),
        Id2: t.name('password').text(),
      }))
        .primaryKey(['Id2', 'Id'])
        .relations((user) => ({
          profile: user('Id').hasOne(() => ProfileTable('UserId')),
        }));

      const local = orchidORMWithAdapter(
        { db: db.$qb },
        { user: UserTable, profile: ProfileTable },
      );

      const user = await local.user
        .findBy({ Id2: UserData.Password, Id: userId })
        .select('Id2', { Id: (q) => q.profile.get('Bio') })
        .update({ profile: { update: { Bio: 'new' } } });

      expect(user).toEqual({ Id2: UserData.Password, Id: 'new' });
    });
  });

  it('should be able to update json on a table without relations (#311)', () => {
    const UserTable = defineTable('user', (t) => ({
      id: t.identity().primaryKey(),
      data: t.json(),
    }));

    const local = orchidORMWithAdapter({ db: db.$qb }, { user: UserTable });

    local.user.find(1).update({
      data: (q) => q.get('data').jsonSet('key', 'value'),
    });
  });

  describe('hooks registered in `init` (#952)', () => {
    const { defineTable } = createTableFactory({ snakeCase: true });

    const calls: unknown[] = [];

    const UserTable = defineTable('user', (t) => ({
      id: t.identity().primaryKey(),
      name: t.text(),
      userKey: t.text(),
      password: t.text().setOnCreate(() => 'column hook'),
      picture: t
        .text()
        .nullable()
        .setOnCreate(() => 'column hook'),
      ...t.timestamps(),
    }))
      .relations((user) => ({
        profile: user('id').hasOne(() => ProfileTable('userId')),
        posts: user('id').hasMany(() => PostTable('userId')),
        chats: user('id', 'userKey')
          .hasAndBelongsToMany(() => ChatTable('idOfChat', 'chatKey'))
          .through('chatUser', ['userId', 'userKey'], ['chatId', 'chatKey']),
      }))
      .init((_orm, hooks) => {
        hooks.beforeCreate(({ set }) => {
          set({ password: 'init hook' });
        });
      });

    const ProfileTable = defineTable('profile', (t) => ({
      id: t.identity().primaryKey(),
      userId: t.integer().nullable(),
      profileKey: t.text(),
      ...t.timestamps(),
    }))
      .relations((profile) => ({
        // this `through` relation depends on the `posts` relation of the user table
        posts: profile.hasMany(() => PostTable.through('user', 'posts')),
        user: profile('userId').belongsTo(() => UserTable('id')),
      }))
      .init((_orm, hooks) => {
        hooks.beforeCreate(() => {
          calls.push('profile beforeCreate');
        });
      });

    const ChatTable = defineTable('chat', (t) => ({
      idOfChat: t.identity().primaryKey(),
      title: t.text(),
      chatKey: t.text(),
      ...t.timestamps(),
    })).init((_orm, hooks) => {
      hooks.beforeCreate(() => {
        calls.push('chat beforeCreate');
      });
    });

    const PostTable = defineTable('post', (t) => ({
      id: t.identity().primaryKey(),
      userId: t.integer().nullable(),
      title: t.text(),
      body: t.text(),
      ...t.timestamps(),
    }))
      .relations((post) => ({
        user: post('userId').belongsTo(() => UserTable('id')),
      }))
      .computed((q) => ({
        label: q.computeAtRuntime(['body'], (post) => `label: ${post.body}`),
      }))
      .init((_orm, hooks) => {
        const push =
          (name: string) =>
          (rows: { title: string }[]): void => {
            calls.push([name, rows.map((row) => row.title)]);
          };

        hooks.beforeQuery(() => {
          calls.push('beforeQuery');
        });
        hooks.afterQuery(() => {
          calls.push('afterQuery');
        });
        hooks.beforeCreate(({ set }) => {
          calls.push('beforeCreate');
          set({ body: 'init hook' });
        });
        hooks.afterCreate(['title'], push('afterCreate'));
        hooks.afterCreateCommit(['title'], push('afterCreateCommit'));
        hooks.beforeUpdate(() => {
          calls.push('beforeUpdate');
        });
        hooks.afterUpdate(['title'], push('afterUpdate'));
        hooks.afterUpdateCommit(['title'], push('afterUpdateCommit'));
        hooks.beforeDelete(() => {
          calls.push('beforeDelete');
        });
        hooks.afterDelete(['title'], push('afterDelete'));
        hooks.afterDeleteCommit(['title'], push('afterDeleteCommit'));
      });

    const tables = {
      user: UserTable,
      profile: ProfileTable,
      chat: ChatTable,
      post: PostTable,
    };

    const schema = () => 'schema';
    const createOrm = () =>
      orchidORMWithAdapter({ ...ormParams, schema }, tables);

    // hooks of another instance of the same tables must not add up
    createOrm();
    const orm = createOrm();

    const userData = { name: 'name', userKey: 'key', password: 'password' };
    const postData = { title: 'title', body: 'body' };

    const createHooks = [
      'beforeCreate',
      ['afterCreate', ['title']],
      ['afterCreateCommit', ['title']],
    ];
    const updateHooks = [
      'beforeUpdate',
      ['afterUpdate', ['updated']],
      ['afterUpdateCommit', ['updated']],
    ];
    const deleteHooks = [
      'beforeDelete',
      ['afterDelete', ['updated']],
      ['afterDeleteCommit', ['updated']],
    ];

    beforeEach(() => {
      calls.length = 0;
    });

    it('should run for a nested create, update, and delete', async () => {
      const user = await orm.user.create({
        ...userData,
        posts: { create: [postData] },
      });
      expect(calls).toEqual(createHooks);

      calls.length = 0;
      await orm.user.find(user.id).update({
        posts: {
          update: { where: { title: 'title' }, data: { title: 'updated' } },
        },
      });
      expect(calls).toEqual(updateHooks);

      calls.length = 0;
      await orm.user
        .find(user.id)
        .update({ posts: { delete: { title: 'updated' } } });
      expect(calls).toEqual(deleteHooks);
    });

    it('should run for a nested update in `upsert` of the parent', async () => {
      const { id } = await orm.user.create({
        ...userData,
        posts: { create: [postData] },
      });

      calls.length = 0;
      const res = await orm.user
        .select('id')
        .find(id)
        .upsert({
          update: {
            posts: {
              update: { where: { title: 'title' }, data: { title: 'updated' } },
            },
          },
          create: userData,
        });

      expect(res).toEqual({ id });
      expect(calls).toEqual(updateHooks);
    });

    it('should run for a nested create in `orCreate` when the first query finds no parent', async () => {
      const orCreate = (id: number) =>
        orm.user
          .select('id')
          .find(id)
          .orCreate({ ...userData, posts: { create: [postData] } });

      const { id } = await orCreate(0);
      expect(calls).toEqual(createHooks);

      const [post] = await orm.post.where({ userId: id });
      expect(post.body).toBe('init hook');

      calls.length = 0;
      expect(await orCreate(id)).toEqual({ id });
      expect(calls).toEqual([]);
    });

    describe('too many parent records for a single query', () => {
      beforeAll(() => {
        orm.$qb.internal.nestedCreateBatchMax = 1;
      });

      afterAll(() => {
        orm.$qb.internal.nestedCreateBatchMax = 100;
      });

      // queries of different posts run in parallel
      const sortCalls = (calls: unknown[]) =>
        calls.map((call) => JSON.stringify(call)).sort();
      const expectCalls = (expected: unknown[]) => {
        expect(sortCalls(calls)).toEqual(sortCalls(expected));
      };

      const queryHooks = ['beforeQuery', 'afterQuery'];

      it('should run for nested `connectOrCreate` and `upsert`', async () => {
        const [id1, id2] = await orm.post.pluck('id').insertMany([
          { ...postData, title: 'post 1' },
          { ...postData, title: 'post 2' },
        ]);

        const connect = (id: number) => ({
          ...userData,
          posts: { connectOrCreate: [{ where: { id }, create: postData }] },
        });

        calls.length = 0;
        await orm.user.insertMany([connect(id1), connect(id2)]);
        expectCalls([
          ...queryHooks,
          ...queryHooks,
          'beforeUpdate',
          'beforeUpdate',
          ['afterUpdate', ['post 1']],
          ['afterUpdate', ['post 2']],
          ['afterUpdateCommit', ['post 1']],
          ['afterUpdateCommit', ['post 2']],
        ]);

        const upsert = (id: number) => ({
          ...userData,
          posts: {
            upsert: {
              findBy: { id },
              update: { title: 'updated' },
              create: postData,
            },
          },
        });

        calls.length = 0;
        await orm.user.insertMany([upsert(id1), upsert(0)]);
        expectCalls([
          ...queryHooks,
          ...queryHooks,
          ...updateHooks,
          'beforeUpdate',
          ...createHooks,
        ]);
      });

      const createGroupOrm = (
        init: (hooks: {
          beforeUpdate(
            cb: (arg: { set(data: { text: string }): void }) => void,
          ): unknown;
        }) => void,
      ) => {
        const MessageTable = defineTable('message', (t) => ({
          id: t.identity().primaryKey(),
          chatId: t.integer(),
          authorId: t.integer().nullable(),
          messageKey: t.text(),
          text: t.text(),
          ...t.timestamps(),
        }))
          .relations((message) => ({
            author: message('authorId').belongsTo(() => UserTable('id')),
          }))
          .init((_orm, hooks) => init(hooks));

        const GroupTable = defineTable('chat', (t) => ({
          idOfChat: t.identity().primaryKey(),
          title: t.text(),
          chatKey: t.text(),
          ...t.timestamps(),
        })).relations((group) => ({
          messages: group('idOfChat').hasMany(() => MessageTable('chatId')),
        }));

        return orchidORMWithAdapter(
          { ...ormParams, schema, nestedCreateBatchMax: 1 },
          { ...tables, message: MessageTable, group: GroupTable },
        );
      };

      const groupData = { title: 'title', chatKey: 'key' };
      const messageData = { messageKey: 'key', text: 'text' };

      it('should set values when the related table has only a `before` hook', async () => {
        const orm = createGroupOrm((hooks) => {
          hooks.beforeUpdate(({ set }) => set({ text: 'init hook' }));
        });

        const chatId = await orm.group.get('idOfChat').insert(groupData);
        const ids = await orm.message.pluck('id').insertMany([
          { ...messageData, chatId },
          { ...messageData, chatId },
        ]);

        await orm.group.insertMany(
          ids.map((id) => ({
            ...groupData,
            messages: {
              connectOrCreate: [{ where: { id }, create: messageData }],
            },
          })),
        );

        expect(await orm.message.pluck('text')).toEqual([
          'init hook',
          'init hook',
        ]);
      });

      it('should run for a record nested in `upsert` of a table without hooks', async () => {
        const orm = createGroupOrm(() => {});

        const upsert = (create: object) => ({
          ...groupData,
          messages: {
            upsert: {
              findBy: { id: 0 },
              update: {},
              create: { ...messageData, ...create },
            },
          },
        });

        await orm.group.insertMany([
          upsert({}),
          upsert({ author: { create: userData } }),
          upsert({ authorId: () => orm.user.get('id').insert(userData) }),
        ]);

        expect(await orm.message.count()).toBe(3);
        expect(await orm.user.pluck('password')).toEqual([
          'init hook',
          'init hook',
        ]);
      });
    });

    it('should run for a nested create when the parent selects the relation', async () => {
      const beforeQuery = jest.fn();

      const user = await orm.user
        .create({ ...userData, posts: { create: [postData] } })
        .select({ posts: (q) => q.posts.select('title') })
        .beforeQuery(() => beforeQuery());

      expect(user).toEqual({ posts: [{ title: 'title' }] });
      expect(calls).toEqual(createHooks);
      // for the `INSERT`, and for the `SELECT` that loads the relation
      expect(beforeQuery).toHaveBeenCalledTimes(2);
    });

    it('should set values of the related table in a nested create of any depth', async () => {
      const create = { ...userData, posts: { create: [postData] } };

      for (const user of [
        { create },
        { connectOrCreate: { where: { id: 0 }, create } },
      ]) {
        const profile = await orm.profile.create({ profileKey: 'key', user });

        const posts = await orm.profile.queryRelated('posts', profile);

        expect(posts).toMatchObject([{ title: 'title', body: 'init hook' }]);
      }
    });

    it('should set values when `queryRelated` creates a record for a column value', async () => {
      const user = await orm.user.create(userData);

      await orm.user.create({
        ...userData,
        name: () =>
          orm.user.queryRelated('posts', user).create(postData).get('title'),
      });

      const posts = await orm.user.queryRelated('posts', user);

      expect(posts).toMatchObject([{ title: 'title', body: 'init hook' }]);
    });

    it('should run for `queryRelated` and `chain`, including `through` relations', async () => {
      const withQueryHooks = (hooks: unknown[]) => [
        'beforeQuery',
        ...hooks.slice(0, 2),
        'afterQuery',
        hooks[2],
      ];

      const user = await orm.user.create({
        ...userData,
        profile: { create: { profileKey: 'key' } },
      });
      const profile = await orm.profile.where({ userId: user.id }).take();

      calls.length = 0;
      await orm.user.queryRelated('posts', user).create(postData);
      expect(calls).toEqual(withQueryHooks(createHooks));

      calls.length = 0;
      await orm.profile
        .queryRelated('posts', profile)
        .where({ title: 'title' })
        .update({ title: 'updated' });
      expect(calls).toEqual(withQueryHooks(updateHooks));

      calls.length = 0;
      await orm.user
        .find(user.id)
        .chain('posts')
        .where({ title: 'updated' })
        .delete();
      expect(calls).toEqual(withQueryHooks(deleteHooks));
    });

    it('should run `afterCreate` for a write through a relation in `union`', async () => {
      const user = await orm.user.create(userData);
      calls.length = 0;

      const res = await orm.post
        .select('id')
        .unionAll(
          orm.user.queryRelated('posts', user).select('id').create(postData),
        );

      expect(res).toEqual([{ id: expect.any(Number) }]);
      expect(calls).toContainEqual(['afterCreate', ['title']]);
    });

    it('should run for writes in `with`, `select`, and `where` of one query', async () => {
      const user = await orm.user.create(userData);
      const posts = orm.user.queryRelated('posts', user);
      const data = { ...postData, body: 'init hook' };
      calls.length = 0;

      const query = orm.$qb
        .with('newPost', posts.select('id', 'body').create(data))
        .from('newPost')
        .select('id', {
          second: () => posts.get('id').create({ ...data, title: 'select' }),
        })
        .where({
          body: () => posts.get('body').create({ ...data, title: 'where' }),
        });

      const id = expect.any(Number);
      expect(await query).toEqual([{ id, second: id }]);
      expect(await orm.post.count()).toBe(3);
      expect(calls).toContainEqual([
        'afterCreate',
        expect.arrayContaining(['title', 'select', 'where']),
      ]);
    });

    it('should run for a write in `where` when a direct write in `with` has an `after` hook', async () => {
      const user = await orm.user.create(userData);
      const data = { ...postData, body: 'init hook' };
      calls.length = 0;

      const query = orm.$qb
        .with('newPost', orm.post.select('id', 'body').create(data))
        .from('newPost')
        .select('body')
        .where({
          body: () =>
            orm.user
              .queryRelated('posts', user)
              .get('body')
              .create({ ...data, title: 'where' }),
        });

      expect(await query).toEqual([{ body: 'init hook' }]);
      expect(calls).toContainEqual([
        'afterCreate',
        expect.arrayContaining(['title', 'where']),
      ]);
    });

    it('should run when the parent returns a value of an SQL expression', async () => {
      const value = await orm.user
        .get(sql`1 + 1`.type((t) => t.integer()))
        .create({ ...userData, posts: { create: [postData] } });

      expect(value).toBe(2);
      expect(calls).toEqual(createHooks);
    });

    it('should return all columns of a query as `json` when it writes through a relation in `where`', async () => {
      const user = await orm.user.create({ ...userData, name: 'init hook' });

      const res = await orm.user
        .select('id', 'name')
        .where({
          name: () =>
            orm.user.queryRelated('posts', user).get('body').create(postData),
        })
        .json();

      expect(res).toEqual([{ id: user.id, name: 'init hook' }]);
    });

    it('should run when the parent returns all columns and a value under a new name', async () => {
      const user = await orm.user
        .select('*', { title: 'name' })
        .create({ ...userData, posts: { create: [postData] } });

      expect(user).toMatchObject({ name: 'name', title: 'name' });
      expect(calls).toEqual(createHooks);
    });

    it('should run for reads with `queryRelated` and `chain`', async () => {
      const user = await orm.user.create(userData);

      calls.length = 0;
      await orm.user.queryRelated('posts', user);
      expect(calls).toEqual(['beforeQuery', 'afterQuery']);

      calls.length = 0;
      await orm.user.find(user.id).chain('posts');
      expect(calls).toEqual(['beforeQuery', 'afterQuery']);
    });

    it('should not add columns required by a computed column to the result when reading a relation', async () => {
      const user = await orm.user.create({
        ...userData,
        posts: { create: [postData] },
      });

      const posts = orm.user.queryRelated('posts', user);
      // loads `body` for `label`
      const source = orm.post.select('id', 'userId', 'label');

      const [post1] = await posts.from(source);
      const [post2] = await orm
        .$from(source)
        .where({ id: { in: posts.pluck('id') } });

      expect(post1).not.toHaveProperty('body');
      expect(post2).not.toHaveProperty('body');
    });

    it('should run for `hasOne` and `hasAndBelongsToMany` relations', async () => {
      await orm.user.create({
        ...userData,
        profile: { create: { profileKey: 'key' } },
        chats: { create: [{ title: 'title', chatKey: 'key' }] },
      });

      expect(calls).toEqual(['profile beforeCreate', 'chat beforeCreate']);
    });

    it('should run for a `belongsTo` relation together with hooks of columns', async () => {
      const post = await orm.post.create({
        ...postData,
        user: { create: userData },
      });

      const user = await orm.post
        .queryRelated('user', post)
        .select('password', 'picture');

      expect(user).toEqual({ password: 'init hook', picture: 'column hook' });
    });

    describe('one function for several hooks (#988, #1187)', () => {
      const audit = jest.fn();
      const auditedRows = () => audit.mock.calls.map(([rows]) => rows);

      const PostTable = defineTable('post', (t) => ({
        id: t.identity().primaryKey(),
        userId: t.integer().nullable(),
        title: t.text(),
        body: t.text(),
        ...t.timestamps(),
      })).init((_orm, hooks) => {
        hooks.afterCreate(['title'], audit);
        hooks.afterUpdate(['title'], audit);
        hooks.afterDelete(['title'], audit);
      });

      const ProfileTable = defineTable('profile', (t) => ({
        id: t.identity().primaryKey(),
        userId: t.integer().nullable(),
        profileKey: t.text(),
        ...t.timestamps(),
      })).init((_orm, hooks) => {
        hooks.afterCreate(['profileKey'], audit);
      });

      const UserTable = defineTable('user', (t) => ({
        id: t.identity().primaryKey(),
        name: t.text(),
        userKey: t.text(),
        password: t.text(),
        ...t.timestamps(),
      })).relations((user) => ({
        profile: user('id').hasOne(() => ProfileTable('userId')),
        posts: user('id').hasMany(() => PostTable('userId')),
      }));

      const orm = orchidORMWithAdapter(
        { ...ormParams, schema },
        { user: UserTable, profile: ProfileTable, post: PostTable },
      );

      beforeEach(() => {
        audit.mockClear();
      });

      it('should call the function for every related table of a nested create', async () => {
        await orm.user.insert({
          ...userData,
          posts: { create: [postData, postData] },
          profile: { create: { profileKey: 'key' } },
        });

        expect(auditedRows()).toHaveLength(2);
        expect(auditedRows()).toEqual(
          expect.arrayContaining([
            [{ title: 'title' }, { title: 'title' }],
            [{ profileKey: 'key' }],
          ]),
        );
      });

      it('should call the function for every operation of a nested update', async () => {
        const userId = await orm.user.get('id').insert(userData);
        await orm.post.insertMany([
          { ...postData, userId, title: 'post 1' },
          { ...postData, userId, title: 'post 2' },
        ]);

        audit.mockClear();
        await orm.user.find(userId).update({
          posts: {
            create: [postData],
            update: { where: { title: 'post 1' }, data: { title: 'updated' } },
            delete: { title: 'post 2' },
          },
        });

        expect(auditedRows()).toEqual([
          [{ title: 'title' }],
          [{ title: 'updated' }],
          [{ title: 'post 2' }],
        ]);
      });

      it('should pass records written through a relation only to hooks from `init`', async () => {
        const user = await orm.user.create(userData);
        const id = await orm.post
          .get('id')
          .insert({ ...postData, userId: user.id });
        const notify = jest.fn();

        audit.mockClear();
        await orm.user
          .with(
            'direct',
            orm.post
              .where({ id: 0 })
              .select('id')
              .afterUpdate(['body'], notify)
              .update({ title: 'direct' }),
          )
          .with(
            'related',
            orm.user
              .queryRelated('posts', user)
              .where({ id })
              .select('id')
              .update({ title: 'related' }),
          )
          .count();

        expect(auditedRows()).toEqual([[{ id, title: 'related' }]]);
        expect(notify).not.toHaveBeenCalled();
      });
    });
  });

  describe('makeHelper', () => {
    it('should fit into `makeHelper` function', async () => {
      const fn = db.post.makeHelper((q) => q.select('Post.Title'));

      const q = db.user.select({
        posts: (q) => fn(q.posts.select('posts.Id')),
      });

      assertType<
        Awaited<typeof q>,
        { posts: { Id: number; Title: string }[] }[]
      >();

      expectSql(
        q.toSQL(),
        `
        SELECT COALESCE("posts"."posts", '[]') "posts"
        FROM "schema"."user" "User"
        LEFT JOIN LATERAL (
          SELECT json_agg(row_to_json(t.*)) "posts"
          FROM (
            SELECT "posts"."id" "Id", "posts"."title" "Title"
            FROM "schema"."post" "posts"
            WHERE "posts"."user_id" = "User"."id"
              AND "posts"."title" = "User"."user_key"
          ) "t"
        ) "posts" ON true
      `,
      );
    });

    it('should use makeHelper in select on the same table', async () => {
      await db.category.createMany([
        { categoryName: 'one' },
        { categoryName: 'two', parentName: 'one' },
      ]);

      const helper = db.category.makeHelper((q) => q.select('categoryName'));

      const q = db.category.select({
        parent: (q) => helper(q.category),
      });

      const result = await q.order('categoryName');

      assertType<
        typeof result,
        { parent: { categoryName: string } | undefined }[]
      >();

      expect(result).toEqual([
        { parent: undefined },
        { parent: { categoryName: 'one' } },
      ]);
    });
  });

  describe('autoForeignKeys', () => {
    const { defineTable } = createTableFactory({
      snakeCase: true,
      autoForeignKeys: {
        onUpdate: 'CASCADE',
      },
    });

    it('should not redefine foreign key if it already exists', async () => {
      const UserTable = defineTable('user', (t) => ({
        Id: t.name('id').identity().primaryKey(),
        Id2: t.name('id_2').integer(),
        Id3: t.name('id_3').integer(),
      }));

      const userFn = () => UserTable;

      const ProfileTable = defineTable('profile', (t) => ({
        Id: t.name('id').identity().primaryKey(),
        UserId: t
          .name('user_id')
          .integer()
          .foreignKey(() => UserTable, 'Id', { onUpdate: 'NO ACTION' }),
        UserId2: t.name('user_id_2').integer(),
        UserId3: t.name('user_id_3').integer(),
      }))
        .foreignKey(['UserId2'], 'user', ['id_2'])
        .foreignKey(['UserId3'], userFn, ['Id3'])
        .relations((profile) => ({
          user: profile('UserId').belongsTo(() => UserTable('Id')),
          user2: profile('UserId2').belongsTo(() => UserTable('Id2')),
          user3: profile('UserId3').belongsTo(() => UserTable('Id3')),
        }));

      const db = orchidORMWithAdapter(ormParams, {
        user: UserTable,
        profile: ProfileTable,
      });
      expect(db.profile.internal.tableData.constraints).toEqual([
        {
          references: {
            columns: ['UserId2'],
            fnOrTable: 'user',
            foreignColumns: ['id_2'],
          },
        },
        {
          references: {
            columns: ['UserId3'],
            fnOrTable: userFn,
            foreignColumns: ['Id3'],
          },
        },
      ]);
    });

    it('should not call a dynamic schema of a table referenced by an existing foreign key', () => {
      const schema = jest.fn(() => 'custom');

      const UserTable = defineTable('user', { schema }, (t) => ({
        Id: t.name('id').identity().primaryKey(),
        Id2: t.name('id_2').integer(),
      }));

      const userFn = () => UserTable;

      const ProfileTable = defineTable('profile', (t) => ({
        Id: t.name('id').identity().primaryKey(),
        UserId: t.name('user_id').integer().foreignKey(userFn, 'Id'),
        UserId2: t.name('user_id_2').integer(),
      }))
        .foreignKey(['UserId2'], userFn, ['Id2'])
        .relations((profile) => ({
          user: profile('UserId').belongsTo(() => UserTable('Id')),
          user2: profile('UserId2').belongsTo(() => UserTable('Id2')),
        }));

      const db = orchidORMWithAdapter(ormParams, {
        user: UserTable,
        profile: ProfileTable,
      });

      expect(schema).not.toHaveBeenCalled();
      expect(db.profile.internal.tableData.constraints).toEqual([
        {
          references: {
            columns: ['UserId2'],
            fnOrTable: userFn,
            foreignColumns: ['Id2'],
          },
        },
      ]);
    });
  });

  describe('map', () => {
    it('should not be called for a non-found relation', async () => {
      await db.post.create({ ...PostData, user: { create: UserData } });

      const res = await db.post.select({
        userName: (q) => q.user.where({ Id: 0 }).map((s) => s.Name),
      });

      assertType<typeof res, { userName: string | undefined }[]>();

      expect(res).toEqual([{ userName: undefined }]);
    });
  });

  it('should support accessing cte on selected relations', async () => {
    const q = db.user.with('cte', db.user.select('Id', 'Name')).select({
      rel: (q) =>
        q.profile.join('cte', 'cte.Id', 'profile.Id').select('Id', 'cte.Name'),
    });

    expectSql(
      q.toSQL(),
      `
          WITH "cte" AS (
            SELECT "User"."id" "Id", "User"."name" "Name"
            FROM "schema"."user" "User"
          )
          SELECT row_to_json("rel".*) "rel"
          FROM "schema"."user" "User"
          LEFT JOIN LATERAL (
            SELECT "profile"."id" "Id", "cte"."Name"
            FROM "schema"."profile"
            JOIN "cte" ON "cte"."Id" = "profile"."id"
            WHERE "profile"."user_id" = "User"."id"
              AND "profile"."profile_key" = "User"."user_key"
          ) "rel" ON true
        `,
    );
  });
});
