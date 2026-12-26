import { AdapterClass, noop, TransactionAdapterClass } from 'pqb/internal';
import {
  assertType,
  db,
  line,
  PostData,
  ProfileData,
  ProfileSelectAll,
  UserData,
  UserSelectAll,
} from 'test-utils';

describe('transaction', () => {
  beforeEach(jest.clearAllMocks);
  afterAll(db.$close);

  it.each(['$transaction', '$ensureTransaction'] as const)(
    'should have override %s method which implicitly connects tables with a single transaction',
    async (method) => {
      const transactionSpy = jest.spyOn(AdapterClass.prototype, 'transaction');
      const querySpy = jest.spyOn(TransactionAdapterClass.prototype, 'query');

      expect(db.$isInTransaction()).toBe(false);

      await db[method](async () => {
        expect(db.$isInTransaction()).toBe(true);

        await db.user.create(UserData);
        await db.profile.create(ProfileData);
        throw new Error('Throw error to rollback');
      }).catch(noop);

      expect(transactionSpy).toHaveBeenCalledTimes(1);
      expect(querySpy.mock.calls.map((call) => call[0])).toEqual([
        line(`
          INSERT INTO "schema"."user" AS "User"("name", "user_key", "password", "updated_at", "created_at")
          VALUES ($1, $2, $3, $4, $5)
          RETURNING ${UserSelectAll}
        `),
        line(`
          INSERT INTO "schema"."profile" AS "Profile"("bio", "profile_key", "updated_at", "created_at")
          VALUES ($1, $2, $3, $4)
          RETURNING ${ProfileSelectAll}
        `),
      ]);
    },
  );

  it('should delegate $afterCommit to the query builder', () => {
    const spy = jest.spyOn(db.$qb, 'afterCommit');

    db.$afterCommit(noop);

    expect(spy).toHaveBeenCalledWith(noop);
  });

  it.each(['non-async', 'async'])(
    'rejects a lazy insert in a read-only transaction with a %s callback',
    async (callbackKind) => {
      const Title = `read-only transaction with a ${callbackKind} callback`;
      const posts = db.post.where({ Title });
      const insert = () => db.post.insert({ ...PostData, Title });
      const callback = callbackKind === 'async' ? async () => insert() : insert;

      try {
        const transaction = db.$transaction({ readOnly: true }, callback);
        assertType<typeof transaction, Promise<number>>();
        await expect(transaction).rejects.toMatchObject({ code: '25006' });
        await expect(posts.count()).resolves.toBe(0);
      } finally {
        await posts.delete();
      }
    },
  );

  it('rolls back a lazy insert when its result transform throws', async () => {
    const Title = 'transaction with a failing result transform';
    const posts = db.post.where({ Title });
    const error = new Error('cannot use the inserted post');

    try {
      await expect(
        db.$transaction(() =>
          db.post
            .get('Title')
            .create({ ...PostData, Title })
            .transform(() => {
              throw error;
            }),
        ),
      ).rejects.toBe(error);
      await expect(posts.count()).resolves.toBe(0);
    } finally {
      await posts.delete();
    }
  });

  it('applies nested role and settings to a returned lazy query', async () => {
    const roles = db.$qb.fromSql`pg_catalog.pg_roles`;
    const getContext = () =>
      roles.get(
        db.$qb.sql<string>`current_role || ':' || current_setting('app.scope')`,
      );

    await db.$transaction({ setConfig: { 'app.scope': 'outer' } }, async () => {
      const before = await getContext();
      expect(before).toMatch(/:outer$/);

      await expect(
        db.$transaction(
          { role: 'app-user', setConfig: { 'app.scope': 'inner' } },
          getContext,
        ),
      ).resolves.toBe('app-user:inner');

      await expect(getContext()).resolves.toBe(before);
    });
  });

  it('should accept and forward role and setConfig options', async () => {
    const qbTransactionSpy = jest
      .spyOn(db.$qb, 'transaction')
      .mockResolvedValue(undefined);

    await db.$transaction(
      {
        role: 'app_user',
        setConfig: {
          'app.tenant_id': 42,
          'app.enabled': true,
        },
      },
      async () => {},
    );

    expect(qbTransactionSpy).toHaveBeenCalledTimes(1);
    expect(qbTransactionSpy.mock.calls[0][0]).toEqual({
      role: 'app_user',
      setConfig: {
        'app.tenant_id': 42,
        'app.enabled': true,
      },
    });
  });
});
