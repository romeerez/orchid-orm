import {
  assertType,
  db,
  createTestDb,
  testDb,
  testDbOptions,
  useTestDatabase,
  UserData,
  UserSelectAll,
} from 'test-utils';
import { AfterCommitError } from './transaction';
import { noop } from '../../../utils';
import {
  AdapterClass,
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
