import {
  ChatData,
  db,
  defineTable,
  expectSql,
  MessageData,
  PostData,
  ProfileData,
  sql,
  TaskData,
  UserData,
  useTestDatabase,
} from 'test-utils';
import { orchidORMWithAdapter } from 'orchid-orm';
import { MAX_BINDING_PARAMS } from '../../sql/sql-constants';
import { NotFoundError } from '../../errors';

jest.mock('../../sql/sql-constants', () => ({
  // Behold the power of JS coercions
  MAX_BINDING_PARAMS: {
    value: 100,
    toString() {
      return this.value;
    },
  },
}));

const setMaxBindingParams = (value: number) => {
  (MAX_BINDING_PARAMS as unknown as { value: number }).value = value;
};

describe('mutative queries select relations', () => {
  useTestDatabase();

  describe('select relation after create', () => {
    it('should work in create (belongsTo)', async () => {
      const res = await db.post
        .select({
          user: (q) => q.user.select('Name'),
        })
        .insert({
          ...PostData,
          user: { create: UserData },
        });

      expect(res).toEqual({ user: { Name: 'name' } });

      // testing in case it created more than selected
      const all = await db.user.select('Name');
      expect(all).toEqual([{ Name: 'name' }]);
    });

    it('should work in create (hasOne)', async () => {
      const res = await db.user
        .select({
          profile: (q) => q.profile.select('Bio'),
        })
        .insert({
          ...UserData,
          profile: { create: ProfileData },
        });

      expect(res).toEqual({ profile: { Bio: ProfileData.Bio } });

      // testing in case it created more than selected
      const all = await db.profile.select('Bio');
      expect(all).toEqual([{ Bio: ProfileData.Bio }]);
    });

    it('should work in create (hasMany)', async () => {
      const res = await db.user
        .select({
          posts: (q) => q.posts.select('Body'),
        })
        .insert({
          ...UserData,
          posts: { create: [PostData] },
        });

      expect(res).toEqual({ posts: [{ Body: PostData.Body }] });

      // testing in case it created more than selected
      const all = await db.post.select('Body');
      expect(all).toEqual([{ Body: PostData.Body }]);
    });

    it('should work in create (hasAndBelongsToMany)', async () => {
      const res = await db.user
        .select({
          chats: (q) => q.chats.select('Title'),
        })
        .insert({
          ...UserData,
          chats: { create: [ChatData] },
        });

      expect(res).toEqual({ chats: [{ Title: ChatData.Title }] });

      // testing in case it created more than selected
      const all = await db.chat.select('Title');
      expect(all).toEqual([{ Title: ChatData.Title }]);
    });

    it('should work in create when the record does not match the conditions', async () => {
      const res = await db.user
        .where({ Name: 'default name' })
        .select('Name', { profile: (q) => q.profile.select('Bio') })
        .create({ ...UserData, profile: { create: ProfileData } });

      expect(res).toEqual({
        Name: UserData.Name,
        profile: { Bio: ProfileData.Bio },
      });
    });

    it('should wrap queries in a transaction', async () => {
      // ignore the test transaction once
      const getStore = jest.spyOn(db.$qb.internal.asyncStorage, 'getStore');
      getStore.mockReturnValueOnce(undefined);

      // spy on transaction method
      const transaction = jest.spyOn(db.post, 'transaction');

      await db.post
        .insert({
          ...PostData,
          user: { create: UserData },
        })
        .select({
          user: (q) => q.user.select('Name'),
        });

      expect(transaction).toHaveBeenCalledTimes(1);
    });
  });

  describe('select relation after update', () => {
    it('should work in update (belongsTo)', async () => {
      const post = await db.post.create({
        ...PostData,
        user: { create: UserData },
      });

      const res = await db.post
        .find(post.Id)
        .select({
          user: (q) => q.user.select('Name'),
        })
        .update({
          user: {
            update: {
              Name: 'new name',
            },
          },
        });

      expect(res).toEqual({ user: { Name: 'new name' } });

      const all = await db.user.select('Name');
      expect(all).toEqual([{ Name: 'new name' }]);
    });

    it('should work in update (hasOne)', async () => {
      const user = await db.user.create({
        ...UserData,
        profile: { create: ProfileData },
      });

      const res = await db.user
        .find(user.Id)
        .select({
          profile: (q) => q.profile.select('Bio'),
        })
        .update({
          profile: {
            update: {
              Bio: 'new bio',
            },
          },
        });

      expect(res).toEqual({ profile: { Bio: 'new bio' } });

      const all = await db.profile.select('Bio');
      expect(all).toEqual([{ Bio: 'new bio' }]);
    });

    it('should work in update (hasMany)', async () => {
      const user = await db.user.create({
        ...UserData,
        posts: { create: [PostData] },
      });

      const res = await db.user
        .find(user.Id)
        .select('Name', { posts: (q) => q.posts.select('Body') })
        .update({
          Name: 'new name',
          posts: {
            update: {
              where: { Body: PostData.Body },
              data: { Body: 'new content' },
            },
          },
        });

      expect(res).toEqual({
        Name: 'new name',
        posts: [{ Body: 'new content' }],
      });

      const all = await db.post.select('Body');
      expect(all).toEqual([{ Body: 'new content' }]);
    });

    it('should work in update (hasAndBelongsToMany)', async () => {
      const user = await db.user.create({
        ...UserData,
        chats: { create: [ChatData] },
      });

      const res = await db.user
        .find(user.Id)
        .select({
          chats: (q) => q.chats.select('Title'),
        })
        .update({
          chats: {
            update: {
              where: { Title: ChatData.Title },
              data: { Title: 'new title' },
            },
          },
        });

      expect(res).toEqual({ chats: [{ Title: 'new title' }] });

      const all = await db.chat.select('Title');
      expect(all).toEqual([{ Title: 'new title' }]);
    });

    it('should work when updated records stop matching the conditions (#1088)', async () => {
      const [id1, id2] = await db.user.pluck('Id').createMany([
        { ...UserData, Name: 'first', profile: { create: { Bio: 'bio 1' } } },
        { ...UserData, Name: 'second', profile: { create: { Bio: 'bio 2' } } },
        { ...UserData, Name: 'third', profile: { create: { Bio: 'bio 3' } } },
      ]);

      const res = await db.user
        .where({ Name: 'first' })
        .orWhere({ Name: 'second' })
        .select('Id', { profile: (q) => q.profile.select('Bio') })
        .update({ Name: 'new name' });

      expect(res.sort((a, b) => a.Id - b.Id)).toEqual([
        { Id: id1, profile: { Bio: 'bio 1' } },
        { Id: id2, profile: { Bio: 'bio 2' } },
      ]);
    });

    it('should work when an updated record stops matching the default scope', async () => {
      const ProfileTable = defineTable('profile', (t) => ({
        id: t.identity().primaryKey(),
        userId: t.integer(),
      }));

      const UserTable = defineTable('user', (t) => ({
        id: t.identity().primaryKey(),
        name: t.text(),
        password: t.text(),
        active: t.boolean(),
      }))
        .relations((user) => ({
          profile: user('id').hasOne(() => ProfileTable('userId')),
        }))
        .scopes({ default: (q) => q.where({ active: true }) });

      const local = orchidORMWithAdapter(
        { db: db.$qb, schema: () => 'schema' },
        { user: UserTable, profile: ProfileTable },
      );

      const { id } = await local.user.create({
        name: 'name',
        password: 'password',
        active: true,
        profile: { create: {} },
      });

      const res = await local.user
        .find(id)
        .select({ profile: (q) => q.profile.select('userId') })
        .update({ active: false });

      expect(res).toEqual({ profile: { userId: id } });
    });

    it('should run a write in the conditions once (#1088)', async () => {
      await db.user.create({ ...UserData, profile: { create: ProfileData } });

      const write = {
        Name: () =>
          db.chat.get('Title').create({ ...ChatData, Title: UserData.Name }),
      };

      for (const q of [
        db.user.where(write),
        db.user.where({ Name: 'other' }).orWhere(write),
      ]) {
        await db.chat.all().delete();

        const res = await q
          .select({ profile: (q) => q.profile.select('Bio') })
          .update({ Active: true });

        expect(res).toEqual([{ profile: { Bio: ProfileData.Bio } }]);
        expect(await db.chat.count()).toBe(1);
      }
    });

    describe('composite primary key', () => {
      const ProfileTable = defineTable('profile', (t) => ({
        id: t.identity().primaryKey(),
        groupId: t.name('user_id_no_fkey').integer(),
      }));

      const UserTable = defineTable('user', (t) => ({
        name: t.text(),
        code: t.name('user_key').text(),
        groupId: t.name('age').integer(),
        password: t.text(),
      }))
        .primaryKey(['name', 'code'])
        .relations((user) => ({
          profile: user('groupId').belongsTo(() => ProfileTable('groupId')),
        }));

      const local = orchidORMWithAdapter(
        { db: db.$qb, schema: () => 'schema' },
        { user: UserTable, profile: ProfileTable },
      );

      const update = (where: { groupId?: number; code?: string }) =>
        local.user
          .where(where)
          .select('name', {
            profile: (q) => q.profile.select('groupId').take(),
          })
          .update({ password: 'new password' });

      beforeEach(async () => {
        await local.profile.insert({ groupId: 1 });
        await local.user.insertMany([
          { name: 'a', code: 'b', groupId: 1, password: 'password' },
          { name: 'c', code: 'd', groupId: 1, password: 'password' },
          // Loading this record would throw because it has no profile.
          { name: 'a', code: 'd', groupId: 2, password: 'password' },
        ]);
      });

      it('should load a relation only for the updated record', async () => {
        const res = await update({ code: 'b' });

        expect(res).toEqual([{ name: 'a', profile: { groupId: 1 } }]);
      });

      it('should load relations only for updated records', async () => {
        const res = await update({ groupId: 1 });

        expect(res.sort((a, b) => a.name.localeCompare(b.name))).toEqual([
          { name: 'a', profile: { groupId: 1 } },
          { name: 'c', profile: { groupId: 1 } },
        ]);
      });

      it('should not load relations when no records are updated', async () => {
        const res = await update({ groupId: 3 });

        expect(res).toEqual([]);
      });
    });
  });

  describe('select relation after orCreate', () => {
    it('should work in find or create when finding (belongsTo)', async () => {
      const post = await db.post.create({
        ...PostData,
        user: { create: UserData },
      });

      const res = await db.post
        .select({ user: (q) => q.user.select('Name') })
        .find(post.Id)
        .orCreate({
          ...PostData,
          Title: 'created',
        });

      expect(res).toEqual({ user: { Name: 'name' } });

      const all = await db.user.select('Name');
      expect(all).toEqual([{ Name: 'name' }]);
    });

    it('should work in find or create when finding (hasOne)', async () => {
      const user = await db.user.create({
        ...UserData,
        profile: { create: ProfileData },
      });

      const res = await db.user
        .select({ profile: (q) => q.profile.select('Bio') })
        .find(user.Id)
        .orCreate({
          ...UserData,
          Name: 'created',
        });

      expect(res).toEqual({ profile: { Bio: ProfileData.Bio } });

      const all = await db.profile.select('Bio');
      expect(all).toEqual([{ Bio: ProfileData.Bio }]);
    });

    it('should work in find or create when finding (hasMany)', async () => {
      const user = await db.user.create({
        ...UserData,
        posts: { create: [PostData] },
      });

      const res = await db.user
        .select('Name', { posts: (q) => q.posts.select('Body') })
        .find(user.Id)
        .orCreate({
          ...UserData,
          Name: 'created',
        });

      expect(res).toEqual({
        Name: 'name',
        posts: [{ Body: PostData.Body }],
      });

      const all = await db.post.select('Body');
      expect(all).toEqual([{ Body: PostData.Body }]);
    });

    it('should work in find or create when finding (hasAndBelongsToMany)', async () => {
      const user = await db.user.create({
        ...UserData,
        chats: { create: [ChatData] },
      });

      const res = await db.user
        .select({ chats: (q) => q.chats.select('Title') })
        .find(user.Id)
        .orCreate({
          ...UserData,
          Name: 'created',
        });

      expect(res).toEqual({ chats: [{ Title: ChatData.Title }] });

      const all = await db.chat.select('Title');
      expect(all).toEqual([{ Title: ChatData.Title }]);
    });
  });

  // TODO: once relations can create inside orCreate
  it.todo('should work in find or create when creating');

  describe('select relation after upsert (when updating)', () => {
    it('should work in upsert when updating (belongsTo)', async () => {
      const post = await db.post.create({
        ...PostData,
        user: { create: UserData },
      });

      const res = await db.post
        .find(post.Id)
        .select({
          user: (q) => q.user.select('Name'),
        })
        .upsert({
          update: {
            Body: 'updated',
          },
          create: {
            ...PostData,
            Body: 'created',
          },
        });

      expect(res).toEqual({
        user: { Name: 'name' },
      });

      const all = await db.user.select('Name');
      expect(all).toEqual([{ Name: 'name' }]);
    });

    it('should work in upsert when updating (hasOne)', async () => {
      const user = await db.user.create({
        ...UserData,
        profile: { create: ProfileData },
      });

      const res = await db.user
        .find(user.Id)
        .select({
          profile: (q) => q.profile.select('Bio'),
        })
        .upsert({
          update: {
            Name: 'updated',
          },
          create: {
            ...UserData,
            Name: 'created',
          },
        });

      expect(res).toEqual({
        profile: { Bio: ProfileData.Bio },
      });

      const all = await db.profile.select('Bio');
      expect(all).toEqual([{ Bio: ProfileData.Bio }]);
    });

    it('should work in upsert when updating (hasMany)', async () => {
      const user = await db.user.create({
        ...UserData,
        posts: { create: [PostData] },
      });

      const res = await db.user
        .find(user.Id)
        .select('Name', {
          posts: (q) => q.posts.select('Body'),
        })
        .upsert({
          update: {
            Name: 'updated',
          },
          create: {
            ...UserData,
            Name: 'created',
          },
        });

      expect(res).toEqual({
        Name: 'updated',
        posts: [{ Body: PostData.Body }],
      });

      const all = await db.post.select('Body');
      expect(all).toEqual([{ Body: PostData.Body }]);
    });

    it('should work in upsert when updating (hasAndBelongsToMany)', async () => {
      const user = await db.user.create({
        ...UserData,
        chats: { create: [ChatData] },
      });

      const res = await db.user
        .find(user.Id)
        .select({
          chats: (q) => q.chats.select('Title'),
        })
        .upsert({
          update: {
            Name: 'updated',
          },
          create: {
            ...UserData,
            Name: 'created',
          },
        });

      expect(res).toEqual({
        chats: [{ Title: ChatData.Title }],
      });

      const all = await db.chat.select('Title');
      expect(all).toEqual([{ Title: ChatData.Title }]);
    });

    it('should work in upsert when the updated record stops matching the conditions', async () => {
      const { Id } = await db.user.create({
        ...UserData,
        profile: { create: ProfileData },
      });

      const res = await db.user
        .find(Id)
        .where({ Name: UserData.Name })
        .select('Name', { profile: (q) => q.profile.select('Bio') })
        .upsert({ update: { Name: 'new name' }, create: UserData });

      expect(res).toEqual({
        Name: 'new name',
        profile: { Bio: ProfileData.Bio },
      });
    });
  });

  // TODO: once relations can create inside upsert
  it.todo('should work in upsert when creating');

  describe('delete', () => {
    describe('should work in delete', () => {
      it('belongsTo', async () => {
        const post = await db.post.create({
          Title: 'post',
          Body: 'body',
          user: { create: UserData },
        });

        const res = await db.post
          .find(post.Id)
          .delete()
          .select({ Id: (q) => q.user.select('Name', 'updatedAt').take() });

        expect(res).toEqual({
          Id: {
            updatedAt: expect.any(Date),
            Name: UserData.Name,
          },
        });

        const all = await db.post.select('Title');
        expect(all).toEqual([]);
      });

      it('hasOne', async () => {
        const user = await db.user.create({
          ...UserData,
          profileNoFkey: { create: ProfileData },
        });

        const res = await db.user
          .log(true)
          .find(user.Id)
          .delete()
          .select({ Id: (q) => q.profileNoFkey.select('Bio').take() });

        expect(res).toEqual({
          Id: { Bio: ProfileData.Bio },
        });

        const all = await db.user.select('Name');
        expect(all).toEqual([]);
      });

      it('hasMany', async () => {
        const user = await db.user.create({
          ...UserData,
          postsNoFkey: { create: [PostData] },
        });

        const res = await db.user
          .log(true)
          .find(user.Id)
          .delete()
          .select({ Id: (q) => q.postsNoFkey.select('Body') });

        expect(res).toEqual({
          Id: [{ Body: PostData.Body }],
        });

        const all = await db.user.select('Name');
        expect(all).toEqual([]);
      });

      it('(hasAndBelongsToMany)', async () => {
        const user = await db.user.create({
          ...UserData,
          tasks: { create: [TaskData] },
        });

        const res = await db.user
          .find(user.Id)
          .delete()
          .select({ Id: (q) => q.tasks.select('Title') });

        expect(res).toEqual({
          Id: [{ Title: TaskData.Title }],
        });

        const all = await db.user.select('Name');
        expect(all).toEqual([]);
      });

      it('all columns and a value of a relation under a new name (#1160)', async () => {
        const post = await db.post.create({
          Title: 'post',
          Body: 'body',
          user: { create: UserData },
        });

        const res = await db.post
          .find(post.Id)
          .select('*', { userName: (q) => q.user.get('Name') })
          .delete();

        expect(res).toEqual({ ...post, userName: UserData.Name });
      });
    });

    describe('should not delete if related required record is not found', () => {
      it('belongsTo', async () => {
        const post = await db.post.create({
          Title: 'post',
          Body: 'body',
          user: { create: UserData },
        });

        const q = db.post
          .find(post.Id)
          .delete()
          .select({
            Id: (q) =>
              q.user.where({ Id: 0 }).select('Name', 'updatedAt').take(),
          });

        const err = await q.catch((err) => err);
        expect(err).toBeInstanceOf(NotFoundError);

        const reloadPost = await db.post.findOptional(post.Id);
        expect(reloadPost).toEqual(post);

        const all = await db.post.select('Title');
        expect(all.length).toBe(1);
      });

      it('hasOne', async () => {
        const user = await db.user.create({
          ...UserData,
          profile: { create: ProfileData },
        });

        const q = db.user
          .find(user.Id)
          .delete()
          .select({
            Id: (q) => q.profile.where({ Bio: 'none' }).select('Bio').take(),
          });

        const err = await q.catch((err) => err);
        expect(err).toBeInstanceOf(NotFoundError);

        const reloadObject = await db.user.findOptional(user.Id);
        expect(reloadObject).toEqual(user);

        const all = await db.user.select('Name');
        expect(all.length).toBe(1);
      });

      it('hasMany', async () => {
        const user = await db.user.create({
          ...UserData,
          posts: { create: [PostData] },
        });

        const q = db.user
          .find(user.Id)
          .delete()
          .select({
            Id: (q) => q.posts.where({ Body: 'none' }).select('Body').take(),
          });

        const err = await q.catch((err) => err);
        expect(err).toBeInstanceOf(NotFoundError);

        const reloadObject = await db.user.findOptional(user.Id);
        expect(reloadObject).toEqual(user);

        const all = await db.user.select('Name');
        expect(all.length).toBe(1);
      });

      it('hasAndBelongsToMany', async () => {
        const user = await db.user.create({
          ...UserData,
          chats: { create: [ChatData] },
        });

        const q = db.user
          .find(user.Id)
          .delete()
          .select({
            Id: (q) => q.chats.where({ Title: 'none' }).select('Title').take(),
          });

        const err = await q.catch((err) => err);
        expect(err).toBeInstanceOf(NotFoundError);

        const reloadObject = await db.user.findOptional(user.Id);
        expect(reloadObject).toEqual(user);

        const all = await db.user.select('Name');
        expect(all.length).toBe(1);
      });
    });

    describe('when `where` does not limit the records', () => {
      const createPosts = async () => {
        const UserId = await db.user.get('Id').create(UserData);
        await db.post.insertMany(
          ['one', 'two'].map((Body) => ({
            ...PostData,
            UserId,
            Title: UserData.UserKey,
            Body,
          })),
        );
      };

      it.each([
        ['empty', () => db.post.where({})],
        ['undefined', () => db.post.where({ Id: undefined })],
        ['nested', () => db.post.where({ OR: [{}, { Id: undefined }] })],
        ['empty `whereNotIn`', () => db.post.whereNotIn('Id', [])],
        ['empty `notIn`', () => db.post.where({ Id: { notIn: [] } })],
        ['`limit`', () => db.post.where({ Id: undefined }).limit(1)],
      ])('should throw and keep all records (%s)', async (_, getQuery) => {
        await createPosts();

        for (const q of [
          getQuery()
            .select('Id', { user: (q) => q.user.select('Name') })
            .delete(),
          getQuery()
            .delete()
            .select('Id', { user: (q) => q.user.select('Name') }),
        ]) {
          await expect(q).rejects.toThrow(
            'Dangerous delete without conditions',
          );
        }

        expect(await db.post.count()).toBe(2);
      });

      it('should throw and keep all records when `where({ Id: undefined })` follows a `join`', async () => {
        await createPosts();

        const q = db.post
          .join(db.user, 'Id', 'UserId')
          .where({ Id: undefined })
          .select('Id', { user: (q) => q.user.select('Name') })
          .delete();

        await expect(q).rejects.toThrow('Dangerous delete without conditions');
        expect(await db.post.count()).toBe(2);
      });

      const joinProfile = () =>
        db.post.join(
          db.profile.where({ Bio: ProfileData.Bio }),
          'UserId',
          'UserId',
        );

      it.each([
        ['empty `notIn`', () => joinProfile().where({ Id: { notIn: [] } })],
        ['no arguments', () => joinProfile().where(...[])],
      ])(
        'should delete only records that match a `join` (%s)',
        async (_, getQuery) => {
          await createPosts();
          const { Id: UserId } = await db.user.create({
            ...UserData,
            Name: 'other',
            profile: { create: ProfileData },
            posts: { create: [PostData] },
          });

          const res = await getQuery()
            .select('UserId', { user: (q) => q.user.select('Name') })
            .delete();

          expect(res).toEqual([{ UserId, user: { Name: 'other' } }]);
          expect(await db.post.order('Body').pluck('Body')).toEqual([
            'one',
            'two',
          ]);
        },
      );

      it('should delete all records after explicit `all`', async () => {
        await createPosts();

        const res = await db.post
          .all()
          .where({ Id: undefined })
          .select({ user: (q) => q.user.select('Name') })
          .delete();

        expect(res).toEqual([
          { user: { Name: UserData.Name } },
          { user: { Name: UserData.Name } },
        ]);
        expect(await db.post.count()).toBe(0);
      });

      it('should delete only the records returned by `queryRelated`', async () => {
        await createPosts();
        const user = await db.user.create({
          ...UserData,
          posts: { create: [PostData] },
        });

        const res = await db.user
          .queryRelated('posts', user)
          .where({ Id: undefined })
          .select('Body', { user: (q) => q.user.select('Name') })
          .delete();

        expect(res).toEqual([
          { Body: PostData.Body, user: { Name: UserData.Name } },
        ]);
        expect(await db.post.order('Body').pluck('Body')).toEqual([
          'one',
          'two',
        ]);
      });
    });

    describe('should work in soft delete: it includes deleted records of the main table to query relations after soft deleting it', () => {
      it('belongsTo', async () => {
        const message = await db.message.create({
          ...MessageData,
          chat: { create: ChatData },
          sender: { create: UserData },
        });

        const res = await db.message
          .find(message.Id)
          .delete()
          .select({
            Id: (q) => q.sender.select('Name', 'updatedAt').take(),
          });

        expect(res).toEqual({
          Id: {
            updatedAt: expect.any(Date),
            Name: UserData.Name,
          },
        });

        const all = await db.message.select('Text');
        expect(all).toEqual([]);
      });

      it('hasOne', async () => {
        const message = await db.message.create({
          ...MessageData,
          chat: { create: ChatData },
          sender: { create: { ...UserData, profile: { create: ProfileData } } },
        });

        const res = await db.message
          .find(message.Id)
          .delete()
          .select({
            Id: (q) => q.profile.select('Bio').take(),
          });

        expect(res).toEqual({
          Id: { Bio: ProfileData.Bio },
        });

        const all = await db.message.select('Text');
        expect(all).toEqual([]);
      });

      it('hasMany', async () => {
        const message = await db.message.create({
          ...MessageData,
          chat: { create: ChatData },
          sender: { create: { ...UserData, profile: { create: ProfileData } } },
        });

        const res = await db.message
          .find(message.Id)
          .delete()
          .select({
            Id: (q) => q.profiles.select('Bio'),
          });

        expect(res).toEqual({
          Id: [{ Bio: ProfileData.Bio }],
        });

        const all = await db.message.select('Text');
        expect(all).toEqual([]);
      });

      it('hasAndBelongsToMany', async () => {
        const user = await db.user.create({
          ...UserData,
          tasks: { create: [TaskData] },
        });

        const res = await db.user
          .find(user.Id)
          .delete()
          .select({
            Id: (q) => q.tasks.select('Title'),
          });

        expect(res).toEqual({
          Id: [{ Title: TaskData.Title }],
        });

        const all = await db.user.select('Name');
        expect(all).toEqual([]);
      });
    });

    describe('should work in soft delete if not found', () => {
      it('belongsTo', async () => {
        const message = await db.message.create({
          ...MessageData,
          chat: { create: ChatData },
          sender: { create: UserData },
        });

        const q = db.message
          .find(message.Id)
          .delete()
          .select({
            Id: (q) =>
              q.sender.where({ Id: 0 }).select('Name', 'updatedAt').take(),
          });

        const err = await q.catch((err) => err);
        expect(err).toBeInstanceOf(NotFoundError);

        const reloadedMessage = await db.message.findOptional(message.Id);
        expect(reloadedMessage).toEqual(message);

        const all = await db.message.select('Text');
        expect(all.length).toBe(1);
      });

      it('hasOne', async () => {
        const message = await db.message.create({
          ...MessageData,
          chat: { create: ChatData },
          sender: { create: { ...UserData, profile: { create: ProfileData } } },
        });

        const q = db.message
          .find(message.Id)
          .delete()
          .select({
            Id: (q) => q.profile.where({ Bio: 'none' }).select('Bio').take(),
          });

        const err = await q.catch((err) => err);
        expect(err).toBeInstanceOf(NotFoundError);

        const reloadedMessage = await db.message.findOptional(message.Id);
        expect(reloadedMessage).toEqual(message);

        const all = await db.message.select('Text');
        expect(all.length).toBe(1);
      });

      it('hasMany', async () => {
        const message = await db.message.create({
          ...MessageData,
          chat: { create: ChatData },
          sender: { create: { ...UserData, profile: { create: ProfileData } } },
        });

        const q = db.message
          .find(message.Id)
          .delete()
          .select({
            Id: (q) => q.profiles.where({ Bio: 'none' }).select('Bio').take(),
          });

        const err = await q.catch((err) => err);
        expect(err).toBeInstanceOf(NotFoundError);

        const reloadedMessage = await db.message.findOptional(message.Id);
        expect(reloadedMessage).toEqual(message);

        const all = await db.message.select('Text');
        expect(all.length).toBe(1);
      });

      it('hasAndBelongsToMany', async () => {
        const user = await db.user.create({
          ...UserData,
          tasks: { create: [TaskData] },
        });

        const q = db.user
          .find(user.Id)
          .delete()
          .select({
            Id: (q) => q.tasks.where({ Title: 'none' }).select('Title').take(),
          });

        const err = await q.catch((err) => err);
        expect(err).toBeInstanceOf(NotFoundError);

        const reloadedUser = await db.user.findOptional(user.Id);
        expect(reloadedUser).toEqual(user);

        const all = await db.user.select('Name');
        expect(all.length).toBe(1);
      });
    });

    describe('when hooks or computed columns require additional columns', () => {
      const ProfileTable = defineTable('profile', (t) => ({
        id: t.identity().primaryKey(),
        userId: t.name('user_id_no_fkey').integer().nullable(),
        bio: t
          .text()
          .nullable()
          .parse((bio) => `parsed ${bio}`),
      }));

      const UserTable = defineTable('user', (t) => ({
        id: t.identity().primaryKey(),
        name: t.text(),
        name2: t.name('picture').text().nullable(),
        password: t.text().select(false),
      }))
        .computed((q) => ({
          label: q.computeAtRuntime(['name'], (user) => `label ${user.name}`),
          password2: q.computeAtRuntime(['name'], (user) => user.name),
        }))
        .relations((user) => ({
          profile: user('id').hasOne(() => ProfileTable('userId')),
        }));

      const local = orchidORMWithAdapter(
        { db: db.$qb, schema: () => 'schema' },
        { user: UserTable, profile: ProfileTable },
      );

      const userData = {
        name: 'name',
        name2: 'name2',
        password: 'password',
        profile: { create: { bio: 'bio' } },
      };

      const profile = { bio: 'parsed bio' };

      const afterDelete = jest.fn();
      beforeEach(() => afterDelete.mockReset());

      it('should return only the selected columns', async () => {
        const id = await local.user.get('id').insert(userData);

        const res = await local.user
          .afterDelete(['name', 'password'], (data) => afterDelete(data))
          .find(id)
          .select('id', { profile: (q) => q.profile.select('bio') })
          .delete();

        expect(res).toEqual({ id, profile });
        expect(afterDelete.mock.calls).toEqual([
          [[expect.objectContaining({ name: 'name', password: 'password' })]],
        ]);
      });

      it('should select another column under the name of the required column', async () => {
        const id = await local.user.get('id').insert(userData);

        const res = await local.user
          .afterDelete(['password'], (data) => afterDelete(data))
          .find(id)
          .select('password2', {
            password: 'name',
            profile: (q) => q.profile.select('bio'),
          })
          .delete();

        expect(res).toEqual({ password: 'name', password2: 'name', profile });
        expect(afterDelete.mock.calls).toEqual([
          [[expect.objectContaining({ password: 'password' })]],
        ]);
      });

      it('should select a relation under the name of the required column', async () => {
        const id = await local.user.get('id').insert(userData);

        const res = await local.user
          .afterDelete(['name'], (data) => afterDelete(data))
          .find(id)
          .select({ name: (q) => q.profile.select('bio') })
          .delete();

        expect(res).toEqual({ name: profile });
        expect(afterDelete.mock.calls).toEqual([
          [[expect.objectContaining({ name: 'name' })]],
        ]);
      });

      it('should select a computed column under the name of the required column', async () => {
        const id = await local.user.get('id').insert(userData);

        const res = await local.user
          .afterDelete(['password'], (data) => afterDelete(data))
          .find(id)
          .select({
            password: 'label',
            profile: (q) => q.profile.select('bio'),
          })
          .delete();

        expect(res).toEqual({ password: 'label name', profile });
        expect(afterDelete.mock.calls).toEqual([
          [[expect.objectContaining({ password: 'password' })]],
        ]);
      });

      it('should select a computed column that depends on a column whose name is taken', async () => {
        const id = await local.user.get('id').insert(userData);

        const res = await local.user
          .afterDelete(['name2'], (data) => afterDelete(data))
          .find(id)
          .select('label', {
            name: 'id',
            profile: (q) => q.profile.select('bio'),
          })
          .delete();

        expect(res).toEqual({ label: 'label name', name: id, profile });
        expect(afterDelete.mock.calls).toEqual([
          [[expect.objectContaining({ name2: 'name2' })]],
        ]);
      });

      it('should select a computed column after a similar query selects another column under the name of its dependency', async () => {
        const id = await local.user.get('id').insert(userData);

        const users = local.user.find(id).select('label', {
          profile: (q) => q.profile.select('bio'),
        });

        expect(await users.select({ name: 'id' })).toEqual({
          label: 'label name',
          name: id,
          profile,
        });
        expect(await users.delete()).toEqual({ label: 'label name', profile });
      });
    });

    describe('when another record has the primary key equal to a column of the deleted record', () => {
      const UserTable = defineTable('user', (t) => ({
        id: t.identity().primaryKey(),
        name: t.text(),
        password: t.text(),
      })).computed((q) => ({
        url: q.computeAtRuntime(['id'], (user) => `/users/${user.id}`),
      }));

      const ProfileTable = defineTable('profile', (t) => ({
        id: t.identity().primaryKey(),
        userId: t.name('user_id_no_fkey').integer(),
      }))
        .computed((q) => ({
          url: q.computeAtRuntime(
            ['id'],
            (profile) => `/profiles/${profile.id}`,
          ),
        }))
        .relations((profile) => ({
          user: profile('userId').belongsTo(() => UserTable('id')),
          owner: profile('userId').belongsTo(() => UserTable('id')),
        }));

      const local = orchidORMWithAdapter(
        { db: db.$qb, schema: () => 'schema' },
        { user: UserTable, profile: ProfileTable },
      );

      const user = { name: 'name' };

      const createProfiles = async () => {
        const userId = await local.user
          .get('id')
          .create({ name: 'name', password: 'password' });

        const otherId = userId;
        const id = userId + 1;
        await local.profile.insertMany([
          { id, userId },
          { id: otherId, userId },
        ]);

        return { id, userId, otherId };
      };

      it('should delete the found record after a similar query selects the primary key under the name of that column', async () => {
        const { id, userId, otherId } = await createProfiles();

        const profiles = local.profile.select('url', {
          user: (q) => q.user.select('name'),
        });

        await profiles.select({ userId: 'id' });

        const res = await profiles.find(id).select('userId').delete();

        expect(res).toEqual({ url: `/profiles/${id}`, userId, user });
        expect(await local.profile.pluck('id')).toEqual([otherId]);
      });

      it('should delete the found record after building SQL of several similar queries that select the primary key under other names', async () => {
        const { id, userId, otherId } = await createProfiles();

        const profiles = local.profile.select('url', {
          user: (q) => q.user.select('name'),
        });

        profiles.select({ userId: 'id' }).toSQL();
        profiles.find(otherId).select({ profileId: 'id' }).delete().toSQL();

        const res = await profiles
          .find(id)
          .select('id', 'userId', { profileId: 'id' })
          .delete();

        expect(res).toEqual({
          id,
          userId,
          profileId: id,
          url: `/profiles/${id}`,
          user,
        });
        expect(await local.profile.pluck('id')).toEqual([otherId]);
      });

      it('should delete the found record when selecting a computed column of a joined table that depends on its primary key', async () => {
        const { id, userId, otherId } = await createProfiles();

        const res = await local.profile
          .join('owner')
          .find(id)
          .select('id', 'owner.url', { user: (q) => q.user.select('name') })
          .delete();

        expect(res).toEqual({ id, url: `/users/${userId}`, user });
        expect(await local.profile.pluck('id')).toEqual([otherId]);
      });
    });

    describe('when `selectSql` returns the same primary key for several records', () => {
      const ProfileTable = defineTable('profile', (t) => ({
        id: t.identity().primaryKey(),
        groupId: t.name('user_id_no_fkey').integer(),
      })).relations((profile) => ({
        users: profile('groupId').hasMany(() => UserTable('groupId')),
      }));

      const UserTable = defineTable('user', (t) => ({
        id: t
          .name('name')
          .text()
          .primaryKey()
          .selectSql((column) => sql`lower(${column})`)
          .parse((id) => `parsed ${id}`),
        groupId: t.name('age').integer().nullable(),
        password: t.text().default(() => 'password'),
      }))
        .computed((q) => ({
          url: q.computeAtRuntime(['id'], (user) => `/users/${user.id}`),
        }))
        .relations((user) => ({
          profile: user('groupId').belongsTo(() => ProfileTable('groupId')),
        }));

      const MemberTable = defineTable('member', { nameInDb: 'user' }, (t) => ({
        id: t
          .name('name')
          .text()
          .selectSql((column) => sql`lower(${column})`),
        code: t.name('user_key').text(),
        groupId: t.name('age').integer().nullable(),
        password: t.text().default(() => 'password'),
      }))
        .primaryKey(['id', 'code'])
        .relations((member) => ({
          profile: member('groupId').belongsTo(() => ProfileTable('groupId')),
        }));

      const GuestTable = defineTable('guest', { nameInDb: 'user' }, (t) => ({
        id: t
          .name('name')
          .text()
          .selectSql((column) => sql`lower(${column})`),
        code: t
          .name('user_key')
          .text()
          .selectSql((column) => sql`replace(${column}, ${'1'}, ${'2'})`),
        groupId: t.name('age').integer().nullable(),
        password: t.text().default(() => 'password'),
      }))
        .primaryKey(['id', 'code'])
        .relations((guest) => ({
          profile: guest('groupId').belongsTo(() => ProfileTable('groupId')),
        }));

      const local = orchidORMWithAdapter(
        { db: db.$qb, schema: () => 'schema' },
        {
          user: UserTable,
          member: MemberTable,
          guest: GuestTable,
          profile: ProfileTable,
        },
      );

      const profile = { groupId: 1 };

      const getNames = () => db.user.pluck('Name');

      beforeEach(async () => {
        await local.profile.insertMany([{ groupId: 1 }, { groupId: 2 }]);
      });

      describe('single primary key', () => {
        beforeEach(async () => {
          await local.user.insertMany([
            { id: 'ABC', groupId: 1 },
            { id: 'abc', groupId: 2 },
          ]);
        });

        it('should delete only the found record when the key is not selected', async () => {
          const q = local.user
            .find('ABC')
            .select({ profile: (q) => q.profile.select('groupId') })
            .delete();

          expectSql(
            q.toSQL(),
            `
              WITH "q" AS (
                SELECT
                  row_to_json("profile".*) "profile",
                  (lower("user"."name")) "id",
                  "user"."name" "#pk"
                FROM "schema"."user"
                LEFT JOIN LATERAL (
                  SELECT "profile"."user_id_no_fkey" "groupId"
                  FROM "schema"."profile"
                  WHERE "profile"."user_id_no_fkey" = "user"."age"
                ) "profile" ON true
                WHERE "user"."name" = $1
                LIMIT 1
              )
              DELETE FROM "schema"."user"
              USING "q"
              WHERE "q"."#pk" = "user"."name"
              RETURNING q."profile"
            `,
            ['ABC'],
          );

          expect(await q).toEqual({ profile });
          expect(await getNames()).toEqual(['abc']);
        });

        it('should delete only the found record when the key is selected', async () => {
          const res = await local.user
            .find('ABC')
            .select('id', { profile: (q) => q.profile.select('groupId') })
            .delete();

          expect(res).toEqual({ id: 'parsed abc', profile });
          expect(await getNames()).toEqual(['abc']);
        });

        it('should delete only the found record when the key is selected under another name', async () => {
          const res = await local.user
            .find('ABC')
            .select({
              userId: 'id',
              profile: (q) => q.profile.select('groupId'),
            })
            .delete();

          expect(res).toEqual({ userId: 'parsed abc', profile });
          expect(await getNames()).toEqual(['abc']);
        });

        it('should delete only the found record of an aliased table when other columns are selected as `id` and `#pk`', async () => {
          const res = await local.user
            .as('u')
            .find('ABC')
            .select({
              id: 'password',
              '#pk': 'groupId',
              profile: (q) => q.profile.select('groupId'),
            })
            .delete();

          expect(res).toEqual({ id: 'password', '#pk': 1, profile });
          expect(await getNames()).toEqual(['abc']);
        });

        it('should delete only the found record when selecting whether a relation exists', async () => {
          const res = await local.user
            .find('ABC')
            .select({ hasProfile: (q) => q.profile.exists() })
            .delete();

          expect(res).toEqual({ hasProfile: true });
          expect(await getNames()).toEqual(['abc']);
        });

        it('should pass the selected value of the key to `afterDelete`', async () => {
          const afterDelete = jest.fn();

          const res = await local.user
            .afterDelete(['id'], (data) => afterDelete(data))
            .find('ABC')
            .select({ profile: (q) => q.profile.select('groupId') })
            .delete();

          expect(res).toEqual({ profile });
          expect(afterDelete.mock.calls).toEqual([
            [[{ id: 'parsed abc', profile }]],
          ]);
          expect(await getNames()).toEqual(['abc']);
        });

        it('should delete only the related record in `queryRelated`', async () => {
          const res = await local.profile
            .queryRelated('users', { groupId: 1 })
            .select({ profile: (q) => q.profile.select('groupId') })
            .delete();

          expect(res).toEqual([{ profile }]);
          expect(await getNames()).toEqual(['abc']);
        });

        it('should delete only the found record in a sub-query', async () => {
          const res = await local.profile.where({ groupId: 1 }).select({
            deleted: () =>
              local.user
                .find('ABC')
                .select('id', 'url', {
                  '#pk': 'groupId',
                  profile: (q) => q.profile.select('groupId'),
                })
                .delete(),
          });

          expect(res).toEqual([
            {
              deleted: {
                id: 'parsed abc',
                url: '/users/parsed abc',
                '#pk': 1,
                profile,
              },
            },
          ]);
          expect(await getNames()).toEqual(['abc']);
        });

        it('should delete only the requested page of `distinct` values', async () => {
          await local.user.insertMany([
            { id: 'Abc', groupId: 1 },
            { id: 'other', groupId: 1 },
          ]);

          const res = await local.user
            .all()
            .select({
              userId: 'id',
              groupId: (q) => q.profile.get('groupId'),
            })
            .distinct()
            .order('userId')
            .offset(2)
            .limit(1)
            .delete();

          expect(res).toEqual([{ userId: 'parsed other', groupId: 1 }]);
          expect((await getNames()).sort()).toEqual(['ABC', 'Abc', 'abc']);
        });

        it('should delete only the found record with `distinct` by a column', async () => {
          const res = await local.user
            .find('ABC')
            .distinct('id')
            .select({ profile: (q) => q.profile.select('groupId') })
            .delete();

          expect(res).toEqual({ profile });
          expect(await getNames()).toEqual(['abc']);
        });

        it('should delete only the records of `unionAll`', async () => {
          await local.user.insertMany([
            { id: 'first', groupId: 1 },
            { id: 'second', groupId: 1 },
          ]);

          const getUser = (id: string) =>
            local.user
              .where({ id })
              .select('id', { profile: (q) => q.profile.select('groupId') });

          const res = await getUser('first')
            .unionAll(getUser('second'))
            .all()
            .select({ profile: (q) => q.profile.select('groupId') })
            .delete();

          expect(res).toEqual([{ profile }, { profile }]);
          expect((await getNames()).sort()).toEqual(['ABC', 'abc']);
        });
      });

      describe('composite primary key', () => {
        const getKeys = () =>
          db.user.order('UserKey').select('Name', 'UserKey');

        it('should delete only the found record when one column has `selectSql`', async () => {
          await local.member.insertMany([
            { id: 'ABC', code: '1', groupId: 1 },
            { id: 'ABC', code: '2', groupId: 1 },
            { id: 'abc', code: '1', groupId: 1 },
          ]);

          const res = await local.member
            .findBy({ id: 'ABC', code: '1' })
            .select('id', { profile: (q) => q.profile.select('groupId') })
            .delete();

          expect(res).toEqual({ id: 'abc', profile });
          expect(await getKeys()).toEqual([
            { Name: 'abc', UserKey: '1' },
            { Name: 'ABC', UserKey: '2' },
          ]);
        });

        describe('when another column is selected under the name of a key column', () => {
          beforeEach(async () => {
            await local.member.insertMany([
              { id: 'ABC', code: '1', groupId: 1, password: '2' },
              { id: 'ABC', code: '2', groupId: 1, password: '3' },
            ]);
          });

          const deleteMember = () =>
            local.member
              .where({ id: 'ABC', code: '1' })
              .select({
                code: 'password',
                groupId: (q) => q.profile.getOptional('groupId'),
              })
              .delete();

          const deleted = [{ code: '2', groupId: 1 }];
          const remaining = [{ Name: 'ABC', UserKey: '2' }];

          it('should delete only the found record in a sub-query', async () => {
            const res = await local.profile
              .where({ groupId: 1 })
              .select({ deleted: () => deleteMember() });

            expect(res).toEqual([{ deleted }]);
            expect(await getKeys()).toEqual(remaining);
          });

          it('should delete only the found record with `json`', async () => {
            await deleteMember().json();

            expect(await getKeys()).toEqual(remaining);
          });
        });

        it('should delete only the found record when both columns have `selectSql`, one of them with parameters', async () => {
          await local.guest.insertMany([
            { id: 'ABC', code: '1', groupId: 1 },
            { id: 'ABC', code: '2', groupId: 1 },
            { id: 'abc', code: '1', groupId: 1 },
          ]);

          const q = local.guest
            .findBy({ id: 'ABC', code: '1' })
            .select('code', { profile: (q) => q.profile.select('groupId') })
            .delete();

          expectSql(
            q.toSQL(),
            `
              WITH "q" AS (
                SELECT
                  (replace("guest"."user_key", $3, $4)) "code",
                  row_to_json("profile".*) "profile",
                  (lower("guest"."name")) "id",
                  "guest"."name" "#pk",
                  "guest"."user_key" "#pk_"
                FROM "schema"."user" "guest"
                LEFT JOIN LATERAL (
                  SELECT "profile"."user_id_no_fkey" "groupId"
                  FROM "schema"."profile"
                  WHERE "profile"."user_id_no_fkey" = "guest"."age"
                ) "profile" ON true
                WHERE "guest"."name" = $5 AND "guest"."user_key" = $6
                LIMIT 1
              )
              DELETE FROM "schema"."user" "guest"
              USING "q"
              WHERE "q"."#pk" = "guest"."name"
                AND "q"."#pk_" = "guest"."user_key"
              RETURNING
                (replace("guest"."user_key", $1, $2)) "code",
                q."profile"
            `,
            ['1', '2', '1', '2', 'ABC', '1'],
          );

          expect(await q).toEqual({ code: '2', profile });
          expect(await getKeys()).toEqual([
            { Name: 'abc', UserKey: '1' },
            { Name: 'ABC', UserKey: '2' },
          ]);
        });
      });
    });

    it('should delete only the found record when a `join` has raw SQL with `OR`', async () => {
      const UserId = await db.user.get('Id').create(UserData);
      const [Id, otherId] = await db.post
        .pluck('Id')
        .insertMany(
          [1, 2].map(() => ({ ...PostData, UserId, Title: UserData.UserKey })),
        );

      const res = await db.post
        .join(
          db.user.as('owner'),
          sql`"owner"."id" = "Post"."user_id" OR "owner"."name" = 'other'`,
        )
        .find(Id)
        .select('Id', { user: (q) => q.user.select('Name') })
        .delete();

      expect(res).toEqual({ Id, user: { Name: UserData.Name } });
      expect(await db.post.pluck('Id')).toEqual([otherId]);
    });
  });

  describe('running one query object several times', () => {
    it('should create a record and load its relation in each run', async () => {
      const UserId = await db.user.get('Id').create(UserData);
      const q = db.post
        .create({ ...PostData, UserId, Title: UserData.UserKey })
        .select('Id', { user: (q) => q.user.select('Name') });

      const posts = [await q, await q];

      const ids = await db.post.order('Id').pluck('Id');
      expect(ids).toHaveLength(2);
      expect(posts).toEqual(
        ids.map((Id) => ({ Id, user: { Name: UserData.Name } })),
      );
    });

    it('should update all matching records and load their relations in each run', async () => {
      const UserId = await db.user.get('Id').create(UserData);
      const data = { ...PostData, UserId, Title: UserData.UserKey };
      const q = db.post
        .where({ UserId })
        .update({ Body: 'from query' })
        .select({ user: (q) => q.user.select('Name') });
      const updated = { user: { Name: UserData.Name } };

      await db.post.create(data);
      expect(await q).toEqual([updated]);

      await db.post.create(data);
      expect(await q).toEqual([updated, updated]);

      expect(await db.post.pluck('Body')).toEqual(['from query', 'from query']);
    });
  });

  describe('primary key with a parser', () => {
    const ProfileTable = defineTable('profile', (t) => ({
      id: t.identity().primaryKey(),
      userId: t.name('user_id').integer().nullable(),
      bio: t.text().nullable(),
    }));

    const UserTable = defineTable('user', (t) => ({
      id: t.identity().primaryKey().parse(String),
      name: t.text(),
      password: t.text(),
    })).relations((user) => ({
      profile: user('id').hasOne(() => ProfileTable('userId')),
    }));

    const local = orchidORMWithAdapter(
      { db: db.$qb, schema: () => 'schema' },
      { user: UserTable, profile: ProfileTable },
    );

    const userData = {
      name: 'name',
      password: 'password',
      profile: { create: { bio: 'bio' } },
    };

    it('should load relations in create', async () => {
      const res = await local.user
        .select({ profile: (q) => q.profile.select('bio') })
        .insert(userData);

      expect(res).toEqual({ profile: { bio: 'bio' } });
    });

    it('should load relations in update', async () => {
      await local.user.insert(userData);

      const res = await local.user
        .all()
        .update({ name: 'new name' })
        .select({ profile: (q) => q.profile.select('bio') });

      expect(res).toEqual([{ profile: { bio: 'bio' } }]);
    });
  });

  describe('selecting a value under the same key as a primary key', () => {
    it('should load relations in create when the value has a parser', async () => {
      const res = await db.user
        .select({
          Id: sql<string>`'2020-01-01'`.type((t) => t.timestamp().asDate()),
          profile: (q) => q.profile.select('Bio'),
        })
        .insert({
          ...UserData,
          profile: { create: ProfileData },
        });

      expect(res).toEqual({
        Id: new Date('2020-01-01'),
        profile: { Bio: ProfileData.Bio },
      });
    });

    it('should load relations in update when the value has a parser', async () => {
      const user = await db.user.create({
        ...UserData,
        profile: { create: ProfileData },
      });

      const res = await db.user
        .find(user.Id)
        .update({ Name: 'new name' })
        .select({
          Id: sql<string>`'2020-01-01'`.type((t) => t.timestamp().asDate()),
          profile: (q) => q.profile.select('Bio'),
        });

      expect(res).toEqual({
        Id: new Date('2020-01-01'),
        profile: { Bio: ProfileData.Bio },
      });

      const all = await db.user.select('Name');
      expect(all).toEqual([{ Name: 'new name' }]);
    });

    it('should load relations in delete', async () => {
      const user = await db.user.create({
        ...UserData,
        profileNoFkey: { create: ProfileData },
      });

      const res = await db.user
        .find(user.Id)
        .delete()
        .select({
          Id: sql`'{"a":1}'::json`.type((t) => t.json()),
          profile: (q) => q.profileNoFkey.select('Bio'),
        });

      expect(res).toEqual({ Id: { a: 1 }, profile: { Bio: ProfileData.Bio } });

      const all = await db.user.select('Name');
      expect(all).toEqual([]);
    });
  });

  describe('loading relation under the same key as a primary key', () => {
    it('should work in a single insert', async () => {
      const res = await db.user
        .insert({
          ...UserData,
          posts: { create: [PostData] },
        })
        .select({
          Id: (q) => q.posts.select('Body'),
        });

      expect(res).toEqual({ Id: [{ Body: PostData.Body }] });
    });

    it('should work when inserting multiple', async () => {
      const res = await db.user
        .insertMany([
          {
            ...UserData,
            posts: { create: [{ Body: 'post 1' }] },
          },
          {
            ...UserData,
            posts: { create: [{ Body: 'post 2' }] },
          },
        ])
        .select({
          Id: (q) => q.posts.select('Body'),
        });

      expect(res).toEqual([
        { Id: [{ Body: 'post 1' }] },
        { Id: [{ Body: 'post 2' }] },
      ]);
    });

    it('should work for a relation value in insert', async () => {
      const res = await db.user
        .insert({
          ...UserData,
          profile: { create: ProfileData },
        })
        .select({
          Id: (q) => q.profile.get('Bio'),
        });

      expect(res).toEqual({ Id: ProfileData.Bio });
    });

    it('should work for a relation value in update', async () => {
      const user = await db.user.create({
        ...UserData,
        profile: { create: ProfileData },
      });

      const res = await db.user
        .find(user.Id)
        .update({ Name: 'new name' })
        .select({
          Id: (q) => q.profile.get('Bio'),
        });

      expect(res).toEqual({ Id: ProfileData.Bio });

      const all = await db.user.select('Name');
      expect(all).toEqual([{ Name: 'new name' }]);
    });

    it('should work for a relation value in delete', async () => {
      const user = await db.user.create({
        ...UserData,
        profileNoFkey: { create: ProfileData },
      });

      const res = await db.user
        .find(user.Id)
        .delete()
        .select({
          Id: (q) => q.profileNoFkey.get('Bio'),
        });

      expect(res).toEqual({ Id: ProfileData.Bio });

      const all = await db.user.select('Name');
      expect(all).toEqual([]);
    });

    it('should work for a relation value in delete when an `after` hook requires the primary key', async () => {
      const user = await db.user.create({
        ...UserData,
        profileNoFkey: { create: ProfileData },
      });

      const res = await db.user
        .afterDelete(['Id'], () => {})
        .find(user.Id)
        .delete()
        .select({
          Id: (q) => q.profileNoFkey.get('Bio'),
        });

      expect(res).toEqual({ Id: ProfileData.Bio });
    });

    describe('in a batch', () => {
      it('should work when inserting a batch', async () => {
        setMaxBindingParams(5);

        // Nested creates in a single query aren't supported together with the batch mode,
        // it's too complex to support them together.
        db.$qb.internal.nestedCreateBatchMax = 0;

        const q = db.user
          .insertMany([
            {
              ...UserData,
              posts: { create: [{ Body: 'post 1' }] },
            },
            {
              ...UserData,
              posts: { create: [{ Body: 'post 2' }] },
            },
          ])
          .select({
            Id: (q) => q.posts.select('Body'),
          });

        expect(q.toSQL()).toHaveProperty('batch');

        const res = await q;

        expect(res).toEqual([
          { Id: [{ Body: 'post 1' }] },
          { Id: [{ Body: 'post 2' }] },
        ]);
      });
    });
  });
});
