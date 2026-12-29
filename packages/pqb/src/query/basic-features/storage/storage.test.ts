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

  it('should not add the default schema to names of CTEs', async () => {
    const db = createDbWithAdapter({ adapter: testAdapter });
    const table = db('table', (t) => ({ id: t.identity().primaryKey() }));
    const query = table.with('cte', table.select('id'));
    const cteSql = `"cte" AS (SELECT "table"."id" FROM "current"."table")`;

    await db.withOptions({ schema: 'current' }, async () => {
      const from = query.from('cte');
      expectSql(from.toSQL(), `WITH ${cteSql} SELECT * FROM "cte"`);
      expectSql(
        from.withSchema(undefined).toSQL(),
        `WITH ${cteSql} SELECT * FROM "cte"`,
      );
      expectSql(
        query.from(['cte']).select('cte.id').toSQL(),
        `WITH ${cteSql} SELECT "cte"."id" FROM "cte"`,
      );

      expectSql(
        query
          .with('nested', (q) =>
            q
              .with('cte', table.select('id'))
              .clear('with')
              .from('cte')
              .select('id'),
          )
          .from('nested')
          .toSQL(),
        `
          WITH ${cteSql}, "nested" AS (SELECT "cte"."id" FROM "cte")
          SELECT * FROM "nested"
        `,
      );

      const withSiblings = query
        .with('sibling', (q) => q.from('cte').select('id'))
        .select('id');
      expectSql(
        table.with('outer', withSiblings).from('outer').toSQL(),
        `
          WITH
            ${cteSql},
            "sibling" AS (SELECT "cte"."id" FROM "cte"),
            "outer" AS (SELECT "table"."id" FROM "current"."table")
          SELECT * FROM "outer"
        `,
      );

      const ids = query.from('cte').select('id');
      expectSql(
        table
          .whereIn('id', table.whereIn('id', ids).select('id'))
          .whereIn('id', ids)
          .toSQL(),
        `
          WITH ${cteSql}
          SELECT * FROM "current"."table"
          WHERE "table"."id" IN (
            SELECT "table"."id" FROM "current"."table"
            WHERE "table"."id" IN (
              WITH ${cteSql} SELECT "cte"."id" FROM "cte"
            )
          ) AND "table"."id" IN (SELECT "cte"."id" FROM "cte")
        `,
      );

      expectSql(
        table
          .withRecursive('tree', { union: 'UNION' }, table.select('id'), (q) =>
            q.from('tree').select('id').where({ id: 1 }),
          )
          .from('tree')
          .toSQL(),
        `
          WITH RECURSIVE "tree" AS (
            (SELECT "table"."id" FROM "current"."table")
            UNION
            (SELECT "tree"."id" FROM "tree" WHERE "tree"."id" = $1)
          )
          SELECT * FROM "tree"
        `,
        [1],
      );

      // `WITH RECURSIVE` is for all CTEs, so "outer" can read "cte" that is declared after it
      const fromCte = query.from('cte').select('id').clear('with');
      const fromTree = table
        .withRecursive('tree', { union: 'UNION' }, table.select('id'), (q) =>
          q.from('tree').select('id'),
        )
        .from('tree')
        .select('id');
      expectSql(
        table
          .with('nodes', fromTree)
          .with('outer', fromCte)
          .with('cte', table.select('id'))
          .from('outer')
          .toSQL(),
        `
          WITH RECURSIVE "tree" AS (
            (SELECT "table"."id" FROM "current"."table")
            UNION
            (SELECT "tree"."id" FROM "tree")
          ),
          "nodes" AS (SELECT "tree"."id" FROM "tree"),
          "outer" AS (SELECT "cte"."id" FROM "cte"),
          ${cteSql}
          SELECT * FROM "outer"
        `,
      );

      expectSql(
        query.joinLateral('cte', (q) => q.as('joined')).toSQL(),
        `
          WITH ${cteSql}
          SELECT "table".* FROM "current"."table"
          JOIN LATERAL (SELECT * FROM "cte" "joined") "joined" ON true
        `,
      );
      expectSql(
        query
          .joinLateral('cte', (q) =>
            q.as('joined').whereExists(q.where({ id: 1 }), true),
          )
          .toSQL(),
        `
          WITH ${cteSql}
          SELECT "table".* FROM "current"."table"
          JOIN LATERAL (
            SELECT * FROM "cte" "joined"
            WHERE EXISTS (SELECT 1 FROM "cte" WHERE true AND "cte"."id" = $1)
          ) "joined" ON true
        `,
        [1],
      );
      expectSql(
        query.join('cte', (q) => q.limit(1)).toSQL(),
        `
          WITH ${cteSql}
          SELECT "table".* FROM "current"."table"
          JOIN LATERAL (SELECT * FROM "cte" LIMIT $1) "cte" ON true
        `,
        [1],
      );
    });
  });

  it('should qualify write targets with the default schema when reading a CTE', async () => {
    const db = createDbWithAdapter({ adapter: testAdapter });
    const table = db('table', (t) => ({ id: t.identity().primaryKey() }));

    await db.withOptions({ schema: 'current' }, async () => {
      expectSql(
        table
          .with('cte', table.select('id'))
          .from('cte')
          .all()
          .delete()
          .toSQL(),
        `
          WITH "cte" AS (SELECT "table"."id" FROM "current"."table")
          DELETE FROM "current"."table" "cte"
        `,
      );

      const query = table.as('t').with('table', table);
      const changes = {
        'INSERT INTO "current"."table"("id") VALUES ($1)': query.joinLateral(
          'table',
          (q) => q.select('id').create({ id: 1 }),
        ),
        'UPDATE "current"."table" SET "id" = $1': query.joinLateral(
          'table',
          (q) => q.all().select('id').update({ id: 1 }),
        ),
        'DELETE FROM "current"."table" WHERE "table"."id" = $1': query.join(
          'table',
          (q) => q.where({ id: 1 }).select('id').delete(),
        ),
      };
      for (const [changeSql, q] of Object.entries(changes)) {
        expectSql(
          q.toSQL(),
          `
            WITH
              "table" AS (SELECT * FROM "current"."table"),
              "q" AS (${changeSql} RETURNING "table"."id")
            SELECT "t".* FROM "current"."table" "t"
            JOIN LATERAL (SELECT "q"."id" FROM "q") "table" ON true
          `,
          [1],
        );
      }
    });
  });

  it('should add the default schema to a table with the name of a CTE that is not visible', async () => {
    const db = createDbWithAdapter({ adapter: testAdapter });
    const table = db('table', (t) => ({ id: t.identity().primaryKey() }));

    await db.withOptions({ schema: 'current' }, async () => {
      // "table" is declared after "copy"
      expectSql(
        table
          .with(
            'copy',
            table
              .with('table', table.select('id'))
              .from('table')
              .select('id')
              .clear('with'),
          )
          .with('table', table.select('id'))
          .from('copy')
          .toSQL(),
        `
          WITH
            "copy" AS (SELECT "table"."id" FROM "current"."table"),
            "table" AS (SELECT "table"."id" FROM "current"."table")
          SELECT * FROM "copy"
        `,
      );
    });
  });

  it('should add the default schema to a table with the name of a removed CTE', async () => {
    const db = createDbWithAdapter({ adapter: testAdapter });
    const table = db('table', (t) => ({ id: t.identity().primaryKey() }));
    const query = table.with('table', table.select('id'));

    await db.withOptions({ schema: 'current' }, async () => {
      for (const q of [
        query.clear('with').from('table'),
        query.from('table').clear('with'),
      ]) {
        expectSql(q.toSQL(), `SELECT * FROM "current"."table"`);
      }

      expectSql(
        query.from(['table']).select('table.id').clear('with').toSQL(),
        `SELECT "table"."id" FROM "current"."table"`,
      );
      expectSql(
        query
          .joinLateral('table', (q) => q.as('joined'))
          .clear('with')
          .toSQL(),
        `
          SELECT "table".* FROM "current"."table"
          JOIN LATERAL (SELECT * FROM "current"."table" "joined") "joined" ON true
        `,
      );
      expectSql(
        query
          .joinLateral('table', (q) => q.from('table').as('joined'))
          .clear('with')
          .toSQL(),
        `
          SELECT "table".* FROM "current"."table"
          JOIN LATERAL (SELECT * FROM "current"."table") "joined" ON true
        `,
      );
    });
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

  it('should keep CTEs of a query in raw SQL', async () => {
    const db = createDbWithAdapter({ adapter: testAdapter });
    const user = db('user', (t) => ({ id: t.identity().primaryKey() }));
    const fromCte = user.with('found', user.select('id')).from('found');
    const countIsNotNegative = user.or(fromCte.count().gte(0));

    for (const query of [
      () => db.query`SELECT ${countIsNotNegative} AS value`,
      () => db.query(db.sql`SELECT ${countIsNotNegative} AS value`),
    ]) {
      const { rows } = await db.withOptions({ schema: 'schema' }, query);

      expect(rows).toEqual([{ value: true }]);
    }
  });

  it('should call a schema function once, when a table needs the default schema', async () => {
    const db = createDbWithAdapter({ adapter: testAdapter });
    const user = db('user', (t) => ({ id: t.identity().primaryKey() }));
    const countIsNotNegative = user.or(user.count().gte(0));
    const getSchema = jest.fn(() => 'schema');

    await db.withOptions({ schema: getSchema }, async () => {
      const userWithSchema = user.withSchema('schema');
      await db.query`SELECT ${userWithSchema.or(userWithSchema.count().gte(0))}`;

      const fromCte = userWithSchema
        .with('user', userWithSchema.select('id'))
        .from('user')
        .select('id');
      userWithSchema.whereIn('id', fromCte).toSQL();
      expect(getSchema).not.toHaveBeenCalled();

      await db.query`SELECT ${countIsNotNegative}, ${countIsNotNegative}`;
      expect(getSchema).toHaveBeenCalledTimes(1);
    });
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
