---
outline: deep
description: Lifecycle hooks for create, update, delete operations with before/after hooks and after-commit functionality.
---

# Lifecycle hooks

You can specify functions that will be called before or after a certain type of query executes for the table.

The hook functions are called when records are created, updated, or deleted for a specific table, and they are also called when performing nested
[updates](/guide/relation-queries#nested-update),
[creates](/guide/relation-queries#nested-create),
and [deletes](/guide/relation-queries#delete-related-records).

## before hooks

`before*` hooks don't receive data from a database, as they run before the query.

Functions may return a `Promise`, and all before hook promises will be awaited with `Promise.all` before the query execution.

The argument passed to a function is a query object that is going to be executed.

`beforeQuery` is called before other `before*` hooks.

[orCreate](/guide/create.html#orcreate) executes two queries: the first to find a record, and the second to find and create if not found.
If the record is created by another process in between the two queries, `beforeCreate` hook will be triggerred, but no new data will be created.

[upsert](/guide/create.html#upsert) has the same behavior for `beforeCreate` as `orCreate`.
`beforeUpdate` hook is always called once by this `upsert` command, even if the record for the update does not exist.

Called after [none](/guide/query-methods.html#none), `orCreate` and `upsert` execute only the second query, and `upsert` doesn't call `beforeUpdate`.

```ts
export const SomeTable = defineTable('someTable', (t) => ({
  ...someColumns,
})).init((orm: typeof db, hooks) => {
  // `before` hooks don't receive data, unlike `after` hooks
  hooks.beforeQuery(() => console.log('before any query'));
  // `beforeCreate` and `beforeUpdate` have a parameter that can set data to records.
  hooks.beforeCreate(({ set }) => console.log('before create'));
  hooks.beforeUpdate(({ set }) => console.log('before update'));
  hooks.beforeSave(() => console.log('before create or update'));
  hooks.beforeDelete(() => console.log('before delete'));

  // the `orm` argument is to be used for making queries in the query callbacks
  hooks.beforeUpdate(async () => {
    const data = await orm.someTable.where(...).select(...)
    // ...performing logic with the data
  });
});
```

### set values before create or update

You can set one or multiple values to the records in the `beforeCreate`, `beforeUpdate`, `beforeSave` hooks.
These values will override existing values that where set by the app code.

When you only need to set a single value, consider
[setOnCreate](/guide/common-column-methods.html#setoncreate),
[setOnUpdate](/guide/common-column-methods.html#setonupdate),
[setOnSave](/guide/common-column-methods.html#setonsave),

You can mark columns as [readOnly](/guide/common-column-methods.html#readonly) so they cannot be created or updated from the app code,
they can be only set in the hooks.

This works for all update and create methods, including
[createOneFrom](/guide/create.html#orcreate),
[createMany](/guide/create.html#createmany-insertmany),
[updateMany](/guide/update.html#updatemany),
[orCreate](/guide/create.html#orcreate),
[upsert](/guide/create.html#upsert).

In a case of batch create or update, the same value is set for all records.

The callback accepts `columns` of type `string[]` that you can use to see what columns are being inserted or updated by the app code.

```ts
export const SomeTable = defineTable('someTable', (t) => ({
  ...someColumns,
})).init((orm: typeof db, hooks) => {
  hooks.beforeCreate(({ columns, set }) => {
    // columns is `string[]` of the columns passed to create,
    // they do not include defaults.
    if (columns.includes('foo')) {
      set({ one: 'value' });
    }
  });

  hooks.beforeUpdate(({ columns, set }) => {
    // use a function for sql
    set({ two: () => sql`value` });
  });

  // is set both when creating and updating.
  hooks.beforeSave(({ columns, set }) => {
    set({ three: 'value' });
  });
});
```

You can use `AsyncLocalStorage` with any framework to store values earlier in the app flow,
and later to access them anywhere in the app, including the `OrchidORM` hooks.

In web frameworks, store values in middleware.
[tRPC](https://github.com/trpc/trpc/issues/5817#issuecomment-2185268165),
[Fastify](https://github.com/fastify/fastify-request-context),
[Hono](https://hono.dev/docs/middleware/builtin/context-storage),
[Express](https://github.com/trpc/trpc/issues/5817#issue-2367757568).

For example, imagine you want to automatically store the id of a current user
to the resource every time when it is created or updated:

```ts
import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage<{ pw: string }>();

// in the middleware
const values = { userId: 123 };
await storage.run(values, nextFunction);

// table with hooks
export const SomeTable = defineTable('someTable', (t) => ({
  userId: t.integer().readOnly(),
})).init((orm: typeof db, hooks) => {
  hooks.beforeSave(({ columns, set }) => {
    const userId = storage.getStore()?.userId;
    if (!userId) {
      throw new Error('Cannot access current user data');
    }

    set({ userId });
  });
});
```

## after hooks

`after*` hooks require listing what columns are needed for the function,
so that data is selected from a database after creating, updating, or deleting records, and passed to a function.

The first argument is the array of records returned from a database,
it's guaranteed that the data has all the specified columns.

The second argument is a query object that was executed.

If no records were updated or deleted, the `afterUpdate` and `afterDelete` hooks **won't** run.

**Important note**: if the query is running in a transaction, `after*` hooks are running in the same transaction.
Otherwise, a query with an `afterCreate`, `afterUpdate`, or `afterDelete` hook for its operation opens a new transaction automatically, and the query itself and all its `after*` hooks are executed within it.
If the `after*` hook throws an error, the transaction is rolled back and the query doesn't have any effect.

The `afterSave` and `afterQuery` hooks don't open a transaction by themselves, and neither do `after*` hooks of a sub-query, such as a nested `create` of a relation.
This also applies to `afterCreate` when `orCreate` or `upsert` creates a record.
If such a hook throws and the query wasn't running in a transaction, the query is rejected, but the written records can stay in the database.
To roll them back, wrap the query in a [transaction](/guide/transactions).

In a transaction, `after*` hooks are the right choice for updating something in a database based on the change: either all changes are applied, or all are rolled back.

For example, imagine we're building a messenger, each chat has a column `lastMessageText` which displays the text of the last message.
We can attach the `afterCreate` hook to a message, require its `chatId` and `text`, and update the `lastMessageText` of the chat in the hook.
If the hook fails, and the error is not caught inside the transaction, both changes are rolled back.

`after*` hooks are **not** a right choice for sending emails from it, and performing side effects that are not revertable by a rollback of the transaction.
For such side effects use [after-commit hooks](#after-commit-hooks).

The `afterQuery` hook is running after _any_ query, even when we're only selecting `count`, so it cannot select specific columns and doesn't have predictable data.

`afterQuery` is called after `afterCreate`, `afterUpdate`, `afterSave`, and `afterDelete` of the same query.

```ts
export const SomeTable = defineTable('someTable', (t) => ({
  ...someColumns,
})).init((orm: typeof db, hooks) => {
  // data is of type `unknown` - it can be anything
  hooks.afterQuery((data, q) => console.log('after any query'));

  // select `id` and `name` for the after-create hook
  hooks.afterCreate(['id', 'name'], (data, q) => {
    // data is an array of records
    for (const record of data) {
      // `id` and `name` are guaranteed to be loaded
      console.log(`Record with id ${record.id} has name ${record.name}.`);
    }
  });

  hooks.afterUpdate(['id', 'name'], (data, q) =>
    console.log(`${data.length} records were updated`),
  );

  // run after creating and after updating
  hooks.afterSave(['id', 'name'], (data, q) =>
    console.log(`${data.length} records were created or updated`),
  );

  hooks.afterDelete(['id', 'name'], (data, q) =>
    console.log(`${data.length} records were deleted`),
  );
});
```

Note the `orm: typeof db` argument: it is the db instance that has all the tables you can perform queries with.

For example, each time when a comment is created, we want to increase the `commentCount` column of the post where the comment belongs to:

```ts
export const CommentTable = defineTable('someTable', (t) => ({
  ...someColumns,
})).init((orm: typeof db, hooks) => {
  hooks.afterCreate(['postId'], async (data, q) => {
    const allPostIds = data.map((comment) => comment.postId);
    const uniquePostIds = [...new Set(allPostIds)];

    for (const postId of uniquePostIds) {
      // all the post update queries will be executed in a single transaction with the original query
      await db.post.find(postId).increment({
        commentsCount: data.filter((comment) => comment.postId === postId)
          .length,
      });
    }
  });
});
```

## after-commit hooks

After-commit hooks are similar to [after hook](#after-hooks): they also can access the records data with the specified columns.

Note there is a standalone [$afterCommit](/guide/transactions#aftercommit) that executes after the current transaction, disregarding of what tables and queries are involved.

If the query was wrapped into a transaction, these hooks will run after the commit. For a single query without a transaction, these hooks will run after the query.

Regular [after hooks](#after-hooks) will run before the transaction commit, and it's possible that some of the following queries inside a transaction will fail and the transaction will be rolled back.
After-commit hooks have a guarantee that the transaction, or a single query, finished successfully before running the hook.

If no records were updated or deleted, the `afterUpdateCommit` and `afterDeleteCommit` hooks **won't** run.

`afterCommit` hooks run **after** transaction, even if they are synchronous. Transaction logic does not wait for `afterCommit` hook to finish.
A rollback of a test transaction waits for running hooks, see [after-commit hooks in tests](/guide/transactions#after-commit-hooks-in-tests).

If you'd like to handle `afterCommit` function errors, use try/catch inside the hooks,
or consider [catchAfterCommitError](#catchaftercommiterror) that will catch an error for any of the `afterCommit` hooks attached to the current query.

An unhandled error of a hook, sync or async, causes `unhandledRejection` with [AfterCommitError](#aftercommiterror).

`afterCommit` hooks execution is detached from the main query flow, and it cannot cause queries or transactions to fail.

**after-commit** hooks are a better option for performing side effects outside of transaction, but beware that if a side effect, such as sending an email, fails, the transaction is not rolled back.
Third-party services can fail, leaving the side effect non-applied, even though the transaction data was persisted.
It's better to send such actions to a persistent message queue, where actions can be retried and monitored.

Even with a message queue in place, there is still a chance that the message queue itself will fail to accept the message, causing a loss of the needed action.
To have a 100% guarantee that the side effect is going to eventually happen, you need to apply some of distributed transaction techniques, such as Outbox Pattern.
Read [Pattern: Transactional Outbox](https://microservices.io/patterns/data/transactional-outbox.html) for a general idea.

In the case of sending emails upon user registration, you could save "send a registration email" action to a special table from the `afterCreate` hook,
then in `afterCreateCommit` send it to a message queue, then delete it from the special table.
If the message queue fails, the action is still saved in a db table, the table could be periodically scanned and sent to the queue by a cron job.

```ts
export const SomeTable = defineTable('someTable', (t) => ({
  ...someColumns,
})).init((orm: typeof db, hooks) => {
  // select `id` and `name` for the after-create hook
  hooks.afterCreateCommit(['id', 'name'], (data, q) => {
    // data is an array of records
    for (const record of data) {
      // `id` and `name` are guaranteed to be loaded
      console.log(`Record with id ${record.id} has name ${record.name}.`);
    }
  });

  hooks.afterUpdateCommit(['id', 'name'], (data, q) =>
    console.log(`${data.length} records were updated`),
  );

  // run after creating and after updating
  hooks.afterSaveCommit(['id', 'name'], (data, q) =>
    console.log(`${data.length} records were created or updated`),
  );

  hooks.afterDeleteCommit(['id', 'name'], (data, q) =>
    console.log(`${data.length} records were deleted`),
  );
});
```

## setting hooks on a query

The lifecycle hooks can also be added to a query chain, and they will run only for this specific query:

```ts
await db.table
  .beforeQuery((q) => console.log('before any query'))
  // data is of type `unknown`
  .afterQuery((data, q) => console.log('after any query', data))
  .all();

await db.table
  .beforeCreate(() => console.log('before create'))
  .afterCreate(['id', 'name'], (data, q) => console.log('after create'))
  .afterCreateCommit(['id', 'name'], (data, q) =>
    console.log('after create commit'),
  )
  .beforeSave(() => console.log('before create or update'))
  .afterSave(['id', 'name'], (q, data) => console.log('after create or update'))
  .afterSaveCommit(['id', 'name'], (data, q) =>
    console.log('after create or update commit'),
  )
  .create(data);

await db.table
  .beforeUpdate(() => console.log('before update'))
  .afterUpdate((data, q) => console.log('after update'))
  .afterUpdateCommit((data, q) => console.log('after update commit'))
  .beforeSave(() => console.log('before save'))
  .afterSave((data, q) => console.log('after save'))
  .afterSaveCommit((data, q) => console.log('after save commit'))
  .where({ ...conditions })
  .update({ key: 'value' });

await db.table
  .beforeDelete(() => console.log('before delete'))
  .afterDelete((data, q) => console.log('after delete'))
  .afterDeleteCommit((data, q) => console.log('after delete commit'))
  .where({ ...conditions })
  .delete();
```

## catchAfterCommitError

[//]: # 'has JSDoc'

Add `catchAfterCommitError` to the query to catch possible errors that are coming from after commit hooks.

The query and its transaction return their results even if a hook fails.
Without `catchAfterCommitError`, a failed hook causes `unhandledRejection` with [AfterCommitError](#aftercommiterror).

In a transaction, it catches errors of all after-commit hooks of the transaction, but only if a hook of its own query runs.

```ts
const result = await db.table
  // the table has after-commit hooks
  .create(data)
  .catchAfterCommitError((err) => {
    // err is an instance of AfterCommitError (see below)
  })
  // can be added multiple times, all catchers will be executed
  .catchAfterCommitError((err) => {});

// result is available even if an after commit hook has failed
result.id;
```

## AfterCommitError

[//]: # 'has JSDoc'

`AfterCommitError` is created when after-commit hooks fail.
It is passed to [catchAfterCommitError](#catchaftercommiterror), or causes `unhandledRejection` if nothing catches it.

```ts
interface AfterCommitError extends OrchidOrmError {
  // the result of the transaction, or an array of records for a single query
  result: unknown;

  // Promise.allSettled result + optional function names
  hookResults: (
    | {
        status: 'fulfilled';
        value: unknown;
        name?: string;
      }
    | {
        status: 'rejected';
        reason: any; // the error object thrown by a hook
        name?: string;
      }
  )[];
}
```

Use `function name() {}` function syntax for hooks to give them names,
so later they can be identified when handling after commit errors.

```ts
export const SomeTable = defineTable('someTable', (t) => ({
  ...someColumns,
})).init((orm: typeof db, hooks) => {
  // anonymous funciton - has no name
  hooks.afterCreateCommit([], async () => {
    // ...
  });

  // named function
  hooks.afterCreateCommit([], function myHook() {
    // ...
  });
});
```
