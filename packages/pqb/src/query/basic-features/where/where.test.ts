import { testWhere, testWhereExists } from './test-where';
import {
  assertType,
  db,
  expectSql,
  PostData,
  ProfileData,
  sql,
  testDb,
  UserData,
  UserSelectAll,
  UserSelectAllWithTable,
  useTestDatabase,
} from 'test-utils';
import { TransactionAdapterClass } from '../../../adapters/adapter';

const querySpy = jest.spyOn(TransactionAdapterClass.prototype, 'query');
const arraysSpy = jest.spyOn(TransactionAdapterClass.prototype, 'arrays');

describe('where', () => {
  describe('callback', () => {
    it('should use the `as` from the query', () => {
      const q = db.user
        .as('u')
        .select('Id')
        .where((q) => q.where({ Name: 'name' }));

      expectSql(
        q.toSQL(),
        `SELECT "u"."id" "Id" FROM "schema"."user" "u" WHERE ("u"."name" = $1)`,
        ['name'],
      );
    });
  });

  describe('relation', () => {
    it('should allow where-ing on a column of a selected relation', () => {
      db.user
        .select({ profile: (q) => q.profile })
        .where({ 'profile.Bio': 'bio' });
    });

    it('should allow where-ing on a column of a selected relation returning multiple', () => {
      db.user
        .select({ messages: (q) => q.messages })
        // @ts-expect-error forbidden
        .where({ 'messages.Text': 'text' });
    });

    it('should be able to operate on selected values of a relation', () => {
      db.user
        .select({
          count: (q) => q.messages.count(),
        })
        .where({
          count: 1,
        });
    });

    it('should filter based a nested relation that has `aliasValue` true', () => {
      const q = db.profile.select({
        user: (q) => q.user.select().where((q) => q.messages.count().gt(5)),
      });

      expectSql(
        q.toSQL(),
        `
          SELECT row_to_json("user".*) "user"
          FROM "schema"."profile" "Profile"
          LEFT JOIN LATERAL (
            SELECT FROM "schema"."user"
            WHERE (
              SELECT count(*) > $1 "messages"
              FROM "schema"."message" "messages"
              WHERE ("messages"."author_id" = "user"."id" AND "messages"."message_key" = "user"."user_key")
                AND ("messages"."deleted_at" IS NULL)
            )
            AND "user"."id" = "Profile"."user_id"
            AND "user"."user_key" = "Profile"."profile_key"
          ) "user" ON true
        `,
        [5],
      );
    });
  });

  it('should not be able to operate on selected expressions', () => {
    db.user.select({ selected: sql<number>`sql` }).where({
      // @ts-expect-error forbidden
      selected: 1,
    });
  });

  it('should not be able to operate on selected records', () => {
    db.user.select({ selected: () => db.user }).where({
      // @ts-expect-error forbidden
      'selected.Id': 1,
    });
  });

  it('should ignore undefined values', () => {
    const q = db.user.where({ Name: undefined });
    expectSql(q.toSQL(), `SELECT ${UserSelectAll} FROM "schema"."user" "User"`);
  });

  it('should allow expression for a column', () => {
    const q = db.user.where({
      Name: (q) => q.ref('Password'),
    });

    expectSql(
      q.toSQL(),
      `
        SELECT ${UserSelectAll} FROM "schema"."user" "User"
        WHERE "User"."name" = "User"."password"
      `,
    );
  });

  it('should allow filtering by a sub query', () => {
    const q = db.user.where({ Id: () => db.user.get('Id') });

    expectSql(
      q.toSQL(),
      `
        SELECT ${UserSelectAll}
        FROM "schema"."user" "User"
        WHERE "User"."id" = (SELECT "User"."id" FROM "schema"."user" "User" LIMIT 1)
      `,
    );
  });

  testWhere(
    (cb) => cb(db.user.all()).toSQL(),
    `SELECT ${UserSelectAll} FROM "schema"."user" "User" WHERE`,
    {
      model: db.user,
      pkey: 'Id',
      nullable: 'Picture',
      text: 'Name',
    },
  );

  testWhereExists({
    joinTo: db.user,
    pkey: 'User.Id',
    joinTarget: db.message.includeDeleted(),
    fkey: 'AuthorId',
    text: 'Text',
    selectFrom: `SELECT ${UserSelectAll} FROM "schema"."user" "User"`,
  });
});

