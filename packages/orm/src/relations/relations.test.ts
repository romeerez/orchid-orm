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
