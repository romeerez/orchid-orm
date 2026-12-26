# Breaking changes

## orchid-orm 1.79.0

**Hooks registered in `init` start running for writes through relations.**
Previously, they were silently skipped for nested `create`, `update`, and `delete`, for `queryRelated`, and for `chain`.
Reads with `queryRelated` and `chain` start running `beforeQuery` and `afterQuery`.

```ts
export const PostTable = defineTable('post', (t) => ({
  ...postColumns,
})).init((_orm, hooks) => {
  hooks.beforeCreate(({ set }) => set({ slug: 'from hook' }));
});

// before: `slug` is not set
// after: `slug` is 'from hook'
await db.user.create({ ...userData, posts: { create: [postData] } });
```

To find affected tables, search for tables and views that have hooks in `init` and are used in relations, including relations of a table to itself. Check their hooks:

- **If your code does the work of a hook by itself for writes through relations**, check which hooks run now, and remove the duplicate work. Some hooks can still be skipped when creating many records, as described below.
- **If an `after*` hook can throw**, wrap nested writes to this table, and `orCreate` and `upsert` through a relation, in a transaction. Without it, the query is rejected, but the written records can stay in the database. This doesn't apply to `after*Commit` hooks: they run when the records are already saved.
- **If a `before*` hook has side effects**, take into account that it can run several times in one query, and even if nothing is written in the end. For example, a nested `connectOrCreate` or `upsert` can run both `beforeUpdate` and `beforeCreate`, so `beforeSave` runs twice.

If the related table has an `after*` hook, check these queries, too:

