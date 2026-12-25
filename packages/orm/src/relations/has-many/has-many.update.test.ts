import { Db } from 'pqb';
import {
  useRelationCallback,
  useTestORM,
  useQueryCounter,
} from '../../test-utils/orm.test-utils';
import {
  ChatData,
  MessageData,
  UserData,
  PostData,
  TagData,
  db,
} from 'test-utils';
import { createTableFactory } from '../../orm-table/table';
import { orchidORMWithAdapter } from '../../orm-instance/orm-instance';

const activeMessageData = { ...MessageData, Active: true };

const { resetQueriesCount, getQueriesCount } = useQueryCounter();

describe('hasMany update', () => {
  useTestORM();

  describe('add', () => {
    it('should restrict the type', () => {
      db.user.where({ Id: 1 }).update({
        messages: {
          // @ts-expect-error the type is restricted
          add: 123,
        },
      });
    });

    it('should connect many related records to one', async () => {
      const chatId = await db.chat.get('IdOfChat').create(ChatData);

      const [user1, user2] = await db.user.createMany([UserData, UserData]);

      const createdMessages = await db.message.createMany([
        { ...MessageData, ChatId: chatId, AuthorId: user1.Id },
        { ...MessageData, ChatId: chatId, AuthorId: user1.Id },
      ]);

      resetQueriesCount();

      const count = await db.user.find(user2.Id).update({
        messages: {
          add: createdMessages.map((message) => ({ Id: message.Id })),
        },
      });

      expect(getQueriesCount()).toEqual(1);

      expect(count).toBe(1);

      const user1Messages = await db.user
        .queryRelated('messages', user1)
        .pluck('Id');
      const user2Messages = await db.user
        .queryRelated('messages', user2)
        .order('Id')
        .pluck('Id');

      expect(user1Messages).toEqual([]);
      expect(user2Messages).toEqual(createdMessages.map((x) => x.Id));
    });

    it('should add related records in upsert update branch', async () => {
      const userId = await db.user.get('Id').create(UserData);
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);
      const message = await db.message.create({ ...MessageData, ChatId });

      resetQueriesCount();

      await db.user.find(userId).upsert({
        update: { messages: { add: { Id: message.Id } } },
        create: {
          ...UserData,
          messages: {
            create: [{ ...MessageData, ChatId, Text: 'create branch message' }],
          },
        },
      });

      expect(getQueriesCount()).toBe(1);

      expect(
        await db.user
          .queryRelated('messages', { Id: userId, UserKey: 'key' })
          .pluck('Id'),
      ).toEqual([message.Id]);
    });

    it('should fail to connect many related records to one when `on` condition does not match', async () => {
      const chatId = await db.chat.get('IdOfChat').create(ChatData);

      const [user1, user2] = await db.user.createMany([UserData, UserData]);

      const createdMessages = await db.message.createMany([
        { ...MessageData, ChatId: chatId, AuthorId: user1.Id },
        { ...MessageData, ChatId: chatId, AuthorId: user1.Id },
      ]);

      resetQueriesCount();

      const q = db.user.find(user2.Id).update({
        activeMessages: {
          add: createdMessages.map((message) => ({ Id: message.Id })),
        },
      });

      await expect(q).rejects.toThrow(
        'Expected to find at least 2 record(s) based on `add` conditions, but found 0',
      );

      expect(getQueriesCount()).toEqual(1);
    });

    it('should not support connecting many related records to many', async () => {
      db.user.where({ Name: 'name' }).update({
        messages: {
          // @ts-expect-error not supported in a batch update
          add: { Id: 1 },
        },
      });
    });

    it('should throw when no related records were found by a condition', async () => {
      const user = await db.user.create(UserData);

      resetQueriesCount();

      const result = await db.user
        .find(user.Id)
        .update({
          messages: {
            add: { Id: 123 },
          },
        })
        .catch((err) => ({ err }));

      expect(getQueriesCount()).toEqual(1);

      expect(result).toEqual({
        err: expect.objectContaining({
          message:
            'Expected to find at least 1 record(s) based on `add` conditions, but found 0',
        }),
      });
    });
  });

  describe('disconnect', () => {
    it('should restrict the type', () => {
      db.user.where({ Id: 1 }).update({
        messages: {
          // @ts-expect-error the type is restricted
          disconnect: 123,
        },
      });
    });

    it('should nullify foreignKey', async () => {
      const ChatId = await db.chat
        .get('IdOfChat')
        .create({ ...ChatData, Title: 'chat 1' });

      const UserId = await db.user.get('Id').create({
        ...UserData,
        messages: {
          create: [
            { ...MessageData, ChatId: ChatId, Text: 'message 1' },
            { ...MessageData, ChatId: ChatId, Text: 'message 2' },
            { ...MessageData, ChatId: ChatId, Text: 'message 3' },
          ],
        },
      });

      resetQueriesCount();

      const count = await db.user.find(UserId).update({
        messages: {
          disconnect: [{ Text: 'message 1' }, { Text: 'message 2' }],
        },
      });

      expect(getQueriesCount()).toEqual(1);

      expect(count).toBe(1);

      const messages = await db.message.order('Text');
      expect(messages[0].AuthorId).toBe(null);
      expect(messages[1].AuthorId).toBe(null);
      expect(messages[2].AuthorId).toBe(UserId);
    });

    it('should disconnect related records in upsert update branch', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);
      const data = await db.user
        .select('Id', { messageIds: (q) => q.messages.pluck('Id') })
        .create({
          ...UserData,
          messages: {
            create: [{ ...MessageData, ChatId, Text: 'disconnect' }],
          },
        });

      resetQueriesCount();

      await db.user.find(data.Id).upsert({
        update: { messages: { disconnect: { Text: 'disconnect' } } },
        create: {
          ...UserData,
          messages: {
            create: [{ ...MessageData, ChatId, Text: 'create branch message' }],
          },
        },
      });

      expect(getQueriesCount()).toBe(1);
      expect(await db.message.find(data.messageIds[0])).toMatchObject({
        AuthorId: null,
      });
      expect(
        await db.user.queryRelated('messages', { Id: data.Id, UserKey: 'key' }),
      ).toEqual([]);
    });

    it('should nullify foreignKey for matching records using `on`', async () => {
      const ChatId = await db.chat
        .get('IdOfChat')
        .create({ ...ChatData, Title: 'chat 1' });

      const UserId = await db.user.get('Id').create({
        ...UserData,
        messages: {
          create: [
            { ...MessageData, ChatId: ChatId, Text: 'message 1' },
            { ...activeMessageData, ChatId: ChatId, Text: 'message 2' },
            { ...MessageData, ChatId: ChatId, Text: 'message 3' },
          ],
        },
      });

      resetQueriesCount();

      const count = await db.user.find(UserId).update({
        activeMessages: {
          disconnect: [{ Text: 'message 1' }, { Text: 'message 2' }],
        },
      });

      expect(getQueriesCount()).toEqual(1);

      expect(count).toBe(1);

      const messages = await db.message.order('Text');
      expect(messages[0].AuthorId).toBe(UserId);
      expect(messages[1].AuthorId).toBe(null);
      expect(messages[2].AuthorId).toBe(UserId);
    });

    it('should nullify foreignKey in batch update', async () => {
      const ChatId = await db.chat
        .get('IdOfChat')
        .create({ ...ChatData, Title: 'chat 1' });

      const userIds = await db.user.pluck('Id').createMany([
        {
          ...UserData,
          messages: {
            create: [{ ...MessageData, ChatId: ChatId, Text: 'message 1' }],
          },
        },
        {
          ...UserData,
          messages: {
            create: [
              { ...MessageData, ChatId: ChatId, Text: 'message 2' },
              { ...MessageData, ChatId: ChatId, Text: 'message 3' },
            ],
          },
        },
      ]);

      resetQueriesCount();

      const count = await db.user.where({ Id: { in: userIds } }).update({
        messages: {
          disconnect: [{ Text: 'message 1' }, { Text: 'message 2' }],
        },
      });

      expect(getQueriesCount()).toEqual(1);

      expect(count).toBe(2);

      const messages = await db.message.order('Text');
      expect(messages[0].AuthorId).toBe(null);
      expect(messages[1].AuthorId).toBe(null);
      expect(messages[2].AuthorId).toBe(userIds[1]);
    });

    it('should nullify foreignKey in batch update for matching records using `on`', async () => {
      const ChatId = await db.chat
        .get('IdOfChat')
        .create({ ...ChatData, Title: 'chat 1' });

      const userIds = await db.user.pluck('Id').createMany([
        {
          ...UserData,
          messages: {
            create: [{ ...MessageData, ChatId: ChatId, Text: 'message 1' }],
          },
        },
        {
          ...UserData,
          messages: {
            create: [
              { ...activeMessageData, ChatId: ChatId, Text: 'message 2' },
              { ...MessageData, ChatId: ChatId, Text: 'message 3' },
            ],
          },
        },
      ]);

      resetQueriesCount();

      const count = await db.user.where({ Id: { in: userIds } }).update({
        activeMessages: {
          disconnect: [{ Text: 'message 1' }, { Text: 'message 2' }],
        },
      });

      expect(getQueriesCount()).toEqual(1);

      expect(count).toBe(2);

      const messages = await db.message.order('Text');
      expect(messages[0].AuthorId).toBe(userIds[0]);
      expect(messages[1].AuthorId).toBe(null);
      expect(messages[2].AuthorId).toBe(userIds[1]);
    });

    it('should ignore empty disconnect list', async () => {
      const id = await db.user.get('Id').create(UserData);

      resetQueriesCount();

      const count = await db.user.find(id).update({
        messages: {
          disconnect: [],
        },
      });

      expect(getQueriesCount()).toEqual(1);

      expect(count).toBe(1);
    });

    describe('relation callbacks', () => {
      const { beforeUpdate, afterUpdate, resetMocks } = useRelationCallback(
        db.user.relations.messages,
        ['Id'],
      );

      it('should invoke callbacks', async () => {
        const ChatId = await db.chat.get('IdOfChat').create(ChatData);
        const UserId = await db.user.get('Id').create({
          ...UserData,
          messages: {
            create: [
              {
                ...MessageData,
                ChatId,
                Text: 'message 1',
              },
              {
                ...MessageData,
                ChatId,
                Text: 'message 2',
              },
            ],
          },
        });

        resetQueriesCount();

        const count = await db.user.find(UserId).update({
          messages: {
            disconnect: [{ Text: 'message 1' }, { Text: 'message 2' }],
          },
        });

        expect(getQueriesCount()).toEqual(1);

        expect(count).toBe(1);

        const ids = await db.message.select('Id').order('Id');

        expect(beforeUpdate).toHaveBeenCalledTimes(1);
        expect(afterUpdate).toHaveBeenCalledTimes(1);
        expect(afterUpdate).toHaveBeenCalledWith(ids, expect.any(Db));
      });

      it('should invoke callbacks in a batch update', async () => {
        resetMocks();

        const ChatId = await db.chat.get('IdOfChat').create(ChatData);
        const UserIds = await db.user.pluck('Id').createMany([
          {
            ...UserData,
            messages: {
              create: [
                {
                  ...MessageData,
                  ChatId,
                  Text: 'message 1',
                },
                {
                  ...MessageData,
                  ChatId,
                  Text: 'message 1',
                },
              ],
            },
          },
          {
            ...UserData,
            messages: {
              create: [
                {
                  ...MessageData,
                  ChatId,
                  Text: 'message 3',
                },
                {
                  ...MessageData,
                  ChatId,
                  Text: 'message 4',
                },
              ],
            },
          },
        ]);

        resetQueriesCount();

        const count = await db.user.where({ Id: { in: UserIds } }).update({
          messages: {
            disconnect: [{ Text: 'message 1' }, { Text: 'message 3' }],
          },
        });

        expect(getQueriesCount()).toEqual(1);

        expect(count).toBe(2);

        const ids = await db.message
          .where({ Text: { in: ['message 1', 'message 3'] } })
          .order('Id')
          .select('Id');

        expect(beforeUpdate).toHaveBeenCalledTimes(1);
        expect(afterUpdate).toHaveBeenCalledTimes(1);
        expect(afterUpdate).toHaveBeenCalledWith(ids, expect.any(Db));
      });
    });
  });

  describe('set', () => {
    it('should restrict the type', () => {
      expect(() =>
        db.user.where({ Id: 1 }).update({
          messages: {
            // @ts-expect-error the type is restricted
            set: 123,
          },
        }),
      ).toThrow();
    });

    it('should nullify foreignKey of previous related record and set foreignKey to new related record', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);
      const id = await db.user.get('Id').create({
        ...UserData,
        messages: {
          create: [
            { ...MessageData, ChatId, Text: 'message 1' },
            { ...MessageData, ChatId, Text: 'message 2' },
          ],
        },
      });

      await db.message.create({ ...MessageData, ChatId, Text: 'message 3' });

      resetQueriesCount();

      const count = await db.user.find(id).update({
        messages: {
          set: { Text: { in: ['message 2', 'message 3'] } },
        },
      });

      expect(getQueriesCount()).toEqual(1);

      expect(count).toBe(1);

      const [message1, message2, message3] = await db.message.order({
        Text: 'ASC',
      });

      expect(message1.AuthorId).toBe(null);
      expect(message2.AuthorId).toBe(id);
      expect(message3.AuthorId).toBe(id);
    });

    it('should set related records in upsert update branch', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);
      const userId = await db.user.get('Id').create({
        ...UserData,
        messages: {
          create: [{ ...MessageData, ChatId, Text: 'previous' }],
        },
      });
      await db.message.create({ ...MessageData, ChatId, Text: 'set' });

      resetQueriesCount();

      await db.user.find(userId).upsert({
        update: { messages: { set: { Text: 'set' } } },
        create: {
          ...UserData,
          messages: {
            create: [{ ...MessageData, ChatId, Text: 'create branch message' }],
          },
        },
      });

      expect(getQueriesCount()).toBe(1);

      expect(
        await db.user
          .queryRelated('messages', { Id: userId, UserKey: 'key' })
          .order('Id')
          .pluck('Text'),
      ).toEqual(['set']);
    });

    it('should throw when no related records were found by a condition', async () => {
      const user = await db.user.create(UserData);

      resetQueriesCount();

      const result = await db.user
        .find(user.Id)
        .update({
          messages: {
            set: { Id: 123 },
          },
        })
        .catch((err) => ({ err }));

      expect(getQueriesCount()).toEqual(1);

      expect(result).toEqual({
        err: expect.objectContaining({
          message:
            'Expected to find at least 1 record(s) based on `set` conditions, but found 0',
        }),
      });
    });

    it('should nullify foreignKey of previous related record and set foreignKey to new related record using `on`', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);
      const id = await db.user.get('Id').create({
        ...UserData,
        messages: {
          create: [
            { ...MessageData, ChatId, Text: 'message 1' },
            { ...activeMessageData, ChatId, Text: 'message 2' },
            { ...activeMessageData, ChatId, Text: 'message 3' },
          ],
        },
      });

      await db.message.create({
        ...activeMessageData,
        ChatId,
        Text: 'message 4',
      });

      resetQueriesCount();

      const count = await db.user.find(id).update({
        activeMessages: {
          set: { Text: { in: ['message 3', 'message 4'] } },
        },
      });

      expect(getQueriesCount()).toEqual(1);

      expect(count).toBe(1);

      const messages = await db.message.order({
        Text: 'ASC',
      });

      expect(messages[0].AuthorId).toBe(id);
      expect(messages[1].AuthorId).toBe(null);
      expect(messages[2].AuthorId).toBe(id);
      expect(messages[3].AuthorId).toBe(id);
    });

    it('should nullify all related records foreign keys when giving empty array', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);
      const id = await db.user.get('Id').create({
        ...UserData,
        messages: {
          create: [
            { ...MessageData, ChatId, Text: 'message 1' },
            { ...MessageData, ChatId, Text: 'message 2' },
          ],
        },
      });

      resetQueriesCount();

      const count = await db.user.find(id).update({
        messages: {
          set: [],
        },
      });

      expect(getQueriesCount()).toEqual(1);

      expect(count).toBe(1);

      const messages = await db.message;

      expect(messages.map((m) => m.AuthorId)).toEqual([null, null]);
    });

    it('should nullify matching related records foreign keys when giving empty array using `on`', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);
      const id = await db.user.get('Id').create({
        ...UserData,
        messages: {
          create: [
            { ...MessageData, ChatId, Text: 'message 1' },
            { ...activeMessageData, ChatId, Text: 'message 2' },
          ],
        },
      });

      resetQueriesCount();

      const count = await db.user.find(id).update({
        activeMessages: {
          set: [],
        },
      });

      expect(getQueriesCount()).toEqual(1);

      expect(count).toBe(1);

      const messages = await db.message.order('Id');

      expect(messages.map((m) => m.AuthorId)).toEqual([id, null]);
    });

    it('should throw in batch update', async () => {
      expect(() =>
        db.user.where({ Id: { in: [1, 2, 3] } }).update({
          messages: {
            // @ts-expect-error not allows in batch update
            set: { Text: { in: ['message 2', 'message 3'] } },
          },
        }),
      ).toThrow('`set` option is not allowed in a batch update');
    });

    it('should not nullify the previous record when setting to the exact same record', async () => {
      const user = await db.user.create({
        ...UserData,
        posts: {
          create: [PostData],
        },
      });

      resetQueriesCount();

      // It would fail if tried to nullify post's UserId because it's non-nullable.
      const count = await db.user.find(user.Id).update({
        posts: {
          set: [{ Title: user.UserKey }],
        },
      });

      expect(getQueriesCount()).toEqual(1);

      expect(count).toBe(1);

      const posts = await db.post;
      expect(posts).toMatchObject([{ UserId: user.Id, Title: user.UserKey }]);
    });

    describe('relation callbacks', () => {
      const { beforeUpdate, afterUpdate } = useRelationCallback(
        db.user.relations.messages,
        ['Id'],
      );

      it('should invoke callbacks', async () => {
        const ChatId = await db.chat.get('IdOfChat').create(ChatData);
        const id = await db.user.get('Id').create({
          ...UserData,
          messages: {
            create: [
              { ...MessageData, ChatId, Text: 'message 1' },
              { ...MessageData, ChatId, Text: 'message 2' },
            ],
          },
        });

        await db.message.create({
          ...MessageData,
          ChatId,
          Text: 'message 3',
        });

        resetQueriesCount();

        const count = await db.user.find(id).update({
          messages: {
            set: { Text: { in: ['message 2', 'message 3'] } },
          },
        });

        expect(getQueriesCount()).toEqual(1);

        expect(count).toBe(1);

        const ids = await db.message.pluck('Id').order('Id');

        expect(beforeUpdate).toHaveBeenCalledTimes(2);
        expect(afterUpdate).toHaveBeenCalledTimes(1);
        expect(afterUpdate).toHaveBeenCalledWith(
          [{ Id: ids[0] }, { Id: ids[1] }, { Id: ids[2] }],
          expect.any(Db),
        );
      });
    });
  });

  describe('delete', () => {
    it('should restrict the type', () => {
      db.user.where({ Id: 1 }).update({
        messages: {
          // @ts-expect-error the type is restricted
          delete: 123,
        },
      });
    });

    it('should delete related records', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);

      const Id = await db.user.get('Id').create({
        ...UserData,
        messages: {
          create: [
            { ...MessageData, ChatId, Text: 'message 1' },
            { ...MessageData, ChatId, Text: 'message 2' },
            { ...MessageData, ChatId, Text: 'message 3' },
          ],
        },
      });

      resetQueriesCount();

      const count = await db.user.find(Id).update({
        messages: {
          delete: {
            Text: { in: ['message 1', 'message 2'] },
          },
        },
      });

      expect(getQueriesCount()).toEqual(1);

      expect(count).toBe(1);

      expect(await db.message.count()).toBe(1);

      const messages = await db.user
        .queryRelated('messages', { Id, UserKey: 'key' })
        .select('Text');
      expect(messages).toEqual([{ Text: 'message 3' }]);
    });

    it('should delete related records in upsert update branch', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);
      const userId = await db.user.get('Id').create({
        ...UserData,
        messages: {
          create: [{ ...MessageData, ChatId, Text: 'delete' }],
        },
      });

      resetQueriesCount();

      await db.user.find(userId).upsert({
        update: { messages: { delete: { Text: 'delete' } } },
        create: {
          ...UserData,
          messages: {
            create: [{ ...MessageData, ChatId, Text: 'create branch message' }],
          },
        },
      });

      expect(getQueriesCount()).toBe(1);
      expect(await db.message.count()).toBe(0);
      expect(
        await db.user.queryRelated('messages', { Id: userId, UserKey: 'key' }),
      ).toEqual([]);
    });

    it('should delete matching related records using `on`', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);

      const Id = await db.user.get('Id').create({
        ...UserData,
        messages: {
          create: [
            { ...MessageData, ChatId, Text: 'message 1' },
            { ...activeMessageData, ChatId, Text: 'message 2' },
            { ...MessageData, ChatId, Text: 'message 3' },
          ],
        },
      });

      resetQueriesCount();

      const count = await db.user.find(Id).update({
        activeMessages: {
          delete: {
            Text: { in: ['message 1', 'message 2'] },
          },
        },
      });

      expect(getQueriesCount()).toEqual(1);

      expect(count).toBe(1);

      expect(await db.message.count()).toBe(2);

      const messages = await db.user
        .queryRelated('messages', { Id, UserKey: 'key' })
        .order('Id')
        .select('Text');
      expect(messages).toEqual([{ Text: 'message 1' }, { Text: 'message 3' }]);
    });

    it('should delete related records in batch update', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);

      const userIds = await db.user.pluck('Id').createMany([
        {
          ...UserData,
          messages: {
            create: [{ ...MessageData, ChatId, Text: 'message 1' }],
          },
        },
        {
          ...UserData,
          messages: {
            create: [
              { ...MessageData, ChatId, Text: 'message 2' },
              { ...MessageData, ChatId, Text: 'message 3' },
            ],
          },
        },
      ]);

      resetQueriesCount();

      const count = await db.user.where({ Id: { in: userIds } }).update({
        messages: {
          delete: [{ Text: 'message 1' }, { Text: 'message 2' }],
        },
      });

      expect(getQueriesCount()).toEqual(1);

      expect(count).toBe(2);

      expect(await db.message.count()).toBe(1);

      const messages = await db.user
        .queryRelated('messages', { Id: userIds[1], UserKey: 'key' })
        .select('Text');
      expect(messages).toEqual([{ Text: 'message 3' }]);
    });

    it('should delete matching related records in batch update using `on`', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);

      const userIds = await db.user.pluck('Id').createMany([
        {
          ...UserData,
          messages: {
            create: [
              { ...MessageData, ChatId, Text: 'message 1' },
              { ...activeMessageData, ChatId, Text: 'message 2' },
            ],
          },
        },
        {
          ...UserData,
          messages: {
            create: [
              { ...activeMessageData, ChatId, Text: 'message 3' },
              { ...MessageData, ChatId, Text: 'message 4' },
            ],
          },
        },
      ]);

      resetQueriesCount();

      const count = await db.user.where({ Id: { in: userIds } }).update({
        activeMessages: {
          delete: [
            { Text: 'message 1' },
            { Text: 'message 2' },
            { Text: 'message 3' },
          ],
        },
      });

      expect(getQueriesCount()).toEqual(1);

      expect(count).toBe(2);

      expect(await db.message.count()).toBe(2);

      const messages = await db.message.pluck('Text').order('Id');
      expect(messages).toEqual(['message 1', 'message 4']);
    });

    it.each(['join', 'rightJoin', 'updateFrom'] as const)(
      'should apply %s to a nested delete and count each parent once',
      async (method) => {
        const [first, second] = await db.post
          .pluck('Id')
          .createMany([PostData, PostData]);
        await db.tag.insertMany([{ Tag: 'a' }, { Tag: 'b' }]);
        await db.postTag.insertMany([
          { Tag: 'a', PostId: first, Active: true },
          { Tag: 'a', PostId: second, Active: true },
          { Tag: 'b', PostId: first, Active: false },
        ]);

        const tags = db.tag.where({ Tag: 'b' }).orWhere({ Tag: 'a' });
        const data = { postTags: { delete: { PostId: first } } };
        const count =
          method === 'updateFrom'
            ? await tags
                .updateFrom('postTags', (q) => q.where({ Active: true }))
                .set(data)
            : await tags[method]('postTags', (q) =>
                q.where({ Active: true }),
              ).update(data);

        expect(count).toBe(1);
        expect(await db.postTag.select('Tag', 'PostId').order('Tag')).toEqual([
          { Tag: 'a', PostId: second },
          { Tag: 'b', PostId: first },
        ]);
      },
    );

    it.each(['leftJoin', 'fullJoin'] as const)(
      'should delete links of parents with no matching row in a %s',
      async (method) => {
        const PostId = await db.post.get('Id').create(PostData);
        await db.tag.insertMany([{ Tag: 'a' }, { Tag: 'b' }]);
        await db.postTag.insertMany([
          { Tag: 'a', PostId, Active: true },
          { Tag: 'b', PostId, Active: false },
        ]);

        const count = await db.tag[method]('postTags', (q) =>
          q.where({ Active: true }),
        )
          .where({ 'postTags.PostId': null })
          .update({ postTags: { delete: { PostId } } });

        expect(count).toBe(1);
        expect(await db.postTag.pluck('Tag')).toEqual(['a']);
      },
    );

    it.each(['rightJoin', 'fullJoin'] as const)(
      'should ignore links to other tags when filtering a %s',
      async (method) => {
        const PostId = await db.post.get('Id').create(PostData);
        await db.tag.insertMany([{ Tag: 'a' }, { Tag: 'b' }]);
        await db.postTag.insertMany([
          { Tag: 'a', PostId, Active: true },
          { Tag: 'b', PostId, Active: false },
        ]);

        const count = await db.tag[method]('postTags')
          .where({ 'postTags.Active': true })
          .update({ postTags: { delete: { PostId } } });

        expect(count).toBe(1);
        expect(await db.postTag.pluck('Tag')).toEqual(['b']);
      },
    );

    it('should keep the parent filter when updateFrom uses orOn in a nested delete', async () => {
      const PostId = await db.post.get('Id').create({ Title: 'a', Body: 'b' });
      await db.tag.insertMany([{ Tag: 'a' }, { Tag: 'b' }]);
      await db.postTag.insertMany([
        { Tag: 'a', PostId },
        { Tag: 'b', PostId },
      ]);

      const tags = await db.tag
        .select('Tag')
        .updateFrom(
          () => db.post,
          (q) => q.on('Post.Title', 'Tag.Tag').orOn('Post.Body', 'Tag.Tag'),
        )
        .where({ Tag: 'a' })
        .set({ postTags: { delete: { PostId } } });

      expect(await db.postTag.pluck('Tag')).toEqual(['b']);
      expect(tags).toEqual([{ Tag: 'a' }]);
    });

    it('should keep the joined table filter when a join after updateFrom uses orOn', async () => {
      const PostId = await db.post.get('Id').create({
        ...PostData,
        Active: false,
      });
      await db.tag.insert({ Tag: PostData.Title });
      await db.postTag.insert({ Tag: PostData.Title, PostId });

      const count = await db.tag
        .updateFrom('postTags')
        .join(
          () => db.post.where({ Active: true }),
          (q) => q.on('Post.Title', 'Tag.Tag').orOn('Post.Body', 'Tag.Tag'),
        )
        .set({ postTags: { delete: { PostId } } });

      expect(count).toBe(0);
      expect(await db.postTag.pluck('Tag')).toEqual([PostData.Title]);
    });

    it('should reject a nested delete with an empty parent filter', () => {
      for (const tags of [db.tag, db.tag.join('postTags')]) {
        expect(() =>
          tags
            .where({ Tag: undefined })
            .update({ postTags: { delete: { Active: false } } })
            .toSQL(),
        ).toThrow('Dangerous update without conditions');
      }
    });

    it('should ignore empty delete list', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);

      const Id = await db.user.get('Id').create({
        ...UserData,
        messages: {
          create: [{ ...MessageData, ChatId, Text: 'message 1' }],
        },
      });

      resetQueriesCount();

      const count = await db.user.find(Id).update({
        messages: {
          delete: [],
        },
      });

      expect(getQueriesCount()).toEqual(1);

      expect(count).toBe(1);

      const messages = await db.user
        .queryRelated('messages', { Id, UserKey: 'key' })
        .pluck('Text');
      expect(messages).toEqual(['message 1']);
    });

    describe('relation callbacks', () => {
      const { beforeDelete, afterDelete, resetMocks } = useRelationCallback(
        db.user.relations.messages,
        ['Id'],
      );

      it('should invoke callbacks', async () => {
        const ChatId = await db.chat.get('IdOfChat').create(ChatData);
        const Id = await db.user.get('Id').create({
          ...UserData,
          messages: {
            create: [
              { ...MessageData, ChatId, Text: 'message 1' },
              { ...MessageData, ChatId, Text: 'message 2' },
              { ...MessageData, ChatId, Text: 'message 3' },
            ],
          },
        });

        const ids = await db.message.pluck('Id').order('Id');

        resetQueriesCount();

        const count = await db.user.find(Id).update({
          messages: {
            delete: [{ Text: 'message 1' }, { Text: 'message 2' }],
          },
        });

        expect(getQueriesCount()).toEqual(1);

        expect(count).toBe(1);

        expect(beforeDelete).toHaveBeenCalledTimes(1);
        expect(afterDelete).toHaveBeenCalledTimes(1);
        expect(afterDelete).toHaveBeenCalledWith(
          [{ Id: ids[0] }, { Id: ids[1] }],
          expect.any(Db),
        );
      });

      it('should invoke callbacks in a batch delete', async () => {
        resetMocks();

        const ChatId = await db.chat.get('IdOfChat').create(ChatData);
        const UserIds = await db.user.pluck('Id').createMany([
          {
            ...UserData,
            messages: {
              create: [
                { ...MessageData, ChatId, Text: 'message 1' },
                { ...MessageData, ChatId, Text: 'message 2' },
                { ...MessageData, ChatId, Text: 'message 3' },
              ],
            },
          },
          {
            ...UserData,
            messages: {
              create: [
                { ...MessageData, ChatId, Text: 'message 4' },
                { ...MessageData, ChatId, Text: 'message 5' },
                { ...MessageData, ChatId, Text: 'message 6' },
              ],
            },
          },
        ]);

        const ids = await db.message.pluck('Id').order('Id');

        resetQueriesCount();

        const count = await db.user.where({ Id: { in: UserIds } }).update({
          messages: {
            delete: [
              { Text: 'message 1' },
              { Text: 'message 2' },
              { Text: 'message 4' },
              { Text: 'message 5' },
            ],
          },
        });

        expect(getQueriesCount()).toEqual(1);

        expect(count).toBe(2);

        expect(beforeDelete).toHaveBeenCalledTimes(1);
        expect(afterDelete).toHaveBeenCalledTimes(1);
        expect(afterDelete).toHaveBeenCalledWith(
          [{ Id: ids[0] }, { Id: ids[1] }, { Id: ids[3] }, { Id: ids[4] }],
          expect.any(Db),
        );
      });
    });
  });

  describe('update', () => {
    it('should restrict the type', () => {
      db.user.where({ Id: 1 }).update({
        messages: {
          // @ts-expect-error the type is restricted
          update: 123,
        },
      });
    });

    it('should update related records', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);

      const Id = await db.user.get('Id').create({
        ...UserData,
        messages: {
          create: [
            { ...MessageData, ChatId, Text: 'message 1' },
            { ...MessageData, ChatId, Text: 'message 2' },
            { ...MessageData, ChatId, Text: 'message 3' },
          ],
        },
      });

      resetQueriesCount();

      const count = await db.user.find(Id).update({
        messages: {
          update: {
            where: {
              Text: { in: ['message 1', 'message 3'] },
            },
            data: {
              Text: 'updated',
            },
          },
        },
      });

      expect(getQueriesCount()).toEqual(1);

      expect(count).toBe(1);

      const messages = await db.user
        .queryRelated('messages', { Id, UserKey: 'key' })
        .order('Id')
        .pluck('Text');
      expect(messages).toEqual(['updated', 'message 2', 'updated']);
    });

    it('should update related records with distinct data for each condition', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);
      const Id = await db.user.get('Id').create({
        ...UserData,
        messages: {
          create: [
            { ...MessageData, ChatId, Text: 'message 1' },
            { ...MessageData, ChatId, Text: 'message 2' },
            { ...MessageData, ChatId, Text: 'message 3' },
          ],
        },
      });

      resetQueriesCount();

      const count = await db.user.find(Id).update({
        messages: {
          update: [
            {
              where: { Text: 'message 1' },
              data: { Text: 'updated 1' },
            },
            {
              where: { Text: 'message 2' },
              data: { Text: 'updated 2' },
            },
          ],
        },
      });

      expect(getQueriesCount()).toEqual(1);
      expect(count).toBe(1);

      expect(
        await db.user
          .queryRelated('messages', { Id, UserKey: 'key' })
          .order('Id')
          .pluck('Text'),
      ).toEqual(['updated 1', 'updated 2', 'message 3']);
    });

    it('should update related records in upsert update branch', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);
      const userId = await db.user.get('Id').create({
        ...UserData,
        messages: {
          create: [
            { ...MessageData, ChatId, Text: 'previous 1' },
            { ...MessageData, ChatId, Text: 'previous 2' },
          ],
        },
      });

      resetQueriesCount();

      await db.user.find(userId).upsert({
        update: {
          messages: {
            update: [
              {
                where: { Text: 'previous 1' },
                data: { Text: 'updated 1' },
              },
              {
                where: { Text: 'previous 2' },
                data: { Text: 'updated 2' },
              },
            ],
          },
        },
        create: {
          ...UserData,
          messages: {
            create: [{ ...MessageData, ChatId, Text: 'create branch message' }],
          },
        },
      });

      expect(getQueriesCount()).toBe(1);

      expect(
        await db.user
          .queryRelated('messages', { Id: userId, UserKey: 'key' })
          .order('Id')
          .pluck('Text'),
      ).toEqual(['updated 1', 'updated 2']);
    });

    it('should update matching related records using `on`', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);

      const Id = await db.user.get('Id').create({
        ...UserData,
        messages: {
          create: [
            { ...MessageData, ChatId, Text: 'message 1' },
            { ...MessageData, ChatId, Text: 'message 2' },
            { ...activeMessageData, ChatId, Text: 'message 3' },
          ],
        },
      });

      resetQueriesCount();

      const count = await db.user.find(Id).update({
        activeMessages: {
          update: {
            where: {
              Text: { in: ['message 1', 'message 3'] },
            },
            data: {
              Text: 'updated',
            },
          },
        },
      });

      expect(getQueriesCount()).toEqual(1);

      expect(count).toBe(1);

      const messages = await db.message.pluck('Text').order('Id');
      expect(messages).toEqual(['message 1', 'message 2', 'updated']);
    });

    it('should update related records in batch update', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);

      const userIds = await db.user.pluck('Id').createMany([
        {
          ...UserData,
          messages: {
            create: [{ ...MessageData, ChatId, Text: 'message 1' }],
          },
        },
        {
          ...UserData,
          messages: {
            create: [
              { ...MessageData, ChatId, Text: 'message 2' },
              { ...MessageData, ChatId, Text: 'message 3' },
            ],
          },
        },
      ]);

      resetQueriesCount();

      const count = await db.user.where({ Id: { in: userIds } }).update({
        messages: {
          update: {
            where: {
              Text: { in: ['message 1', 'message 3'] },
            },
            data: {
              Text: 'updated',
            },
          },
        },
      });

      expect(getQueriesCount()).toEqual(1);

      expect(count).toBe(2);

      const messages = await db.message.order('Id').pluck('Text');
      expect(messages).toEqual(['updated', 'message 2', 'updated']);
    });

    it('should update matching related records in batch update using `on`', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);

      const userIds = await db.user.pluck('Id').createMany([
        {
          ...UserData,
          messages: {
            create: [{ ...MessageData, ChatId, Text: 'message 1' }],
          },
        },
        {
          ...UserData,
          messages: {
            create: [
              { ...MessageData, ChatId, Text: 'message 2' },
              { ...activeMessageData, ChatId, Text: 'message 3' },
            ],
          },
        },
      ]);

      resetQueriesCount();

      const count = await db.user.where({ Id: { in: userIds } }).update({
        activeMessages: {
          update: {
            where: {
              Text: { in: ['message 1', 'message 3'] },
            },
            data: {
              Text: 'updated',
            },
          },
        },
      });

      expect(getQueriesCount()).toEqual(1);

      expect(count).toBe(2);

      const messages = await db.message.pluck('Text').order('Id');
      expect(messages).toEqual(['message 1', 'message 2', 'updated']);
    });

    it('should count matching parents when only related records are updated', async () => {
      const PostId = await db.post.get('Id').create(PostData);
      await db.tag.insertMany([{ Tag: 'a' }, { Tag: 'b' }, { Tag: 'c' }]);
      await db.postTag.insertMany([
        { PostId, Tag: 'a', Active: false },
        { PostId, Tag: 'c', Active: false },
      ]);

      const count = await db.tag.whereIn('Tag', ['a', 'b']).update({
        postTags: { update: { where: { PostId }, data: { Active: true } } },
      });

      expect(count).toBe(2);
      expect(await db.postTag.where({ Active: true }).pluck('Tag')).toEqual([
        'a',
      ]);
    });

    it('should ignore empty update where list', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);

      const Id = await db.user.get('Id').create({
        ...UserData,
        messages: {
          create: [{ ...MessageData, ChatId, Text: 'message 1' }],
        },
      });

      resetQueriesCount();

      const count = await db.user.find(Id).update({
        messages: {
          update: {
            where: [],
            data: {
              Text: 'updated',
            },
          },
        },
      });

      expect(getQueriesCount()).toEqual(1);

      expect(count).toBe(1);

      const messages = await db.user
        .queryRelated('messages', { Id, UserKey: 'key' })
        .pluck('Text');
      expect(messages).toEqual(['message 1']);
    });

    describe('relation callbacks', () => {
      const { beforeUpdate, afterUpdate, resetMocks } = useRelationCallback(
        db.user.relations.messages,
        ['Id'],
      );

      it('should invoke callbacks', async () => {
        const ChatId = await db.chat.get('IdOfChat').create(ChatData);
        const Id = await db.user.get('Id').create({
          ...UserData,
          messages: {
            create: [
              { ...MessageData, ChatId, Text: 'message 1' },
              { ...MessageData, ChatId, Text: 'message 2' },
              { ...MessageData, ChatId, Text: 'message 3' },
            ],
          },
        });

        const ids = await db.message.pluck('Id').order('Id');

        resetQueriesCount();

        const count = await db.user.find(Id).update({
          messages: {
            update: {
              where: [{ Text: 'message 1' }, { Text: 'message 2' }],
              data: {
                Text: 'updated',
              },
            },
          },
        });

        expect(getQueriesCount()).toEqual(1);

        expect(count).toBe(1);

        expect(beforeUpdate).toHaveBeenCalledTimes(1);
        expect(afterUpdate).toHaveBeenCalledTimes(1);
        expect(afterUpdate).toHaveBeenCalledWith(
          [{ Id: ids[0] }, { Id: ids[1] }],
          expect.any(Db),
        );
      });

      it('should invoke callbacks in a batch update', async () => {
        resetMocks();

        const ChatId = await db.chat.get('IdOfChat').create(ChatData);
        const UserIds = await db.user.pluck('Id').createMany([
          {
            ...UserData,
            messages: {
              create: [
                { ...MessageData, ChatId, Text: 'message 1' },
                { ...MessageData, ChatId, Text: 'message 2' },
                { ...MessageData, ChatId, Text: 'message 3' },
              ],
            },
          },
          {
            ...UserData,
            messages: {
              create: [
                { ...MessageData, ChatId, Text: 'message 1' },
                { ...MessageData, ChatId, Text: 'message 2' },
                { ...MessageData, ChatId, Text: 'message 3' },
              ],
            },
          },
        ]);

        const ids = await db.message.select('Id').order('Id');

        resetQueriesCount();

        const count = await db.user.where({ Id: { in: UserIds } }).update({
          messages: {
            update: {
              where: [
                { Text: 'message 1' },
                { Text: 'message 2' },
                { Text: 'message 3' },
                { Text: 'message 4' },
              ],
              data: {
                Text: 'updated',
              },
            },
          },
        });

        expect(getQueriesCount()).toEqual(1);

        expect(count).toBe(2);

        expect(beforeUpdate).toHaveBeenCalledTimes(1);
        expect(afterUpdate).toHaveBeenCalledTimes(1);
        expect(afterUpdate).toHaveBeenCalledWith(ids, expect.any(Db));
      });
    });
  });

  describe('upsert', () => {
    it('should restrict the type', () => {
      expect(() =>
        db.user.where({ Id: 1 }).update({
          messages: {
            // @ts-expect-error the type is restricted
            upsert: 123,
          },
        }),
      ).toThrow();
    });

    it('should update related records if they exist', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);

      const data = await db.user
        .select('Id', { messageIds: (q) => q.messages.pluck('Id') })
        .create({
          ...UserData,
          messages: {
            create: [{ ...MessageData, ChatId, Text: 'message 1' }],
          },
        });

      resetQueriesCount();

      const count = await db.user.find(data.Id).update({
        messages: {
          upsert: {
            findBy: { Id: data.messageIds[0] },
            update: { Text: 'updated 1' },
            create: { ...MessageData, ChatId, Text: 'created 1' },
          },
        },
      });

      expect(getQueriesCount()).toBe(1);

      expect(count).toBe(1);

      const messages = await db.user
        .queryRelated('messages', { Id: data.Id, UserKey: 'key' })
        .order('Text')
        .pluck('Text');
      expect(messages).toEqual(['updated 1']);
    });

    it('should upsert related records in upsert update branch', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);
      const data = await db.user
        .select('Id', { messageIds: (q) => q.messages.pluck('Id') })
        .create({
          ...UserData,
          messages: {
            create: [{ ...MessageData, ChatId, Text: 'previous' }],
          },
        });

      resetQueriesCount();

      await db.user.find(data.Id).upsert({
        update: {
          messages: {
            upsert: {
              findBy: { Id: data.messageIds[0] },
              update: { Text: 'updated' },
              create: { ...MessageData, ChatId, Text: 'created' },
            },
          },
        },
        create: {
          ...UserData,
          messages: {
            create: [{ ...MessageData, ChatId, Text: 'create branch message' }],
          },
        },
      });

      expect(getQueriesCount()).toBe(1);

      expect(
        await db.user
          .queryRelated('messages', { Id: data.Id, UserKey: 'key' })
          .pluck('Text'),
      ).toEqual(['updated']);
    });

    it('should create related records if they do not exist', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);
      const Id = await db.user.get('Id').create(UserData);

      resetQueriesCount();

      const count = await db.user.find(Id).update({
        messages: {
          upsert: {
            findBy: { Id: 0 },
            update: { Text: 'updated 1' },
            create: { ...MessageData, ChatId, Text: 'created 1' },
          },
        },
      });

      expect(getQueriesCount()).toBe(1);

      expect(count).toBe(1);

      const messages = await db.user
        .queryRelated('messages', { Id, UserKey: 'key' })
        .order('Text')
        .pluck('Text');
      expect(messages).toEqual(['created 1']);
    });

    it('should update and create related records from an array', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);

      const data = await db.user
        .select('Id', { messageIds: (q) => q.messages.pluck('Id') })
        .create({
          ...UserData,
          messages: {
            create: [{ ...MessageData, ChatId, Text: 'message 1' }],
          },
        });

      resetQueriesCount();

      const count = await db.user.find(data.Id).update({
        messages: {
          upsert: [
            {
              findBy: { Id: data.messageIds[0] },
              update: { Text: 'updated 1' },
              create: { ...MessageData, ChatId, Text: 'created 1' },
            },
            {
              findBy: { Id: 0 },
              update: {},
              create: { ...MessageData, ChatId, Text: 'created 1' },
            },
          ],
        },
      });

      expect(getQueriesCount()).toBe(1);

      expect(count).toBe(1);

      const messages = await db.user
        .queryRelated('messages', { Id: data.Id, UserKey: 'key' })
        .order('Text')
        .pluck('Text');
      expect(messages).toEqual(['created 1', 'updated 1']);
    });

    it('should create related records if they do not exist with data from callbacks', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);
      const Id = await db.user.get('Id').create(UserData);

      resetQueriesCount();

      const count = await db.user.find(Id).update({
        messages: {
          upsert: {
            findBy: { Id: 0 },
            update: { Text: 'updated 1' },
            create: () => ({ ...MessageData, ChatId, Text: 'created 1' }),
          },
        },
      });

      expect(getQueriesCount()).toBe(1);

      expect(count).toBe(1);

      const messages = await db.user
        .queryRelated('messages', { Id, UserKey: 'key' })
        .order('Text')
        .pluck('Text');
      expect(messages).toEqual(['created 1']);
    });

    it('should create related records when `on` condition does not match for the update', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);

      const data = await db.user
        .select('Id', { messageIds: (q) => q.messages.pluck('Id') })
        .create({
          ...UserData,
          messages: {
            create: [
              { ...MessageData, ChatId, Text: 'message 1' },
              { ...MessageData, ChatId, Text: 'message 2' },
            ],
          },
        });

      resetQueriesCount();

      const count = await db.user.find(data.Id).update({
        activeMessages: {
          upsert: {
            findBy: { Id: data.messageIds[0] },
            update: { Text: 'updated 1' },
            create: { ...MessageData, ChatId, Text: 'created 1' },
          },
        },
      });

      expect(getQueriesCount()).toBe(1);

      expect(count).toBe(1);

      const messages = await db.user
        .queryRelated('activeMessages', { Id: data.Id, UserKey: 'key' })
        .order('Text');
      expect(messages).toMatchObject([{ Text: 'created 1', Active: true }]);
    });

    it('should throw in batch update', async () => {
      expect(() =>
        db.user.where({ Id: { in: [1, 2, 3] } }).update({
          messages: {
            // @ts-expect-error not allowed in batch update
            upsert: {
              findBy: { Text: 0 },
              update: { Text: 'updated' },
              create: { ...MessageData, ChatId: 1, Text: 'created' },
            },
          },
        }),
      ).toThrow('`upsert` option is not allowed in a batch update');
    });

    describe('relation callbacks', () => {
      const {
        beforeUpdate,
        afterUpdate,
        beforeCreate,
        afterCreate,
        resetMocks,
      } = useRelationCallback(db.user.relations.messages, ['Id']);

      it('should invoke callbacks when updating', async () => {
        const ChatId = await db.chat.get('IdOfChat').create(ChatData);
        const Id = await db.user.get('Id').create({
          ...UserData,
          messages: {
            create: [{ ...MessageData, ChatId, Text: 'message 1' }],
          },
        });
        const ids = await db.message.select('Id');

        resetQueriesCount();

        const count = await db.user.find(Id).update({
          messages: {
            upsert: {
              findBy: { Id: ids[0].Id },
              update: { Text: 'updated 1' },
              create: { ...MessageData, ChatId, Text: 'created 1' },
            },
          },
        });

        expect(getQueriesCount()).toBe(1);

        expect(count).toBe(1);

        expect(beforeUpdate).toHaveBeenCalledTimes(1);
        expect(afterUpdate).toHaveBeenCalledTimes(1);
        expect(afterUpdate).toHaveBeenCalledWith(ids, expect.any(Db));
      });

      it('should invoke callbacks when creating', async () => {
        resetMocks();

        const ChatId = await db.chat.get('IdOfChat').create(ChatData);
        const Id = await db.user.get('Id').create(UserData);

        resetQueriesCount();

        const count = await db.user.find(Id).update({
          messages: {
            upsert: {
              findBy: { Id: 0 },
              update: { Text: 'updated 1' },
              create: { ...MessageData, ChatId, Text: 'created 1' },
            },
          },
        });

        expect(getQueriesCount()).toBe(1);

        expect(count).toBe(1);

        const ids = await db.message.select('Id');

        expect(beforeCreate).toHaveBeenCalledTimes(1);
        expect(afterCreate).toHaveBeenCalledTimes(1);
        expect(afterCreate).toHaveBeenCalledWith(ids, expect.any(Db));
      });
    });
  });

  describe('create', () => {
    it('should restrict the type', () => {
      expect(() =>
        db.user.where({ Id: 1 }).update({
          messages: {
            // @ts-expect-error the type is restricted
            create: 123,
          },
        }),
      ).toThrow();
    });

    it('should create new related records', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);
      const user = await db.user.create({ ...UserData, Age: 1 });

      resetQueriesCount();

      const updated = await db.user
        .select('Age')
        .find(user.Id)
        .increment('Age')
        .update({
          messages: {
            create: [
              { ...MessageData, ChatId, Text: 'created 1' },
              { ...MessageData, ChatId, Text: 'created 2' },
            ],
          },
        });

      expect(getQueriesCount()).toBe(1);

      expect(updated.Age).toBe(2);

      const texts = await db.user
        .queryRelated('messages', user)
        .order('Text')
        .pluck('Text');
      expect(texts).toEqual(['created 1', 'created 2']);
    });

    it('should create related records in upsert update branch', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);
      const userId = await db.user.get('Id').create(UserData);

      resetQueriesCount();

      await db.user.find(userId).upsert({
        update: {
          messages: {
            create: [
              { ...MessageData, ChatId, Text: 'updated branch message' },
            ],
          },
        },
        create: {
          ...UserData,
          messages: {
            create: [{ ...MessageData, ChatId, Text: 'create branch message' }],
          },
        },
      });

      expect(getQueriesCount()).toBe(1);

      expect(
        await db.user
          .queryRelated('messages', { Id: userId, UserKey: 'key' })
          .pluck('Text'),
      ).toEqual(['updated branch message']);
    });

    it('should create new related records using `on`', async () => {
      const ChatId = await db.chat.get('IdOfChat').create(ChatData);
      const user = await db.user.create({ ...UserData, Age: 1 });

      resetQueriesCount();

      const updated = await db.user
        .select('Age')
        .find(user.Id)
        .increment('Age')
        .update({
          activeMessages: {
            create: [
              { ...MessageData, ChatId, Text: 'created 1' },
              { ...MessageData, ChatId, Text: 'created 2' },
            ],
          },
        });

      expect(getQueriesCount()).toBe(1);

      expect(updated.Age).toBe(2);

      const texts = await db.user.queryRelated('messages', user).order('Text');

      expect(texts).toMatchObject([
        { Text: 'created 1', Active: true },
        { Text: 'created 2', Active: true },
      ]);
    });

    it('should throw in batch update', async () => {
      expect(() =>
        db.user.where({ Id: { in: [1, 2, 3] } }).update({
          messages: {
            // @ts-expect-error not allows in batch update
            create: [{ ...MessageData, ChatId: 1, Text: 'created 1' }],
          },
        }),
      ).toThrow('`create` option is not allowed in a batch update');
    });

    it('should ignore empty create list', async () => {
      const Id = await db.user.get('Id').create(UserData);

      resetQueriesCount();

      const count = await db.user.find(Id).update({
        messages: {
          create: [],
        },
      });

      expect(getQueriesCount()).toBe(1);

      expect(count).toBe(1);

      const messages = await db.user.queryRelated('messages', {
        Id,
        UserKey: 'key',
      });
      expect(messages.length).toEqual(0);
    });

    describe('relation callbacks', () => {
      const { beforeCreate, afterCreate } = useRelationCallback(
        db.user.relations.messages,
        ['Id'],
      );
      const postTags = useRelationCallback(db.tag.relations.postTags, [
        'Tag',
        'PostId',
      ]);

      it('should invoke callbacks', async () => {
        const ChatId = await db.chat.get('IdOfChat').create(ChatData);
        const Id = await db.user.get('Id').create({ ...UserData, Age: 1 });

        resetQueriesCount();

        const count = await db.user.find(Id).update({
          messages: {
            create: [
              { ...MessageData, ChatId, Text: 'created 1' },
              { ...MessageData, ChatId, Text: 'created 2' },
            ],
          },
        });

        expect(getQueriesCount()).toBe(1);

        expect(count).toBe(1);

        const ids = await db.message.select('Id').order('Id');

        expect(beforeCreate).toHaveBeenCalledTimes(1);
        expect(afterCreate).toHaveBeenCalledTimes(1);
        expect(afterCreate).toHaveBeenCalledWith(ids, expect.any(Db));
      });

      it('should run the related afterCreate and skip the parent afterUpdate when only creating related records', async () => {
        const PostId = await db.post.get('Id').create(PostData);
        await db.tag.insert(TagData);
        const afterUpdate = jest.fn();

        const count = await db.tag
          .afterUpdate(['Tag'], afterUpdate)
          .find(TagData.Tag)
          .update({ postTags: { create: [{ PostId }] } });

        expect(count).toBe(1);
        expect(afterUpdate).not.toHaveBeenCalled();
        expect(postTags.afterCreate).toHaveBeenCalledTimes(1);
        expect(postTags.afterCreate).toHaveBeenCalledWith(
          [{ Tag: TagData.Tag, PostId }],
          expect.any(Db),
        );
      });
    });
  });

  describe('combined', () => {
    describe('setting values in hooks', () => {
      const { defineTable } = createTableFactory({ schema: 'schema' });
      const setOnCreate = jest.fn(() => 'created');
      beforeEach(() => setOnCreate.mockClear());

      const LocalUserTable = defineTable('user', (t) => ({
        id: t.identity().primaryKey(),
        name: t.text(),
        password: t.text(),
      })).relations((user) => ({
        posts: user('id').hasMany(() => LocalPostTable('userId')),
        otherPosts: user('id').hasMany(() => LocalPostTable('userIdNoFkey')),
      }));

      const LocalPostTable = defineTable('post', (t) => ({
        id: t.identity().primaryKey(),
        userId: t.name('user_id').integer().nullable(),
        userIdNoFkey: t.name('user_id_no_fkey').integer().nullable(),
        title: t.text(),
        body: t
          .text()
          .default('initial')
          .setOnCreate(setOnCreate)
          .setOnUpdate(() => 'updated'),
      })).relations((post) => ({
        postTags: post('id').hasMany(() => LocalPostTagTable('postId')),
      }));

      const LocalPostTagTable = defineTable('post_tag', (t) => ({
        postId: t.name('post_id').integer(),
        tag: t.text(),
        active: t
          .boolean()
          .nullable()
          .setOnUpdate(() => true),
      })).primaryKey(['postId', 'tag']);

      const local = orchidORMWithAdapter(
        { db: db.$qb },
        {
          user: LocalUserTable,
          post: LocalPostTable,
          postTag: LocalPostTagTable,
        },
      );

      const createPosts = async (titles: string[]) => {
        const UserId = await db.user.get('Id').create(UserData);
        await db.post.insertMany(
          titles.map((Title) => ({ ...PostData, UserId, Title })),
        );
        return UserId;
      };

      const loadPosts = () =>
        local.post.order('title').select('title', 'userId', 'body');

      it('should apply `setOnUpdate` to each item in `update`', async () => {
        const userId = await createPosts(['one', 'two']);

        await local.user.find(userId).update({
          posts: {
            update: [
              { where: { title: 'one' }, data: { title: 'one!' } },
              { where: { title: 'two' }, data: { title: 'two!' } },
            ],
          },
        });

        expect(await loadPosts()).toEqual([
          { title: 'one!', userId, body: 'updated' },
          { title: 'two!', userId, body: 'updated' },
        ]);
      });

      it('should apply `setOnUpdate` to records that `set` connects and disconnects', async () => {
        const userId = await createPosts(['previous']);
        await db.post.insert({ ...PostData, Title: 'new' });

        await local.user.find(userId).update({
          posts: { set: { title: 'new' } },
        });

        expect(await loadPosts()).toEqual([
          { title: 'new', userId, body: 'updated' },
          { title: 'previous', userId: null, body: 'updated' },
        ]);
      });

      it('should apply `setOnUpdate` and `setOnCreate` in different operations', async () => {
        const userId = await createPosts([
          'to disconnect',
          'to update',
          'to upsert',
        ]);
        const upsertId = await db.post
          .where({ Title: 'to upsert' })
          .take()
          .get('Id');

        await local.user.find(userId).update({
          posts: {
            disconnect: { title: 'to disconnect' },
            update: {
              where: { title: 'to update' },
              data: { title: 'to update!' },
            },
            upsert: [
              {
                findBy: { id: upsertId },
                update: { title: 'to upsert!' },
                create: { title: 'unused' },
              },
              {
                findBy: { id: 0 },
                update: { title: 'unused' },
                create: { title: 'upserted' },
              },
            ],
            create: [{ title: 'new' }],
          },
        });

        expect(await loadPosts()).toEqual([
          { title: 'new', userId, body: 'created' },
          { title: 'to disconnect', userId: null, body: 'updated' },
          { title: 'to update!', userId, body: 'updated' },
          { title: 'to upsert!', userId, body: 'updated' },
          { title: 'upserted', userId, body: 'created' },
        ]);
      });

      it('should apply `setOnUpdate` in several relations to the same table', async () => {
        const userId = await createPosts(['one']);
        await db.post.insert({
          ...PostData,
          UserIdNoFkey: userId,
          Title: 'two',
        });

        await local.user.find(userId).update({
          posts: { update: { where: { title: 'one' }, data: { title: '1' } } },
          otherPosts: {
            update: { where: { title: 'two' }, data: { title: '2' } },
          },
        });

        expect(await loadPosts()).toEqual([
          { title: '1', userId, body: 'updated' },
          { title: '2', userId: null, body: 'updated' },
        ]);
      });

      it('should apply `setOnUpdate` at deeper levels', async () => {
        const userId = await createPosts(['one', 'two']);
        const postIds = await db.post.order('Title').pluck('Id');
        await db.tag.insertMany([{ Tag: 'a' }, { Tag: 'b' }, { Tag: 'c' }]);
        await db.postTag.insertMany([
          { PostId: postIds[0], Tag: 'a' },
          { PostId: postIds[1], Tag: 'a' },
        ]);

        await local.user.find(userId).update({
          posts: {
            update: [
              {
                where: { title: 'one' },
                data: {
                  postTags: {
                    update: { where: { tag: 'a' }, data: { tag: 'b' } },
                  },
                },
              },
              {
                where: { title: 'two' },
                data: {
                  postTags: {
                    update: { where: { tag: 'a' }, data: { tag: 'c' } },
                  },
                },
              },
            ],
          },
        });

        expect(
          await db.postTag.order('Tag').select('PostId', 'Tag', 'Active'),
        ).toEqual([
          { PostId: postIds[0], Tag: 'b', Active: true },
          { PostId: postIds[1], Tag: 'c', Active: true },
        ]);
        expect(await loadPosts()).toEqual([
          { title: 'one', userId, body: 'updated' },
          { title: 'two', userId, body: 'updated' },
        ]);
      });

      it('should apply `setOnCreate` in several relations when `orCreate` creates a record', async () => {
        const q = local.user
          .select('id')
          .find(0)
          .orCreate({
            name: 'name',
            password: 'password',
            posts: { create: [{ title: 'one' }] },
            otherPosts: { create: [{ title: 'two' }] },
          });
        q.toSQL();

        const { id: userId } = await q;

        expect(await loadPosts()).toEqual([
          { title: 'one', userId, body: 'created' },
          { title: 'two', userId: null, body: 'created' },
        ]);
        expect(setOnCreate).toHaveBeenCalledTimes(2);
      });

      it('should call a hook only for the executed branch of `upsert` that has a callback in `where`', async () => {
        const userId = await createPosts([]);

        await local.user
          .find(userId)
          .upsert({
            update: { posts: { create: [{ title: 'from update' }] } },
            create: {
              name: 'name',
              password: 'password',
              posts: { create: [{ title: 'from create' }] },
            },
          })
          .where((q) => q.where({ id: userId }));

        expect(await loadPosts()).toEqual([
          { title: 'from update', userId, body: 'created' },
        ]);
        expect(setOnCreate).toHaveBeenCalledTimes(1);
      });

      it('should call a hook once for a nested write of a sub-query that is removed from another projection', async () => {
        const userId = await createPosts(['one']);
        const createUser = local.user.get('name').create({
          name: 'created user',
          password: 'password',
          posts: { create: [{ title: 'new' }] },
        });
        // `get` replaces the selected `createUser`
        const getName = local.user
          .select({ dropped: () => createUser })
          .find(userId)
          .get('name');

        await local.user
          .with('q', createUser)
          .find(userId)
          .update({
            posts: {
              update: {
                where: { title: 'one' },
                data: { title: () => getName },
              },
            },
          });

        expect(await db.post.order('Title').pluck('Title')).toEqual(
          [UserData.Name, 'new'].sort(),
        );
        expect(setOnCreate).toHaveBeenCalledTimes(1);
      });
    });

    it('should combine all supported nested operations successfully', async () => {
      const chatId = await db.chat.get('IdOfChat').create(ChatData);

      const [user1, user2] = await db.user.createMany([UserData, UserData]);

      const createdMessages = await db.message.createMany([
        { ...MessageData, ChatId: chatId, AuthorId: user1.Id, Text: 'add 1' },
        { ...MessageData, ChatId: chatId, AuthorId: user1.Id, Text: 'add 2' },
        {
          ...MessageData,
          ChatId: chatId,
          AuthorId: user2.Id,
          Text: 'disconnect 1',
        },
        {
          ...MessageData,
          ChatId: chatId,
          AuthorId: user2.Id,
          Text: 'disconnect 2',
        },
        {
          ...MessageData,
          ChatId: chatId,
          AuthorId: user2.Id,
          Text: 'delete 1',
        },
        {
          ...MessageData,
          ChatId: chatId,
          AuthorId: user2.Id,
          Text: 'delete 2',
        },
        {
          ...MessageData,
          ChatId: chatId,
          AuthorId: user2.Id,
          Text: 'existing',
        },
        { ...MessageData, ChatId: chatId, Text: 'set 1' },
        { ...MessageData, ChatId: chatId, Text: 'set 2' },
      ]);
      const upsertMessage = await db.message.create({
        ...MessageData,
        ChatId: chatId,
        AuthorId: user2.Id,
        Text: 'upsert: not updated',
      });

      resetQueriesCount();

      const count = await db.user.find(user2.Id).update({
        messages: {
          add: createdMessages
            .slice(0, 2)
            .map((message) => ({ Id: message.Id })),
          disconnect: [{ Text: 'disconnect 1' }, { Text: 'disconnect 2' }],
          set: [{ Text: 'set 1' }, { Text: 'set 2' }],
          delete: [{ Text: 'delete 1' }, { Text: 'delete 2' }],
          update: [
            { where: { Text: 'add 1' }, data: { Text: 'add 1 updated' } },
            {
              where: { Text: 'disconnect 2' },
              data: { Text: 'disconnect 2 updated' },
            },
            { where: { Text: 'set 1' }, data: { Text: 'set 1 updated' } },
            { where: { Text: 'existing' }, data: { Text: 'existing updated' } },
          ],
          upsert: [
            {
              findBy: { Id: upsertMessage.Id },
              update: { Text: 'upsert: updated' },
              create: {
                ...MessageData,
                ChatId: chatId,
                Text: 'upsert: updated',
              },
            },
            {
              findBy: { Id: 0 },
              update: {},
              create: {
                ...MessageData,
                ChatId: chatId,
                Text: 'upsert: created',
              },
            },
            {
              findBy: { Id: createdMessages[1].Id },
              update: { Text: 'add 2 upserted' },
              create: { ...MessageData, ChatId: chatId },
            },
            {
              findBy: { Id: createdMessages[8].Id },
              update: { Text: 'set 2 upserted' },
              create: { ...MessageData, ChatId: chatId },
            },
            {
              findBy: { Id: createdMessages[2].Id },
              update: { Text: 'disconnect 1 upserted' },
              create: {
                ...MessageData,
                ChatId: chatId,
                Text: 'disconnect 1 upserted',
              },
            },
            {
              findBy: { Id: createdMessages[6].Id },
              update: { Text: 'existing upserted' },
              create: {
                ...MessageData,
                ChatId: chatId,
                Text: 'existing upserted',
              },
            },
          ],
          create: [
            { ...MessageData, ChatId: chatId, Text: 'created 1' },
            { ...MessageData, ChatId: chatId, Text: 'created 2' },
          ],
        },
      });

      expect(getQueriesCount()).toEqual(1);

      expect(count).toBe(1);

      const messages = await db.message
        .order('Text')
        .select('Text', 'AuthorId');
      expect(messages).toEqual([
        { Text: 'add 1 updated', AuthorId: user2.Id },
        { Text: 'add 2 upserted', AuthorId: user2.Id },
        { Text: 'created 1', AuthorId: user2.Id },
        { Text: 'created 2', AuthorId: user2.Id },
        { Text: 'disconnect 1', AuthorId: null },
        { Text: 'disconnect 1 upserted', AuthorId: user2.Id },
        { Text: 'disconnect 2', AuthorId: null },
        { Text: 'existing', AuthorId: null },
        { Text: 'existing upserted', AuthorId: user2.Id },
        { Text: 'set 1 updated', AuthorId: user2.Id },
        { Text: 'set 2 upserted', AuthorId: user2.Id },
        { Text: 'upsert: created', AuthorId: user2.Id },
        { Text: 'upsert: not updated', AuthorId: null },
        { Text: 'upsert: updated', AuthorId: user2.Id },
      ]);
    });

    it('should work in upsert', async () => {
      const chatId = await db.chat.get('IdOfChat').create(ChatData);

      const [user1, user2] = await db.user.createMany([UserData, UserData]);

      const createdMessages = await db.message.createMany([
        { ...MessageData, ChatId: chatId, AuthorId: user1.Id, Text: 'add 1' },
        { ...MessageData, ChatId: chatId, AuthorId: user1.Id, Text: 'add 2' },
        {
          ...MessageData,
          ChatId: chatId,
          AuthorId: user2.Id,
          Text: 'disconnect 1',
        },
        {
          ...MessageData,
          ChatId: chatId,
          AuthorId: user2.Id,
          Text: 'disconnect 2',
        },
        {
          ...MessageData,
          ChatId: chatId,
          AuthorId: user2.Id,
          Text: 'delete 1',
        },
        {
          ...MessageData,
          ChatId: chatId,
          AuthorId: user2.Id,
          Text: 'delete 2',
        },
        {
          ...MessageData,
          ChatId: chatId,
          AuthorId: user2.Id,
          Text: 'existing',
        },
        { ...MessageData, ChatId: chatId, Text: 'set 1' },
        { ...MessageData, ChatId: chatId, Text: 'set 2' },
      ]);
      const upsertMessage = await db.message.create({
        ...MessageData,
        ChatId: chatId,
        AuthorId: user2.Id,
        Text: 'upsert: not updated',
      });

      resetQueriesCount();

      await db.user.find(user2.Id).upsert({
        update: {
          messages: {
            add: createdMessages
              .slice(0, 2)
              .map((message) => ({ Id: message.Id })),
            disconnect: [{ Text: 'disconnect 1' }, { Text: 'disconnect 2' }],
            set: [{ Text: 'set 1' }, { Text: 'set 2' }],
            delete: [{ Text: 'delete 1' }, { Text: 'delete 2' }],
            update: [
              { where: { Text: 'add 1' }, data: { Text: 'add 1 updated' } },
              {
                where: { Text: 'disconnect 2' },
                data: { Text: 'disconnect 2 updated' },
              },
              { where: { Text: 'set 1' }, data: { Text: 'set 1 updated' } },
              {
                where: { Text: 'existing' },
                data: { Text: 'existing updated' },
              },
            ],
            upsert: [
              {
                findBy: { Id: upsertMessage.Id },
                update: { Text: 'upsert: updated' },
                create: {
                  ...MessageData,
                  ChatId: chatId,
                  Text: 'upsert: updated',
                },
              },
              {
                findBy: { Id: 0 },
                update: {},
                create: {
                  ...MessageData,
                  ChatId: chatId,
                  Text: 'upsert: created',
                },
              },
              {
                findBy: { Id: createdMessages[1].Id },
                update: { Text: 'add 2 upserted' },
                create: { ...MessageData, ChatId: chatId },
              },
              {
                findBy: { Id: createdMessages[8].Id },
                update: { Text: 'set 2 upserted' },
                create: { ...MessageData, ChatId: chatId },
              },
              {
                findBy: { Id: createdMessages[2].Id },
                update: { Text: 'disconnect 1 upserted' },
                create: {
                  ...MessageData,
                  ChatId: chatId,
                  Text: 'disconnect 1 upserted',
                },
              },
              {
                findBy: { Id: createdMessages[6].Id },
                update: { Text: 'existing upserted' },
                create: {
                  ...MessageData,
                  ChatId: chatId,
                  Text: 'existing upserted',
                },
              },
            ],
            create: [
              { ...MessageData, ChatId: chatId, Text: 'created 1' },
              { ...MessageData, ChatId: chatId, Text: 'created 2' },
            ],
          },
        },
        create: UserData,
      });

      expect(getQueriesCount()).toEqual(1);

      const messages = await db.message
        .order('Text')
        .select('Text', 'AuthorId');
      expect(messages).toEqual([
        { Text: 'add 1 updated', AuthorId: user2.Id },
        { Text: 'add 2 upserted', AuthorId: user2.Id },
        { Text: 'created 1', AuthorId: user2.Id },
        { Text: 'created 2', AuthorId: user2.Id },
        { Text: 'disconnect 1', AuthorId: null },
        { Text: 'disconnect 1 upserted', AuthorId: user2.Id },
        { Text: 'disconnect 2', AuthorId: null },
        { Text: 'existing', AuthorId: null },
        { Text: 'existing upserted', AuthorId: user2.Id },
        { Text: 'set 1 updated', AuthorId: user2.Id },
        { Text: 'set 2 upserted', AuthorId: user2.Id },
        { Text: 'upsert: created', AuthorId: user2.Id },
        { Text: 'upsert: not updated', AuthorId: null },
        { Text: 'upsert: updated', AuthorId: user2.Id },
      ]);
    });
  });
});
