import { db, sql, useTestDatabase, UserData } from 'test-utils';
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

  it('uses the default schema of each call', async () => {
    const user = db.user.withSchema(undefined);
    const renameUsers = db.$prepare<{ name: string }>(({ name }) =>
      user.all().update({ Name: () => name }),
    );
    const rename = (schema: string, name: string) =>
      db.$withOptions({ schema }, () => renameUsers({ name }));

    await db.user.create(UserData);
    await db.$query`CREATE TEMP TABLE "user" ON COMMIT DROP AS SELECT * FROM schema.user`;

    await rename('schema', 'name 1');
    await rename('pg_temp', 'name 2');

    expect(await db.user.get('Name')).toBe('name 1');
    expect(await db.user.withSchema('pg_temp').get('Name')).toBe('name 2');
  });

  it('uses the schema that a function returns in each call', async () => {
    let schema = 'schema';
    const countUsers = db.$prepare(() => db.user.withSchema(undefined).count());

    await db.user.create(UserData);
    await db.$query`CREATE TEMP TABLE "user" ON COMMIT DROP AS SELECT * FROM schema.user LIMIT 0`;

    await db.$withOptions({ schema: () => schema }, async () => {
      expect(await countUsers()).toBe(1);

      schema = 'pg_temp';
      expect(await countUsers()).toBe(0);
    });
  });

  it('uses the schema that a function returns at the start of the call', async () => {
    const getSchema = jest.fn(() => 'pg_temp').mockReturnValueOnce('schema');
    const countUsers = db.$prepare(() => db.user.withSchema(undefined).count());

    await db.user.create(UserData);
    await db.$query`CREATE TEMP TABLE "user" ON COMMIT DROP AS SELECT * FROM schema.user LIMIT 0`;

    for (const schema of [getSchema, 'schema']) {
      const count = await db.$withOptions({ schema }, () => countUsers());
      expect(count).toBe(1);
    }
  });

  it('builds SQL again only when the schema changes', async () => {
    let builds = 0;
    const getBuilds = db.$prepare(() =>
      db.user
        .withSchema(undefined)
        .get(sql(() => sql`${++builds}::int`).type((t) => t.integer())),
    );

    await db.user.create(UserData);
    await db.$query`CREATE TEMP TABLE "user" ON COMMIT DROP AS SELECT * FROM schema.user`;

    const results: number[] = [];
    for (const schema of ['schema', 'schema', 'pg_temp', 'schema']) {
      results.push(await db.$withOptions({ schema }, () => getBuilds()));
    }

    expect(results).toEqual([1, 1, 2, 3]);
  });

  it.each(['beforeQuery', 'dynamic SQL'])(
    'keeps hooks of dynamic SQL when a hook of %s runs the same query with another schema',
    async (source) => {
      let schema: string;
      const calls: string[] = [];
      const callHook = (hook: (builtFor: string) => unknown) =>
        sql(() => {
          const builtFor = schema;
          const createUser = db.user
            .beforeCreate(async () => {
              await hook(builtFor);
            })
            .get('Active')
            .insert(UserData);
          return db.user.or(createUser).equals(false);
        });
      const findUsers = db.$prepare(() =>
        db.user
          .withSchema(undefined)
          .beforeQuery(() => runOther('beforeQuery'))
          .where(() => callHook(() => runOther('dynamic SQL')))
          .where(() => callHook((builtFor) => calls.push(builtFor))),
      );
      const run = (value: string): Promise<unknown> =>
        db.$withOptions({ schema: value }, () => {
          schema = value;
          return findUsers();
        });
      const runOther = async (current: string) => {
        if (current === source && schema === 'schema') await run('pg_temp');
      };

      await db.$query`CREATE TEMP TABLE "user" ON COMMIT DROP AS SELECT * FROM schema.user`;

      await run('schema');

      expect(calls.sort()).toEqual(['pg_temp', 'schema']);
    },
  );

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
