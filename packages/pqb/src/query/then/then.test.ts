import {
  assertType,
  db,
  PostData,
  sql,
  testAdapter,
  testDb,
  UserData,
  UserDefaultSelect,
  useTestDatabase,
} from 'test-utils';
import { MAX_BINDING_PARAMS } from '../sql/sql-constants';
import {
  QueryResultRow,
  TransactionAdapterClass,
} from '../../adapters/adapter';
import { createDbWithAdapter } from '../db';
import { NotFoundError, QueryError } from '../errors';
import { noop } from '../../utils';
import { AsyncState } from '../basic-features/storage/storage';
import { testTransaction } from '../../testTransaction';

const setMaxBindingParams = (value: number) => {
  (MAX_BINDING_PARAMS as unknown as { value: number }).value = value;
};

jest.mock('../sql/sql-constants', () => ({
  // Behold the power of JS coercions
  MAX_BINDING_PARAMS: {
    value: 10,
    toString() {
      return this.value;
    },
  },
}));

describe('then', () => {
  useTestDatabase();

  describe('catch', () => {
    it('should catch error', async () => {
      const err = await db.user
        .select({
          column: testDb.sql`koko`.type((t) => t.boolean()),
        })
        .catch((err) => {
          expect(err.message).toBe(`column "koko" does not exist`);
          expect(err.cause.stack).toContain('then.test.ts');
          return 'err' as const;
        });

      assertType<typeof err, { column: boolean }[] | 'err'>();

      expect(err).toBe('err');
    });

    it('should not prevent the query from executing', async () => {
      const fn = jest.fn();

      const user = await db.user.create(UserData).catch(fn);

      expect(user.Name).toBe(UserData.Name);
      expect(fn).not.toHaveBeenCalled();
    });

    it('should not mutate the query', async () => {
      await db.user.catch(() => 'ok');

      expect(db.user.q.catch).toBe(undefined);
    });

    it('should catch error in transaction using save-points', async () => {
      const transactionCatch = jest.fn(() => {
        throw new Error('should not be called');
      });

      const res = await db
        .$transaction(async () => {
          const failedThenResult = await db.user
            .get('invalid' as 'Name')
            .recoverable()
            .then(() => {
              throw new Error('should not be called');
            })
            .catch(() => 'caught');

          const failedCatchResult = await db.user
            .get('invalid' as 'Name')
            .catch(() => 'caught');

          const subsequentQueryResult = await db.$query`SELECT 'ok' ok`;

          return {
            failedThenResult,
            failedCatchResult,
            subsequentQueryResult: subsequentQueryResult.rows[0],
          };
        })
        .catch(transactionCatch);

      expect(transactionCatch).not.toHaveBeenCalled();

      assertType<
        typeof res,
        {
          failedThenResult: string;
          failedCatchResult: string;
          subsequentQueryResult: QueryResultRow;
        }
      >();

      expect(res).toEqual({
        failedThenResult: 'caught',
        failedCatchResult: 'caught',
        subsequentQueryResult: { ok: 'ok' },
      });
    });

    it('should give the savepoints of caught queries of instances sharing the adapter different names', async () => {
      const savepoint = jest.spyOn(
        TransactionAdapterClass.prototype,
        'savepoint',
      );
      // transactions of other instances nest on the connection of the test transaction
      for (let i = 0; i < 2; i++) {
        const instance = createDbWithAdapter({ adapter: testAdapter });
        await instance.transaction(() =>
          instance('user', (t) => ({ id: t.identity().primaryKey() }))
            .count()
            .catch(noop),
        );
      }

      // the savepoints of the transactions are named with `t`
      const names = savepoint.mock.calls
        .map(([name]) => name)
        .filter((name) => name.startsWith('s'));
      savepoint.mockRestore();
      expect(names).toHaveLength(2);
      expect(names[0]).not.toBe(names[1]);
    });

    describe('mutation with a selected relation', () => {
      const createPost = () =>
        db.post.get('Id').create({ ...PostData, user: { create: UserData } });

      it('should release the savepoint after loading the relation', async () => {
        const id = await createPost();
        const trx = await testTransaction.start(db);

        try {
          const res = await db.post
            .find(id)
            .select({ user: (q) => q.user.select('Name') })
            .update({ Body: 'updated' })
            .catchUniqueError(() => 'caught');

          expect(res).toEqual({ user: { Name: UserData.Name } });
        } finally {
          // the rollback waits for the savepoint until it is released
          await trx.rollback();
        }
      });

      it('should apply setConfig of withOptions to the mutation', async () => {
        const id = await createPost();

        const body = await db.$transaction(async () => {
          await db.$withOptions(
            { setConfig: { 'app.body': 'from setConfig' } },
            async () => {
              await db.post
                .find(id)
                .select({ user: (q) => q.user.select('Name') })
                .update({
                  Body: () =>
                    sql`current_setting('app.body', true)`.type((t) =>
                      t.text(),
                    ),
                })
                .catch(noop);
            },
          );

          return db.post.get('Body').find(id);
        });

        expect(body).toBe('from setConfig');
      });

      it('should roll back the savepoint when the relation query fails', async () => {
        const id = await createPost();

        const res = await db.$transaction(async () => {
          const res = await db.post
            .find(id)
            .select({
              user: (q) =>
                q.user.select({
                  failing: sql`1 / 0`.type((t) => t.integer()),
                }),
            })
            .update({ Body: 'updated' })
            .catch(() => 'caught');

          return [res, await db.post.get('Body').find(id)];
        });

        expect(res).toEqual(['caught', PostData.Body]);
      });

      it('should roll back the savepoint when the code between the queries fails', async () => {
        const id = await createPost();
        const trx = await testTransaction.start(db);

        try {
          const res = await db.post
            .find(id)
            .select({ user: (q) => q.user.select('Name') })
            .afterUpdate([], () => {
              throw new Error('hook');
            })
            .update({ Body: 'updated' })
            .catch((err) => (err as Error).message);

          expect(res).toBe('hook');
          expect(await db.post.get('Body').find(id)).toBe(PostData.Body);
        } finally {
          await trx.rollback();
        }
      });
    });
  });

  describe('catchUniqueError', () => {
    it('should catch unique error', async () => {
      const Id = await db.user.get('Id').insert(UserData);

      const catcher = jest.fn();

      const result = await db.user
        .insert({ ...UserData, Id })
        .catchUniqueError((err) => {
          expect(err.columns).toEqual({ Id: true });
          catcher(err);

          return false;
        });

      assertType<typeof result, number | boolean>();

      expect(result).toBe(false);

      expect(catcher).toHaveBeenCalledWith(expect.any(QueryError));
    });

    it('should not catch other errors', async () => {
      const uniqueCatcher = jest.fn();
      const anyCatcher = jest.fn();

      const err = await db.user
        .select({
          column: testDb.sql`koko`.type((t) => t.boolean()),
        })
        .catchUniqueError((err) => {
          uniqueCatcher(err);
          return 'not returned';
        })
        .catch((err) => {
          anyCatcher(err);
          return { err: err as unknown };
        });

      assertType<
        typeof err,
        { column: boolean }[] | { err: unknown } | string
      >();

      expect(uniqueCatcher).not.toHaveBeenCalled();
      expect(anyCatcher).toHaveBeenCalled();

      expect(err).toEqual({ err: expect.any(QueryError) });
    });

    it('should catch error in transaction using a save-points', async () => {
      const id = await db.user.get('Id').create(UserData);

      const transactionCatch = jest.fn(() => {
        throw new Error('should not be called');
      });

      const res = await db
        .$transaction(async () => {
          const failedResult = await db.user
            .create({
              ...UserData,
              Id: id,
            })
            .catchUniqueError(() => 'caught');

          const subsequentQueryResult = await db.$query`SELECT 'ok' ok`;

          return {
            failedResult,
            subsequentQueryResult: subsequentQueryResult.rows[0],
          };
        })
        .catch(transactionCatch);

      expect(transactionCatch).not.toHaveBeenCalled();

      assertType<
        typeof res,
        {
          failedResult: string | UserDefaultSelect;
          subsequentQueryResult: QueryResultRow;
        }
      >();

      expect(res).toEqual({
        failedResult: 'caught',
        subsequentQueryResult: { ok: 'ok' },
      });
    });
  });

  describe('autoPreparedStatements', () => {
    it('should return selected columns of a repeated query with CTE hook data', async () => {
      const local = createDbWithAdapter({
        adapter: testAdapter,
        schema: () => 'schema',
        autoPreparedStatements: true,
      });
      const User = local('user', (t) => ({
        id: t.identity().primaryKey(),
        name: t.text(),
      }));
      const id = await db.user.get('Id').create(UserData);

      // strict `updateMany` selects the data of a CTE hook
      // that counts the updated records
      const update = (name: string) =>
        User.select('name').updateMany([{ id, name }]);

      // the test transaction runs both queries on one connection,
      // so the second one reuses the statement prepared by the first one
      expect(await update('one')).toEqual([{ name: 'one' }]);
      expect(await update('two')).toEqual([{ name: 'two' }]);
    });
  });

  it('should throw NotFoundError with proper stack trace', async () => {
    let error: Error | undefined;
    try {
      await db.user.take();
    } catch (err) {
      error = err as Error;
    }

    expect(error instanceof NotFoundError).toBe(true);
    expect(((error as Error).cause as Error).stack).toContain('then.test.ts');
  });

  it('should handle .then callback properly', async () => {
    let isThenCalled = false;

    const len = await db.user.select('Id').then((x) => {
      isThenCalled = true;
      return x.length;
    });

    assertType<typeof len, number>();

    expect(isThenCalled).toBe(true);
    expect(len).toBe(0);
  });

  it('should throw when there is no `.catch`', async () => {
    // @ts-expect-error wrong column
    expect(db.user.select('wrong').then(noop)).rejects.toThrow(
      'column User.wrong does not exist',
    );
  });

  it('should not throw when there is `onrejected` callback', async () => {
    let error: Error | undefined;

    // @ts-expect-error wrong column
    await db.user.select('wrong').then(noop, (err) => (error = err));

    expect(error?.message).toEqual('column User.wrong does not exist');
  });
});

