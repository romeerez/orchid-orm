import {
  assertType,
  db,
  createTestDb,
  expectSql,
  testAdapter,
  testDb,
  testDbOptions,
  useTestDatabase,
  UserData,
  UserSelectAll,
} from 'test-utils';
import { AfterCommitError, AfterCommitErrorResult } from 'pqb';
import { noop } from '../../../utils';
import { TransactionRolledBackError } from '../../errors';
import { createDbWithAdapter } from '../../db';
import {
  AdapterClass,
  getDriverErrorCode,
  HackySavepointState,
  TransactionAdapter,
  TransactionAdapterClass,
} from '../../../adapters/adapter';

const afterCommitSampleError = {
  hookResults: [
    {
      name: 'one',
      status: 'fulfilled',
      value: 'hook ok',
    },
    {
      name: 'two',
      status: 'rejected',
      reason: expect.objectContaining({
        message: 'error',
      }),
    },
  ],
};

const endedError = {
  message: expect.stringContaining('after its transaction has ended'),
};

describe('transaction', () => {
  beforeEach(() => jest.clearAllMocks());
  afterAll(db.$close);

  it('should start and commit transaction', async () => {
    const transactionSpy = jest.spyOn(AdapterClass.prototype, 'transaction');
    const querySpy = jest.spyOn(TransactionAdapterClass.prototype, 'query');

    const result = await db.$transaction(async () => {
      const {
        rows: [{ a }],
      } = await db.$query`SELECT 1 AS a`;
      const {
        rows: [{ b }],
      } = await db.$query`SELECT 2 AS b`;
      return (a + b) as number;
    });

    assertType<typeof result, number>();

    expect(result).toBe(3);

    expect(transactionSpy).toHaveBeenCalledTimes(1);
    expect(querySpy.mock.calls.map((call) => call[0])).toEqual([
      'SELECT 1 AS a',
      'SELECT 2 AS b',
    ]);
  });

  it('should rollback if error happens', async () => {
    const transactionSpy = jest.spyOn(AdapterClass.prototype, 'transaction');
    const querySpy = jest.spyOn(TransactionAdapterClass.prototype, 'query');

    let error: Error | undefined;

    await db
      .$transaction(async () => {
        throw new Error('error');
      })
      .catch((err) => (error = err));

    expect(error?.message).toBe('error');

    expect(transactionSpy).toHaveBeenCalledTimes(1);
    expect(querySpy.mock.calls).toEqual([]);
  });

  describe('commit outcome', () => {
    const localDb = createTestDb({ ...testDbOptions, log: false });
    const table = localDb('transaction_commit_outcome', (t) => ({
      id: t.integer().primaryKey(),
      deferred: t.integer().nullable(),
    }));
    // another connection sees only what was committed
    const observer = testAdapter.clone();
    const getCommittedIds = async () => {
      const { rows } = await observer.arrays<[number]>(
        'SELECT id FROM transaction_commit_outcome ORDER BY id',
      );
      return rows.map((row) => row[0]);
    };
    const failQuery = () => localDb.query`SELECT 1/0`;

    const hook = jest.fn();
    const queryHook = jest.fn();
    const rolledBackHook = jest.fn();
    const insertWithHooks = async () => {
      localDb.afterCommit(hook);
      await table.insert({ id: 1 }).afterCreateCommit([], queryHook);
    };
    const expectHooksCalled = async (times: number) => {
      await new Promise(setImmediate);
      expect(hook).toHaveBeenCalledTimes(times);
      expect(queryHook).toHaveBeenCalledTimes(times);
    };

    beforeAll(() =>
      observer.query(`
        CREATE TABLE transaction_commit_outcome (
          id integer PRIMARY KEY,
          deferred integer UNIQUE DEFERRABLE INITIALLY DEFERRED
        )
      `),
    );
    afterEach(() => observer.query('TRUNCATE transaction_commit_outcome'));
    afterAll(async () => {
      await localDb.close();
      await observer.query('DROP TABLE transaction_commit_outcome');
      await observer.close();
    });

    it('should reject with the original error when COMMIT fails', async () => {
      const callbackEnd = jest.fn();

      const error = await localDb
        .transaction(async () => {
          await insertWithHooks();
          await table.insertMany([
            { id: 2, deferred: 1 },
            { id: 3, deferred: 1 },
          ]);
          callbackEnd();
        })
        .catch((err) => err);

      expect(callbackEnd).toHaveBeenCalled();
      expect(getDriverErrorCode(error)).toBe('23505');
      expect(await getCommittedIds()).toEqual([]);
      await expectHooksCalled(0);
    });

    it('should reject with the original error when COMMIT fails after a handled failure', async () => {
      const error = await localDb
        .transaction(async () => {
          await insertWithHooks();
          await localDb.transaction(async () => failQuery()).catch(noop);
          await table.insertMany([
            { id: 2, deferred: 1 },
            { id: 3, deferred: 1 },
          ]);
        })
        .catch((err) => err);

      expect(getDriverErrorCode(error)).toBe('23505');
      expect(await getCommittedIds()).toEqual([]);
      await expectHooksCalled(0);
    });

    it('should reject when COMMIT fails while another transaction waits for the connection', async () => {
      const db = createTestDb({ ...testDbOptions, log: false, max: 1 });

      const [result1, result2] = await Promise.allSettled([
        db.transaction(async () => {
          await db.transaction(async () => db.query`SELECT 1/0`).catch(noop);
          await db.query`INSERT INTO transaction_commit_outcome VALUES (1, 1), (2, 1)`;
        }),
        db.transaction(async () => {
          await db.query`INSERT INTO transaction_commit_outcome VALUES (3, 3)`;
          await db.query`INSERT INTO transaction_commit_outcome VALUES (4, 4)`;
        }),
      ]);
      await db.close();

      expect(
        getDriverErrorCode((result1 as PromiseRejectedResult).reason),
      ).toBe('23505');
      expect(result2.status).toBe('fulfilled');
      expect(await getCommittedIds()).toEqual([3, 4]);
    });

    it('should reject when the callback has handled the error of a failed query', async () => {
      const callbackEnd = jest.fn();

      const error = await localDb
        .transaction(async () => {
          await insertWithHooks();
          await failQuery().catch(noop);
          callbackEnd();
        })
        .catch((err) => err);

      expect(callbackEnd).toHaveBeenCalled();
      // postgres.js remembers the error of the query, other drivers only learn that PostgreSQL has rolled back
      if (testAdapter.driverAdapter.manualPool) {
        expect(error).toBeInstanceOf(TransactionRolledBackError);
      } else {
        expect(getDriverErrorCode(error)).toBe('22012');
      }
      expect(await getCommittedIds()).toEqual([]);
      await expectHooksCalled(0);
    });

    it('should reject when a query that the callback did not await fails', async () => {
      await expect(
        localDb.transaction(async () => {
          await insertWithHooks();
          // fails after the callback resolves
          localDb.query`SELECT 1 / (pg_sleep(0.05) IS NULL)::int`.catch(noop);
        }),
        // the error of the query or `TransactionRolledBackError`, depending on the driver
      ).rejects.toThrow();

      expect(await getCommittedIds()).toEqual([]);
      await expectHooksCalled(0);
    });

    it('should resolve only if committed when the callback did not await a query in a savepoint', async () => {
      const state: HackySavepointState = { name: 'savepoint' };
      let query: Promise<unknown> | undefined;

      const resolved = await localDb
        .transaction(async () => {
          await insertWithHooks();
          const adapter = localDb.$getAdapter() as TransactionAdapter;
          // whether the query is sent before `COMMIT` depends on the driver
          query = adapter.hackySavepoint(state, 'SELECT 1/0').catch(noop);
        })
        .then(
          () => true,
          () => false,
        );
      await query;

      expect(await getCommittedIds()).toEqual(resolved ? [1] : []);
      await expectHooksCalled(resolved ? 1 : 0);
    });

    it('should reject when a rollback to a savepoint fails', async () => {
      await expect(
        localDb.transaction(async () => {
          await insertWithHooks();

          const adapter = localDb.$getAdapter() as TransactionAdapter;
          const savepoint1: HackySavepointState = { name: 'savepoint1' };
          const savepoint2: HackySavepointState = { name: 'savepoint2' };
          await adapter.hackySavepoint(savepoint1, 'SELECT 1');
          await adapter.hackySavepoint(savepoint2, 'SELECT 1');
          // it removes `savepoint2`, which is nested in `savepoint1`
          await savepoint1.activeSavepoint!.rollback(new Error('error1'));
          await savepoint2.activeSavepoint!.rollback(new Error('error2'));
        }),
      ).rejects.toBeInstanceOf(TransactionRolledBackError);

      expect(await getCommittedIds()).toEqual([]);
      await expectHooksCalled(0);
    });

    it('should reject with the error of the callback after a failed query', async () => {
      const error = new Error('callback');

      await expect(
        localDb.transaction(async () => {
          await insertWithHooks();
          await failQuery().catch(noop);
          throw error;
        }),
      ).rejects.toBe(error);

      expect(await getCommittedIds()).toEqual([]);
      await expectHooksCalled(0);
    });

    it.each<[string, () => Promise<unknown>]>([
      [
        'a nested transaction',
        () => localDb.transaction(async () => failQuery()).catch(noop),
      ],
      [
        'a nested transaction with a role',
        () =>
          localDb
            .transaction({ role: 'app-user' }, async () => failQuery())
            .catch(noop),
      ],
      [
        'a nested transaction that handled the error of its query',
        () =>
          localDb
            .transaction(async () => {
              localDb.afterCommit(rolledBackHook);
              await failQuery().catch(noop);
            })
            .catch(noop),
      ],
      ['a query with catch', async () => table.insert({ id: 1 }).catch(noop)],
      [
        'a query with catchUniqueError',
        async () => table.insert({ id: 1 }).catchUniqueError(noop),
      ],
      [
        'a recoverable query',
        async () => {
          try {
            await table.insert({ id: 1 }).recoverable();
          } catch {}
        },
      ],
    ])('should commit after a handled failure of %s', async (_, fail) => {
      const result = await localDb.transaction(async () => {
        await insertWithHooks();
        await fail();
        await table.insert({ id: 2 });
        return 'ok';
      });

      expect(result).toBe('ok');
      expect(await getCommittedIds()).toEqual([1, 2]);
      await expectHooksCalled(1);
      expect(rolledBackHook).not.toHaveBeenCalled();
    });
  });

  it('should reject queries that start after the transaction has ended', async () => {
    let startLate!: () => void;
    const start = new Promise<void>((resolve) => (startLate = resolve));
    let lateQueries: Promise<unknown[]> | undefined;

    await db.$transaction(async () => {
      lateQueries = start.then(() =>
        Promise.all([
          db.$query`SELECT 1`.catch((err) => err),
          db.$queryArrays`SELECT 2`.catch((err) => err),
          db.user.select('Id').catch((err) => err),
          db.post
            .find(1)
            .select({ user: (q) => q.user.select('Id') })
            .update({ Title: 'title' })
            .catch((err) => err),
          db.$transaction(async () => {}).catch((err) => err),
        ]),
      );
    });
    startLate();

    const errorWithSql = (sql: unknown) => ({ ...endedError, sql });
    expect(await lateQueries).toMatchObject([
      errorWithSql('SELECT 1'),
      errorWithSql('SELECT 2'),
      errorWithSql(expect.stringContaining('FROM "schema"."user"')),
      errorWithSql(expect.stringContaining('UPDATE "schema"."post"')),
      endedError,
    ]);
  });

  describe('late queries on a single-connection pool', () => {
    // a pool of one connection, so the next transaction takes the connection of the first one
    const createLocalDb = () => createTestDb({ ...testDbOptions, max: 1 });
    let localDb: ReturnType<typeof createLocalDb>;
    let startLate!: () => void;
    let start: Promise<void>;

    beforeEach(() => {
      localDb = createLocalDb();
      start = new Promise<void>((resolve) => (startLate = resolve));
    });
    afterEach(() => localDb.close());

    it.each([
      ['the callback', undefined, 'callback'],
      ['setting the role', { role: 'non-existing-role' }, 'non-existing-role'],
    ])(
      'should reject queries that start after %s has failed',
      async (_, options, message) => {
        let lateQuery: Promise<unknown> | undefined;

        await expect(
          localDb.transaction({ ...options }, async () => {
            lateQuery = start
              .then(() => localDb.query`SELECT 1`)
              .catch((err) => err);
            if (options) await lateQuery;
            throw new Error('callback');
          }),
        ).rejects.toThrow(message);
        startLate();

        expect(await lateQuery).toMatchObject(endedError);
      },
    );

    it('should not affect another transaction when rejecting late queries of nested transactions', async () => {
      const wrapped = new Error('wrapped');
      let nested: Promise<unknown[]> | undefined;

      await localDb.transaction(async () => {
        const runNested = (handle: (err: unknown) => never) =>
          localDb
            .transaction(async () => {
              await start;
              await localDb.query`SELECT 1`.catch(handle);
            })
            .catch((err) => err);

        nested = Promise.all([
          runNested((err) => {
            throw err;
          }),
          runNested(() => {
            throw wrapped;
          }),
        ]);
        await localDb.query`SELECT 2`;
      });

      const { rows } = await localDb.transaction(async () => {
        startLate();
        expect(await nested).toMatchObject([
          { ...endedError, sql: 'SELECT 1' },
          wrapped,
        ]);
        return localDb.query`SELECT 3 AS a`;
      });

      expect(rows).toEqual([{ a: 3 }]);
    });

    it('should not affect the next transaction when a caught query requests a late rollback', async () => {
      const state: HackySavepointState = { name: 'caught' };

      await localDb.transaction(async () => {
        const adapter = localDb.$getAdapter() as TransactionAdapter;
        await adapter.hackySavepoint(state, 'SELECT 1');
      });

      const { rows } = await localDb.transaction(async () => {
        await state.activeSavepoint?.rollback(new Error('late'));
        return localDb.query`SELECT 2 AS a`;
      });

      expect(rows).toEqual([{ a: 2 }]);
    });
  });

  it('should accept isolation level and options', async () => {
    const transactionSpy = jest.spyOn(AdapterClass.prototype, 'transaction');

    const one = 'REPEATABLE READ' as const;
    const two = {
      level: 'READ COMMITTED' as const,
      readOnly: false,
      deferrable: false,
    };
    const three = {
      level: 'READ UNCOMMITTED' as const,
      readOnly: true,
      deferrable: true,
    };

    await db.$transaction(one, async () => {});
    await db.$transaction(two, async () => {});
    await db.$transaction(three, async () => {});

    expect(transactionSpy.mock.calls.map((call) => call[1])).toMatchObject([
      { level: one },
      two,
      three,
    ]);
  });

  describe('log option', () => {
    it('should log all the queries inside a transaction', async () => {
      const log = jest.spyOn(console, 'log').mockImplementation(noop);

      await db.$transaction({ log: true }, async () => {
        await db.user.log(false); // transaction log overrides query's log
        await db.$query`SELECT 1 AS a`;
      });

      expect(log.mock.calls).toEqual([
        [expect.stringContaining(`BEGIN`)],
        [
          expect.stringContaining(
            `SELECT ${UserSelectAll} FROM "schema"."user"`,
          ),
        ],
        [expect.stringContaining(`SELECT 1 AS a`)],
        [expect.stringContaining(`COMMIT`)],
      ]);
    });
  });

  describe('inside withOptions', () => {
    const getTransactionId = async () => {
      const { rows } = await db.$query<{
        id: string;
      }>`SELECT txid_current()::text id`;
      return rows[0].id;
    };

    it('should run queries of parallel transactions in their own transactions', async () => {
      const [[a1, a2], [b1, b2]] = await db.$withOptions({ log: false }, () =>
        Promise.all(
          [1, 2].map(() =>
            db.$transaction(async () => [
              await getTransactionId(),
              await getTransactionId(),
            ]),
          ),
        ),
      );

      expect(a1).toBe(a2);
      expect(b1).toBe(b2);
      expect(a1).not.toBe(b1);
    });

    it('should not report a transaction in the surrounding withOptions callback', async () => {
      const started = Promise.withResolvers<void>();
      const ended = Promise.withResolvers<void>();

      await db.$withOptions({ log: false }, async () => {
        const transaction = db.$transaction(async () => {
          started.resolve();
          await ended.promise;
          return db.$isInTransaction();
        });

        await started.promise;
        const isOuterInTransaction = db.$isInTransaction();
        ended.resolve();

        expect(await transaction).toBe(true);
        expect(isOuterInTransaction).toBe(false);
      });
    });

    it('should roll back a query when its after hook throws', async () => {
      const Name = 'transaction inside withOptions';

      await expect(
        db.$withOptions({ log: false }, async () => {
          await db.user.insert({ ...UserData, Name }).afterCreate([], () => {
            throw new Error('hook');
          });
        }),
      ).rejects.toThrow('hook');

      expect(await db.user.where({ Name }).count()).toBe(0);
    });

    it('should prefer role and setConfig of withOptions', async () => {
      const getContext = async () => {
        const { rows } = await db.$query`
          SELECT
            current_role AS role,
            current_setting('app.scope', true) AS scope,
            current_setting('app.trx', true) AS trx
        `;
        return rows[0];
      };
      const { role } = (await getContext()) as { role: string };
      const getOptions = (trx: string) => ({
        role,
        setConfig: { 'app.scope': 'overridden', 'app.trx': trx },
      });

      const contexts = await db.$withOptions(
        { role: 'app-user', setConfig: { 'app.scope': 'scope' } },
        () =>
          db.$transaction(getOptions('outer'), async () => [
            await getContext(),
            await db.$transaction(getOptions('nested'), getContext),
          ]),
      );

      const outer = { role: 'app-user', scope: 'scope', trx: 'outer' };
      expect(contexts).toEqual([outer, { ...outer, trx: 'nested' }]);
    });

    it('should keep the schema unless the transaction sets its own', async () => {
      const localDb = createDbWithAdapter({ adapter: testAdapter });
      const table = localDb('table');
      const getSql = async () => table.toSQL();

      const [sql1, sql2, sql3] = await localDb.withOptions(
        { schema: 'scope' },
        async () => [
          await localDb.transaction(getSql),
          await localDb.transaction({ schema: 'transaction' }, getSql),
          await getSql(),
        ],
      );

      expectSql(sql1, `SELECT * FROM "scope"."table"`);
      expectSql(sql2, `SELECT * FROM "transaction"."table"`);
      expectSql(sql3, `SELECT * FROM "scope"."table"`);
    });

    it('should keep the log of withOptions', async () => {
      const log = jest.spyOn(console, 'log').mockImplementation(noop);
      const afterQuery = jest.fn();
      const localDb = createDbWithAdapter({
        adapter: testAdapter,
        log: { afterQuery },
      });

      await localDb.withOptions({ log: true }, () =>
        localDb.transaction(async () => {
          await localDb.query`SELECT 1 AS a`;
        }),
      );

      expect(log).toHaveBeenCalledWith(
        expect.stringContaining('SELECT 1 AS a'),
      );
      expect(afterQuery).not.toHaveBeenCalledWith(
        expect.objectContaining({ text: 'SELECT 1 AS a' }),
        expect.anything(),
      );
    });

    it('should respect log(false) of a query when withOptions disables the log', async () => {
      const afterQuery = jest.fn();
      const localDb = createDbWithAdapter({
        adapter: testAdapter,
        log: { afterQuery },
      });

      await localDb.withOptions({ log: false }, () =>
        localDb.transaction(async () => {
          await localDb('user', undefined, undefined, { schema: 'schema' })
            .count()
            .log(false);
        }),
      );

      expect(afterQuery).not.toHaveBeenCalledWith(
        expect.objectContaining({ text: expect.stringContaining('count(*)') }),
        expect.anything(),
      );
    });

    it('should run afterCommit hooks once, only for the committed transaction', async () => {
      const failed = jest.fn();
      const committed = jest.fn();

      await db.$withOptions({ log: false }, async () => {
        await db
          .$transaction(async () => {
            db.$afterCommit(failed);
            throw new Error('error');
          })
          .catch(noop);

        await db.$transaction(async () => {
          db.$afterCommit(committed);
        });
        await db.$transaction(async () => {});
      });

      expect(failed).not.toHaveBeenCalled();
      expect(committed).toHaveBeenCalledTimes(1);
    });
  });

  describe('ensureTransaction', () => {
    it('should not start another transaction when already inside a transaction', async () => {
      const transactionSpy = jest.spyOn(AdapterClass.prototype, 'transaction');
      const querySpy = jest.spyOn(TransactionAdapterClass.prototype, 'query');

      const result = await db.$transaction(async () => {
        return db.$ensureTransaction(async () => {
          const {
            rows: [{ a }],
          } = await db.$query`SELECT 1 AS a`;
          const {
            rows: [{ b }],
          } = await db.$query`SELECT 2 AS b`;

          return a + b;
        });
      });

      expect(result).toBe(3);

      expect(transactionSpy).toHaveBeenCalledTimes(1);
      expect(querySpy.mock.calls.map((call) => call[0])).toEqual([
        'SELECT 1 AS a',
        'SELECT 2 AS b',
      ]);
    });

    it('should start a transaction if it was not started yet', async () => {
      const transactionSpy = jest.spyOn(AdapterClass.prototype, 'transaction');
      const querySpy = jest.spyOn(TransactionAdapterClass.prototype, 'query');

      const result = await db.$ensureTransaction(async () => {
        const {
          rows: [{ a }],
        } = await db.$query`SELECT 1 AS a`;
        const {
          rows: [{ b }],
        } = await db.$query`SELECT 2 AS b`;

        return (a + b) as number;
      });

      assertType<typeof result, number>();

      expect(result).toBe(3);

      expect(transactionSpy).toHaveBeenCalledTimes(1);
      expect(querySpy.mock.calls.map((call) => call[0])).toEqual([
        'SELECT 1 AS a',
        'SELECT 2 AS b',
      ]);
    });
  });

  describe('isInTransaction', () => {
    it("should indicate whether we're inside a transaction", async () => {
      expect(db.$isInTransaction()).toBe(false);

      await db.$transaction(async () => {
        expect(db.$isInTransaction()).toBe(true);
      });

      expect(db.$isInTransaction()).toBe(false);
    });

    it('should not be in transaction after a transaction inside withOptions', async () => {
      await db.$withOptions({ log: false }, async () => {
        await db.$transaction(async () => {});

        expect(db.$isInTransaction()).toBe(false);
      });
    });

    describe('in testTransaction', () => {
      useTestDatabase();

      it('should trick testTransaction into thinking that we are not in transaction on the top level', async () => {
        expect(testDb.isInTransaction()).toBe(false);

        await testDb.transaction(async () => {
          expect(testDb.isInTransaction()).toBe(true);
        });
      });

      it('should not be in transaction after a transaction callback throws synchronously', async () => {
        await expect(
          testDb.transaction(() => {
            throw new Error('sync');
          }),
        ).rejects.toThrow('sync');

        expect(testDb.isInTransaction()).toBe(false);
      });
    });
  });

  describe('afterCommit hooks', () => {
    useTestDatabase(db);

    it('should not make the transaction wait for afterCommit hook to finish', async () => {
      let hookCalled = false;
      let hookAwaited = false;

      const result = await db.$transaction(async () => {
        await db.user.insert(UserData).afterCreateCommit([], async () => {
          hookCalled = true;
          await new Promise((resolve) => process.nextTick(resolve));
          hookAwaited = true;
        });

        return 'ok';
      });

      expect(result).toBe('ok');
      expect(hookCalled).toBe(true);
      expect(hookAwaited).toBe(false);
    });

    it('should run hooks of tables only for records that were not rolled back with a nested transaction (#1208)', async () => {
      const hook = jest.fn();
      const insert = (Name: string) =>
        db.user
          .insert({ ...UserData, Name })
          .afterCreateCommit(['Name'], (users) => {
            hook(users.map((user) => user.Name));
          });

      await db.$transaction(async () => {
        await insert('kept');
        await db
          .$transaction(async () => {
            await insert('rolled back');
            throw new Error('error');
          })
          .catch(noop);
      });

      expect(hook.mock.calls).toEqual([[['kept']]]);
    });

    it('should run hooks of a query that runs after its nested transaction was rolled back', async () => {
      const hook = jest.fn();

      await db.$transaction(async () => {
        const release = Promise.withResolvers<void>();
        let late: Promise<unknown> | undefined;
        await db
          .$transaction(async () => {
            late = release.promise.then(async () => {
              await db.user.insert(UserData).afterCreateCommit([], hook);
            });
            throw new Error('error');
          })
          .catch(noop);

        release.resolve();
        await late;
        expect(hook).not.toHaveBeenCalled();
      });

      expect(hook).toHaveBeenCalledTimes(1);
    });

    it('should not run hooks of a query that was rolled back while its after hook was running', async () => {
      const hook = jest.fn();
      let inserted = false;

      await db.$transaction(async () => {
        const saved = Promise.withResolvers<void>();
        const release = Promise.withResolvers<void>();
        let late: Promise<unknown> | undefined;
        await db
          .$transaction(async () => {
            late = db.user
              .insert(UserData)
              .afterCreate([], async () => {
                saved.resolve();
                await release.promise;
              })
              .afterCreateCommit([], hook)
              .then(() => {
                inserted = true;
              });
            await saved.promise;
            throw new Error('error');
          })
          .catch(noop);

        release.resolve();
        await late;
      });

      expect(inserted).toBe(true);
      expect(hook).not.toHaveBeenCalled();
    });

    it('should catch afterCommit errors with catchAfterCommitError, should call all catches even if any of them fails', async () => {
      const catcher1 = jest.fn(() => {
        throw new Error('catcher error');
      });
      const catcher2 = jest.fn();

      const result = await db.$transaction(async () => {
        await db.user
          .insert(UserData)
          .afterCreateCommit([], function one() {
            return 'hook ok';
          })
          .afterCreateCommit([], function two() {
            throw new Error('error');
          })
          .catchAfterCommitError(catcher1)
          .catchAfterCommitError(catcher2);

        return 'ok';
      });

      expect(result).toBe('ok');

      await new Promise(queueMicrotask as never);

      expect(catcher1).toHaveBeenCalledTimes(1);
      expect(catcher2).toHaveBeenCalledTimes(1);

      const err = (catcher1.mock.calls[0] as unknown as [unknown])[0];
      expect(err).toBeInstanceOf(AfterCommitError);
      expect(err).toMatchObject({
        ...afterCommitSampleError,
        result: 'ok',
      });
      assertType<
        AfterCommitError['hookResults'][number],
        AfterCommitErrorResult
      >();
    });
  });

  describe('afterCommit standalone hook', () => {
    it('should run all afterCommit hook after the outermost transaction commit', async () => {
      const hook1 = jest.fn();
      const hook2 = jest.fn();
      const hook3 = jest.fn();

      await db.$transaction(async () => {
        await db.$transaction(async () => {
          db.$afterCommit(hook1);
          db.$afterCommit(hook2);
        });
        db.$afterCommit(hook3);

        expect(hook1).not.toHaveBeenCalled();
        expect(hook2).not.toHaveBeenCalled();
        expect(hook3).not.toHaveBeenCalled();
      });

      expect(hook1).toHaveBeenCalled();
      expect(hook2).toHaveBeenCalled();
      expect(hook3).toHaveBeenCalled();
    });

    it('should run a hook of a nested transaction with setConfig after the outermost transaction commit', async () => {
      const hook = jest.fn();

      await db.$transaction(async () => {
        await db.$transaction(
          { setConfig: { 'app.nested': '1' } },
          async () => {
            db.$afterCommit(hook);
          },
        );

        expect(hook).not.toHaveBeenCalled();
      });

      expect(hook).toHaveBeenCalledTimes(1);
    });

    it('should not run if the transaction fails', async () => {
      const hook1 = jest.fn();
      const hook2 = jest.fn();

      await db
        .$transaction(async () => {
          await db.$transaction(async () => {
            db.$afterCommit(hook1);
          });
          db.$afterCommit(hook2);

          throw new Error('error');
        })
        .catch(() => {});

      expect(hook1).not.toHaveBeenCalled();
      expect(hook2).not.toHaveBeenCalled();
    });

    it('should run only the hooks that were not rolled back with a nested transaction (#1208)', async () => {
      const calls: string[] = [];
      const add = (name: string) => db.$afterCommit(() => calls.push(name));

      await db.$transaction(async () => {
        add('before');

        await db
          .$transaction(async () => {
            add('failed');
            await db.$transaction(async () => add('nested in failed'));
            throw new Error('error');
          })
          .catch(noop);

        await db.$transaction(async () => {
          add('succeeded');
          await db
            .$transaction(async () => {
              add('failed in succeeded');
              throw new Error('error');
            })
            .catch(noop);
        });

        add('after');
      });

      expect(calls).toEqual(['before', 'succeeded', 'after']);
    });

    it('should run a hook that the parent adds while a nested transaction that fails is open', async () => {
      const parentHook = jest.fn();
      const nestedHook = jest.fn();

      await db.$transaction(async () => {
        const opened = Promise.withResolvers<void>();
        const release = Promise.withResolvers<void>();
        const nested = db.$transaction(async () => {
          db.$afterCommit(nestedHook);
          opened.resolve();
          await release.promise;
          throw new Error('error');
        });

        await opened.promise;
        db.$afterCommit(parentHook);
        release.resolve();
        await nested.catch(noop);
      });

      expect(parentHook).toHaveBeenCalledTimes(1);
      expect(nestedHook).not.toHaveBeenCalled();
    });

    it('should run hooks of a parent and a nested transaction in the order they were added', async () => {
      const calls: string[] = [];
      const add = (name: string) => db.$afterCommit(() => calls.push(name));

      await db.$transaction(async () => {
        const opened = Promise.withResolvers<void>();
        const release = Promise.withResolvers<void>();
        const nested = db.$transaction(async () => {
          add('nested 1');
          opened.resolve();
          await release.promise;
          add('nested 2');
        });

        await opened.promise;
        add('parent');
        release.resolve();
        await nested;
      });

      expect(calls).toEqual(['nested 1', 'parent', 'nested 2']);
    });

    it('should run a hook added after its nested transactions have succeeded', async () => {
      const hook = jest.fn();

      await db.$transaction(async () => {
        const release = Promise.withResolvers<void>();
        let late: Promise<void> | undefined;
        await db.$transaction(async () => {
          await db.$transaction(async () => {
            late = release.promise.then(() => db.$afterCommit(hook));
          });
        });

        release.resolve();
        await late;
      });

      expect(hook).toHaveBeenCalledTimes(1);
    });

    it('should run hooks added after their nested transaction has failed', async () => {
      const hook = jest.fn();
      const nestedHook = jest.fn();

      await db.$transaction(async () => {
        const release = Promise.withResolvers<void>();
        let late: Promise<void> | undefined;
        await db
          .$transaction(async () => {
            late = release.promise.then(async () => {
              db.$afterCommit(hook);
              await db.$transaction(async () => db.$afterCommit(nestedHook));
            });
            throw new Error('error');
          })
          .catch(noop);

        release.resolve();
        await late;
        expect(hook).not.toHaveBeenCalled();
        expect(nestedHook).not.toHaveBeenCalled();
      });

      expect(hook).toHaveBeenCalledTimes(1);
      expect(nestedHook).toHaveBeenCalledTimes(1);
    });

    it('should run a hook added inside withOptions (#1006)', async () => {
      const hook = jest.fn();

      await db.$transaction(() =>
        db.$withOptions({ log: false }, async () => {
          db.$afterCommit(hook);
        }),
      );

      expect(hook).toHaveBeenCalledTimes(1);
    });

    it('should run in next microtask when not in transaction', async () => {
      const hook = jest.fn();

      db.$afterCommit(hook);

      expect(hook).not.toHaveBeenCalled();

      await new Promise(queueMicrotask as never);

      expect(hook).toHaveBeenCalled();
    });

    it('should run in next microtask after a transaction inside withOptions', async () => {
      const hook = jest.fn();

      await db.$withOptions({ log: false }, async () => {
        await db.$transaction(async () => {});

        db.$afterCommit(hook);
      });

      await new Promise(queueMicrotask as never);

      expect(hook).toHaveBeenCalled();
    });
  });
});

