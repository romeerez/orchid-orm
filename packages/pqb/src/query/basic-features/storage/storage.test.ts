import { db, expectSql, testAdapter } from 'test-utils';
import { createDbWithAdapter } from '../../db';
import { noop } from '../../../utils';
import { Sql } from '../../sql/sql';
import { copyTableData } from '../../extra-features/copy-table-data/copy-table-data';

describe('storage', () => {
  afterAll(db.$close);

  it('should override log option', async () => {
    const q = db.user.log(false);

    const spy = jest.spyOn(q.q.logger, 'log').mockImplementation(noop);

    await q.withOptions({ log: true }, async () => {
      await q;
    });

    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('should set default schema', async () => {
    const db = createDbWithAdapter({
      adapter: testAdapter,
    });

    const table = db('table', (t) => ({
      id: t.identity().primaryKey(),
    }));

    const sql = await table.withOptions({ schema: 'from-options' }, async () =>
      table.toSQL(),
    );

    expectSql(sql, `SELECT * FROM "from-options"."table"`);
  });

  it('should not use the default schema of a previous query in `toSQL`', async () => {
    const db = createDbWithAdapter({ adapter: testAdapter });
    const table = db('table', (t) => ({
      id: t.identity().primaryKey(),
    }));

    await db.withOptions({ schema: 'previous' }, async () => table.toSQL());

    await db.withOptions({ schema: 'current' }, async () => {
      expectSql(table.truncate().toSQL(), `TRUNCATE "current"."table"`);
    });

    await db.withOptions({ schema: 'previous' }, async () => table.toSQL());

    await db.withOptions({ schema: 'current' }, async () => {
      expectSql(
        copyTableData(table, { from: 'path-to-file' }).toSQL(),
        `COPY "current"."table" FROM 'path-to-file'`,
      );
    });
  });

  it('should not use the default schema of a previous query in a sub-query of raw SQL', async () => {
    const db = createDbWithAdapter({ adapter: testAdapter });
    const user = db('user');
    const countIsNotNegative = user.or(user.count().gte(0));

    for (const query of [
      () => db.query`SELECT ${countIsNotNegative} AS value`,
      () => db.query(db.sql`SELECT ${countIsNotNegative} AS value`),
    ]) {
      await db.withOptions({ schema: 'previous' }, async () => user.toSQL());

      const { rows } = await db.withOptions({ schema: 'schema' }, query);

      expect(rows).toEqual([{ value: true }]);
    }
  });

  it('should use the default schema in `toSQL` called with an object', async () => {
    const db = createDbWithAdapter({ adapter: testAdapter });
    const table = db('table', (t) => ({
      id: t.identity().primaryKey(),
    }));

    // JSDoc of `toSQL` has this object, while its type doesn't
    const options = { values: [] } as never;

    await db.withOptions({ schema: 'current' }, async () => {
      expectSql(table.toSQL(options), `SELECT * FROM "current"."table"`);
      expectSql(table.truncate().toSQL(options), `TRUNCATE "current"."table"`);
      expectSql(
        copyTableData(table, { from: 'path-to-file' }).toSQL(options),
        `COPY "current"."table" FROM 'path-to-file'`,
      );
    });
  });

  it('should keep the default schema when SQL of another scope is built inside', async () => {
    const db = createDbWithAdapter({ adapter: testAdapter });
    const table = db('table', (t) => ({
      id: t.identity().primaryKey(),
    }));

    let innerSql!: Promise<Sql>;
    const dynamicSql = db.sql(() => {
      innerSql = db.withOptions({ schema: 'other' }, async () => table.toSQL());
      return db.sql`1`;
    });

    const sql = await db.withOptions({ schema: 'current' }, async () =>
      table.select({ value: () => dynamicSql }).toSQL(),
    );

    expectSql(sql, `SELECT 1 "value" FROM "current"."table"`);
    expectSql(await innerSql, `SELECT * FROM "other"."table"`);
  });

  describe('default schema of a query with a `before` hook', () => {
    const db = createDbWithAdapter({ adapter: testAdapter });

    it('should be separate for concurrent queries', async () => {
      const query = db('scoped_item', (t) => ({ name: t.text().primaryKey() }))
        .beforeQuery(() => Promise.resolve())
        .pluck('name');

      const read = (schema: string) =>
        db.withOptions({ schema }, async () => await query);

      await db.transaction(async () => {
        await db.query`CREATE TEMP TABLE scoped_item ON COMMIT DROP AS SELECT 'a' AS name`;
        await db.query`CREATE TABLE schema.scoped_item AS SELECT 'b' AS name`;

        const result = await Promise.all([read('pg_temp'), read('schema')]);

        await db.query`DROP TABLE schema.scoped_item`;

        expect(result).toEqual([['a'], ['b']]);
      });
    });

    it('should not be changed by a transaction that the hook runs', async () => {
      const query = db('pg_namespace', (t) => ({
        nspname: t.text().primaryKey(),
      })).beforeQuery(async () => {
        await db.transaction({ schema: 'schema' }, async () => {
          await db('user').count();
        });
      });

      expect(await query.find('schema').get('nspname')).toBe('schema');
    });

    it('should be taken from a function once, before the hook', async () => {
      let schema = 'schema';
      const getSchema = jest.fn(() => schema);
      const query = db('user').beforeQuery(() => {
        schema = 'other';
      });

      await db.withOptions({ schema: getSchema }, async () => {
        await query.count();
      });

      expect(getSchema).toHaveBeenCalledTimes(1);
    });
  });
});
