import { db, useTestDatabase, UserData } from 'test-utils';
import { useQueryCounter } from '../../../test-utils/orm.test-utils';

describe('$prepare', () => {
  useTestDatabase();
  const { getQueriesCount } = useQueryCounter();

  it('executes a query without parameters', async () => {
    let name = 'prepared user';
    const findUser = db.$prepare(() => db.user.where({ Name: name }));

    name = 'other user';
    await db.user.create({ ...UserData, Name: 'prepared user' });
    await db.user.create({ ...UserData, Name: name });

    await expect(findUser()).resolves.toMatchObject([
      { Name: 'prepared user' },
    ]);
  });

  it('executes a query with different parameters', async () => {
    const findUser = db.$prepare<{ name: string }>((params) =>
      db.user.where({ Name: params.name }),
    );

    await db.user.create({ ...UserData, Name: 'first user' });
    await db.user.create({ ...UserData, Name: 'second user' });

    await expect(findUser({ name: 'first user' })).resolves.toMatchObject([
      { Name: 'first user' },
    ]);
    await expect(findUser({ name: 'second user' })).resolves.toMatchObject([
      { Name: 'second user' },
    ]);
  });

  it('uses the default schema of the scope that calls it first', async () => {
    const user = db.user.withSchema(undefined);
    const countUsers = db.$prepare(() => user.count());

    // sets another default schema before the call
    await db.$withOptions({ schema: 'previous' }, async () => user.toSQL());

    const count = await db.$withOptions({ schema: 'schema' }, async () =>
      countUsers(),
    );

    expect(count).toBe(0);
  });

  it('runs one query to find and one to create a record in each call of `orCreate`', async () => {
    const createUser = db.$prepare(() => db.user.find(0).orCreate(UserData));

    await createUser();
    expect(getQueriesCount()).toBe(2);

    await createUser();
    expect(getQueriesCount()).toBe(4);

    expect(await db.user.count()).toBe(2);
  });

  it('sets values from hooks of a sub-query when `orCreate` creates a record', async () => {
    const createProfile = db.$prepare(() =>
      db.profile.find(0).orCreate({
        Bio: 'bio',
        UserId: () =>
          db.user
            .beforeCreate(({ set }) => set({ Name: 'from hook' }))
            .get('Id')
            .create(UserData),
      }),
    );

    await createProfile();

    expect(await db.user.pluck('Name')).toEqual(['from hook']);
  });

  it('calls hooks of a sub-query once in each parallel run of `orCreate`', async () => {
    let calls = 0;
    let resumeRun1: () => void;
    const run2Finished = new Promise<void>((resolve) => {
      resumeRun1 = resolve;
    });
    const createProfile = db.$prepare(() =>
      db.profile.find(0).orCreate({
        Bio: 'bio',
        UserId: () =>
          db.user
            .beforeCreate(async ({ set }) => {
              const call = ++calls;
              if (call === 1) await run2Finished;
              set({ Name: `from call ${call}` });
            })
            .get('Id')
            .create(UserData),
      }),
    );

    const runs = [createProfile(), createProfile()];
    await Promise.race(runs);
    resumeRun1!();
    await Promise.all(runs);

    expect(await db.user.order('Id').pluck('Name')).toEqual([
      'from call 2',
      'from call 1',
    ]);
  });
});
