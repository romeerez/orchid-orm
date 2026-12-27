import { db, expectSql, testAdapter } from 'test-utils';
import { Db } from './db';
import { isQuery } from './query';

describe('isQuery', () => {
  it('should recognize queries', () => {
    expect(isQuery(db.user)).toBe(true);
    expect(isQuery(db.user.where({ Id: 1 }).get('Name'))).toBe(true);
  });

  it('should not recognize other values', () => {
    expect(isQuery(undefined)).toBe(false);
    expect(isQuery(null)).toBe(false);
    expect(isQuery('string')).toBe(false);
    expect(isQuery({})).toBe(false);
  });

  it('should not recognize an object parsed from JSON', () => {
    expect(isQuery(JSON.parse('{"__isQuery":true}'))).toBe(false);
    expect(isQuery(JSON.parse('{"__isQuery":true,"toSQL":{}}'))).toBe(false);
  });

  // such as when an app loads both the ESM and the CommonJS build
  it('should recognize a query of another copy of pqb', () => {
    let other!: typeof import('../index');
    jest.isolateModules(() => {
      other = jest.requireActual('../index');
    });
    const otherQuery = other
      .createDbWithAdapter({ adapter: testAdapter })('user', (t) => ({
        id: t.identity().primaryKey(),
      }))
      .as('User')
      .where({ id: 1 });

    expect(otherQuery).not.toBeInstanceOf(Db);
    expect(isQuery(otherQuery)).toBe(true);
    expectSql(
      db.user
        .select('Id')
        .where(otherQuery as never)
        .toSQL(),
      `
        SELECT "User"."id" "Id" FROM "schema"."user" "User"
        WHERE ("User"."id" = $1)
      `,
      [1],
    );
  });
});
