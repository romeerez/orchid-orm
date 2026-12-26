import {
  db,
  defineTable,
  expectSql,
  ProfileData,
  sql,
  testDb,
  testDbOptions,
  testOrchidORM,
  testOrchidORMWithAdapter,
  useTestDatabase,
  UserData,
} from 'test-utils';
import { emulateReturnNoRowsOnce } from '../../../test-utils/pqb.test-utils';
import { QueryCreate } from '../../basic-features/mutate/create';
import { QueryUpdate } from '../../basic-features/mutate/update';
import { QueryUpsert } from '../../basic-features/mutate/upsert';
import { QueryDelete } from '../../basic-features/mutate/delete';
import { QueryOrCreate } from '../../basic-features/mutate/or-create';
import { QueryCreateFrom } from '../../basic-features/mutate/create-from';
import { noop } from '../../../utils';
import { NotFoundError } from '../../errors';
import { _appendQuery } from '../append-query/append-query';

const hookSet = {
  beforeCreate: {
    Password: 'password from beforeCreate',
  },
  beforeUpdate: {
    Active: false,
  },
  beforeSave: {
    Picture: 'picture from beforeSave',
  },
};

const hookSetCreateValues = {
  ...hookSet.beforeCreate,
  ...hookSet.beforeSave,
};

const hookSetUpdateValues = {
  ...hookSet.beforeUpdate,
  ...hookSet.beforeSave,
};

const hooksWithNoDeps = {
  beforeQuery: { fn: jest.fn().mockName('beforeQuery') },
  beforeCreate: {
    fn: jest
      .fn(({ set }) => {
        set(hookSet.beforeCreate);
      })
      .mockName('beforeCreate'),
  },
  beforeUpdate: {
    fn: jest
      .fn(({ set }) => {
        set(hookSet.beforeUpdate);
      })
      .mockName('beforeUpdate'),
  },
  beforeSave: {
    fn: jest
      .fn(({ set }) => {
        set(hookSet.beforeSave);
      })
      .mockName('beforeSave'),
  },
  beforeDelete: { fn: jest.fn().mockName('beforeDelete') },
  afterQuery: { fn: jest.fn().mockName('afterQuery') },
};

const deps: ('Name' | 'Age')[] = ['Name', 'Age'];
const depData = { Name: 'name', Age: null };

const hooksWithDeps = {
  afterCreate: { deps, fn: jest.fn().mockName('afterCreate') },
  afterUpdate: { deps, fn: jest.fn().mockName('afterUpdate') },
  afterSave: { deps, fn: jest.fn().mockName('afterSave') },
  afterDelete: { deps, fn: jest.fn().mockName('afterDelete') },
  afterCreateCommit: { deps, fn: jest.fn().mockName('afterCreateCommit') },
  afterUpdateCommit: { deps, fn: jest.fn().mockName('afterUpdateCommit') },
  afterSaveCommit: { deps, fn: jest.fn().mockName('afterSaveCommit') },
  afterDeleteCommit: { deps, fn: jest.fn().mockName('afterDeleteCommit') },
};

const hookMap = { ...hooksWithNoDeps, ...hooksWithDeps };

let User = db.user;

for (const k in hookMap) {
  const key = k as keyof typeof hookMap;
  const hook = hookMap[key];
  if ('deps' in hook) {
    User = User[key as keyof typeof hooksWithDeps](hook.deps, hook.fn);
  } else {
    User = User[key as keyof typeof hooksWithNoDeps](hook.fn);
  }
}

const toDataArr = (data?: unknown[], arg?: number | unknown[]) =>
  arg
    ? typeof arg === 'number'
      ? Array.from({ length: arg }, () => data)
      : arg
    : [];

const assert = {
  hooksBeingCalledV2(params: {
    data?: unknown[];
    // rows in any order, such as those returned by `UPDATE ... FROM`
    unordered?: boolean;
    beforeQuery?: number;
    beforeCreate?: number;
    beforeUpdate?: number;
    beforeDelete?: number;
    beforeSave?: number;
    afterQuery?: number;
    afterCreate?: number | unknown[];
    afterUpdate?: number | unknown[];
    afterDelete?: number | unknown[];
    afterSave?: number | unknown[];
    afterCreateCommit?: number | unknown[];
    afterUpdateCommit?: number | unknown[];
    afterDeleteCommit?: number | unknown[];
    afterSaveCommit?: number | unknown[];
  }) {
    const rows = params?.data?.map((item) => expect.objectContaining(item));
    const data = rows && params.unordered ? expect.arrayContaining(rows) : rows;

    const expected = {
      beforeQuery: params.beforeQuery || 0,
      beforeCreate: params.beforeCreate || 0,
      beforeUpdate: params.beforeUpdate || 0,
      beforeDelete: params.beforeDelete || 0,
      beforeSave: params.beforeSave || 0,
      afterQuery: params.afterQuery || 0,
      afterCreate: toDataArr(data, params.afterCreate),
      afterUpdate: toDataArr(data, params.afterUpdate),
      afterDelete: toDataArr(data, params.afterDelete),
      afterSave: toDataArr(data, params.afterSave),
      afterCreateCommit: toDataArr(data, params.afterCreateCommit),
      afterUpdateCommit: toDataArr(data, params.afterUpdateCommit),
      afterDeleteCommit: toDataArr(data, params.afterDeleteCommit),
      afterSaveCommit: toDataArr(data, params.afterSaveCommit),
    };

    const actual = {
      beforeQuery: hookMap.beforeQuery.fn.mock.calls.length,
      beforeCreate: hookMap.beforeCreate.fn.mock.calls.length,
      beforeUpdate: hookMap.beforeUpdate.fn.mock.calls.length,
      beforeDelete: hookMap.beforeDelete.fn.mock.calls.length,
      beforeSave: hookMap.beforeSave.fn.mock.calls.length,
      afterQuery: hookMap.afterQuery.fn.mock.calls.length,
      afterCreate: hookMap.afterCreate.fn.mock.calls.map((call) => call[0]),
      afterUpdate: hookMap.afterUpdate.fn.mock.calls.map((call) => call[0]),
      afterDelete: hookMap.afterDelete.fn.mock.calls.map((call) => call[0]),
      afterSave: hookMap.afterSave.fn.mock.calls.map((call) => call[0]),
      afterCreateCommit: hookMap.afterCreateCommit.fn.mock.calls.map(
        (call) => call[0],
      ),
      afterUpdateCommit: hookMap.afterUpdateCommit.fn.mock.calls.map(
        (call) => call[0],
      ),
      afterDeleteCommit: hookMap.afterDeleteCommit.fn.mock.calls.map(
        (call) => call[0],
      ),
      afterSaveCommit: hookMap.afterSaveCommit.fn.mock.calls.map(
        (call) => call[0],
      ),
    };

    expect(actual).toEqual(expected);
  },
  createHooksBeingCalled({ data, cte }: { data: unknown[]; cte?: boolean }) {
    assert.hooksBeingCalledV2({
      data,
      beforeQuery: cte ? 0 : 1,
      afterQuery: cte ? 0 : 1,
      beforeCreate: 1,
      beforeSave: 1,
      afterCreate: 1,
      afterSave: 1,
      afterCreateCommit: 1,
      afterSaveCommit: 1,
    });
  },
  updateHooksBeingCalled({
    data,
    cte,
    unordered,
  }: {
    data: unknown[];
    cte?: boolean;
    unordered?: boolean;
  }) {
    assert.hooksBeingCalledV2({
      data,
      unordered,
      beforeQuery: cte ? 0 : 1,
      afterQuery: cte ? 0 : 1,
      beforeUpdate: 1,
      beforeSave: 1,
      afterUpdate: 1,
      afterSave: 1,
      afterUpdateCommit: 1,
      afterSaveCommit: 1,
    });
  },
  upsertCreateHookBeingCalled({
    data,
    cte,
  }: {
    data: unknown[];
    cte?: boolean;
  }) {
    assert.hooksBeingCalledV2({
      data,
      beforeQuery: cte ? 0 : 1,
      afterQuery: cte ? 0 : 1,
      beforeUpdate: 1,
      beforeCreate: 1,
      beforeSave: 2,
      afterCreate: 1,
      afterSave: 1,
      afterCreateCommit: 1,
      afterSaveCommit: 1,
    });
  },
  upsertUpdateHookBeingCalled({
    data,
    cte,
  }: {
    data: unknown[];
    cte?: boolean;
  }) {
    assert.hooksBeingCalledV2({
      data,
      beforeQuery: cte ? 0 : 1,
      afterQuery: cte ? 0 : 1,
      beforeUpdate: 1,
      beforeCreate: cte ? 1 : 0,
      beforeSave: cte ? 2 : 1,
      afterUpdate: 1,
      afterSave: 1,
      afterUpdateCommit: 1,
      afterSaveCommit: 1,
    });
  },
  upsertUpdateIn2ndQueryHooksBeingCalled({ data }: { data: unknown[] }) {
    assert.hooksBeingCalledV2({
      data,
      beforeQuery: 1,
      afterQuery: 1,
      beforeUpdate: 1,
      beforeCreate: 1,
      beforeSave: 2,
      afterUpdate: 1,
      afterSave: 1,
      afterUpdateCommit: 1,
      afterSaveCommit: 1,
    });
  },
  orCreateCreateHooksBeingCalled({ data }: { data: unknown[] }) {
    assert.hooksBeingCalledV2({
      data,
      beforeQuery: 1,
      afterQuery: 1,
      beforeCreate: 1,
      beforeSave: 1,
      afterCreate: 1,
      afterSave: 1,
      afterCreateCommit: 1,
      afterSaveCommit: 1,
    });
  },
  queryHooksBeingCalled({ data }: { data: unknown[] }) {
    assert.hooksBeingCalledV2({
      data,
      beforeQuery: 1,
      afterQuery: 1,
    });
  },
  orCreateFindCteHooksBeingCalled({ data }: { data: unknown[] }) {
    assert.hooksBeingCalledV2({
      data,
      beforeCreate: 1,
      beforeSave: 1,
    });
  },
  orCreateCreateCteHooksBeingCalled({ data }: { data: unknown[] }) {
    assert.hooksBeingCalledV2({
      data,
      beforeCreate: 1,
      beforeSave: 1,
      afterCreate: 1,
      afterSave: 1,
      afterCreateCommit: 1,
      afterSaveCommit: 1,
    });
  },
  deleteHooksCteBeingCalled({ data }: { data: unknown[] }) {
    assert.hooksBeingCalledV2({
      data,
      beforeDelete: 1,
      afterDelete: 1,
      afterDeleteCommit: 1,
    });
  },
};

