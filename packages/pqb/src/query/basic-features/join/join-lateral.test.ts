import { messageData } from '../../../test-utils/pqb.test-utils';
import {
  assertType,
  ChatData,
  db,
  expectSql,
  Message,
  MessageColumnsSql,
  MessageJsonBuildObject,
  sql,
  testDb,
  UserData,
  UserSelectAllWithTable,
  useTestDatabase,
} from 'test-utils';

const insertUserAndMessage = async () => {
  const authorId = await db.user.get('Id').create(UserData);
  const chatId = await db.chat.get('IdOfChat').create(ChatData);
  await db.message.create({
    ...messageData,
    AuthorId: authorId,
    ChatId: chatId,
  });
};

describe('joinLateral', () => {
  useTestDatabase();

  it('should ignore duplicated joins', () => {
    const q = db.user.joinLateral(db.message, (q) =>
      q.on('AuthorId', 'User.Id'),
    );

    expectSql(
      q.toSQL(),
      `
        SELECT ${UserSelectAllWithTable} FROM "schema"."user" "User"
        JOIN LATERAL (
          SELECT ${MessageColumnsSql}
          FROM "schema"."message" "Message"
          WHERE ("Message"."author_id" = "User"."id")
            AND ("Message"."deleted_at" IS NULL)
        ) "Message" ON true
      `,
    );
  });

  it('should join query, use joined columns in select and where', async () => {
    await insertUserAndMessage();

    const q = db.user
      .joinLateral(db.message.as('m'), (q) =>
        q
          .select('Text', 'createdAt')
          .where({ Text: messageData.Text, 'User.Name': UserData.Name })
          .on('AuthorId', 'User.Id')
          .order({ createdAt: 'DESC' }),
      )
      .select('Id', 'm.createdAt')
      .where({ 'm.Text': messageData.Text });

    assertType<Awaited<typeof q>, { Id: number; createdAt: Date }[]>();

    expectSql(
      q.toSQL(),
      `
        SELECT "User"."id" "Id", "m"."createdAt"
        FROM "schema"."user" "User"
        JOIN LATERAL (
          SELECT "m"."text" "Text", "m"."created_at" "createdAt"
          FROM "schema"."message" "m"
          WHERE ("m"."text" = $1
            AND "User"."name" = $2
            AND "m"."author_id" = "User"."id")
            AND ("m"."deleted_at" IS NULL)
          ORDER BY "m"."created_at" DESC
        ) "m" ON true
        WHERE "m"."Text" = $3
      `,
      [messageData.Text, UserData.Name, messageData.Text],
    );

    const data = await q;
    expect(data).toEqual([
      {
        Id: expect.any(Number),
        createdAt: expect.any(Date),
      },
    ]);
  });

  it('should join and select a full record', async () => {
    await insertUserAndMessage();

    const q = db.user
      .joinLateral(db.message.as('m'), (q) =>
        q.on('AuthorId', 'User.Id').order({ createdAt: 'DESC' }),
      )
      .select('Id', 'm.*');

    assertType<Awaited<typeof q>, { Id: number; m: Message }[]>();

    expectSql(
      q.toSQL(),
      `
        SELECT "User"."id" "Id", ${MessageJsonBuildObject('m')}
        FROM "schema"."user" "User"
        JOIN LATERAL (
          SELECT ${MessageColumnsSql}
          FROM "schema"."message" "m"
          WHERE ("m"."author_id" = "User"."id")
            AND ("m"."deleted_at" IS NULL)
          ORDER BY "m"."created_at" DESC
        ) "m" ON true
      `,
    );

    const data = await q;
    expect(data).toEqual([
      {
        Id: expect.any(Number),
        m: {
          Id: expect.any(Number),
          MessageKey: messageData.MessageKey,
          AuthorId: expect.any(Number),
          ChatId: expect.any(Number),
          Text: messageData.Text,
          Decimal: null,
          Active: null,
          DeletedAt: null,
          updatedAt: expect.any(Date),
          createdAt: expect.any(Date),
        },
      },
    ]);
  });

  it('should include only the selected columns in the full record of a table joined to itself', async () => {
    const Id = await db.user.get('Id').create(UserData);

    const q = db.user
      .joinLateral(db.user.as('other'), (q) =>
        q.select('Name').on('Id', 'User.Id'),
      )
      .select('Id', { other: 'other.*' });

    expectSql(
      q.toSQL(),
      `
        SELECT "User"."id" "Id", row_to_json("other".*) "other"
        FROM "schema"."user" "User"
        JOIN LATERAL (
          SELECT "other"."name" "Name"
          FROM "schema"."user" "other"
          WHERE "other"."id" = "User"."id"
        ) "other" ON true
      `,
    );

    const res = await q;

    assertType<typeof res, { Id: number; other: { Name: string } }[]>();

    expect(res).toEqual([{ Id, other: { Name: UserData.Name } }]);
  });

  describe('columns of another table in the full record', () => {
    const author = testDb(
      'user',
      (t) => ({
        id: t.identity().primaryKey(),
        name: t.text(),
        age: t.decimal().nullable(),
      }),
      undefined,
      {
        schema: () => 'schema',
        computed: (q) => ({
          isAdult: q.computeAtRuntime(['age'], (row) => Number(row.age) >= 18),
        }),
      },
    ).as('author');

    beforeEach(async () => {
      await insertUserAndMessage();
      await db.user.where({ Name: UserData.Name }).update({ Age: 18 });
    });

    it('should include the full record of that table', async () => {
      const q = db.message
        .joinLateral(db.message.as('other'), (q) =>
          q
            .on('Id', 'Message.Id')
            .join(author, 'author.id', 'other.AuthorId')
            .select('Decimal', 'author.*'),
        )
        .select({ other: 'other.*' });

      expectSql(
        q.toSQL(),
        `
          SELECT CASE WHEN to_jsonb("other") IS NULL THEN NULL ELSE json_build_object(
            'Decimal', "other"."Decimal"::text,
            'author', "other"."author"
          ) END "other"
          FROM "schema"."message" "Message"
          JOIN LATERAL (
            SELECT
              "other"."decimal" "Decimal",
              CASE WHEN to_jsonb("author") IS NULL THEN NULL ELSE json_build_object(
                'id', "author"."id",
                'name', "author"."name",
                'age', "author"."age"::text
              ) END "author"
            FROM "schema"."message" "other"
            JOIN "schema"."user" "author" ON "author"."id" = "other"."author_id"
            WHERE ("other"."id" = "Message"."id")
              AND ("other"."deleted_at" IS NULL)
          ) "other" ON true
          WHERE ("Message"."deleted_at" IS NULL)
        `,
      );

      expect(await q).toEqual([
        {
          other: {
            Decimal: null,
            author: { id: expect.any(Number), name: UserData.Name, age: '18' },
          },
        },
      ]);
    });

    it('should include the full record of that table in a union', async () => {
      const none = db.message
        .where({ Id: 0 })
        .join(author, 'author.id', 'Message.AuthorId')
        .select('Decimal', 'author.*');

      const q = db.user
        .joinLateral(db.message, (q) =>
          q
            .join(author, 'author.id', 'Message.AuthorId')
            .select('Decimal', 'author.*')
            .unionAll(none),
        )
        .select('Message.*');

      expect(await q).toEqual([
        {
          Message: {
            Decimal: null,
            author: { id: expect.any(Number), name: UserData.Name, age: '18' },
          },
        },
      ]);
    });

    it('should include a column selected together with a runtime computed column that depends on it', async () => {
      const q = db.message
        .joinLateral(db.message.as('other'), (q) =>
          q
            .on('Id', 'Message.Id')
            .join(author, 'author.id', 'other.AuthorId')
            .select('Decimal', 'author.age', 'author.isAdult'),
        )
        .select({ other: 'other.*' });

      expect(await q).toEqual([{ other: { Decimal: null, age: '18' } }]);
    });
  });

  it('should not compute aliased `selectSql` and computed columns again', async () => {
    const User = testDb(
      'user',
      (t) => ({
        id: t.identity().primaryKey(),
        name: t.text().selectSql((column) => sql`${column} || '!'`),
      }),
      undefined,
      {
        schema: () => 'schema',
        computed: (q) => ({
          upper: sql`upper(${q.column('name')})`.type((t) => t.text()),
        }),
      },
    );

    await db.user.create({ ...UserData, Name: 'name' });

    const q = User.joinLateral(User.as('other'), (q) =>
      q.select({ marked: 'name', loud: 'user.upper' }).on('id', 'user.id'),
    )
      .select('other.marked', 'other.loud', { other: 'other.*' })
      .where({ 'other.loud': 'NAME' })
      .order('other.marked');

    expectSql(
      q.toSQL(),
      `
        SELECT "other"."marked", "other"."loud", row_to_json("other".*) "other"
        FROM "schema"."user"
        JOIN LATERAL (
          SELECT
            ("other"."name" || '!') "marked",
            (upper("user"."name")) "loud"
          FROM "schema"."user" "other"
          WHERE "other"."id" = "user"."id"
        ) "other" ON true
        WHERE "other"."loud" = $1
        ORDER BY "other"."marked" ASC
      `,
      ['NAME'],
    );

    expect(await q).toEqual([
      {
        marked: 'name!',
        loud: 'NAME',
        other: { marked: 'name!', loud: 'NAME' },
      },
    ]);
  });

  it('should join a query returned by a function', () => {
    const q = db.user
      .joinLateral(
        () => db.message.as('m'),
        (q) => q.on('AuthorId', 'User.Id'),
      )
      .select('Id', 'm.Text');

    assertType<Awaited<typeof q>, { Id: number; Text: string }[]>();

    expectSql(
      q.toSQL(),
      `
        SELECT "User"."id" "Id", "m"."Text"
        FROM "schema"."user" "User"
        JOIN LATERAL (
          SELECT ${MessageColumnsSql}
          FROM "schema"."message" "m"
          WHERE ("m"."author_id" = "User"."id")
            AND ("m"."deleted_at" IS NULL)
        ) "m" ON true
      `,
    );
  });

  it('should join different `with` queries by their names', async () => {
    await db.user.insertMany([
      { ...UserData, Name: 'first' },
      { ...UserData, Name: 'second' },
    ]);

    const q = db.user
      .with('one', db.user.where({ Name: 'first' }).select('Name'))
      .with('two', db.user.where({ Name: 'second' }).select('Name'))
      .joinLateral('one', (q) => q.as('a'))
      .joinLateral('two', (q) => q.as('b'))
      .select({ a: 'a.Name', b: 'b.Name' })
      .limit(1);

    expect(await q).toEqual([{ a: 'first', b: 'second' }]);
  });

  it('should make joined columns nullable for leftJoinLateral', () => {
    const q = db.user
      .leftJoinLateral(db.message.as('m'), (q) => q)
      .select('Id', 'm.Text');

    assertType<Awaited<typeof q>, { Id: number; Text: string | null }[]>();

    expectSql(
      q.toSQL(),
      `
        SELECT "User"."id" "Id", "m"."Text"
        FROM "schema"."user" "User"
        LEFT JOIN LATERAL (
          SELECT ${MessageColumnsSql}
          FROM "schema"."message" "m"
          WHERE ("m"."deleted_at" IS NULL)
        ) "m" ON true
      `,
    );
  });

  it('should make joined table object nullable for leftJoinLateral', () => {
    const q = db.user
      .leftJoinLateral(db.message.as('m'), (q) => q)
      .select('Id', 'm.*');

    assertType<Awaited<typeof q>, { Id: number; m: Message | undefined }[]>();

    expectSql(
      q.toSQL(),
      `
        SELECT "User"."id" "Id", ${MessageJsonBuildObject('m')}
        FROM "schema"."user" "User"
        LEFT JOIN LATERAL (
          SELECT ${MessageColumnsSql}
          FROM "schema"."message" "m"
          WHERE ("m"."deleted_at" IS NULL)
        ) "m" ON true
      `,
    );
  });
});