describe('where conditions parsed from JSON', () => {
  // looks like a query, and has everything that is needed to compile it to SQL
  const makeQueryLike = () =>
    JSON.parse(
      `{
        "__isQuery": true,
        "toSQL": {},
        "prototype": {},
        "baseQuery": {},
        "table": "profile",
        "q": { "as": "alias", "and": [{ "id": 1 }], "selectShape": {} },
        "internal": {},
        "shape": {}
      }`,
    );

  it('should not treat a query-like object as a query', () => {
    const conditions = makeQueryLike();

    for (const arg of [
      conditions,
      { AND: conditions },
      { OR: [{ Id: 1 }, conditions] },
      { NOT: conditions },
    ]) {
      expect(() => db.user.where(arg).toSQL()).toThrow(
        'Unknown column toSQL provided to condition',
      );
    }
  });

  it('should not treat a query-like value of a column as a query', () => {
    expect(() => db.user.where({ Id: makeQueryLike() }).toSQL()).toThrow(
      'Unknown operator __isQuery provided to condition',
    );
  });

  it('should reject a query-like object as values of `IN`', () => {
    const message =
      'Values of `IN` must be an array, a query, or an expression';

    expect(() =>
      db.user
        .where({ IN: { columns: ['Id'], values: makeQueryLike() } })
        .toSQL(),
    ).toThrow(message);

    expect(() =>
      db.user.whereIn(['Id', 'Name'], makeQueryLike()).toSQL(),
    ).toThrow(message);
  });

  it.each(['prototype', 'baseQuery', 'ON', 'EXISTS', 'SEARCH'])(
    'should handle a condition on a column named `%s`',
    (column) => {
      const table = testDb('table', (t) => ({
        id: t.identity().primaryKey(),
        [column]: t.name('column').text(),
      }));

      expectSql(
        table
          .select('id')
          .where({ [column]: 'value' } as never)
          .toSQL(),
        `SELECT "table"."id" FROM "schema"."table" WHERE "table"."column" = $1`,
        ['value'],
      );

      // an empty `notIn` list must not permit a mutation of all records
      const all = table.where({ [column]: { notIn: [] } } as never);
      expect(() => all.update({ [column]: 'value' } as never).toSQL()).toThrow(
        'Dangerous update without conditions',
      );
      expect(() => all.delete().toSQL()).toThrow(
        'Dangerous delete without conditions',
      );
    },
  );

  it.each([
    ['ON', { joinFrom: 'User', from: 'Id', to: 'Id', op: '= 0 OR 1 =' }],
    ['EXISTS', { w: 'profile', a: [true] }],
    ['SEARCH', { vectorSQL: 'true OR true', as: 'alias' }],
  ])('should treat the key `%s` as a column', (key, item) => {
    const condition = JSON.parse(JSON.stringify({ [key]: item }));

    for (const arg of [
      condition,
      { AND: condition },
      { OR: [{ Id: 1 }, condition] },
      { NOT: condition },
    ]) {
      expect(() => db.user.where(arg).toSQL()).toThrow(
        `Unknown column ${key} provided to condition`,
      );
    }

    expectSql(
      db.user
        .select('Id')
        .where({ [key]: ['Id', '$', 'Id', '$'] } as never)
        .toSQL(),
      `
          SELECT "User"."id" "Id" FROM "schema"."user" "User"
          WHERE "User"."${key}" = $1
        `,
      [['Id', '$', 'Id', '$']],
    );
  });

  it.each([null, 1, 'string'])(
    'should reject %p as nested conditions',
    (value) => {
      for (const arg of [{ AND: value }, { OR: [value] }, { NOT: value }]) {
        expect(() => db.user.where(arg as never).toSQL()).toThrow(TypeError);
      }
    },
  );
});