describe('hooks', () => {
  useTestDatabase(db);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  const tested: Record<string, boolean> = {};

  describe('afterSave and afterSaveCommit applied without afterCreate or afterUpdate', () => {
    it('afterSave should be called properly when creating', async () => {
      const fn = jest.fn();

      const q = db.user.afterSave(['Name'], fn).insert(UserData);
      await q;

      expect(fn.mock.calls).toMatchObject([[[{ Name: UserData.Name }], q]]);
    });

    it('afterSaveCommit should be called properly when creating', async () => {
      const fn = jest.fn();

      const q = db.user.afterSaveCommit(['Name'], fn).insert(UserData);
      await q;

      expect(fn.mock.calls).toMatchObject([[[{ Name: UserData.Name }], q]]);
    });

    it('afterSave should be called properly when updating', async () => {
      const fn = jest.fn();
      const id = await db.user.get('Id').insert(UserData);

      const q = db.user.afterSave(['Name'], fn).find(id).insert(UserData);
      await q;

      expect(fn.mock.calls).toMatchObject([[[{ Name: UserData.Name }], q]]);
    });

    it('afterSaveCommit should be called properly when updating', async () => {
      const fn = jest.fn();
      const id = await db.user.get('Id').insert(UserData);

      const q = db.user.afterSaveCommit(['Name'], fn).find(id).insert(UserData);
      await q;

      expect(fn.mock.calls).toMatchObject([[[{ Name: UserData.Name }], q]]);
    });
  });

  describe('columns parsing', () => {
    it('should parse columns selected by hooks', async () => {
      const fn = jest.fn();

      const createdAt = new Date();

      const res = await db.user
        .afterCreate(['updatedAt'], fn)
        .insert({ ...UserData, createdAt })
        // selecting createdAt as updatedAt in attempt to confuse hook select
        .select({ updatedAt: 'createdAt' });

      const withoutQueryArg = fn.mock.calls.map((call) => call[0]);
      expect(withoutQueryArg).toMatchObject([
        [{ updatedAt: expect.any(Date) }],
      ]);

      // record has updatedAt = createdAt from above
      expect(res.updatedAt.getTime()).toBe(createdAt.getTime());

      // hookSelect was not confused: it received updatedAt
      expect(createdAt.getTime()).not.toBe(
        withoutQueryArg[0][0].updatedAt.getTime(),
      );
    });

    describe('query returning a value', () => {
      const table = testDb(
        'user',
        (t) => ({
          id: t.identity().primaryKey(),
          title: t
            .name('name')
            .text()
            .parse((title) => `title ${title}`),
          password: t
            .text()
            .selectSql((column) => sql`${column}::text`.type((t) => t.text()))
            .parse((password) => `password ${password}`),
          age: t
            .integer()
            .nullable()
            .parseNull(() => 'no age'),
        }),
        undefined,
        { schema: () => 'schema' },
      );
      const data = { title: 'a', password: 'b' };

      it.each([
        { hookColumns: ['title'] },
        { hookColumns: ['password'] },
        { hookColumns: ['title', 'password'] },
      ] as { hookColumns: ('title' | 'password')[] }[])(
        'should parse the value once when hooks require $hookColumns',
        async ({ hookColumns }) => {
          const q = table.afterSave(hookColumns, () => {});

          expect(await q.get('title').create(data)).toBe('title a');
          expect(await q.get('password').create(data)).toBe('password b');
          expect(await q.getOptional('password').create(data)).toBe(
            'password b',
          );
          expect(await q.pluck('title').createMany([data])).toEqual([
            'title a',
          ]);
          expect(await q.pluck('password').createMany([data])).toEqual([
            'password b',
          ]);
        },
      );

      it('should pass the parsed value to a hook that requires the same column', async () => {
        const fn = jest.fn();
        const q = table.afterCreate(['password'], (data) => fn(data));

        await q.get('password').create(data);
        await q.pluck('password').createMany([data]);

        expect(fn.mock.calls).toEqual([
          [[{ password: 'password b' }]],
          [[{ password: 'password b' }]],
        ]);
      });

      it('should parse `null` with `parseNull`', async () => {
        const q = table.afterCreate(['age'], () => {});

        expect(await q.get('age').create(data)).toBe('no age');
        expect(await q.pluck('age').createMany([data])).toEqual(['no age']);
      });

      it('should return the value selected last when a hook requires it', async () => {
        const fn = jest.fn();

        const id = await table
          .afterCreate(['id'], (data) => fn(data))
          .select({ id: 'title' })
          .get('title')
          .get('id')
          .create(data);

        expect(id).toEqual(expect.any(Number));
        expect(fn.mock.calls).toEqual([[[{ id }]]]);
      });
    });

    it('should pass columns with `selectSql` to hooks and return only the selected columns', async () => {
      const table = testDb(
        'user',
        (t) => ({
          id: t.identity().primaryKey(),
          name: t
            .text()
            .selectSql((column) =>
              sql`reverse(${column})`.type((t) => t.text()),
            )
            .parse((name) => `parsed ${name}`),
          password: t.text(),
          age: t.integer().nullable(),
        }),
        undefined,
        { schema: () => 'schema' },
      );
      const fn = jest.fn();
      const create = () =>
        table
          .afterCreate(['name'], (data) => fn(data))
          .select('age')
          .create({ name: 'abc', password: 'password', age: 1 });
      const hookCall = [[{ age: 1, name: 'parsed cba' }]];

      expect(await create()).toEqual({ age: 1 });
      expect(fn.mock.calls).toEqual([hookCall]);

      await db.user.where({ Age: () => create().get('age') });
      expect(fn.mock.calls).toEqual([hookCall, hookCall]);
    });

    it('should share a selected column with hooks when its `selectSql` has a parameter', async () => {
      const table = testDb(
        'user',
        (t) => ({
          id: t.identity().primaryKey(),
          name: t
            .text()
            .selectSql((column) =>
              sql`${column} || ${'!'}`.type((t) => t.text()),
            ),
          password: t.text(),
        }),
        undefined,
        { schema: () => 'schema' },
      );
      const fn = jest.fn();

      const res = await table
        .afterCreate(['name'], (data) => fn(data))
        .select('name')
        .create({ name: 'name', password: 'password' });

      expect(res).toEqual({ name: 'name!' });
      expect(fn.mock.calls).toEqual([[[{ name: 'name!' }]]]);
    });
  });

  describe('set values in before hooks', () => {
    const UserTable = defineTable('user', { schema: () => 'schema' }, (t) => ({
      id: t.identity().primaryKey(),
      name: t.text().unique(),
      password: t
        .text()
        .readOnly()
        .default(() => 'password'),
    }));
    const localDb = testOrchidORMWithAdapter(
      { db: db.$qb },
      { user: UserTable },
    );
    const User = localDb.user;

    it('should set a readonly value in beforeCreate', async () => {
      let cols: string[] | undefined;

      const res = await User.beforeCreate(({ columns, set }) => {
        cols = columns;
        set({ password: 'from hook' });
      }).create({ name: 'name' });

      expect(res.password).toBe('from hook');
      expect(cols).toEqual(['name']);
    });

    it('should set a readonly value in beforeUpdate', async () => {
      const { id } = await User.create({ name: 'name' });
      let cols: string[] | undefined;

      const res = await User.beforeUpdate(({ columns, set }) => {
        cols = columns;
        set({ password: 'from hook' });
      })
        .find(id)
        .update({ name: 'name' })
        .select('password');

      expect(res.password).toBe('from hook');
      expect(cols).toEqual(['name']);
    });

    it('should set a readonly value in beforeSave', async () => {
      let cols: string[] | undefined;

      const res = await User.beforeSave(({ columns, set }) => {
        cols = columns;
        set({ password: 'from hook' });
      }).create({ name: 'name' });

      expect(res.password).toBe('from hook');
      expect(cols).toEqual(['name']);
    });

    it('should replace selected and given values with falsy values when creating from a query', async () => {
      const id = await db.user.get('Id').insert(UserData);

      const user = await db.user
        .beforeCreate(({ set }) => {
          set({ Name: '', Age: 0 });
        })
        .createOneFrom(db.user.find(id).select('Name', 'UserKey', 'Password'), {
          Age: 1,
        });
      expect(user).toMatchObject({ Name: '', Age: 0 });

      const profile = await db.profile
        .beforeCreate(({ set }) => {
          set({ Bio: '' });
        })
        .createOneFrom(db.user.find(id).select({ Bio: 'Name' }), {
          ProfileKey: 'key',
        });
      expect(profile).toMatchObject({ Bio: '' });
    });

    it('should set values when creating from a column of a joined table', async () => {
      const UserId = await db.user.get('Id').insert(UserData);
      const Id = await db.profile.get('Id').insert({ Bio: 'bio', UserId });

      const profile = await db.profile
        .beforeCreate(({ set }) => {
          set({ ProfileKey: 'from hook' });
        })
        .createOneFrom(
          db.user
            .find(UserId)
            .join(db.profile.find(Id), 'UserId', 'User.Id')
            .select('Profile.Bio'),
          {},
        );

      expect(profile).toMatchObject({ Bio: 'bio', ProfileKey: 'from hook' });
    });

    it('should set values when `queryRelated` creates a record for a column value', async () => {
      const user = await db.user.create(UserData);

      await db.user.create({
        ...UserData,
        Name: () =>
          db.user
            .queryRelated('posts', user)
            .beforeCreate(({ set }) => {
              set({ Body: 'from hook' });
            })
            .create({ Title: 'title', Body: 'body' })
            .get('Title'),
      });

      expect(await db.post.pluck('Body')).toEqual(['from hook']);
    });

    it('should let the last `set` call win when hooks are async', async () => {
      const q = User.beforeCreate(async ({ set }) => {
        await User.beforeCreate(({ set }) => set({ password: 'nested' }))
          .insert({ name: 'nested' })
          // start it before the next hook is called
          .then();
        set({ password: 'late' });
      })
        .beforeCreate(({ set }) => set({ name: 'early', password: 'early' }))
        .insert({ name: 'name' });

      await q;

      expect(await User.order('id').select('name', 'password')).toEqual([
        { name: 'nested', password: 'nested' },
        { name: 'early', password: 'late' },
      ]);
    });

    it('should set values of a sub-query when `upsert` creates a record', async () => {
      const createUser = User.beforeCreate(({ set }) => {
        set({ password: 'from hook' });
      })
        .get('id')
        .create({ name: 'name' });

      const UserId = await db.profile
        .find(0)
        .upsert({
          update: { Bio: 'updated' },
          create: { Bio: 'created', UserId: () => createUser },
        })
        .get('UserId');

      expect(await User.find(UserId!).get('password')).toBe('from hook');
    });

    describe('running one query object several times', () => {
      const setInEachRun = (...sets: { name?: string; password?: string }[]) =>
        User.beforeCreate(({ set }) => {
          const values = sets.shift();
          if (values) set(values);
        });

      it('should set values of each run when running in parallel', async () => {
        const q = setInEachRun({ password: 'one' }, { password: 'two' }).insert(
          { name: 'name' },
        );

        await Promise.all([q, q]);

        expect(await User.order('id').pluck('password')).toEqual([
          'one',
          'two',
        ]);
      });

      it('should not keep values for a run that does not call `set`', async () => {
        const q = setInEachRun({ name: 'from hook', password: 'one' })
          .select('name', 'password')
          .create({ name: 'name' });

        expect(await q).toEqual({ name: 'from hook', password: 'one' });
        expect(await q).toEqual({ name: 'name', password: 'password' });
      });

      it('should not keep values for a later run of the second query of `upsert`', async () => {
        const names = ['from hook'];
        let secondQuery: PromiseLike<unknown> | undefined;
        await User.beforeUpdate(({ set }) => {
          const name = names.shift();
          if (name) set({ name });
        })
          .afterQuery((_, q) => {
            secondQuery = q;
          })
          .findBy({ name: 'name' })
          .upsert({ update: { name: 'given' }, create: { name: 'name' } });

        await secondQuery;

        expect(await User.pluck('name')).toEqual(['given']);
      });

      it('should set values of each run in a sub-query', async () => {
        const Id = await db.profile.get('Id').create({ Bio: 'bio' });
        const q = db.profile.find(Id).update({
          UserId: () =>
            setInEachRun({ password: 'one' }, { password: 'two' })
              .get('id')
              .create({ name: 'name' }),
        });

        await Promise.all([q, q]);

        expect(await User.order('id').pluck('password')).toEqual([
          'one',
          'two',
        ]);
      });

      it('should set values of each run in a sub-query of a selected relation', async () => {
        const UserId = await db.user.get('Id').create(UserData);
        const keys = ['one', 'two'];
        const Id = await db.profile
          .get('Id')
          .create({ ...ProfileData, UserId });
        const q = db.profile
          .find(Id)
          .update({ Bio: 'updated' })
          .select({
            user: (q) =>
              q.user.where({
                Name: () =>
                  db.task
                    .beforeCreate(({ set }) => {
                      set({ TaskKey: keys.shift() });
                    })
                    .get('Title')
                    .create({ Title: UserData.Name }),
              }),
          });

        await q;
        await q;

        expect(await db.task.order('Id').pluck('TaskKey')).toEqual([
          'one',
          'two',
        ]);
      });
    });
  });

  describe('select', () => {
    it('should remove duplicated selects', async () => {
      const q = User.select('Id')
        .afterUpdate(['Id', 'Name', 'Age'], noop)
        .afterUpdate(['Id', 'Name', 'Password'], noop)
        .all()
        .update({ Name: 'new name' });

      expectSql(
        q.toSQL(),
        `
          UPDATE "schema"."user" "User"
          SET "name" = $1, "updated_at" = now()
          RETURNING "User"."id" "Id", "User"."name" "Name",
          "User"."age" "Age", "User"."password" "Password"
        `,
        ['new name'],
      );
    });

    it('should work for any query', async () => {
      await User;

      assert.queryHooksBeingCalled({ data: [] });
    });

    it.each([
      { columns: ['Id', 'Name', 'Password'] },
      { columns: ['Password', 'Name', 'Id'] },
    ] as { columns: ('Id' | 'Name' | 'Password')[] }[])(
      'should select columns under the names of other columns when hooks require $columns',
      async ({ columns }) => {
        const after = jest.fn();
        const afterCommit = jest.fn();

        const user = await db.user
          .afterCreate(columns, (data) => after(data))
          .afterCreateCommit(columns, (data) => afterCommit(data))
          .select({ Id: 'Name', Name: 'Password' })
          .create(UserData);

        expect(user).toEqual({ Id: UserData.Name, Name: UserData.Password });

        const hookData = [
          expect.objectContaining({
            Id: expect.any(Number),
            Name: UserData.Name,
            Password: UserData.Password,
          }),
        ];
        expect(after.mock.calls).toEqual([[hookData]]);
        expect(afterCommit.mock.calls).toEqual([[hookData]]);
      },
    );

    describe('names of hook columns are taken by other columns', () => {
      const table = testDb(
        'user',
        (t) => ({
          id: t.identity().primaryKey(),
          name: t.text(),
          name2: t.name('password').text(),
          name3: t.name('picture').text(),
        }),
        undefined,
        {
          schema: () => 'schema',
          computed: (q) => ({
            name4: q.computeAtRuntime(['name'], (user) => user.name),
          }),
        },
      );

      it('should load a hook column under a free name', async () => {
        const fn = jest.fn();

        const user = await table
          .afterCreate(['name', 'name2'], (data) => fn(data))
          .select('name3', 'name4', { name: 'id' })
          .create({ name: 'one', name2: 'two', name3: 'three' });

        expect(user).toEqual({
          name: expect.any(Number),
          name3: 'three',
          name4: 'one',
        });
        expect(fn.mock.calls).toEqual([
          [[expect.objectContaining({ name: 'one', name2: 'two' })]],
        ]);
      });

      it('should load every hook column under its own free name', async () => {
        const fn = jest.fn();
        const ids = Object.fromEntries(
          Array.from({ length: 19 }, (_, i) => [`name${i + 3}`, 'id' as const]),
        );

        // the first free names are `name22` for both `name` and `name2`
        const user = await table
          .afterCreate(['name', 'name2'], (data) => fn(data))
          .select({ name: 'id', name2: 'id', ...ids })
          .create({ name: 'one', name2: 'two', name3: 'three' });

        expect(Object.keys(user)).toHaveLength(21);
        expect(new Set(Object.values(user))).toEqual(
          new Set([expect.any(Number)]),
        );
        expect(fn.mock.calls).toEqual([
          [[expect.objectContaining({ name: 'one', name2: 'two' })]],
        ]);
      });
    });

    it('should load `hasMany` and `hasOne` relations when the query has a `before` hook', async () => {
      const beforeCreate = jest.fn();

      const user = await db.user
        .beforeCreate(() => beforeCreate())
        .create({
          ...UserData,
          posts: { create: [{ Title: UserData.UserKey, Body: 'body' }] },
          profile: { create: { Bio: 'bio', ProfileKey: UserData.UserKey } },
        })
        .select({
          posts: (q) => q.posts.select('Body'),
          profile: (q) => q.profile.select('Bio'),
        });

      expect(user).toEqual({
        posts: [{ Body: 'body' }],
        profile: { Bio: 'bio' },
      });
      expect(beforeCreate).toHaveBeenCalledTimes(1);
    });

    it('should call `before` hooks of a sub-query once when the query selects a relation', async () => {
      const beforeQuery = jest.fn();
      const beforeCreate = jest.fn();

      const profile = await db.profile
        .beforeQuery(() => beforeQuery())
        .create({
          ProfileKey: UserData.UserKey,
          UserId: () =>
            db.user
              .beforeCreate(() => beforeCreate())
              .get('Id')
              .create(UserData),
        })
        .select({ user: (q) => q.user.select('Name') });

      expect(profile).toEqual({ user: { Name: UserData.Name } });
      expect(beforeCreate).toHaveBeenCalledTimes(1);
      // once for the `INSERT`, and once for the `SELECT` that loads the relation
      expect(beforeQuery).toHaveBeenCalledTimes(2);
    });

    it('should set values of a sub-query in a selected relation', async () => {
      const UserId = await db.user.get('Id').create(UserData);

      await db.profile.create({ ...ProfileData, UserId }).select({
        user: (q) =>
          q.user.where({
            Name: () =>
              db.task
                .beforeCreate(({ set }) => {
                  set({ TaskKey: 'from hook' });
                })
                .get('Title')
                .create({ Title: UserData.Name }),
          }),
      });

      expect(await db.task.pluck('TaskKey')).toEqual(['from hook']);
    });
  });

  describe('cte', () => {
    it('supports nesting cte queries one in another', async () => {
      const [updateId, deleteId] = await db.user
        .pluck('Id')
        .insertMany([UserData, { ...UserData, Name: 'deleted' }]);

      await db.user
        .with(
          'cte',
          User.get('Id').whereNot({
            Id: () =>
              User.get('Id').insert({
                ...UserData,
                Name: 'created',
                Age: () =>
                  User.get('Age')
                    .find(updateId)
                    .update({ Name: 'updated', Age: 123 })
                    .whereNot({
                      Name: () => User.find(deleteId).get('Name').delete(),
                    }),
              }),
          }),
        )
        .from('cte');

      const created = [{ Name: 'created', Age: 123 }];
      const updated = [{ Name: 'updated', Age: 123 }];
      const deleted = [{ Name: 'deleted', Age: null }];
      assert.hooksBeingCalledV2({
        beforeCreate: 1,
        beforeUpdate: 1,
        beforeDelete: 1,
        beforeSave: 2,
        afterCreate: [created],
        afterUpdate: [updated],
        afterSave: [[...updated, ...created]],
        afterDelete: [deleted],
        afterCreateCommit: [created],
        afterUpdateCommit: [updated],
        afterSaveCommit: [[...updated, ...created]],
        afterDeleteCommit: [deleted],
      });
    });

    it('should pass all 51 inserted records to the `after` hook', async () => {
      const fn = jest.fn();
      const query = db.user.afterCreate(['Id'], (data) => fn(data.length));

      await db.user.insertMany(
        Array.from({ length: 51 }, () => ({
          ...UserData,
          Name: () => query.get('Name').insert(UserData),
        })),
      );

      expect(fn.mock.calls).toEqual([[51]]);
    });

    it('should pass more than 50 columns, including quoted names and a decimal, to the `after` hook', async () => {
      const names = Array.from({ length: 51 }, (_, i) => `it's "${i}"`);
      const table = testDb(
        'user',
        (t) => ({
          id: t.identity().primaryKey(),
          name: t.text(),
          password: t.text(),
          // is cast to text in JSON
          balance: t.decimal().nullable(),
          ...Object.fromEntries(
            names.map((name) => [name, t.name('name').text().readOnly()]),
          ),
        }),
        undefined,
        { schema: () => 'schema' },
      );
      const fn = jest.fn();

      await db.user.where({
        Id: () =>
          table
            .afterCreate(['balance', ...names] as ['balance'], (data) =>
              fn(data),
            )
            .get('id')
            .insert({ name: 'name', password: 'password', balance: '1.10' }),
      });

      expect(fn.mock.calls[0][0]).toEqual([
        {
          balance: '1.10',
          ...Object.fromEntries(names.map((name) => [name, 'name'])),
        },
      ]);
    });

    it('should pass data to the `after` hook of a sub-query when the table in the database has columns that are not defined', async () => {
      const table = testDb(
        'user',
        (t) => ({
          id: t.identity().primaryKey(),
          name: t.text(),
          password: t.text(),
        }),
        undefined,
        { schema: () => 'schema' },
      );
      const fn = jest.fn();

      const res = await table.create({
        name: () =>
          table
            .afterCreate(['name'], (data) => fn(data))
            .get('name')
            .insert({ name: 'nested', password: 'password' }),
        password: 'password',
      });

      expect(res).toMatchObject({ name: 'nested', password: 'password' });
      expect(fn.mock.calls).toEqual([[[{ name: 'nested' }]]]);
    });

    it('should return all columns of a table that has an SQL computed column when a sub-query has an `after` hook', async () => {
      const table = testDb(
        'tag',
        (t) => ({ tag: t.text().primaryKey() }),
        undefined,
        {
          schema: () => 'schema',
          computed: (q) => ({
            upper: q.sql`upper(tag)`.type((t) => t.text()),
          }),
        },
      );
      await table.insert({ tag: 'tag' });
      const fn = jest.fn();

      const res = await table.where({
        tag: () =>
          db.user
            .afterCreate(['Name'], (data) => fn(data))
            .get('Name')
            .insert({ ...UserData, Name: 'tag' }),
      });

      expect(res).toEqual([{ tag: 'tag' }]);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('should return `json` when a sub-query has an `after` hook', async () => {
      await db.user.insert(UserData);
      const fn = jest.fn();

      const res = await db.user
        .select('Name', 'Active')
        .where({
          Name: () =>
            db.user
              .afterCreate(['Name'], (data) => fn(data))
              .get('Name')
              .insert(UserData),
        })
        .json();

      expect(res).toEqual([{ Name: UserData.Name, Active: null }]);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('should return `json` when sub-queries in `select` and `where` have `after` hooks', async () => {
      await db.user.insert(UserData);
      const fn = jest.fn();
      const insert = () =>
        db.user
          .afterCreate(['Name'], (data) => fn(data))
          .get('Name')
          .insert(UserData);

      const res = await db.user
        .select('Active', { inserted: insert })
        .where({ Name: insert })
        .json();

      expect(res).toEqual([{ Active: null, inserted: UserData.Name }]);
      expect(fn).toHaveBeenCalledTimes(2);
    });

    it('should return `json` when a write in `with` has hooks only for another operation', async () => {
      await db.user.insert(UserData);
      const fn = jest.fn();

      const res = await db.user
        .with(
          'inserted',
          db.user.afterUpdate(['Name'], fn).select('Id').insert(UserData),
        )
        .select('Name', 'Active')
        .where({
          Name: () =>
            db.user
              .afterCreate(['Name'], (data) => fn(data))
              .get('Name')
              .insert(UserData),
        })
        .json();

      expect(res).toEqual([{ Name: UserData.Name, Active: null }]);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('should set values from `before` hooks in the table of a deeply nested query', async () => {
      const taskId = () =>
        db.task
          .beforeCreate(({ set }) => set({ TaskKey: 'from hook' }))
          .get('Id')
          .insert({ Title: 'title' });

      await db.user.insert({
        ...UserData,
        Age: () =>
          User.get('Age').insert({ ...UserData, Name: 'nested', Age: taskId }),
      });

      expect(await db.task.pluck('TaskKey')).toEqual(['from hook']);
    });

    it('supports having multiple cte-hook queries in a select query', async () => {
      await db.user.getOptional('Id').where({
        Id: () => User.get('Id').insert(UserData),
        Name: () => User.get('Name').insert(UserData),
      });

      assert.createHooksBeingCalled({
        data: [depData, depData],
        cte: true,
      });
    });

    it('properly separates data of different hooks, combines data for afterSave hook', async () => {
      const userId = await db.user.get('Id').insert(UserData);

      await db.user.getOptional('Id').where({
        Id: () => User.get('Id').insert({ ...UserData, Name: 'created' }),
        Name: () =>
          User.get('Name')
            .find(userId)
            .update({ ...UserData, Name: 'updated' }),
      });

      assert.hooksBeingCalledV2({
        beforeCreate: 1,
        beforeUpdate: 1,
        beforeSave: 2,
        afterCreate: [[{ ...depData, Name: 'created' }]],
        afterUpdate: [[{ ...depData, Name: 'updated' }]],
        afterSave: [
          [
            { ...depData, Name: 'created' },
            { ...depData, Name: 'updated' },
          ],
        ],
        afterCreateCommit: [[{ ...depData, Name: 'created' }]],
        afterUpdateCommit: [[{ ...depData, Name: 'updated' }]],
        afterSaveCommit: [
          [
            { ...depData, Name: 'created' },
            { ...depData, Name: 'updated' },
          ],
        ],
      });
    });

    describe('hooks of several sub-queries', () => {
      it.each(['afterCreate', 'afterCreateCommit'] as const)(
        'should call an `%s` function shared by two tables for each table',
        async (hook) => {
          const audit = jest.fn();
          const user = db.user[hook](['Name'], audit);
          const profile = db.profile[hook](['Bio'], audit);

          await db.user
            .with('user', user.select('Id').insert(UserData))
            .with('profile', profile.select('Id').insert({ Bio: 'bio' }))
            .count();

          expect(audit.mock.calls.map(([data]) => data)).toEqual([
            [expect.objectContaining({ Name: 'name' })],
            [expect.objectContaining({ Bio: 'bio' })],
          ]);
        },
      );

      it.each([
        ['after', ''],
        ['after commit', 'Commit'],
      ] as const)(
        'should call a function shared by `%s` hooks of create, update, and delete for each operation',
        async (_, commit) => {
          const [updateId, deleteId] = await db.user
            .pluck('Id')
            .insertMany([UserData, UserData]);
          const sync = jest.fn();
          const user = db.user[`afterCreate${commit}`](['Id'], sync)
            [`afterUpdate${commit}`](['Id'], sync)
            [`afterDelete${commit}`](['Id'], sync);

          const createdId = await db.user
            .with('deleted', user.find(deleteId).select('Id').delete())
            .with(
              'updated',
              user.find(updateId).select('Id').update({ Name: 'updated' }),
            )
            .with('created', user.select('Id').insert(UserData))
            .from('created')
            .get('Id');

          expect(sync.mock.calls.map(([data]) => data)).toEqual([
            [{ Id: createdId }],
            [{ Id: updateId }],
            [{ Id: deleteId }],
          ]);
        },
      );

      it.each(['afterUpdate', 'afterUpdateCommit'] as const)(
        'should pass to `%s` only the records of the sub-queries that have this hook',
        async (hook) => {
          const [id1, id2] = await db.user
            .pluck('Id')
            .insertMany([UserData, UserData]);
          const audit = jest.fn();
          const notify = jest.fn();
          const user = db.user[hook](['Id'], audit);

          await db.user
            .with(
              'renamed',
              user
                .where({ Id: id1 })
                .select('Id')
                [hook](['Name'], notify)
                .update({ Name: 'new' }),
            )
            .with(
              'aged',
              user.where({ Id: id2 }).select('Id').update({ Age: 20 }),
            )
            .count();

          expect(audit.mock.calls.map(([data]) => data)).toEqual([
            [{ Id: id1, Name: 'new' }, { Id: id2 }],
          ]);
          expect(notify.mock.calls.map(([data]) => data)).toEqual([
            [{ Id: id1, Name: 'new' }],
          ]);
        },
      );

      it('should separate records of a function shared by `afterSave` and `afterSaveCommit`', async () => {
        const id = await db.user.get('Id').insert(UserData);
        const fn = jest.fn();

        await db.user
          .with(
            'updated',
            db.user
              .afterSaveCommit(['Name'], fn)
              .find(id)
              .select('Name')
              .update({ Name: 'updated' }),
          )
          .with(
            'created',
            db.user
              .afterSave(['Name'], fn)
              .select('Name')
              .insert({ ...UserData, Name: 'created' }),
          )
          .count();

        expect(fn.mock.calls.map(([data]) => data)).toEqual([
          [{ Name: 'created' }],
          [{ Name: 'updated' }],
        ]);
      });

      it('should not call a hook when the sub-query that has it changes nothing', async () => {
        const id = await db.user.get('Id').insert(UserData);
        const audit = jest.fn();
        const notify = jest.fn();
        const user = db.user.afterUpdate(['Id'], audit);

        await db.user
          .with(
            'renamed',
            user
              .where({ Id: 0 })
              .select('Id')
              .afterUpdate(['Name'], notify)
              .update({ Name: 'new' }),
          )
          .with('aged', user.where({ Id: id }).select('Id').update({ Age: 20 }))
          .count();

        expect(audit.mock.calls.map(([data]) => data)).toEqual([[{ Id: id }]]);
        expect(notify).not.toHaveBeenCalled();
      });

      it('should pass each record once when a hook is added to the same sub-query twice', async () => {
        const audit = jest.fn();
        const user = db.user
          .afterCreate(['Name'], audit)
          .afterCreate(['Name'], audit);

        await db.user
          .with('created', user.select('Name').insert(UserData))
          .count();

        expect(audit.mock.calls.map(([data]) => data)).toEqual([
          [{ Name: 'name' }],
        ]);
      });
    });

    it('should support cte-hook queries nested inside a select query', async () => {
      await db.user.getOptional('Id').where({
        Id: () =>
          User.get('Id').insert({
            ...UserData,
            Name: 'created',
          }),
      });

      assert.createHooksBeingCalled({
        data: [{ ...depData, Name: 'created' }],
        cte: true,
      });
    });

    it('should select from a read-only CTE on a table with a save hook', async () => {
      await db.user.insert(UserData);
      const afterSaveCommit = jest.fn();
      const user = db.user.afterSaveCommit(['Id'], afterSaveCommit);
      const q = user.with('names', user.select('Name')).from('names').count();

      expectSql(
        q.toSQL(),
        `
          WITH "names" AS (
            SELECT "User"."name" "Name" FROM "schema"."user" "User"
          )
          SELECT count(*) FROM "names"
        `,
      );
      expect(await q).toBe(1);
      expect(afterSaveCommit).not.toHaveBeenCalled();
    });

    it('should collect hook data only from the CTE that writes', async () => {
      await db.user.insert(UserData);
      const afterSave = jest.fn();
      const user = db.user.afterSave(['Name'], afterSave);
      const q = user
        .with('names', user.select('Name'))
        .with('updated', user.all().select('Name').update({ Name: 'updated' }))
        .from('names')
        .take();

      expectSql(
        q.toSQL(),
        `
          WITH "names" AS (
            SELECT "User"."name" "Name" FROM "schema"."user" "User"
          ), "updated" AS (
            UPDATE "schema"."user" "User" SET "name" = $1, "updated_at" = now()
            RETURNING "User"."name" "Name"
          )
          (SELECT *, NULL FROM "names" LIMIT 1)
          UNION ALL
          SELECT NULL, json_build_object('updated', (SELECT json_agg(row_to_json("updated".*)) FROM "updated"))
        `,
        ['updated'],
      );
      expect(await q).toEqual({ Name: UserData.Name });
      expect(afterSave.mock.calls).toEqual([[[{ Name: 'updated' }], q]]);
    });

    it('should select from a delete CTE when the table has only a save hook', async () => {
      await db.user.insert(UserData);
      const user = db.user.afterSave(['Name'], noop);
      const deleted = user.all().select('Id').delete();
      const count = await user.with('deleted', deleted).from('deleted').count();

      expect(count).toBe(1);
    });

    it('automatic cte in `select`', async () => {
      await db.user.select({
        Id: () => User.get('Id').insert(UserData),
      });

      assert.createHooksBeingCalled({
        data: [depData],
        cte: true,
      });
    });

    it('automatic cte in `where` for key-value callback', async () => {
      await db.user.where({
        Id: () => User.get('Id').insert(UserData),
      });

      assert.createHooksBeingCalled({
        data: [depData],
        cte: true,
      });
    });

    it('automatic cte in `where` for a function arg', async () => {
      await db.user.where(() => User.get('Active').insert(UserData));

      assert.createHooksBeingCalled({
        data: [depData],
        cte: true,
      });
    });

    it('automatic cte for a query in expression', async () => {
      await db.user.where((q) =>
        q.or(User.get('Active').insert(UserData)).equals(false),
      );

      assert.createHooksBeingCalled({
        data: [depData],
        cte: true,
      });
    });

    it('supports nested expressions with cte query', async () => {
      await db.user.where((q) =>
        sql(() => q.or(User.get('Active').insert(UserData)).equals(false)),
      );

      assert.createHooksBeingCalled({
        data: [depData],
        cte: true,
      });
    });

    it('should return a value of an SQL expression when a sub-query has an `after` hook (#1134)', async () => {
      await db.user.insert(UserData);
      const fn = jest.fn();

      const users = db.user.where({
        Name: () =>
          db.user
            .afterCreate(['Name'], (data) => fn(data))
            .get('Name')
            .insert(UserData),
      });

      expect(
        await users.pluck((q) =>
          q.sql`${q.column('Name')} || '!'`.type((t) => t.text()),
        ),
      ).toEqual([`${UserData.Name}!`]);
      expect(await users.get('Name').equals(UserData.Name)).toBe(true);
      expect(await users.count().gt(5)).toBe(false);
      expect(
        await db.$qb.from(users.get(sql`1 + 1`.type((t) => t.integer()))),
      ).toEqual([{ '?column?': 2 }]);
      expect(fn).toHaveBeenCalledTimes(4);
    });

    it('should return all columns and a value under a new name when a sub-query has an `after` hook', async () => {
      const fn = jest.fn();

      const res = await db.user.select('*', { years: 'Age' }).create({
        ...UserData,
        Name: () =>
          db.user
            .afterCreate(['Name'], (data) => fn(data))
            .get('Name')
            .insert({ ...UserData, Name: 'nested' }),
        Age: 5,
      });

      expect(res).toMatchObject({ Name: 'nested', Age: 5, years: 5 });
      expect(res).not.toHaveProperty('Password');
      expect(fn).toHaveBeenCalledWith([
        expect.objectContaining({ Name: 'nested' }),
      ]);
    });

    it('should return all columns that are selected twice when a sub-query has an `after` hook', async () => {
      const id = await db.user.get('Id').insert(UserData);
      const fn = jest.fn();

      const res = await db.user
        .select('*')
        .select('*')
        .where({
          Name: () =>
            db.user
              .afterCreate(['Name'], (data) => fn(data))
              .get('Name')
              .insert(UserData),
        });

      expect(res).toEqual([await db.user.find(id)]);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('should return all columns of `with` and a value under a new name when the `after` hook needs one more column', async () => {
      const fn = jest.fn();

      const res = await db.user
        .with(
          'created',
          db.user
            .afterCreate(['Password'], (data) => fn(data))
            .select('Name')
            .insert(UserData),
        )
        .from('created')
        .select('*', { alias: 'Name' });

      expect(res).toMatchObject([
        { Name: UserData.Name, alias: UserData.Name },
      ]);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    describe('union (#1127)', () => {
      const afterSave = jest.fn();
      const user = db.user.afterSave(['Name', 'Password'], (data) =>
        afterSave(data),
      );

      const savedData = (Name: string) => [
        [[expect.objectContaining({ Name, Password: UserData.Password })]],
      ];

      const createUsers = () =>
        db.user.pluck('Id').insertMany([
          { ...UserData, Name: 'one', Age: 1, Data: { name: 'one', tags: [] } },
          { ...UserData, Name: 'two', Age: 2, Data: { name: 'two', tags: [] } },
        ]);

      it.each([
        ['union', ['one', 'two']],
        ['unionAll', ['one', 'two', 'two']],
        ['intersect', ['two']],
        ['intersectAll', ['two']],
        ['except', ['one']],
        ['exceptAll', ['one']],
      ] as const)(
        'should run hooks of a write in `%s`',
        async (method, expected) => {
          const [, id] = await createUsers();
          const update = user.find(id).select('Name').update({ Active: true });

          const res = await db.user.select('Name')[method](update);

          expect(res.map((record) => record.Name).sort()).toEqual(expected);
          expect(afterSave.mock.calls).toEqual(savedData('two'));
        },
      );

      it('should keep the order, limit, and parsing of columns', async () => {
        const [, id] = await createUsers();
        const q = db.user
          .select('Name', 'Age')
          .unionAll(
            user.find(id).select('Name', 'Age').update({ Name: 'three' }),
          ).orderSql`"Name" DESC`.limit(2);

        expectSql(
          q.toSQL(),
          `
            WITH "q" AS (
              UPDATE "schema"."user" "User" SET "name" = $1, "updated_at" = now()
              WHERE "User"."id" = $2
              RETURNING "User"."name" "Name", "User"."age" "Age", "User"."password" "Password"
            ), q2 AS (
              (SELECT "User"."name" "Name", "User"."age" "Age" FROM "schema"."user" "User")
              UNION ALL
              (SELECT "q"."Name","q"."Age" FROM "q")
              ORDER BY "Name" DESC
              LIMIT $3
            )
            SELECT *, NULL "hook data" FROM q2
            UNION ALL
            SELECT q2.*, json_build_object(
              'q', (SELECT json_agg(row_to_json("q".*)) FROM "q"),
              '#q', CASE WHEN (SELECT count(*) FROM "q") < 1 THEN (SELECT ':not-found:1:0')::int END
            )
            FROM (SELECT) h LEFT JOIN q2 ON false
          `,
          ['three', id, 2],
        );
        expect(await q).toEqual([
          { Name: 'two', Age: 2 },
          { Name: 'three', Age: 2 },
        ]);
        expect(afterSave.mock.calls).toEqual(savedData('three'));
      });

      it('should return all columns of a created record', async () => {
        const res = await db.user.unionAll(user.create(UserData));

        expect(res).toMatchObject([{ Name: UserData.Name }]);
        expect(res[0]).not.toHaveProperty('Password');
        expect(afterSave.mock.calls).toEqual(savedData(UserData.Name));
      });

      it('should return a single `json` column', async () => {
        const [id1, id2] = await createUsers();

        const res = await db.user
          .find(id1)
          .select('Data')
          .unionAll(user.find(id2).select('Data').update({ Active: true }));

        expect(res).toHaveLength(2);
        expect(res).toEqual(
          expect.arrayContaining([
            { Data: { name: 'one', tags: [] } },
            { Data: { name: 'two', tags: [] } },
          ]),
        );
      });

      it('should return values of an SQL expression without a name', async () => {
        const two = sql`1 + 1`.type((t) => t.integer());

        const res = await db.user
          .get(two)
          .unionAll(user.get(two).insert(UserData));

        expect(res).toEqual([{ '?column?': 2 }]);
        expect(afterSave.mock.calls).toEqual(savedData(UserData.Name));
      });

      it('should run hooks of a write in `where` of a part', async () => {
        await createUsers();
        const names = db.user.select('Name');

        const res = await names
          .where({ Name: () => user.get('Name').insert(UserData) })
          .unionAll(names);

        expect(res.map((record) => record.Name).sort()).toEqual(['one', 'two']);
        expect(afterSave.mock.calls).toEqual(savedData(UserData.Name));
      });

      it('should run hooks of a write in a nested `union`', async () => {
        await createUsers();
        const names = db.user.select('Name').where({ Name: 'one' });

        const res = await names.unionAll(
          names.unionAll(user.select('Name').insert(UserData)),
        );

        expect(res.map((record) => record.Name).sort()).toEqual([
          UserData.Name,
          'one',
          'one',
        ]);
        expect(afterSave.mock.calls).toEqual(savedData(UserData.Name));
      });

      it('should reject and save nothing when a record to update is not found', async () => {
        // a separate connection, because the test transaction would hide records that are saved
        const localDb = testOrchidORM(
          { ...testDbOptions, schema: () => 'schema' },
          {
            tag: defineTable('tag', (t) => ({ tag: t.text().primaryKey() })),
          },
        );
        const tags = localDb.tag.where({ tag: 'created in union' });
        const insert = localDb.tag
          .afterCreate(['tag'], (data) => afterSave(data))
          .select('tag')
          .insert({ tag: 'created in union' });
        const missing = localDb.tag.find('missing');

        try {
          await expect(
            insert.unionAll(missing.select('tag').update({ tag: 'new' })),
          ).rejects.toThrow(NotFoundError);

          await expect(
            insert.unionAll(
              missing
                .get(sql`'value'`.type((t) => t.text()))
                .update({ tag: 'new' }) as never,
            ),
          ).rejects.toThrow(NotFoundError);

          expect(afterSave).not.toHaveBeenCalled();
          expect(await tags.count()).toBe(0);
        } finally {
          await tags.delete();
          await localDb.$close();
        }
      });
    });
  });

  describe('create', () => {
    it('should handle various create return types', async () => {
      const queries = [
        User.count().create(UserData),
        User.create(UserData).take(),
        User.create(UserData).takeOptional(),
        User.createMany([UserData]),
        User.create(UserData).get('Id'),
        User.create(UserData).getOptional('Id'),
        User.createMany([UserData]).pluck('Id'),
        User.createMany([UserData]).select('Id').rows(),
        User.create(UserData).exec(),
      ];

      for (const query of queries) {
        jest.clearAllMocks();

        await query;

        assert.createHooksBeingCalled({ data: [depData] });
      }
    });

    it.each(['create', 'insert'] as const)(
      'should work for %s',
      async (method) => {
        tested[method] = true;

        const res = await User[method](UserData).select('*', 'Password');
        expect(res).toMatchObject(hookSetCreateValues);

        assert.createHooksBeingCalled({ data: [depData] });
      },
    );

    it.each(['create', 'insert'] as const)(
      'should work for %s with empty set',
      async (method) => {
        const res = await db.user
          .beforeSave(({ set }) => {
            set(UserData);
          })
          [method]({} as never)
          .select('Name', 'Password');

        expect(res).toMatchObject({
          Name: UserData.Name,
          Password: UserData.Password,
        });
      },
    );

    it.each(['createMany', 'insertMany'] as const)(
      'should work for %s',
      async (method) => {
        tested[method] = true;

        const res = await User[method]([UserData, UserData]).select(
          '*',
          'Password',
        );
        expect(res).toMatchObject([hookSetCreateValues, hookSetCreateValues]);

        assert.createHooksBeingCalled({ data: [depData, depData] });
      },
    );

    it.each(['createOneFrom', 'insertOneFrom'] as const)(
      'should work for %s',
      async (method) => {
        tested[method] = true;

        await User.insert(UserData);
        jest.clearAllMocks();

        const res = await User[method](
          User.select('Name', 'Password').take(),
        ).select('*', 'Password');

        expect(res).toMatchObject(hookSetCreateValues);

        assert.createHooksBeingCalled({ data: [depData] });
      },
    );

    it.each(['createOneFrom', 'insertOneFrom'] as const)(
      'should work for %s with a custom key',
      async (method) => {
        tested[method] = true;

        await User.insert(UserData);
        jest.clearAllMocks();

        const res = await User[method](
          User.select('Name', 'UserKey', 'Password').take(),
          {
            Age: 42,
            Picture: 'Picture',
          },
        ).select('*', 'Password');
        expect(res).toMatchObject(hookSetCreateValues);

        assert.createHooksBeingCalled({ data: [{ ...depData, Age: 42 }] });
      },
    );

    it.each(['createManyFrom', 'insertManyFrom'] as const)(
      'should work for %s',
      async (method) => {
        tested[method] = true;

        await User.insert(UserData);
        jest.clearAllMocks();

        const res = await User[method](
          User.select('Name', 'UserKey', 'Password').take(),
          [
            {
              Age: 42,
              Picture: 'Picture',
            },
            {
              Age: 42,
              Picture: 'Picture',
            },
          ],
        ).select('*', 'Password');

        expect(res).toMatchObject([hookSetCreateValues, hookSetCreateValues]);

        assert.createHooksBeingCalled({
          data: [
            { ...depData, Age: 42 },
            { ...depData, Age: 42 },
          ],
        });
      },
    );

    it.each(['createForEachFrom', 'insertForEachFrom'] as const)(
      'should work for %s',
      async (method) => {
        tested[method] = true;

        await User.insertMany([
          { ...UserData, Name: 'one' },
          { ...UserData, Name: 'two' },
        ]);
        jest.clearAllMocks();

        const res = await User[method](
          User.select('Name', 'Password').order('Name'),
        ).select('*', 'Password');

        expect(res).toMatchObject([hookSetCreateValues, hookSetCreateValues]);

        assert.createHooksBeingCalled({
          data: [{ Name: 'one' }, { Name: 'two' }],
        });
      },
    );

    describe('cte', () => {
      describe('create methods in cte', () => {
        it('insert', async () => {
          await db.user
            .with('cte', User.insert({ ...UserData, Age: 123 }))
            .from('cte');

          assert.createHooksBeingCalled({
            data: [{ Name: UserData.Name, Age: 123 }],
            cte: true,
          });
        });

        it('create', async () => {
          const createQuery = User.create({ ...UserData, Age: 1 }).select('Id');

          const res = await db.user
            .with('Name', createQuery)
            .from('Name')
            .select({ Name: 'Id' });

          expect(res).toEqual([{ Name: expect.any(Number) }]);

          assert.createHooksBeingCalled({
            data: [{ Name: UserData.Name, Age: 1 }],
            cte: true,
          });
        });

        it('createMany', async () => {
          const createQuery = User.createMany([
            { ...UserData, Age: 1 },
            { ...UserData, Age: 1 },
          ]).select('Id');

          const res = await db.user
            .with('Name', createQuery)
            .from('Name')
            .select({ Name: 'Id' });

          expect(res).toEqual([
            { Name: expect.any(Number) },
            { Name: expect.any(Number) },
          ]);

          assert.createHooksBeingCalled({
            data: [
              { Name: UserData.Name, Age: 1 },
              { Name: UserData.Name, Age: 1 },
            ],
            cte: true,
          });
        });

        it('createOneFrom', async () => {
          await db.user.insert({ ...UserData, Age: 123 });

          const res = await db.user
            .with(
              'cte',
              User.createOneFrom(User.select('Name', 'Password', 'Age').take()),
            )
            .from('cte')
            .select('Name', 'Age');

          expect(res).toMatchObject([{ Name: UserData.Name, Age: 123 }]);

          assert.createHooksBeingCalled({
            data: [{ Name: UserData.Name, Age: 123 }],
            cte: true,
          });
        });

        it('createOneFrom create', async () => {
          await db.user.createOneFrom(
            User.create(UserData).select('Name', 'Password'),
          );

          assert.createHooksBeingCalled({
            data: [depData],
            cte: true,
          });
        });

        it('createManyFrom', async () => {
          await db.user.insert(UserData);

          const res = await db.user
            .with(
              'cte',
              User.createManyFrom(
                User.select('Name', 'UserKey', 'Password').take(),
                [{ Age: 1 }, { Age: 2 }],
              ),
            )
            .from('cte')
            .select('Name', 'Age');

          expect(res).toMatchObject([
            { Name: UserData.Name, Age: 1 },
            { Name: UserData.Name, Age: 2 },
          ]);

          assert.createHooksBeingCalled({
            data: [
              { Name: UserData.Name, Age: 1 },
              { Name: UserData.Name, Age: 2 },
            ],
            cte: true,
          });
        });

        it('createManyFrom create', async () => {
          await db.user.createManyFrom(
            User.create(UserData).select('Name', 'UserKey', 'Password'),
            [{ Age: 1 }, { Age: 2 }],
          );

          assert.createHooksBeingCalled({
            data: [depData],
            cte: true,
          });
        });

        it('createForEachFrom', async () => {
          await db.user.insertMany([
            { ...UserData, Age: 1 },
            { ...UserData, Age: 2 },
          ]);

          const res = await db.user
            .with(
              'cte',
              User.createForEachFrom(
                User.select('Name', 'UserKey', 'Password', 'Age').order('Age'),
              ),
            )
            .from('cte')
            .select('Name', 'Age')
            .order('Age');

          expect(res).toMatchObject([
            { Name: UserData.Name, Age: 1 },
            { Name: UserData.Name, Age: 2 },
          ]);

          assert.createHooksBeingCalled({
            data: [
              { Name: UserData.Name, Age: 1 },
              { Name: UserData.Name, Age: 2 },
            ],
            cte: true,
          });
        });
      });

      describe('nested create methods', () => {
        it('create in create', async () => {
          const res = await db.profile.create({
            Bio: ProfileData.Bio,
            ProfileKey: 'key',
            UserId: () => User.create({ ...UserData, Age: 123 }).get('Id'),
          });

          expect(res).toMatchObject({
            Bio: ProfileData.Bio,
            UserId: expect.any(Number),
          });

          assert.createHooksBeingCalled({
            data: [{ Name: UserData.Name, Age: 123 }],
            cte: true,
          });
        });

        it('create in createMany', async () => {
          const res = await db.profile.createMany([
            {
              Bio: ProfileData.Bio,
              ProfileKey: 'key',
              UserId: () => User.create({ ...UserData, Age: 20 }).get('Id'),
            },
            {
              Bio: ProfileData.Bio,
              ProfileKey: 'key2',
              UserId: () => User.create({ ...UserData, Age: 30 }).get('Id'),
            },
          ]);

          expect(res).toMatchObject([
            { Bio: ProfileData.Bio, UserId: expect.any(Number) },
            { Bio: ProfileData.Bio, UserId: expect.any(Number) },
          ]);

          assert.createHooksBeingCalled({
            data: [
              { Name: UserData.Name, Age: 20 },
              { Name: UserData.Name, Age: 30 },
            ],
            cte: true,
          });
        });
      });

      it('should have empty returning if has no hooks and moved to CTE', async () => {
        await db.user.insert({
          ...UserData,
          Name: () => User.get('Name').insert({ ...UserData, Name: 'inner' }),
        });

        assert.createHooksBeingCalled({
          data: [{ Name: 'inner' }],
          cte: true,
        });
      });
    });
  });

  describe('update', () => {
    it('should handle various update return types', async () => {
      const Id = await User.get('Id').create(UserData);

      const queries = [
        User.find(Id).update(UserData),
        User.find(Id).update(UserData).take(),
        User.find(Id).update(UserData).takeOptional(),
        User.where({ Id }).update(UserData),
        User.find(Id).update(UserData).get('Id'),
        User.find(Id).update(UserData).getOptional('Id'),
        User.where({ Id }).update(UserData).pluck('Id'),
        User.where({ Id }).update(UserData).select('Id').rows(),
        User.find(Id).update(UserData).exec(),
      ];

      for (const query of queries) {
        jest.clearAllMocks();

        await query;

        assert.updateHooksBeingCalled({ data: [depData] });
      }
    });

    it('should not select the same column twice when using get', async () => {
      const q = User.find(0).get('Age').update({ Name: 'updated' });

      expectSql(
        q.toSQL(),
        `
          UPDATE "schema"."user" "User" SET "name" = $1, "updated_at" = now()
          WHERE "User"."id" = $2
          RETURNING "User"."age", "User"."name" "Name"
        `,
        ['updated', 0],
      );
    });

    it('should not call afterUpdate hooks when did not update', async () => {
      await User.find(0).update({ Name: 'new name' });

      assert.hooksBeingCalledV2({
        beforeQuery: 1,
        beforeUpdate: 1,
        beforeSave: 1,
        afterQuery: 1,
      });
    });

    it.each(['update', 'updateOrThrow'] as const)(
      'should work for %s',
      async (method) => {
        tested[method] = true;

        const Id = await User.get('Id').create(UserData);
        jest.clearAllMocks();

        const res = await User.find(Id)
          [method]({
            Name: 'new name',
            Active: true,
          })
          .selectAll();
        expect(res).toMatchObject(hookSetUpdateValues);

        assert.updateHooksBeingCalled({
          data: [{ Name: 'new name' }],
        });
      },
    );

    it.each(['increment', 'decrement'] as const)(
      'should work for %s',
      async (method) => {
        tested[method] = true;

        const Id = await User.get('Id').create({ ...UserData, Age: 20 });
        jest.clearAllMocks();

        const res = await User.find(Id)[method]('Age').selectAll();
        expect(res).toMatchObject(hookSetUpdateValues);

        assert.updateHooksBeingCalled({
          data: [
            {
              Name: UserData.Name,
              Age: method === 'increment' ? 21 : 19,
            },
          ],
        });
      },
    );

    describe('updateFrom', () => {
      tested.updateFrom = tested.set = true;

      it('should not call afterUpdate hooks when did not update', async () => {
        await User.updateFrom(() => User.as('u').findOptional(0)).set({
          Name: 'new name',
        });

        assert.hooksBeingCalledV2({
          beforeQuery: 1,
          beforeUpdate: 1,
          beforeSave: 1,
          afterQuery: 1,
        });
      });

      it('should work', async () => {
        const Id = await User.get('Id').create(UserData);
        jest.clearAllMocks();

        const res = await User.updateFrom(
          () => User.as('u').find(Id),
          (q) => q.on('u.Id', 'User.Id'),
        )
          .set({
            Name: 'new name',
            Active: true,
          })
          .selectAll();

        expect(res).toMatchObject([hookSetUpdateValues]);

        assert.updateHooksBeingCalled({
          data: [{ Name: 'new name' }],
        });
      });
    });

    describe('updateMany', () => {
      it.each(['updateMany', 'updateManyOptional'] as const)(
        'should fire update hooks for %s',
        async (method) => {
          tested[method] = true;

          const ids = await Promise.all([
            User.get('Id').create({ ...UserData, Name: 'um1' }),
            User.get('Id').create({ ...UserData, Name: 'um2' }),
          ]);
          jest.clearAllMocks();

          await User[method]([
            { Id: ids[0], Name: 'new1' },
            { Id: ids[1], Name: 'new2' },
          ]);

          assert.updateHooksBeingCalled({
            data: [{ Name: 'new1' }, { Name: 'new2' }],
            unordered: true,
          });
        },
      );

      it.each(['updateManyBy', 'updateManyByOptional'] as const)(
        'should fire update hooks for %s',
        async (method) => {
          tested[method] = true;

          const ids = await Promise.all([
            User.get('Id').create({ ...UserData, Name: 'umby1' }),
            User.get('Id').create({ ...UserData, Name: 'umby2' }),
          ]);
          jest.clearAllMocks();

          await User[method]('Id', [
            { Id: ids[0], Name: 'umby3', Password: 'pw1' },
            { Id: ids[1], Name: 'umby4', Password: 'pw2' },
          ]);

          assert.updateHooksBeingCalled({
            data: [{ Name: 'umby3' }, { Name: 'umby4' }],
            unordered: true,
          });
        },
      );

      it('should apply hookSet values from beforeUpdate', async () => {
        const Id = await User.get('Id').create({
          ...UserData,
          Name: 'hook-test',
        });
        jest.clearAllMocks();

        const result = await User.selectAll().updateMany([
          { Id, Name: 'hook-updated' },
        ]);

        // hookSet.beforeUpdate sets Active: false
        // hookSet.beforeSave sets Picture: 'Picture from beforeSave'
        expect(result[0]).toMatchObject(hookSetUpdateValues);
      });

      it('should expose per-row setColumns in beforeUpdate columns', async () => {
        const Id = await User.get('Id').create({
          ...UserData,
          Name: 'cols-test',
        });

        let cols: string[] | undefined;

        await User.beforeUpdate(({ columns }) => {
          cols = columns;
        }).updateMany([{ Id, Name: 'cols-updated' }]);

        expect(cols).toEqual(['Name']);
      });

      it('should merge per-row and .set() columns in beforeUpdate', async () => {
        const Id = await User.get('Id').create({
          ...UserData,
          Name: 'merge-test',
        });

        let cols: string[] | undefined;

        await User.beforeUpdate(({ columns }) => {
          cols = columns;
        })
          .updateMany([{ Id, Name: 'merge-updated' }])
          .set({ Password: 'shared' });

        // 'Password' from .set(), 'Name' from per-row setColumns
        expect(cols).toEqual(['Password', 'Name']);
      });

      it('should not duplicate columns when .set() overlaps per-row', async () => {
        const Id = await User.get('Id').create({
          ...UserData,
          Name: 'dedup-test',
        });
        jest.clearAllMocks();

        let cols: string[] | undefined;

        await User.beforeUpdate(({ columns }) => {
          cols = columns;
        })
          .updateMany([{ Id, Name: 'dedup-updated' }])
          .set({ Name: 'ignored-shared' });

        // 'Name' appears in both .set() and per-row — must appear only once
        expect(cols).toEqual(['Name']);

        assert.updateHooksBeingCalled({
          data: [{ Name: 'ignored-shared' }],
        });
      });
    });

    describe('cte', () => {
      describe('update methods in cte', () => {
        it('update', async () => {
          const Id = await User.get('Id').insert(UserData);
          jest.clearAllMocks();

          await db.user
            .with('cte', User.find(Id).update({ Name: 'new name', Age: 123 }))
            .from('cte');

          assert.updateHooksBeingCalled({
            data: [{ Name: 'new name', Age: 123 }],
            cte: true,
          });
        });

        it('updateFrom', async () => {
          await User.get('Id').insert(UserData);
          jest.clearAllMocks();

          await db.user
            .with(
              'cte',
              User.updateFrom(() => User.as('u').take()).set({
                Name: 'new name',
                Age: 123,
              }),
            )
            .from('cte');

          assert.updateHooksBeingCalled({
            data: [{ Name: 'new name', Age: 123 }],
            cte: true,
          });
        });

        it.each(['increment', 'decrement'] as const)('%s', async (method) => {
          const Id = await User.get('Id').insert({ ...UserData, Age: 20 });
          jest.clearAllMocks();

          await db.user.with('cte', User.find(Id)[method]('Age')).from('cte');

          assert.updateHooksBeingCalled({
            data: [
              {
                Name: UserData.Name,
                Age: method === 'increment' ? 21 : 19,
              },
            ],
            cte: true,
          });
        });
      });
    });
  });

  describe('upsert', () => {
    it('should work for upsert create', async () => {
      tested.upsert = true;

      const res = await User.find(1)
        .upsert({
          update: { Name: 'new name' },
          create: { ...UserData, Name: 'created' },
        })
        .select('*', 'Password');

      expect(res).toMatchObject({ Name: 'created' });
      expect(res).toMatchObject(hookSetCreateValues);

      assert.upsertCreateHookBeingCalled({
        data: [{ ...depData, Name: 'created' }],
      });
    });

    it('should work for upsert update', async () => {
      const Id = await db.user.get('Id').create(UserData);
      jest.clearAllMocks();

      const res = await User.find(Id)
        .upsert({
          update: { Name: 'new name' },
          create: UserData,
        })
        .select('*', 'Password');
      expect(res).toMatchObject(hookSetUpdateValues);

      assert.upsertUpdateHookBeingCalled({ data: [{ Name: 'new name' }] });
    });

    it('should properly update and not call after create hooks if it was updated in 2nd query', async () => {
      const Id = await db.user.get('Id').create(UserData);
      jest.clearAllMocks();

      const q = User.find(Id)
        .upsert({
          update: {
            Name: 'new name',
            // hooks replace these values
            Active: true,
            Picture: 'from update',
          },
          create: UserData,
        })
        .select('*', 'Password');

      emulateReturnNoRowsOnce();

      const res = await q;

      expect(res).toMatchObject(hookSetUpdateValues);

      assert.upsertUpdateIn2ndQueryHooksBeingCalled({
        data: [{ Name: 'new name' }],
      });
    });

    it('should create or update a record when a sub-query in `update` has an `after` hook', async () => {
      const afterCreate = jest.fn();
      const upsert = (id: number) =>
        db.profile
          .find(id)
          .upsert({
            update: {
              Bio: 'updated',
              UserId: () =>
                db.user
                  .afterCreate(['Id'], (data) => afterCreate(data))
                  .get('Id')
                  .create(UserData),
            },
            create: { Bio: 'created' },
          })
          .get('Id');

      const Id = await upsert(0);
      expect(await db.profile.pluck('Bio')).toEqual(['created']);

      afterCreate.mockClear();
      await upsert(Id);
      const profile = await db.profile.find(Id).select('Bio', 'UserId');
      expect(profile.Bio).toBe('updated');
      expect(afterCreate.mock.calls).toMatchObject([
        [[{ Id: profile.UserId }]],
      ]);
    });

    describe('cte', () => {
      it('should update existing record', async () => {
        const Id = await db.user.get('Id').create(UserData);
        jest.clearAllMocks();

        const res = await db.user
          .with(
            'cte',
            User.find(Id)
              .upsert({
                update: { Name: 'new name' },
                create: UserData,
              })
              .select('*', 'Password'),
          )
          .from('cte');

        expect(res).toMatchObject([hookSetUpdateValues]);

        assert.upsertUpdateHookBeingCalled({
          data: [{ Name: 'new name' }],
          cte: true,
        });
      });

      it('should create a new record', async () => {
        const res = await db.user
          .with(
            'cte',
            User.find(0)
              .upsert({
                update: { Name: 'updated' },
                create: { ...UserData, Name: 'created' },
              })
              .select('*', 'Password'),
          )
          .from('cte');

        expect(res).toMatchObject([{ Name: 'created' }]);
        expect(res).toMatchObject([hookSetCreateValues]);

        assert.upsertCreateHookBeingCalled({
          data: [{ Name: 'created' }],
          cte: true,
        });
      });
    });
  });

  describe('orCreate', () => {
    tested.orCreate = true;

    it('should work for orCreate when the record is found', async () => {
      const Id = await db.user.get('Id').create(UserData);

      const res = await User.find(Id)
        .orCreate(UserData)
        .select('*', 'Password');

      expect(res).not.toMatchObject(hookSetCreateValues);

      assert.queryHooksBeingCalled({ data: [depData] });
    });

    it('should work for orCreate when the record is not found', async () => {
      const res = await User.find(1).orCreate(UserData).select('*', 'Password');

      expect(res).toMatchObject(hookSetCreateValues);

      assert.orCreateCreateHooksBeingCalled({ data: [depData] });
    });

    it('should call `before` hooks of a sub-query when the first query finds no record', async () => {
      const beforeCreate = jest.fn();
      const create = {
        Bio: 'created',
        UserId: () =>
          db.user
            .beforeCreate(() => beforeCreate())
            .get('Id')
            .create(UserData),
      };

      const Id = await db.profile.find(0).orCreate(create).get('Id');
      expect(beforeCreate).toHaveBeenCalledTimes(1);

      await db.profile.find(Id).orCreate(create);
      await db.profile.find(Id).upsert({ update: { Bio: 'updated' }, create });
      expect(beforeCreate).toHaveBeenCalledTimes(1);
    });

    describe('cte', () => {
      it('should find existing record', async () => {
        const existing = await db.user.create(UserData);

        const [res] = await db.user
          .with('cte', User.find(existing.Id).orCreate(UserData).selectAll())
          .from('cte')
          .selectAll();

        expect(res).toEqual(existing);

        assert.orCreateFindCteHooksBeingCalled({ data: [depData] });
      });

      it('should create a record', async () => {
        const [res] = await db.user
          .with('cte', User.find(0).orCreate(UserData).select('*', 'Password'))
          .from('cte')
          .selectAll();

        expect(res).toMatchObject(hookSetCreateValues);

        assert.orCreateCreateCteHooksBeingCalled({ data: [depData] });
      });

      it('should set values of a sub-query in the create data', async () => {
        const createProfile = db.profile
          .find(0)
          .orCreate({
            ...ProfileData,
            UserId: () =>
              db.user
                .beforeCreate(({ set }) => {
                  set({ Name: 'from hook' });
                })
                .get('Id')
                .create(UserData),
          })
          .select('Id');

        await db.$qb.with('cte', createProfile).from('cte');

        expect(await db.user.pluck('Name')).toEqual(['from hook']);
      });
    });
  });

  describe('delete', () => {
    tested.delete = true;

    it('should work for delete', async () => {
      const Id = await User.get('Id').create(UserData);
      jest.clearAllMocks();

      await User.find(Id).delete();

      assert.hooksBeingCalledV2({
        data: [depData],
        beforeQuery: 1,
        beforeDelete: 1,
        afterQuery: 1,
        afterDelete: 1,
        afterDeleteCommit: 1,
      });
    });

    it('should return only the selected columns when `where` uses a table with an `after` hook', async () => {
      const Id = await User.get('Id').create(UserData);
      const user = db.user.afterUpdate(['Id'], noop);

      const res = await User.find(Id)
        .select('Id')
        .where({ Id: { in: user.pluck('Id') } })
        .delete();

      expect(res).toEqual({ Id });
    });

    describe('cte', () => {
      it('should delete a record', async () => {
        const Id = await User.get('Id').create(UserData);
        jest.clearAllMocks();

        await db.user.with('cte', User.find(Id).delete()).from('cte');

        assert.deleteHooksCteBeingCalled({
          data: [depData],
        });
      });
    });
  });

  describe('_appendQuery', () => {
    it('should call hooks for the appended create', async () => {
      await _appendQuery(
        db.user.as('main').create(UserData),
        User.create(UserData),
        noop,
      );

      assert.createHooksBeingCalled({ data: [depData], cte: true });
    });

    it('should call hooks for the appended update', async () => {
      const Id = await User.get('Id').create(UserData);
      jest.clearAllMocks();

      await _appendQuery(
        db.user.as('main').create(UserData),
        User.find(Id).update({ Name: 'new name', Age: 123 }),
        noop,
      );

      assert.updateHooksBeingCalled({
        data: [{ Name: 'new name', Age: 123 }],
        cte: true,
      });
    });

    it('should call hooks for the appended delete', async () => {
      const Id = await User.get('Id').create(UserData);
      jest.clearAllMocks();

      await _appendQuery(
        db.user.as('main').create(UserData),
        User.find(Id).delete(),
        noop,
      );

      assert.deleteHooksCteBeingCalled({
        data: [depData],
      });
    });

    it('should call hooks for the appended upsert', async () => {
      jest.clearAllMocks();

      await _appendQuery(
        db.user.as('main').create(UserData),
        User.find(0).upsert({
          update: { Name: 'new name' },
          create: UserData,
        }),
        noop,
      );

      assert.upsertCreateHookBeingCalled({
        data: [depData],
        cte: true,
      });
    });
  });

  it('should cover all cases', () => {
    const createExclude = [
      'constructor',
      'defaults',
      'onConflict',
      'onConflictDoNothing',
    ];

    const constructorExclude = ['constructor'];

    expect(Object.keys(tested).sort()).toEqual(
      [
        ...[
          ...Object.getOwnPropertyNames(QueryCreate.prototype),
          ...Object.getOwnPropertyNames(QueryCreateFrom.prototype),
        ].filter((key) => !createExclude.includes(key)),
        ...Object.getOwnPropertyNames(QueryUpdate.prototype).filter(
          (key) => !constructorExclude.includes(key),
        ),
        ...Object.getOwnPropertyNames(QueryUpsert.prototype).filter(
          (key) => !constructorExclude.includes(key),
        ),
        ...Object.getOwnPropertyNames(QueryOrCreate.prototype).filter(
          (key) => !constructorExclude.includes(key),
        ),
        ...Object.getOwnPropertyNames(QueryDelete.prototype).filter(
          (key) => !constructorExclude.includes(key),
        ),
      ].sort(),
    );
  });
});
