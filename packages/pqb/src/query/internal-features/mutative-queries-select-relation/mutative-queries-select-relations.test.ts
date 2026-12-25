import {
  ChatData,
  db,
  defineTable,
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

      expect(res.Id).toBe(ProfileData.Bio);
    });

    it('should delete the requested row after another query aliases the primary key', async () => {
      await db.$query`CREATE TABLE schema.author (
        id serial PRIMARY KEY,
        name text NOT NULL
      )`;
      await db.$query`CREATE TABLE schema.book (
        id serial PRIMARY KEY,
        author_id integer NOT NULL REFERENCES schema.author(id),
        title text NOT NULL
      )`;

      const AuthorTable = defineTable('author', (t) => ({
        id: t.identity().primaryKey(),
        name: t.text(),
      }));

      const BookTable = defineTable('book', (t) => ({
        id: t.identity().primaryKey(),
        authorId: t.integer().foreignKey('author', 'id'),
        title: t.text(),
      }))
        .computed((q) => ({
          url: q.computeAtRuntime(['id'], (book) => `/books/${book.id}`),
        }))
        .relations((book) => ({
          author: book('authorId').belongsTo(() => AuthorTable('id')),
        }));

      const local = orchidORMWithAdapter(
        { db: db.$qb, schema: () => 'schema' },
        { book: BookTable, author: AuthorTable },
      );

      await local.author.createMany([{ name: 'Ann' }, { name: 'Bob' }]);
      const first = await local.book.create({ authorId: 2, title: 'One' });
      const second = await local.book.create({ authorId: 2, title: 'Two' });

      const books = local.book.select('url', {
        author: (q) => q.author.select('name'),
      });

      await books.select({ authorId: 'id' });
      await books.find(first.id).select('authorId').delete();

      const remaining = await local.book.select('id', 'title').order('id');
      expect(remaining).toEqual([{ id: second.id, title: 'Two' }]);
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
