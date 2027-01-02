import { expectSql, getDb, resetDb, toLine } from '../rake-db.test-utils';

const db = getDb();

const testUpAndDown = async (
  fn: (action: 'createView' | 'dropView') => Promise<void>,
  expectUp: () => void,
  expectDown: () => void,
) => {
  resetDb(true);
  await fn('createView');
  expectUp();

  resetDb(false);
  await fn('createView');
  expectDown();

  resetDb(true);
  await fn('dropView');
  expectDown();

  resetDb(false);
  await fn('dropView');
  expectUp();
};

describe('create and drop view', () => {
  it('should interpolate SQL parameters because pg does not support binding params for modifying schema', async () => {
    await db.createView('name', `1 + ${2}`);

    expectSql(`
      CREATE VIEW "name" WITH ( security_invoker = true ) AS (1 + 2)
    `);
  });

  it('should create and drop view', async () => {
    await testUpAndDown(
      (action) => db[action]('name', 'sql'),
      () =>
        expectSql(`
          CREATE VIEW "name" WITH ( security_invoker = true ) AS (sql)
        `),
      () =>
        expectSql(`
          DROP VIEW "name"
        `),
    );
  });

  it('should create view from SQL that ends with a semicolon', async () => {
    resetDb(true);

    await db.createView('name', 'SELECT 1;');

    expectSql(`
      CREATE VIEW "name" WITH ( security_invoker = true ) AS (SELECT 1)
    `);
  });

  it('should preserve the line break after a comment that ends with a semicolon', async () => {
    resetDb(true);

    await db.createView('name', 'SELECT 1 -- note;\n');

    expectSql(
      `CREATE VIEW "name" WITH ( security_invoker = true ) AS (SELECT 1 -- note\n)`,
    );
  });

  it('should pick up schema from the config', async () => {
    jest.spyOn(db.adapter, 'getSchema').mockReturnValueOnce('schema');

    await testUpAndDown(
      (action) => db[action]('schema.name', 'sql'),
      () =>
        expectSql(`
          CREATE VIEW "schema"."name" WITH ( security_invoker = true ) AS (sql)
        `),
      () =>
        expectSql(`
          DROP VIEW "schema"."name"
        `),
    );

    jest.resetAllMocks();
  });

  it('should create and drop view withing a schema', async () => {
    await testUpAndDown(
      (action) => db[action]('schema.name', 'sql'),
      () =>
        expectSql(`
          CREATE VIEW "schema"."name" WITH ( security_invoker = true ) AS (sql)
        `),
      () =>
        expectSql(`
          DROP VIEW "schema"."name"
        `),
    );
  });

  it('should create and drop view with options', async () => {
    await testUpAndDown(
      (action) =>
        db[action](
          'name',
          {
            createOrReplace: true,
            dropIfExists: true,
            dropMode: 'CASCADE',
            temporary: true,
            recursive: true,
            columns: ['one', 'two'],
            checkOption: 'LOCAL',
            securityBarrier: true,
            securityInvoker: true,
          },
          'sql',
        ),
      () =>
        expectSql(
          toLine(`
            CREATE OR REPLACE TEMPORARY RECURSIVE VIEW "name"
            ("one", "two")
            WITH (
              check_option = 'LOCAL',
              security_barrier = true,
              security_invoker = true
            )
            AS (sql)
          `),
        ),
      () =>
        expectSql(`
          DROP VIEW IF EXISTS "name" CASCADE
        `),
    );
  });

  it('should default view options to security invoker when with options are omitted', async () => {
    await testUpAndDown(
      (action) =>
        db[action](
          'name',
          {
            createOrReplace: true,
            dropIfExists: true,
            dropMode: 'CASCADE',
            temporary: true,
            recursive: true,
            columns: ['one', 'two'],
          },
          'sql',
        ),
      () =>
        expectSql(
          toLine(`
            CREATE OR REPLACE TEMPORARY RECURSIVE VIEW "name"
            ("one", "two")
            WITH ( security_invoker = true )
            AS (sql)
          `),
        ),
      () =>
        expectSql(`
          DROP VIEW IF EXISTS "name" CASCADE
        `),
    );
  });

  it('should allow opting out from security invoker views', async () => {
    await testUpAndDown(
      (action) =>
        db[action](
          'name',
          {
            securityInvoker: false,
          },
          'sql',
        ),
      () =>
        expectSql(`
          CREATE VIEW "name" AS (sql)
        `),
      () =>
        expectSql(`
          DROP VIEW "name"
        `),
    );
  });

  it('should not add security invoker when it is explicitly disabled with other with options', async () => {
    await testUpAndDown(
      (action) =>
        db[action](
          'name',
          {
            checkOption: 'LOCAL',
            securityBarrier: true,
            securityInvoker: false,
          },
          'sql',
        ),
      () =>
        expectSql(
          toLine(`
            CREATE VIEW "name"
            WITH (
              check_option = 'LOCAL',
              security_barrier = true
            )
            AS (sql)
          `),
        ),
      () =>
        expectSql(`
          DROP VIEW "name"
        `),
    );
  });
});