// such as when an app loads both the ESM and the CommonJS build
it('should apply an internal condition created by another copy of pqb', () => {
  let other!: typeof import('./internal-condition');
  jest.isolateModules(() => {
    other = jest.requireActual('./internal-condition');
  });
  const condition = other.createInternalCondition({
    ON: ['Data', '$.name', 'Data', '$.tags[0]'],
  });

  expectSql(
    db.user
      .select('Id')
      .where(condition as never)
      .toSQL(),
    `
      SELECT "User"."id" "Id" FROM "schema"."user" "User"
      WHERE jsonb_path_query_first("User"."data", $1) = jsonb_path_query_first("User"."data", $2)
    `,
    ['$.name', '$.tags[0]'],
  );
});

describe('whereOneOf', () => {
  it('should be appended with AND and join conditions with OR', () => {
    const q = db.user.where({ Id: 1 }).whereOneOf({ Name: 'a' }, { Name: 'b' });

    expectSql(
      q.toSQL(),
      `
        SELECT ${UserSelectAll} FROM "schema"."user" "User"
        WHERE "User"."id" = $1 AND ("User"."name" = $2 OR "User"."name" = $3)
      `,
      [1, 'a', 'b'],
    );
  });

  it('should ignore empty objects', () => {
    const q = db.user.whereOneOf({}, {});

    expectSql(
      q.toSQL(),
      `
        SELECT ${UserSelectAll} FROM "schema"."user" "User"
      `,
    );
  });

  it('should accept empty and non-empty objects', () => {
    const q = db.user.whereOneOf({ Id: 1 }, {});

    expectSql(
      q.toSQL(),
      `
        SELECT ${UserSelectAll} FROM "schema"."user" "User"
        WHERE ("User"."id" = $1)
      `,
      [1],
    );
  });

  it('should allow update after whereOneOf', () => {
    db.user.whereOneOf({ Id: 1 }).update({
      Name: 'name',
    });
  });

  it('should allow delete after whereOneOf', () => {
    db.user.whereOneOf({ Id: 1 }).delete();
  });
});

describe('whereNotOneOf', () => {
  it('should be appended with AND and join conditions with OR', () => {
    const q = db.user
      .where({ Id: 1 })
      .whereNotOneOf({ Name: 'a' }, { Name: 'b' });

    expectSql(
      q.toSQL(),
      `
        SELECT ${UserSelectAll} FROM "schema"."user" "User"
        WHERE "User"."id" = $1 AND NOT ("User"."name" = $2 OR "User"."name" = $3)
      `,
      [1, 'a', 'b'],
    );
  });
});

describe('where joined columns', () => {
  const Message = db.message.includeDeleted();

  testWhere(
    (cb) =>
      cb(db.user.join(Message, (q) => q.on('AuthorId', 'User.Id'))).toSQL(),
    `SELECT ${UserSelectAllWithTable} FROM "schema"."user" "User" JOIN "schema"."message" "Message" ON "Message"."author_id" = "User"."id" WHERE `,
    {
      model: db.user,
      columnsOf: Message,
      pkey: 'Message.Id',
      nullable: 'Message.Text',
      text: 'Message.Text',
    },
  );

  testWhereExists({
    joinTo: db.user.join(Message, (q) => q.on('AuthorId', 'User.Id')),
    pkey: 'User.Id',
    joinTarget: db.profile,
    columnsOf: Message,
    fkey: 'Message.AuthorId',
    text: 'Message.Text',
    selectFrom: `SELECT ${UserSelectAllWithTable} FROM "schema"."user" "User" JOIN "schema"."message" "Message" ON "Message"."author_id" = "User"."id"`,
  });
});

