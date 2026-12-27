import { expectQueryNotMutated } from '../../../test-utils/pqb.test-utils';
import { db, expectSql, testDb, UserSelectAll } from 'test-utils';

describe('order', () => {
  it('should add order by column ASC when string is provided', () => {
    const q = db.user.all();

    expectSql(
      q.order('Id', 'Name').toSQL(),
      `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          ORDER BY "User"."id" ASC, "User"."name" ASC
        `,
    );

    expectQueryNotMutated(q);
  });

  it('should handle object parameter', () => {
    const q = db.user.all();

    expectSql(
      q.order({ Id: 'ASC', Name: 'DESC' }).toSQL(),
      `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          ORDER BY "User"."id" ASC, "User"."name" DESC
        `,
    );

    expectSql(
      q
        .order({
          Id: 'ASC NULLS FIRST',
          Name: 'DESC NULLS LAST',
        })
        .toSQL(),
      `
          SELECT ${UserSelectAll} FROM "schema"."user" "User"
          ORDER BY "User"."id" ASC NULLS FIRST, "User"."name" DESC NULLS LAST
        `,
    );

    expectQueryNotMutated(q);
  });

  it.each([
    ['id" ASC, (select 1) --', '"User"."id"" ASC, (select 1) --"'],
    ['User.id" ASC, (select 1) --', '"User"."id"" ASC, (select 1) --"'],
    ['u".id"', '"u"""."id"""'],
    ['u".*', '"u"""."*"'],
  ])('escapes dynamic order field %s', (field, columnSql) => {
    const q = db.user.select('Id');

    for (const query of [
      q.order({ [field]: 'ASC' }),
      // @ts-expect-error runtime input must be escaped despite invalid types
      q.order(field),
    ]) {
      expectSql(
        query.order('Id').toSQL(),
        `SELECT "User"."id" "Id" FROM "schema"."user" "User"
         ORDER BY ${columnSql} ASC, "User"."id" ASC`,
      );
    }
  });

  it('should use the default direction for an empty value', () => {
    expectSql(
      db.user
        .select('Id')
        .order({ Id: undefined, Name: '' } as never)
        .toSQL(),
      `
        SELECT "User"."id" "Id" FROM "schema"."user" "User"
        ORDER BY "User"."id" ASC, "User"."name" ASC
      `,
    );
  });

  it.each(['asc', 'desc nulls first', 'aSc NuLlS LaSt'])(
    'should accept the valid direction `%s` that is not in `SortDir`',
    (dir) => {
      expectSql(
        db.user
          .select('Id')
          .order({ Id: dir } as never)
          .toSQL(),
        `
          SELECT "User"."id" "Id" FROM "schema"."user" "User"
          ORDER BY "User"."id" ${dir}
        `,
      );
    },
  );

  it.each([
    'ASC, (select 1) --',
    'ASC\n',
    ' ASC',
    'NULLS FIRST',
    1,
    {},
    ['DESC'],
  ])('should reject an invalid direction %j', (dir) => {
    const order = { Id: dir } as never;
    const message = 'Invalid sort direction';

    expect(() => db.user.order(order).toSQL()).toThrow(message);
    expect(() =>
      db.user.select({ count: (q) => q.count('Id', { order }) }).toSQL(),
    ).toThrow(message);
    expect(() =>
      db.user
        .select({ count: (q) => q.count('*', { over: { order } }) })
        .toSQL(),
    ).toThrow(message);
    expect(() =>
      db.user
        .search({ in: 'Name', query: 'query', order: { dir: dir as never } })
        .toSQL(),
    ).toThrow(message);
  });

  it('adds order with raw sql', () => {
    const q = db.user.all();
    expectSql(
      q.order(testDb.sql`id ASC NULLS FIRST`).toSQL(),
      `
        SELECT ${UserSelectAll} FROM "schema"."user" "User"
        ORDER BY id ASC NULLS FIRST
      `,
    );
    expectQueryNotMutated(q);
  });

  it('should be able to order by a selected value in a sub-query', () => {
    const q = db.user
      .select({
        avg: () => db.user.avg('Id'),
      })
      .order('avg');

    expectSql(
      q.toSQL(),
      `
          SELECT (SELECT avg("User"."id") FROM "schema"."user" "User") "avg"
          FROM "schema"."user" "User"
          ORDER BY "avg" ASC
        `,
    );
  });

  it('should disallow ordering by sub-selected json object or arrays', () => {
    db.user
      .select({
        obj: () => db.user.take(),
      })
      // @ts-expect-error should disallow ordering by object
      .order('obj.name')
      // @ts-expect-error should disallow ordering by object
      .order('obj');

    db.user
      .select({
        arr: () => db.user.all(),
      })
      // @ts-expect-error should disallow ordering by array
      .order('arr');
  });

  it('should not prefix the column when it is customly selected', () => {
    const q = db.user.select({ Name: 'Id' }).order('Name');

    expectSql(
      q.toSQL(),
      `
          SELECT "User"."id" "Name" FROM "schema"."user" "User"
          ORDER BY "Name" ASC
        `,
    );
  });

  it('escapes a selected column alias in order', () => {
    const q = db.user.select({ 'sort"key': 'Id' }).order('sort"key');

    expectSql(
      q.toSQL(),
      `SELECT "User"."id" "sort""key" FROM "schema"."user" "User"
       ORDER BY "sort""key" ASC`,
    );
  });

  it('should order by relation single record column, it is implicitly joined', () => {
    const q = db.user
      .select({
        profile: (q) => q.profile.select('Bio'),
      })
      .order('profile.Bio');

    expectSql(
      q.toSQL(),
      `
          SELECT row_to_json("profile".*) "profile"
          FROM "schema"."user" "User"
          LEFT JOIN LATERAL (
            SELECT "profile"."bio" "Bio"
            FROM "schema"."profile"
            WHERE "profile"."user_id" = "User"."id"
              AND "profile"."profile_key" = "User"."user_key"
          ) "profile" ON true
          ORDER BY "profile"."Bio" ASC
        `,
    );
  });

  it('should order by a relation value selected under a table column name', () => {
    const q = db.user
      .select({ Id: (q) => q.profile.get('Bio') })
      .order({ Id: 'ASC NULLS FIRST' });

    expectSql(
      q.toSQL(),
      `
          SELECT "Id"."Id" "Id"
          FROM "schema"."user" "User"
          LEFT JOIN LATERAL (
            SELECT array["profile"."bio"] "Id"
            FROM "schema"."profile"
            WHERE "profile"."user_id" = "User"."id"
              AND "profile"."profile_key" = "User"."user_key"
          ) "Id" ON true
          ORDER BY "Id"."Id"[1] ASC NULLS FIRST
        `,
    );
  });
});

describe('orderSql', () => {
  it('adds order with raw sql template literal', () => {
    const q = db.user.all();

    expectSql(
      q.orderSql`id ASC NULLS FIRST`.toSQL(),
      `
        SELECT ${UserSelectAll} FROM "schema"."user" "User"
        ORDER BY id ASC NULLS FIRST
      `,
    );
    expectQueryNotMutated(q);
  });
});