- Changing the same record with several actions of one nested `update` is not supported, and its result can change. For example, `disconnect` and `add` of the same record can throw, and `update` and `delete` can delete a record that was only updated before.
- `set` of a `hasOne` record that is already connected can disconnect it if Orchid can't tell by the primary key that this is the same record ([#1114](https://github.com/romeerez/orchid-orm/issues/1114)). Either the related table has no primary key, or the key column uses `selectSql`, so queries return a transformed value instead of the stored one.
- A query with a write through a relation inside `where` or `with` can throw, as for direct writes:
  - A `delete` that doesn't select anything ([#1192](https://github.com/romeerez/orchid-orm/issues/1192)). Run the write as a separate query.
  - Reading all columns ([#1184](https://github.com/romeerez/orchid-orm/issues/1184)) from a table that has columns in the database that are not defined in the code, or from a `with` that writes through a relation when the hook requires a column that the write doesn't select. Some of these queries return this column instead of throwing. For example, a query with `json()`, or one that selects a whole record of the `with` after a `join`, such as `{ post: 'created.*' }`. Run the write as a separate query, or select the columns explicitly. If the `with` returns one value of an SQL expression, use `select({ value: ... })` instead of `get(...)` in it.

Creating more records in one query than `nestedCreateBatchMax` (100 by default) with a nested `connectOrCreate` or `upsert` of a `hasMany` relation can become slower, because it can run separate queries in the same transaction.
In such an `upsert`, nested writes in `update` can run twice ([#861](https://github.com/romeerez/orchid-orm/issues/861)). If the related table has no hooks for this operation, and `update` has nested writes or functions, `before` hooks of other tables that the `upsert` writes to are still skipped.

## orchid-orm 1.78.0

Previously, `set` on `hasAndBelongsToMany` and `hasMany` relations did not
throw when a provided condition could not find a related record. Nested
`update` also did not throw when it could not find a related record to update.
Both now throw `NotFoundError` in those cases.

## orchid-orm 1.77.0

The class-based table design is deprecated in favor of the new table design.

Class-based tables are still supported, and existing code should continue working well with them.
They will be removed in the future, but not soon, and there are currently no plans for removal dates.

Migration manual: https://orchid-orm.netlify.app//guide/migrate-to-new-table-design.html

## orchid-orm 1.76.0, pqb 0.71.0

When `snakeCase` is enabled, table and view aliases are now cast to snake_case for database relation names by default.

Previously, a table with `readonly table = 'userProfile'` queried the `"userProfile"` table unless its database name was configured separately.
Now it queries `"user_profile"` and aliases it back to `"userProfile"` for the TypeScript query API.

Set `nameInDb` on a table, view, materialized view, or standalone `createDb` table options when you need to keep the previous database relation name:

```ts
class UserProfileTable extends BaseTable {
  readonly table = 'userProfile';
  readonly nameInDb = 'userProfile';
}
```

## orchid-orm 1.75.0

`join()` without arguments on a selected relation was renamed to `require()`.
It still changes the relation select from `LEFT JOIN LATERAL` to `JOIN LATERAL`, filtering out main table records that don't have a matching relation.

```ts
// before
await db.user.select({
  profile: (q) => q.profile.join(),
});

// after
await db.user.select({
  profile: (q) => q.profile.require(),
});
```

## orchid-orm 1.74.0

Previously, all `null` values from `getOptional` nested selects were replaced with `undefined`.
Now if the nested record is not found it's still `undefined`, if found with a `null` value it will return the `null`.

For example, in such query:

```ts
const post = await db.post.find(postId).select({
  commentText: (q) => q.comments.find(commentId).getOptional('text'), // text is nullable
});
```

`commentText` can be either `null` or `undefined`.

## orchid-orm 1.73.0, pqb 0.68.0

`belongsTo` now infers omitted `required` from local relation column nullability.
Before, omitting `required` kept the relation optional.
After this change, a `belongsTo` whose local `columns` are all non-nullable behaves like `required: true`; if any local column is nullable, it remains optional.

Set `required: false` explicitly when a non-nullable local foreign key must still be treated as optional.
Custom `pqb` relation config types that used `RelationConfigBase.dataForCreate` should move create input metadata to the query-level `relationsDataForCreate` or `relationsDataForCreateOptional` shapes.

## orchid-orm 1.72

`jsonb` values are now serialized by the database driver instead of by OrchidORM, so the `postgres.js` and `bun` adapters serialize them themselves.
Previously OrchidORM did `JSON.stringify` and passed the resulting string to the driver; now it passes the value as is, so interpolating an already-stringified value into raw SQL for a `jsonb` parameter serializes it twice — pass the object instead.

When using the `node-postgres` adapter, pass `nodePostgresSchemaConfig` to `schemaConfig` in `createBaseTable`.
This aligns OrchidORM column encoding and parsing behavior with node-postgres column type parsing.

```ts
import { createBaseTable } from 'orchid-orm';
import { nodePostgresSchemaConfig } from 'pqb/node-postgres';

export const BaseTable = createBaseTable({
  schemaConfig: nodePostgresSchemaConfig,
});
```

When also using Zod or Valibot schemas, wrap the adapter config:

```ts
import { createBaseTable } from 'orchid-orm';
import { nodePostgresSchemaConfig } from 'pqb/node-postgres';
import { zodSchemaConfig } from 'orchid-orm-schema-to-zod';

export const BaseTable = createBaseTable({
  schemaConfig: () => zodSchemaConfig(nodePostgresSchemaConfig),
});
```

## rake-db 2.36.1

`rake-db` no longer upgrades legacy migration tracking tables that are missing the `name` column.

The `name` column was added in 2024, and previous versions automatically added and populated it so existing projects could migrate without manual steps.
That compatibility path has been removed now that supported projects are expected to already have the column.

## orchid-orm 1.71, rake-db 2.35

In rake-db migrations, `createView` now creates views with `securityInvoker: true` by default.

Previously, omitting `with.securityInvoker` used PostgreSQL's ordinary owner-checked view behavior.
After this change, omitted `with.securityInvoker` uses caller permissions and caller RLS policies.
Set `with: { securityInvoker: false }` when owner-checked view behavior is intentional.

## orchid-orm 1.70

In rake-db migrations:

Dropping `noForeignKey` because now the migrations support `columnName: t.drop(t.foreignKey(...))` that serves the same purpose.

## orchid-orm 1.69

Prohibiting update and delete of all records, allowing doing so using `all()`.

`update` and `delete` with empty `where` was allowed:

```ts
// params may happen to be empty
const params = {};
// or, they may happen to have undefined values
params.id = undefined;

// update all records
db.table.where(params).update({ key: 'value' });
// delete all records
db.table.where(params).delete();
```

If you deliberately want to update or delete all:

```ts
// update all records
db.table.all().where(params).update({ key: 'value' });
// delete all records
db.table.all().where(params).delete();
```

This logic respects soft-delete in the way that the implicit `where({ deletedAt: null })` still requires `all()` when you want to update/delete all records.

## orchid-orm 1.65

`makeRakeDbConfig` is removed. It was previously needed to construct a config object for the programmatic migrations API (`migrate`, `rollback`, `redo`), but these functions now process config parameters on their own, making `makeRakeDbConfig` unnecessary.

Replace any usage of `makeRakeDbConfig` with a plain config object passed directly to `migrate`, `rollback`, or `redo`. Use `createMigrationChangeFn` to create the `change` function for migration files.

## orchid-orm 1.64

`rake-db` config change:

`schema` is a default db schema where your tables live.
When querying, tables will be prefixed with it: `SELECT * FROM "custom-schema"."table"`.
In the `rake-db` migrator the tables will be created inside it.

Instead of `schema` property in `rake-db` config like this:

```ts
export const change = rakeDb.run(
  {
    databaseURL: 'url',
  },
  {
    schema: 'custom-schema',
  },
);
```

The `schema` is now taken from the first argument's options:

```ts
export const change = rakeDb.run(
  {
    databaseURL: 'url',
    schema: 'custom-schema',
  },
  {
    // other configs
  },
);
```

It's recommended to keep the db connection options in a separate config that you can reuse in both `orchidORM` and the `rake-db` migrator.

## orchid-orm 1.63

`db.$adapter` on ORM instance and `db.adapter` on the query builder instance were confusing because you might expect it
to work with the current transaction, but they did not.

- renaming `db.$adapter` to `db.$adapterNotInTransaction`
- adding `db.$getAdapter()` to get an adapter instance that's related to the current transaction if it is present.

---

`db.internal.transactionStorage` has `internal` to indicate that it's an internal functionality,
but nevertheless, `transactionStorage` was renamed to `asyncStorage`.

## orchid-orm 1.62

Changed migrations interface to simplify programmatic use.

See the new [Programmatic use](https://orchid-orm.netlify.app/guide/migration-programmatic-use.html) documentation.

When using `rakeDb` for migrations simply as a CLI program, add `.run`:

- before:
  ```ts
  export const change = rakeDb(config.database, config);
  ```
- after:
  ```ts
  export const change = rakeDb.run(config.database, config);
  ```

When using `rakeDb.lazy`, change it as follows:

- before:

  ```ts
  export const { change, run } = rakeDb.lazy(config.database, config);

  await run(['migrate']);
  ```

- after:

  ```ts
  const migrator = rakeDb(config);

  export const { change } = migrator;

  await migrator.run(config.database, ['migrate']);
  ```

Removed `migrateFiles`, use `runMigration` instead:

- before:

  ```ts
  await migrateFiles(db, [
    () => import('./0001_user_org_member'),
    () => import('./0002_account_operator'),
  ]);
  ```

- after:

  ```ts
  await runMigration(db, async () => {
    await import('./0001_user_org_member');
    await import('./0002_account_operator');
  });
  ```

Removed `makeConnectAndMigrate`, use `migrate` instead:

- before:

  ```ts
  const connectAndMigrate = makeConnectAndMigrate(config);

  await connectAndMigrate({ databaseURL: givenURL });
  ```

- after:

  ```ts
  await migrate(db, config);
  ```

## orchid-orm 1.61

Added much better support for database schemas!

See [docs](https://orchid-orm.netlify.app/guide/orm-and-query-builder.html) - look for `schema` keyword.

Had to undo certain functionality:
previously, `node-postgres` and `postgres-js` adapters accepted `schema` config to set a `search_path`,
it was conflicting with `schema` in OrchidORM config, so the `schema` parameter for the postgres drivers was renamed to `searchPath`.

You can pass `searchPath: string` via `orchidORM` constructor - it will be set to the db drivers to configure the initial `search_path` when connecting.
Alternatively, the `searchPath` parameter can be passed via database URL string as a URI parameter.

`rake-db` was relying on the `schema` property of the mentioned db drivers, now this is removed.

If you're using other schema than the default `public`:

- change `migrationsTable` rake-db option to include the schema, e.g. `migrationsTable: 'my_schema.migrations'`
- alternatively, set `schema: string` config of rake-db, it will be used for the migrations table,
  and also to omit the default schema name when generating migrations with the `pull` command.

## orchid-orm 1.60

Since orchid-orm 1.55 all queries inside a transaction were issues with a `SAVEPOINT`,
a query would rollback to its savepoint if it fails, allowing for smooth error handling inside transactions.

```ts
// transaction is going to fail since 1.60
db.$transaction(async () => {
  try {
    await db.table.insert(data);
  } catch {
    // handle error, potentially perform new queries
  }
});
```

The same still applies when using `.catch((err) => ...)` method on a given query,
but by default the transaction in the example above would fail and won't accept new queries after the given query fails.

Without `.catch((err) => ...)`, you need to append `.recoverable()` to the query you want to handle errors for:

```ts
// transaction does not fail
db.$transaction(async () => {
  try {
    await db.table.insert(data).recoverable();
  } catch {
    // handle error, potentially perform new queries
  }
});
```

## orchid-orm 1.59

`belongsTo` relation's nested `create`, `connect`, `connectOrCreate` were drastically optimized.

Previously, such nested inserts were done by executing multiple queries, and now they're combined into a single CTE-based query.

Connecting to a record that was created in the same `createMany` array no longer works:

```ts
// no longer works:
await db.book.createMany([
  {
    title: 'book 1',
    author: {
      // creating an author
      create: {
        name: 'Petro',
      },
    },
  },
  {
    title: 'book 2',
    author: {
      // connecting to the author that was created above:
      connect: {
        name: 'Petro',
      },
    },
  },
]);
```

## orchid-orm 1.58

Rename `modify` that takes a helper made with `makeHelper` to `useHelper`.

Add a new `modify` instead that takes a simple function parameter.

---

For `index`, `unique`, other kinds of indexes, and `exclude`s:

The index name now should be passed via options, not as an argument.

```ts
// changing FROM:
t.index(['column'], 'indexName');
// TO:
t.index(['column'], { name: 'indexName' });
```

Passing name as an argument is still supported at runtime level (to make transition smoother),
but it is unavailable on type level.

---

Deprecating `asType`, use `narrowType` or `narrowAllTypes` instead.

## orchid-orm 1.57

Renamed:

- `createFrom` -> `createOneFrom`
- `createFromMany` -> `createForEachFrom`

It is needed to introduce additional `createManyFrom` to create multiple records from a query that returns a single record, planning to add it soon.

And to have `createManyForEachFrom` to create multiple records per every record returned from a query that returns multiple, not planning to add it for now.

## orchid-orm 1.56

Adding support for [postgres](https://github.com/porsager/postgres) db adapter!

Previously, OrchidORM was directly using [node-postgres](https://node-postgres.com/) under the hood.

To continue using `node-postgres`, update imports:

```ts
// no longer valid:
import { orchidORM } from 'orchid-orm';
import { rakeDb } from 'orchid-orm/migrations';
import { createDb } from 'pqb';

// change it to:
import { orchidORM } from 'orchid-orm/node-postgres';
import { rakeDb } from 'orchid-orm/migrations/node-postgres';
import { createDb } from 'pqb/node-postgres';
```

You can switch to `postgres` by installing `pnpm i postgres` and updating the imports:

```ts
import { orchidORM } from 'orchid-orm/postgres-js';
import { rakeDb } from 'orchid-orm/migrations/postgres-js';
import { createDb } from 'pqb/postgres-js';
```

With `node-postgres` you can close db connection and query again, the connection will be opened automatically.
But with `postgres-js` you can't no longer query the database after closing the connection.

`postgres-js` has noticeable performance benefits when executing multiple queries in the same transaction simultaneously.

Such as when performing a transaction with a single query, `node-postgres` does 3 round-trips: `BEGIN` + `SELECT 'some-sql'` + `COMMIT`,
but `postgres-js` is able to utilize special postgres protocol called [pipeline mode](https://www.postgresql.org/docs/current/libpq-pipeline-mode.html)
to send all 3 SQLs at the same time.

## orchid-orm 1.54

If you previously were passing `generated` or `computed` column values into `update` or `create`,
such columns were silently ignored, omitted from the query.

Not this will throw an explicit error `Trying to update/insert a readonly column`.

## orchid-orm 1.53

`beforeCreate`, `beforeUpdate`, `beforeSave` now can override record values!

Instead of a query object, they now receive an object with the `set` function (see docs for details).

## orchid-orm 1.52

Dropped `updateSql`, `createRaw`, `insertRaw`, `createManyRaw`, `insertManyRaw`.

Soon after, it will be possible to control and override values when creating or updating records.

In SQL methods such as:

```ts
// no longer works
db.table.find(id).updateSql`foo = 'bar'`;
```

it is hard to determine what columns are being updated, that's why this functionality was changed.

```ts
// instead of:
db.table.find(id).updateSql`foo = 'bar'`;
// explicitly define columns:
db.table.find(id).update({ foo: () => sql`'bar'` });

// instead of:
db.table.createRaw(['column'], sql`value`);
// do:
db.table.create({ column: () => sql`value` });

// instead of:
db.table.createManyRaw(['column'], [sql`value1`, sql`value2`]);
// do:
db.table.createMany([
  { column: () => sql`value1` },
  { column: () => sql`value2` },
]);

// instead of:
db.table
  .create(data)
  .onConflict()
  .set(sql`foo = 'bar'`);
// do:
db.table
  .create(data)
  .onConflict()
  .set({ foo: () => sql`'bar'` });
```

---

You can have a json column with type `unknown`,
but then it compromises a type safety when inserting a record raw values or sub-queries directly:

```ts
db.table.insert({
  a: { unknown: { json: 'example' } },
  b: sql`'bar'`,
  c: db.otherTable.find(id).get('bar'),
});
```

From ORM perspective, all three of these conform to the `unknown` type for JSON, so it cannot distinguish between them.

That's why now you need to return sql or sub-queries from a callback instead:

```ts
db.table.insert({
  // ORM can see it's a sub-query returning a number column
  // and it would prevent from saving it to a string column
  stringColumn: () => db.otherTable.find(id).get('numberColumn'),
});
```

It is no longer supported to submit sql or sub-queries into `create` methods without `() =>` functions.

## orchid-orm 1.51

Rename `db.$queryBuilder` to `db.$qb` for conciseness.

## orchid-orm 1.50

`afterCommit` hooks used to be awaited when awaiting a transaction or a query,
now they become detached, won't be awaited by the main flow.
Make sure to handle their errors inside the hooks or by using `catchAfterCommitError`,
without error handling the hooks will cause unhandled exception errors.

## orchid-orm-schema-to-zod 1.0.0

Upgrade to use zod v4 from v3.25.42 zod package.

`string().ip()` was changed to `string().ipv4()` and `string().ipv6()`.

Other than that, no visible changes in the integration with OrchidORM.

Error messages thrown by Zod were changed.

I can confirm types became more lightweight after this upgrade.

## orchid-orm 1.48

`chain` is re-implemented, see the documentation.

Previously it was relying on `WHERE EXISTS` statement,
did not support selecting columns of the table prior to the `chain`,
did not support filtering by that table, ordering by its columns.

Now it is implemented with `JOIN`, sub-queries, and a hacky `row_number` for de-duplication.
Supports selecting and filtering by columns of the table prior to the `chain`.
Unlike a simple `join` method, it guarantees de-duplication: only unique records are returned,
even when chaining over many-to-many relations.

## orchid-orm 1.47

In sub queries, a single not found record was returned as `null` despite having a type `X | undefined`,
now it is returned as `undefined`.

```ts
const obj = db.table.select({
  thing: (q) => q.relatedThing,
});

obj.thing; // is undefined in both TS and runtime
```

## orchid-orm 1.46

`belongsTo` and `hasOne` relations in a sub-query when chained were incorrectly returning an array of records.
This will return a single record from now.

```ts
// comment belongs to post, post belongs to author.
const result = await db.comment
  .select({
    postAuthor: (q) => q.post.chain('author'),
  })
  .take();

// it was an array, becomes a single record
result.postAuthor;
```

## orchid-orm 1.44

Change `Selectable` type utility to include hidden columns (`select(false)`) and computed columns.

Use `DefaultSelect` instead to have only columns selected by default.

## orchid-orm 1.43

Column's `encode` previously did handle `null` values, this wasn't intentional.
You can use `default(() => value)` to impose a runtime default value instead.

## orchid-orm 1.42

`take`, `find`, `findBySql`, `findBy`: previously, these always changed return type to return a single record and throw if not found.

Now, these methods won't have an effect on `get`, `pluck`, `exec` results.
`getOptional().take()` becomes an equivalent to `get()`.

```ts
// equivalent:
db.table.getOptional('id').take();
db.table.get('id');

// no effect:
db.table.get('id').take();
db.table.pluck('id').take();
db.table.exec().take();
// same as:
db.table.get('id');
db.table.pluck('id');
db.table.exec();
```

`takeOptional`, `findOptional`, `findBySqlOptional`, `findByOptional`: previously, these always changed return type to return a single record or undefined if not found.

Now, `getOptional`, `pluck`, `exec` results are preserved.
`get().takeOptional()` becomes an equivalent to `getOptional()`.

```ts
// equivalent:
db.table.get('id').takeOptional();
db.table.getOptional('id');

// no effect:
db.table.getOptional('id').takeOptional();
db.table.pluck('id').takeOptional();
db.table.exec().takeOptional();
// same as:
db.table.getOptional('id');
db.table.pluck('id');
db.table.exec();
```

## orchid-orm 1.40

Previously, `modify` could accept an arbitrary function.

Now, it only accepts functions created with `db.table.makeHelper`.

And now it can accept arguments.

## orchid-orm 1.39

Due to type collisions with `unknown` typed json columns, it's no longer supported to use sub-queries in `update` in this way:

```ts
await db.table.find(1).update({
  // No longer supported:
  column: db.someTable.get('value'),
});
```

Instead, return the sub-query from a function:

```ts
await db.table.find(1).update({
  // This way is supported:
  column: () => db.someTable.get('value'),
});
```

## orchid-orm 1.38

`group` was giving precedence to the table columns over selected values.

Now selected values will take precedence over table columns in `group`.

So if the table has `id` column, and there is a custom select aliased as `id`, the `group` will reference the selected value.

## orchid-orm-test-factory 1.0

Now test factories work disregarding if and which one validation library you're using with OrchidORM.
It no longer depends on `zod`.

Added a peer dependency on `faker`, so need to install this library together with `faker`:

```shell
npm i -D orchid-orm-test-factory @faker-js/faker
```

Usability is almost unchanged, except that now JSON data won't be generated automatically,
and you need to additionally configure how to generate it.
See details in [these docs](https://orchid-orm.netlify.app/guide/test-factories.html#json).

## orchid-orm 1.37

Previously, you could chain relations in a such way:

```ts
// load books of an author
const books = await db.author.take().books;
```

But if the relation is named `order`, it was causing a naming conflict:

```ts
// load an order of an order item
const order = await db.orderItem.take().order; // order here refers to SQL `ORDER BY`
```

To resolve the naming conflict, such a chaining as shown above is no longer available.

Use `queryRelated` to load related data for a previously loaded record:

```ts
const author = await db.author.find(1);
const books = await db.author.queryRelated('books', author);
```

Use `chain` to load related data based on a query:

```ts
const books = await db.author.find(1).chain('books');
```

In `select` and other query callbacks, you can still refer to relations as before:

```ts
await db.author.select({
  // load all author books
  books: (q) => q.books,
});
```

In the case you need to load a two or more levels deep relation, use `chain`:

```ts
await db.author.select({
  // load all reviews for all author books
  booksReviews: (q) => q.books.chain('reviews'),
});
```

## orchid-orm 1.36

Stop handling null in column `parse`, add `parseNull` for this instead.

Update your column `parse` to not handle null where it is just returning nulls as they come in,
and add separate `parseNull` ([docs](https://orchid-orm.netlify.app/guide/common-column-methods.html#parsenull)) to return a default value.

## orchid-orm 1.35

Empty select `select()` was selecting a full record, and from now will select an empty record.

## orchid-orm 1.34

Previously, input for `startWith`, `contains`, `endsWith`, and case-sensitive versions was not escaped.

It becomes escaped now.

`db.table.where({ title: { contains: '100%' } })` - 100% will be searched literally, the `%` sign won't be treated as a wildcard.

## orchid-orm 1.33

Previously when joining with columns, you could omit table names of both tables:

```ts
db.user.join(db.message, 'userId', 'id'); // id -> user.id
```

Now, columns without a table will be addressed to the joining table:

```ts
// wrong: message.userId = message.id
db.user.join(db.message, 'userId', 'id' ❌);

// correct: message.userId = user.id
db.user.join(db.message, 'userId', 'user.id' ✅);
```

## orchid-orm 1.32.13

Validation schema `Table.querySchema()` becomes partial by default.

## orchid-orm 1.32.0

Improved casting to snake_case, so the columns are translated to snake_case in primary key, indexes, foreign key options.

This may break existing migrations if you had `snakeCase: true` and for some reason have some of the columns in `camelCase` in the db.

## orchid-orm 1.31.2

Removing `primaryKey`, `foreignKey`, `associationForeignKey`, and such, as options for `belongsTo`, `hasMany`, etc.

## orchid-orm 1.31.0

Computed columns change, see the [docs](https://orchid-orm.netlify.app/guide/computed-columns.html).

For SQL computed columns:

```ts
// before
computed = this.setComputed({
  fullName: (q) => q.sql`...`.type((t) => t.string()),
});

// after
computed = this.setComputed((q) => ({
  fullName: q.sql`...`.type((t) => t.string()),
}));
```

## orchid-orm 1.30.0

The `text` column type no longer accepts `min` and `max` params.

If you have overridden it in the `BaseTable` config like the following, simply remove it:

```ts
text: (min = 0, max = Infinity) => t.text(min, max),
```

Replace all occurrences of `text(min, max)` in your code with `text().min(min).max(max)`.

`varchar`'s limit parameter becomes required (it becomes optional again later in orchid-orm@1.32.19), replace unlimited varchars with `text`.

The `char` type is removed because it's [discouraged](https://wiki.postgresql.org/wiki/Don't_Do_This#Don.27t_use_char.28n.29) by Postgres.

## orchid-orm 1.29.0

`json*` methods rework: now all json methods such as `jsonSet` can be used in all contexts on a single JSON value,
and they can be chained one after another:

```ts
db.table.update({
  data: (q) =>
    q.get('data').jsonSet('foo', 1).jsonSet('bar', 2).jsonRemove('baz'),
});
```

`jsonPathQuery` -> `jsonPathQueryFirst`:

```ts
// before
db.table.jsonPathQuery(columnTypes.text(), 'data', '$.name', 'name', {
  vars: 'vars',
  silent: true,
});

// after
db.table.get('data').jsonPathQueryFirst('$.name', {
  type: (t) => t.text(),
  vars: 'vars',
  silent: true,
});
```

`jsonSet`:

```ts
// before
db.table.jsonSet('data', ['name'], 'new value');

// after
db.table.get('data').jsonSet('name', 'new value');
```

`jsonSet` with `createIfMissing: false` becomes `jsonReplace`:

```ts
// before
db.table.jsonSet('data', ['name'], 'new value', { createIfMissing: false });

// after
db.table.get('data').jsonReplace('name', 'new value');
```

`jsonInsert`:

```ts
// before
db.table.jsonInsert('data', ['tags', 0], 'tag', { insertAfter: true });

// after
db.table.get('data').jsonInsert(['tags', 0], 'tag', { after: true });
```

`jsonRemove`:

```ts
// before
db.table.jsonRemove('data', ['tags', 0]);

// after
db.table.get('data').jsonRemove(['tags', 0]);
```

## orchid-orm 1.28.14

`null` values for JSON columns are saved as is. Prior to now, nulls for JSON columns were stringified.

## orchid-orm 1.28.0

#### with

See the updated [with](https://orchid-orm.netlify.app/guide/advanced-queries.html#with) docs.

Previously, the same `with` method could accept `recursive` parameter, and it could accept custom SQL expressions.

Now the `with` is focused on queries, added new `withRecursive` method for recursive `WITH`, and `withSql` for SQL expressions.

#### union and similar methods

(similar methods are `unionAll`, `intersect`, `intersectAll`, `except`, `exceptAll`)

- previously they accepted optional boolean argument two wrap queries wrap parens, now they are always wrapped;
- they accepted array, now accepting variadic `...args` (one or more arguments);
- `order`, `limit`, `offset` now are gracefully handled for such queries, see [docs](https://orchid-orm.netlify.app/guide/advanced-queries#union-unionall-intersect-intersectall-except-exceptall).

## orchid-orm 1.27.10

`updateRaw` renamed to `updateSql` (for consistency)

## orchid-orm 1.27.2

`fn` query builder used to accept a column type as a parameter, now the column type is set by using the `type` method instead:

```ts
db.table.select({
  // BEFORE
  value: (q) => (q) =>
    q.fn<number>('sqrt', ['numericColumn'], {}, (t) => t.integer()),
  // AFTER
  value: (q) => (q) =>
    q.fn<number>('sqrt', ['numericColumn']).type((t) => t.integer()),
});
```

## orchid-orm 1.27.0

In snake case mode, `timestamps()`'s helper columns had hardcoded names `updated_at` and `created_at`.
Now, if you apply timestamp columns separately as shown below, they will use and snakerize a column name from the key:

```ts
class Table extends BaseTable {
  snakeCase = true;
  columns = this.setColumns((t) => ({
    // will be `custom_created` in db
    customCreated: t.timestamps().createdAt,
    // will be `custom_updated` in db
    customUpdated: t.timestamps().updatedAt,
  }));
}
```

`timestampsSnakeCase` and `timestampsNoTzSnakeCase` helpers were removed in favor of manually naming timestamps as shown above.

## orchid-orm 1.26.3, rake-db 2.20.0

The `import` config was optional, because on some setups it can work without it.
Now it's required, because it is confusing when it does not work for your setup, so it is better to require it for all.

```ts
rakeDb(dbOptions, {
  import: (path) => import(path),
});
```

## orchid-orm 1.26.1

`onConflict` changes:

- `onConflictIgnore` is renamed to `onConflictDoNothing` (was closer to Knex, becomes closer to SQL).
- `onConflict(...).merge` no longer accepts a set for update, only columns for merging.
- New `onConflict(...).set`: use `set` for setting specific values instead of `merge` as it was previously.
- `onConflict(...).merge` now can also accept `{ except: string | string[] }` to merge all values except for specified.

## orchid-orm 1.26.0

Rework of table primary keys, indexes, foreign keys, and checks.

### Query builder

- [findBy](https://orchid-orm.netlify.app/guide/query-methods.html#findby) now will only accept unique sets of columns.
  It accepts columns of simple and composite primary key and columns of unique indexes.
  `findBy` was a shortcut for `where(...).take()`, so it was grabbing the first record for matching conditions.
  It was easy to miss out the fact that there are multiple matching records in the database, and you're receiving a randomly picked one.
  It accepted a partial set of columns, and TS couldn't catch the case if a key is missing (undefined), it was possible to pass empty object: `findBy({})`
  without realizing it.
- [onConflict](https://orchid-orm.netlify.app/guide/create-update-delete.html#onconflict):
  - `onConflict().ignore()` is changed to `onConflictIgnore()`, passing columns to it is optional as it was.
  - `onConflict().merge()` now requires columns of primary key or one of unique indexes.
  - `onConflict()` now can also accept a name of primary key or unique index, if it was defined in the table's code.

### `setColumns` in table definitions

```ts
export class Table extends BaseTable {
  readonly table = 'table';

  // BEFORE
  columns = this.setColumns((t) => ({
    a: t.integer().primaryKey({ name: 'pkey' }),
    b: t.integer().index({ name: 'index' })
    c: t.integer().foreignKey(() => OtherTable, 'id', { name: 'fkey' }),
    d: t.integer().index({ unique: true }),
    ...t.timestamps(),
    ...t.primaryKey(['a', 'b'], { name: 'compositePkey' }),
    ...t.index(['a', 'b'], { name: 'compositeIndex', ...otherOptions }),
    ...t.foreignKey(['a', 'b'], () => OtherTable, ['id', 'type'], { name: 'fkey2' }),
    ...t.check(t.sql`a != b`),
  }));

  // AFTER
  columns = this.setColumns(
    (t) => ({
      a: t.integer().primaryKey('pkey'),
      b: t.integer().index('index')
      c: t.integer().foreignKey(() => OtherTable, 'id', { name: 'fkey' }),
      d: t.integer().unique(),
      ...t.timestamps(),
    }),
    (t) => [
      t.primaryKey(['a', 'b'], 'compositePkey'),
      t.index(['a', 'b'], 'compositeIndex', { ...otherOptions }),
      t.foreignKey(['a', 'b'], () => OtherTable, ['id', 'type'], { name: 'fkey2' }),
      t.check(t.sql`a != b`),
    ],
  );
```

- Composite primary keys, indexes, foreign keys are moving to a separate function.
  Now their column arguments are type-checked.
- To define a database-level name of the primary key or index, previously it was passed in an object,
  now it's passed separately after a column list.
  This way the name can be inferred for later use in `onConflict`.
- Previously, `t.unique()` was a shortcut for `t.index({ unique: true })`.
  Now it's mandatory to use `t.unique()` for unique indexes because in this way ORM can infer what indexes are unique,
  for later use in `findBy` and `onConflict`.
- Foreign key's name still can be passed via object because there is no need for inferring it.
- `...t.timestamps()` are unchanged, goes into the first function.
- If there is only a single composite primary key or index, it can be returned without wrapping into an array:
  ```ts
  (t) => t.primaryKey(['a', 'b'], 'compositePkey'),
  ```

### Migrations

The same changes to primary keys, indexes, foreign keys also applies for migrations.
`createTable` now will accept a second function for these things.
As well as in the table's code, `name` of primary key and index becomes a standalone argument, `{ unique: true }` index option was removed in favor of `t.unique()`.

`changeTable` still accepts a single function for changes, as it can't type-check columns that aren't in this migration anyway.

## orchid-orm 1.25.0

The new and shiny migration from code generator is arrived ([docs](https://orchid-orm.netlify.app/guide/orm-and-query-builder.html#generate-migrations)),
and the previous generator of code from migrations was dropped (`appCodeUpdater` config in `rake-db`).

Generating code from migrations was an experiment, and it was quicker to implement, but that approach wasn't viable enough and had limitations.