describe('hooks with no test transaction', () => {
  beforeEach(() => {
    jest
      .spyOn(db.user.adapterNotInTransaction, 'query')
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .mockResolvedValueOnce({ rowCount: 1, rows: [] } as any);
  });

  it('should not make the transaction wait for afterCommit hook to finish', async () => {
    let hookCalled = false;
    let hookAwaited = false;

    const result = await db.user
      .all()
      .delete()
      .afterDeleteCommit([], async () => {
        hookCalled = true;
        await new Promise((resolve) => process.nextTick(resolve));
        hookAwaited = true;
      });

    expect(result).toBe(1);
    expect(hookCalled).toBe(true);
    expect(hookAwaited).toBe(false);
  });

  it('should catch afterCommit errors with catchAfterCommitError, should call all catchers even if any of them fails', async () => {
    const catcher1 = jest.fn(() => {
      throw new Error('catcher error');
    });
    const catcher2 = jest.fn();

    const result = await db.user
      .all()
      .delete()
      .afterDeleteCommit([], function one() {
        return 'hook ok';
      })
      .afterDeleteCommit([], function two() {
        throw new Error('error');
      })
      .catchAfterCommitError(catcher1)
      .catchAfterCommitError(catcher2);

    expect(result).toBe(1);

    await new Promise(queueMicrotask as never);

    expect(catcher1).toHaveBeenCalledTimes(1);
    expect(catcher2).toHaveBeenCalledTimes(1);

    const err = (catcher1.mock.calls[0] as unknown as [unknown])[0];
    expect(err).toBeInstanceOf(AfterCommitError);
    expect(err).toMatchObject({
      ...afterCommitSampleError,
      result: [{}],
    });
  });
});