describe('batch queries', () => {
  beforeAll(async () => {
    setMaxBindingParams(2);

    await testAdapter.query(
      `CREATE TABLE IF NOT EXISTS "tmp.then" ( num INTEGER )`,
    );
  });

  afterAll(async () => {
    await testAdapter.query(`DROP TABLE IF EXISTS "tmp.then"`);
    await testAdapter.close();
  });

  afterEach(jest.clearAllMocks);

  it('should wrap batch queries in transaction', async () => {
    const Table = testDb(
      'tmp.then',
      (t) => ({
        num: t.integer().primaryKey(),
      }),
      undefined,
      {
        schema: undefined,
      },
    );

    const q = Table.insertMany(
      Array.from({ length: 3 }, (_, i) => ({
        num: i,
      })),
    ).pluck('num');

    const querySpy = jest.spyOn(q.q.adapter, 'query');
    const arraysSpy = jest.spyOn(q.q.adapter, 'arrays');

    const result = await q;

    expect([...querySpy.mock.calls, ...arraysSpy.mock.calls]).toEqual([
      [
        `INSERT INTO "tmp.then"("num") VALUES ($1), ($2) RETURNING "tmp.then"."num"`,
        [0, 1],
      ],
      [
        `INSERT INTO "tmp.then"("num") VALUES ($1) RETURNING "tmp.then"."num"`,
        [2],
      ],
    ]);

    expect(result).toEqual([0, 1, 2]);
  });

  it('should not wrap into transaction when it is already wrapped', async () => {
    const Table = testDb(
      'tmp.then',
      (t) => ({
        num: t.integer().primaryKey(),
      }),
      undefined,
      {
        schema: undefined,
      },
    );

    const q = Table.insertMany(
      Array.from({ length: 3 }, (_, i) => ({
        num: i,
      })),
    ).pluck('num');

    const { transactionAdapter, querySpy, arraysSpy, hackySavepoint, result } =
      await Table.transaction(async () => {
        const state = Table.internal.asyncStorage.getStore() as AsyncState;
        const { transactionAdapter } = state;
        const querySpy =
          transactionAdapter && jest.spyOn(transactionAdapter, 'query');
        const arraysSpy =
          transactionAdapter && jest.spyOn(transactionAdapter, 'arrays');
        const hackySavepoint =
          transactionAdapter &&
          jest.spyOn(transactionAdapter, 'hackySavepoint');

        const result = await q.recoverable();

        return {
          transactionAdapter,
          querySpy,
          arraysSpy,
          hackySavepoint,
          result,
        };
      });

    expect(hackySavepoint?.mock.calls[0]?.slice(0, 3)).toEqual([
      {
        transactionAdapter,
        name: expect.stringMatching(/^s\d+$/),
        activeSavepoint: {
          release: expect.any(Function),
          rollback: expect.any(Function),
        },
      },
      `INSERT INTO "tmp.then"("num") VALUES ($1), ($2) RETURNING "tmp.then"."num"`,
      [0, 1],
    ]);
    expect([
      ...(querySpy?.mock.calls || []),
      ...(arraysSpy?.mock.calls || []),
    ]).toEqual([
      [
        `INSERT INTO "tmp.then"("num") VALUES ($1) RETURNING "tmp.then"."num"`,
        [2],
      ],
    ]);

    expect(result).toEqual([0, 1, 2]);
  });

  it('should apply setConfig of withOptions to all queries of a caught batch', async () => {
    const Table = testDb(
      'tmp.then',
      (t) => ({
        num: t.integer().primaryKey(),
      }),
      undefined,
      {
        schema: undefined,
      },
    );

    const result = await Table.transaction(() =>
      Table.withOptions({ setConfig: { 'app.scope': 'batch' } }, async () =>
        Table.select({
          scope: testDb.sql`current_setting('app.scope', true)`.type((t) =>
            t.text(),
          ),
        })
          .insertMany([{ num: 0 }, { num: 1 }, { num: 2 }])
          .recoverable(),
      ),
    );

    expect(result).toEqual(Array(3).fill({ scope: 'batch' }));
  });

  it('should apply setConfig of a nested transaction to all queries of a caught batch, also inside withOptions with empty setConfig', async () => {
    const Table = testDb(
      'tmp.then',
      (t) => ({
        num: t.integer().primaryKey(),
      }),
      undefined,
      {
        schema: undefined,
      },
    );

    const insert = () =>
      Table.select({
        scope: testDb.sql`current_setting('app.scope', true)`.type((t) =>
          t.text(),
        ),
      })
        .insertMany([{ num: 0 }, { num: 1 }, { num: 2 }])
        .recoverable();

    const result = await Table.transaction(() =>
      Table.transaction({ setConfig: { 'app.scope': 'nested' } }, async () => [
        ...(await insert()),
        ...(await Table.withOptions({ setConfig: {} }, async () => insert())),
      ]),
    );

    expect(result).toEqual(Array(6).fill({ scope: 'nested' }));
  });

  // out of the integer range
  const invalid = 2 ** 31;

  it.each([
    ['first', [invalid, 0, 1]],
    ['second', [0, 1, invalid]],
  ])(
    'should roll back the inserted rows and keep the transaction usable when the %s query of a caught batch fails',
    async (_, nums) => {
      const Table = testDb(
        'tmp.then',
        (t) => ({
          num: t.integer().primaryKey(),
        }),
        undefined,
        {
          schema: undefined,
        },
      );

      const result = await Table.transaction(async () => {
        const countBefore = await Table.count();
        const error = await Table.insertMany(
          nums.map((num) => ({ num })),
        ).catch((err: unknown) => err);

        return { error, inserted: (await Table.count()) - countBefore };
      });

      expect(result).toMatchObject({ error: { code: '22003' }, inserted: 0 });
    },
  );
});