describe('where sub query', () => {
  it('should handle boolean operator on aggregate sub query', () => {
    const q = db.user
      .select('Id')
      .where((q) =>
        q.messages.whereIn('Text', ['a', 'b', 'c']).count().equals(10),
      );

    expectSql(
      q.toSQL(),
      `
        SELECT "User"."id" "Id"
        FROM "schema"."user" "User" WHERE (
          SELECT count(*) = $1
          FROM "schema"."message" "messages"
          WHERE (
            "messages"."text" IN ($2, $3, $4)
            AND "messages"."author_id" = "User"."id"
            AND "messages"."message_key" = "User"."user_key"
          ) AND ("messages"."deleted_at" IS NULL)
        )
      `,
      [10, 'a', 'b', 'c'],
    );
  });

  it('should handle sub-query when using `get`', () => {
    // previously the where callback was resolved in SQL composing phase, and the `q` had an expression metadata,
    // which was turning the sub-where into a sub-query
    const q = db.user.where((q) => q.where({ Id: 1 })).get('Id');

    expectSql(
      q.toSQL(),
      `
        SELECT "User"."id" FROM "schema"."user" "User"
        WHERE ("User"."id" = $1)
        LIMIT 1
      `,
      [1],
    );
  });
});

describe('whereIn', () => {
  describe('empty whereIn', () => {
    useTestDatabase();

    it('should resolve without querying the database when no records can match', async () => {
      querySpy.mockClear();
      arraysSpy.mockClear();

      const res = await Promise.all([
        db.user.whereIn('Id', []),
        db.user.whereIn(['Id', 'Name'], []),
        db.user.whereIn({ Id: [], Name: [] }),
        db.user.where({ Name: 'Ann' }).whereIn('Id', []).orWhereIn('Id', []),
        db.user.whereIn('Id', []).count(),
        db.user.whereIn('Id', []).update({ Name: 'Bob' }),
        db.user.whereIn('Id', []).delete(),
      ]);

      expect(res).toEqual([[], [], [], [], 0, 0, 0]);
      expect([...querySpy.mock.calls, ...arraysSpy.mock.calls]).toEqual([]);
    });

    it('should query the database when a CTE or a union can change the result', async () => {
      querySpy.mockClear();
      arraysSpy.mockClear();

      await Promise.all([
        db.user.with('created', db.user.insert(UserData)).whereIn('Id', []),
        db.user.select('Id').union(db.user.select('Id')).whereIn('Id', []),
      ]);

      expect([...querySpy.mock.calls, ...arraysSpy.mock.calls]).toHaveLength(2);
      expect(await db.user.count()).toBe(1);
    });

    it('should complete a transaction after a caught `create` that selects a relation', async () => {
      await db.$transaction(async () => {
        await db.user
          .whereIn('Id', [])
          .select('Id', { posts: (q) => q.posts })
          .create(UserData)
          .catch(() => undefined);
      });

      expect(await db.user.count()).toBe(1);
    });

    it('should apply other conditions (#842)', async () => {
      await db.user.insertMany([
        { ...UserData, Name: 'Ann' },
        { ...UserData, Name: 'Bob' },
      ]);

      const q = db.user.order('Name');

      const res = await Promise.all([
        q.whereIn('Id', []).orWhere({ Name: 'Ann' }).pluck('Name'),
        q.where({ Name: 'Ann' }).orWhereIn('Id', []).pluck('Name'),
        q.where({ Name: 'Ann' }).whereNotIn('Id', []).pluck('Name'),
        q.whereNotIn('Id', []).pluck('Name'),
        q.where({ Name: 'Ann' }).orWhereNotIn('Id', []).pluck('Name'),
        q.whereNotIn('Id', []).orWhere({ Name: 'Ann' }).pluck('Name'),
      ]);

      expect(res).toEqual([
        ['Ann'],
        ['Ann'],
        ['Ann'],
        ['Ann', 'Bob'],
        ['Ann', 'Bob'],
        ['Ann', 'Bob'],
      ]);
    });
  });
});

describe.each`
  method            | whereKey     | sql
  ${'whereIn'}      | ${'in'}      | ${`SELECT FROM "schema"."user" "User" WHERE (1=1) AND "User"."id" IN ($1)`}
  ${'orWhereIn'}    | ${undefined} | ${`SELECT FROM "schema"."user" "User" WHERE (1=1) OR "User"."id" IN ($1)`}
  ${'whereNotIn'}   | ${'notIn'}   | ${`SELECT FROM "schema"."user" "User" WHERE (1=1) AND NOT "User"."id" IN ($1)`}
  ${'orWhereNotIn'} | ${undefined} | ${`SELECT FROM "schema"."user" "User" WHERE (1=1) OR NOT "User"."id" IN ($1)`}
`(
  '%method',
  ({
    method,
    whereKey,
    sql,
  }: {
    method: 'whereIn' | 'orWhereIn' | 'whereNotIn' | 'orWhereNotIn';
    whereKey?: 'in' | 'notIn';
    sql: string;
  }) => {
    it('should support Set for a column param', () => {
      const q = db.user.whereSql`1=1`[method]('Id', new Set([1])).select();

      expectSql(q.toSQL(), sql, [1]);
    });

    if (whereKey) {
      it('should support Set for a column param', () => {
        const q = db.user.whereSql`1=1`
          .where({ Id: { [whereKey]: new Set([1]) } })
          .select();

        expectSql(q.toSQL(), sql, [1]);
      });
    }
  },
);

describe('orWhere', () => {
  it('should accept multiple args and it is equivalent to multiple calls', () => {
    const q = db.user
      .where({
        Name: 'name',
        Age: 10,
      })
      .orWhere({ Id: 1, Age: 20 }, { Id: 2, Age: 30 });

    const q2 = db.user
      .where({
        Name: 'name',
        Age: 10,
      })
      .orWhere({ Id: 1, Age: 20 })
      .orWhere({ Id: 2, Age: 30 });

    const sql = q.toSQL();
    expect(sql).toEqual(q2.toSQL());

    expectSql(
      sql,
      `
        SELECT ${UserSelectAll} FROM "schema"."user" "User"
        WHERE "User"."name" = $1 AND "User"."age" = $2
           OR "User"."id" = $3 AND "User"."age" = $4
           OR "User"."id" = $5 AND "User"."age" = $6
      `,
      ['name', 10, 1, 20, 2, 30],
    );
  });

  it('should skip groups that add no condition (#850)', () => {
    expectSql(
      db.user.orWhere({ Name: undefined }).toSQL(),
      `SELECT ${UserSelectAll} FROM "schema"."user" "User"`,
    );

    expectSql(
      db.user.where({ Name: undefined }).orWhere({ Age: 20 }).toSQL(),
      `
        SELECT ${UserSelectAll} FROM "schema"."user" "User"
        WHERE "User"."age" = $1
      `,
      [20],
    );

    expectSql(
      db.user.where({ Age: 10 }).orWhere({}, { Name: undefined }).toSQL(),
      `
        SELECT ${UserSelectAll} FROM "schema"."user" "User"
        WHERE "User"."age" = $1
      `,
      [10],
    );

    expectSql(
      db.user
        .where({ Age: 10 })
        .orWhere({ Name: undefined }, { Age: 20 }, {})
        .toSQL(),
      `
        SELECT ${UserSelectAll} FROM "schema"."user" "User"
        WHERE "User"."age" = $1 OR "User"."age" = $2
      `,
      [10, 20],
    );
  });

  it('should wrap sub-wheres with parens', () => {
    const q = db.user.where((q) => q.orWhere({ Age: 20 }, { Age: 30 }), {
      Name: 'name',
      Age: 10,
    });

    expectSql(
      q.toSQL(),
      `
        SELECT ${UserSelectAll} FROM "schema"."user" "User"
        WHERE ("User"."age" = $1 OR "User"."age" = $2)
          AND "User"."name" = $3 AND "User"."age" = $4
      `,
      [20, 30, 'name', 10],
    );
  });

  it('should wrap `OR` keyword conditions with parens', () => {
    const q = db.user.where({
      OR: [{ Id: 1 }, { Id: 2 }],
      Age: 10,
    });

    expectSql(
      q.toSQL(),
      `
        SELECT ${UserSelectAll} FROM "schema"."user" "User"
        WHERE ("User"."id" = $1 OR "User"."id" = $2) AND "User"."age" = $3
      `,
      [1, 2, 10],
    );
  });
});

describe('whereExists', () => {
  it('should forbid selecting values on a type level', () => {
    const q = db.user.whereExists(db.profile, (q) => q.sum('Id'));
    assertType<typeof q, { error: 'Cannot select in whereExists' }>();

    const q2 = db.user.whereExists(() => db.profile.sum('Id'));
    assertType<typeof q2, { error: 'Cannot select in whereExists' }>();
  });

  it('should handle sub-querying', () => {
    const q = db.user.whereExists(db.profile, (q) => q.on('User.Id', 'UserId'));
    const q2 = db.user.whereExists(db.profile, (q) =>
      q.on('User.Id', 'Profile.UserId'),
    );
    const q3 = db.user.whereExists(db.profile, (q) =>
      q.on('User.Id', '=', 'Profile.UserId'),
    );

    const sql = q.toSQL();

    expectSql(
      sql,
      `
        SELECT ${UserSelectAll} FROM "schema"."user" "User"
        WHERE EXISTS (
          SELECT 1 FROM "schema"."profile" "Profile" WHERE "User"."id" = "Profile"."user_id"
        )
      `,
    );

    expect(q2.toSQL()).toEqual(sql);
    expect(q3.toSQL()).toEqual(sql);
  });

  describe('`OR` conditions (#956)', () => {
    useTestDatabase();

    // Ann has no profile
    beforeEach(async () => {
      await db.user.insert({ ...UserData, Name: 'Ann' });
      const UserId = await db.user
        .get('Id')
        .insert({ ...UserData, Name: 'Bob' });
      await db.profile.insert({ ...ProfileData, UserId, Bio: 'writer' });
    });

    it('should group conditions of the provided query', async () => {
      const profiles = db.profile
        .where({ Bio: 'actor' })
        .orWhere({ Bio: 'writer' });

      const q = db.user
        .whereExists(profiles, 'UserId', 'User.Id')
        .select('Name');

      expectSql(
        q.toSQL(),
        `
          SELECT "User"."name" "Name" FROM "schema"."user" "User"
          WHERE EXISTS (
            SELECT 1 FROM "schema"."profile" "Profile"
            WHERE "Profile"."user_id" = "User"."id"
              AND ("Profile"."bio" = $1 OR "Profile"."bio" = $2)
          )
        `,
        ['actor', 'writer'],
      );

      expect(await q).toEqual([{ Name: 'Bob' }]);
      expect(
        await db.user
          .whereNotExists(profiles, 'UserId', 'User.Id')
          .pluck('Name'),
      ).toEqual(['Ann']);
    });

    it('should group conditions of the callback', async () => {
      const q = db.user.whereExists(db.profile.where({ Bio: 'actor' }), (q) =>
        q.on('UserId', 'User.Id').orOn('ProfileKey', 'User.UserKey'),
      );

      expect(await q.pluck('Name')).toEqual([]);
    });

    it('should not add parentheses to the only condition', () => {
      const q = db.user
        .whereExists(db.profile, (q) =>
          q.on('UserId', 'User.Id').orOn('ProfileKey', 'User.UserKey'),
        )
        .select('Name');

      expectSql(
        q.toSQL(),
        `
          SELECT "User"."name" "Name" FROM "schema"."user" "User"
          WHERE EXISTS (
            SELECT 1 FROM "schema"."profile" "Profile"
            WHERE "Profile"."user_id" = "User"."id"
              OR "Profile"."profile_key" = "User"."user_key"
          )
        `,
      );
    });
  });

  describe('joins', () => {
    useTestDatabase();

    const createUserWithTaggedPost = async () => {
      const user = await db.user.create(UserData);
      const post = await db.post.create({
        ...PostData,
        UserId: user.Id,
        Title: user.UserKey,
      });
      await db.tag.create({ Tag: 'tag' });
      await db.postTag.create({ PostId: post.Id, Tag: 'tag' });
      return user;
    };

    const helper = db.post.makeHelper((post, title: string) => {
      const joined = post.where({ Title: title }).join('onePostTag');
      return joined.whereExists((q) =>
        q.postTags.where({ Tag: joined.ref('onePostTag.Tag') }),
      );
    });

    it('should preserve joins added by a helper in a relation callback', () => {
      const query = db.user
        .whereExists((q) => q.posts.useHelper(helper, 'title'))
        .select('Id');

      expectSql(
        query.toSQL(),
        `
          SELECT "User"."id" "Id" FROM "schema"."user" "User"
          WHERE EXISTS (
            SELECT 1 FROM "schema"."post" "posts"
            JOIN "schema"."post_tag" "onePostTag"
              ON "onePostTag"."post_id" = "posts"."id"
            WHERE "posts"."title" = $1
              AND EXISTS (
                SELECT 1 FROM "schema"."post_tag" "postTags"
                WHERE "postTags"."tag" = "onePostTag"."tag"
                  AND "postTags"."post_id" = "posts"."id"
              )
              AND "posts"."user_id" = "User"."id"
              AND "posts"."title" = "User"."user_key"
          )
        `,
        ['title'],
      );
    });

    it('should preserve joins for relation names and query arguments', async () => {
      const user = await createUserWithTaggedPost();

      const named = db.user.whereExists('posts', (q) =>
        q.useHelper(helper, user.UserKey),
      );
      expect(await named.pluck('Id')).toEqual([user.Id]);

      const query = db.user.whereExists(
        db.post.useHelper(helper, user.UserKey),
        'UserId',
        'Id',
      );
      expect(await query.pluck('Id')).toEqual([user.Id]);
    });

    it('should preserve joins in a CTE callback', async () => {
      const user = await createUserWithTaggedPost();
      const query = db.user
        .with('postRows', db.post.select('Id', 'UserId'))
        .whereExists('postRows', (q) =>
          q
            .join(db.postTag, 'PostId', 'postRows.Id')
            .on('UserId', 'User.Id')
            .where({ 'postTag.Tag': 'tag' }),
        )
        .select('Id');

      expectSql(
        query.toSQL(),
        `
          WITH "postRows" AS (
            SELECT "Post"."id" "Id", "Post"."user_id" "UserId"
            FROM "schema"."post" "Post"
          )
          SELECT "User"."id" "Id" FROM "schema"."user" "User"
          WHERE EXISTS (
            SELECT 1 FROM "postRows"
            JOIN "schema"."post_tag" "postTag"
              ON "postTag"."post_id" = "postRows"."Id"
            WHERE "postRows"."UserId" = "User"."id"
              AND "postTag"."tag" = $1
          )
        `,
        ['tag'],
      );
      expect(await query).toEqual([{ Id: user.Id }]);
    });
  });

  describe('`with` of the provided query (#1241)', () => {
    useTestDatabase();

    const writers = db.profile
      .with('writers', db.profile.where({ Bio: 'writer' }).select('UserId'))
      .from('writers');

    beforeEach(async () => {
      const [annId, bobId] = await db.user.pluck('Id').insertMany([
        { ...UserData, Name: 'Ann' },
        { ...UserData, Name: 'Bob' },
      ]);
      await db.profile.insertMany([
        { ...ProfileData, UserId: annId, Bio: 'actor' },
        { ...ProfileData, UserId: bobId, Bio: 'writer' },
      ]);
    });

    it('should be moved to the main query', async () => {
      const q = db.user
        .whereExists(writers, 'UserId', 'User.Id')
        .select('Name');

      expectSql(
        q.toSQL(),
        `
          WITH "writers#" AS (
            SELECT "Profile"."user_id" "UserId"
            FROM "schema"."profile" "Profile"
            WHERE "Profile"."bio" = $1
          )
          SELECT "User"."name" "Name" FROM "schema"."user" "User"
          WHERE EXISTS (
            SELECT 1 FROM "writers#" "writers"
            WHERE "writers"."UserId" = "User"."id"
          )
        `,
        ['writer'],
      );

      expect(await q).toEqual([{ Name: 'Bob' }]);
      expect(
        await db.user
          .whereNotExists(writers, 'UserId', 'User.Id')
          .pluck('Name'),
      ).toEqual(['Ann']);
    });

    it('should support an alias with the name of the table', async () => {
      const q = db.user.whereExists(writers.as('Profile'), 'UserId', 'User.Id');

      expect(await q.pluck('Name')).toEqual(['Bob']);
    });

    it('should support a callback that needs a sub-query', async () => {
      const q = db.user.whereExists(writers, (q) =>
        q.on('UserId', 'User.Id').limit(1),
      );

      expect(await q.pluck('Name')).toEqual(['Bob']);
    });

    it('should support `with` in a callback for a CTE', async () => {
      const q = db.user
        .with('profiles', db.profile.select('Id', 'UserId'))
        .whereExists('profiles', (q) =>
          q
            .with('writers', db.profile.where({ Bio: 'writer' }).select('Id'))
            .join('writers', 'writers.Id', 'profiles.Id')
            .on('UserId', 'User.Id'),
        );

      expect(await q.pluck('Name')).toEqual(['Bob']);
    });

    it('should support using the same query in another sub-query', async () => {
      const ids = writers.limit(1).select('UserId');

      for (const q of [
        db.user.whereExists(writers, 'UserId', 'User.Id').whereIn('Id', ids),
        db.user.whereExists(
          writers.whereIn('UserId', ids),
          'UserId',
          'User.Id',
        ),
      ]) {
        expect(await q.pluck('Name')).toEqual(['Bob']);
      }
    });

    it('should run a CTE once when several sub-queries use it', async () => {
      const added = db.profile
        .with(
          'added',
          db.profile.select('UserId').insert({
            ...ProfileData,
            UserId: db.user.where({ Name: 'Ann' }).get('Id'),
            Bio: 'added',
          }),
        )
        .from('added');
      const ids = added.select('UserId');

      for (const q of [
        db.user.whereExists(added, 'UserId', 'User.Id').whereIn('Id', ids),
        db.user.whereIn('Id', ids).whereExists(added, 'UserId', 'User.Id'),
      ]) {
        expect(await q.pluck('Name')).toEqual(['Ann']);
        expect(await db.profile.where({ Bio: 'added' }).delete()).toBe(1);
      }
    });

    it('should support a recursive CTE', async () => {
      const users = db.user.with('found', db.user.select('Id')).from('found');
      const found = db.user
        .withRecursive(
          'found',
          { union: 'UNION' },
          db.user.where({ Name: 'Bob' }).select('Id'),
          (q) => q.from('found').select('Id'),
        )
        .from('found');

      for (const source of [found, users.whereIn('Id', found.select('Id'))]) {
        const q = db.user.whereExists(source, 'Id', 'User.Id');

        expect(await q.pluck('Name')).toEqual(['Bob']);
      }
    });

    it('should throw when raw SQL refers to a CTE by its name', async () => {
      const profiles = db.profile.with(
        'writers',
        db.profile.where({ Bio: 'writer' }).select('UserId'),
      );
      const writersSql = sql`SELECT * FROM "writers"`;

      for (const source of [
        profiles.whereSql`"profile"."user_id" IN (${writersSql})`,
        profiles
          .fromSql((t) => ({ UserId: t.integer() }), writersSql)
          .as('found'),
        profiles
          .withSql(
            'found',
            (t) => ({ UserId: t.integer() }),
            () => writersSql,
          )
          .from('found'),
      ]) {
        await expect(
          db.user.whereExists(source as typeof profiles, 'UserId', 'User.Id'),
        ).rejects.toThrow(
          'Cannot use raw SQL in a query with CTEs that is passed to `whereExists`',
        );
      }
    });

    it('should not hide another CTE with the same name from conditions of the query', async () => {
      const profiles = db.profile
        .with('q', db.profile.select('UserId'))
        .from('q');
      const writerIds = db.profile.where({ Bio: 'writer' }).select('UserId');

      for (const ids of [
        db.profile.with('q', writerIds).from('q').select('UserId'),
        // this query is moved to a CTE that has the name `q` by default
        writerIds.update({ Bio: 'editor' }),
      ]) {
        const q = db.user.whereExists(
          profiles.whereIn('UserId', ids),
          'UserId',
          'User.Id',
        );

        expect(await q.pluck('Name')).toEqual(['Bob']);
      }
    });

    it('should work in a sub-query', async () => {
      const found = db.user
        .whereExists(writers, 'UserId', 'User.Id')
        .select('Id');

      expect(await db.user.whereIn('Id', found).pluck('Name')).toEqual(['Bob']);
    });
  });
});
