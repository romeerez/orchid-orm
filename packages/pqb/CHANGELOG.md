# pqb

## 0.73.63

### Patch Changes

- 10d1a12d: Don't add a schema to the names of CTEs in `from([...])` (#1194) and when `$withOptions` sets the default schema
- 10d1a12d: Fix joins by the name of a CTE that read another CTE joined earlier (#1237)
- 1310fd07: Fix using the default schema of another query: after `before` hooks, in the first call of a `$prepare` query, in sub-queries inside raw `$query`, and in `toSQL` of `truncate` and `copyTableData` (#923)
- 62488ea6: Fix selecting the full record (`table.*`) of a query joined with `joinLateral`: include the record of another table that the callback selects, and don't throw when the callback selects a runtime computed column of another table together with its dependencies (#1212)
- 10d1a12d: Fix `with` in nested queries: keep it in deeply nested queries (#1211), and declare a CTE before the CTE that reads it (#1240). Writes and queries that must find a record, such as `find`, are not supported in a deeply nested query's `with` clause
- 8a5d970d: Fix selecting a relation back to the table of the main query, in nested selects and after `chain`, when the table has a `decimal` or `selectSql` column (#1119)

  Fix applying `selectSql` twice to columns of a selected `hasOne` or `belongsTo` relation, and to columns selected by `joinLateral` (#1131)

- 3c038bd7: Omit columns selected only to compute a value at runtime from the full record of a joined query (`table.*`) (#1213)
- 10d1a12d: Use the current default schema in each call of a `$prepare` query (#1234)
- 0ac4cd5f: Fix missing relations in the result of `create`, `update`, and the update branch of `upsert` when the record doesn't match the conditions of the query after the change. Prevent writes in these conditions from running twice (#1088)
- a9fe0af1: Prevent a CTE of a sub-query from hiding a table with the same name in other sub-queries (#1242)
- 23f380a4: Don't save a write when a CTE of its sub-query must find a record and doesn't find it (#1198)
- 23f380a4: Preserve `with` clauses in queries passed to `whereExists` and `whereNotExists` (#1241)

## 0.73.62

### Patch Changes

- 091b90b2: Security: treat plain objects passed as column values to `create`, `insert`, and `update` as data, even when they resemble internal SQL expressions
- 9f541e60: Fix after-commit hooks: don't run those of a nested `$transaction` that was rolled back, and don't lose those added inside `$withOptions` (#1208, #1204, #1006)
- 2174ceee: Security: don't treat undocumented `ON`, `EXISTS`, and `SEARCH` keys of a plain object as internal conditions in `where`
- 94cc35fc: Security: don't treat plain objects, such as parsed JSON, as sub-queries in `where` conditions and operators
- 8b2c7512: Security: throw on a non-empty invalid sort direction in `order`, `search`, window functions, and aggregates

## 0.73.61

### Patch Changes

- d112a43f: Preserve the original query error when `$transaction` with `role` fails inside a test transaction, instead of reporting `current transaction is aborted` (#1037)
- 7818b3e0: Export `OrchidOrmError`, `AfterCommitError`, `AfterCommitErrorResult`, `TransactionEndedError`, `MoreThanOneRowError`, and `UnhandledTypeError` (#935)
- 04c282d3: Reject `$transaction` and don't run its after-commit hooks when PostgreSQL did not commit it: when `COMMIT` fails with `postgres-js`, for example, because of a deferred constraint, and with any driver when the callback catches the error of a failed query using `try/catch`. Code that silently lost data this way now receives an error, which can be the new `TransactionRolledBackError` (#931)

## 0.73.60

### Patch Changes

- f167fb5d: Fix `delete` ignoring `find` and other conditions when a `join` has raw SQL with `OR` (#1176)
- f8b59663: Fix `delete` removing all records when it selects a relation and conditions are empty (#1162)
- cb026d0f: Fix `delete` that selects a relation: it could delete the wrong record after a similar query selected the primary key under another name (#1163), or when it selected a runtime computed column of a joined table (#1168). It also returned extra columns, and passed wrong values to `afterDelete` hooks (#1120)

  Fix missing values of runtime computed columns that the main query selects under the name of another column (#1120)

- c0c41030: Fix `delete` removing extra records when it selects a relation and the primary key has `selectSql` (#1170)
- b2a9954b: Fix `after` hooks of sub-queries: call a function shared by several tables or operations for each of them, and pass only the records of the sub-queries that have the hook (#988, #1187)
- b7bb656e: Run hooks registered in `init` for writes through relations: nested `create`, `update`, and `delete`, `queryRelated`, and `chain`. Reads with `queryRelated` and `chain` run `beforeQuery` and `afterQuery` (#952)

  Fix `union`, `intersect`, and `except` in a query that runs `after` hooks of a write: they failed, or saved the record but returned wrong data (#1127)

  Fix `get` and `pluck` of an unnamed SQL expression in a query that runs `after` hooks of a sub-query: the value was lost, and `undefined` was returned instead (#1134)

  Fix `json()` of a query that returns several columns and has a sub-query with `after` hooks in `where` or `select`: it failed with `each UNION query must have the same number of columns` (#952)

  Fix `each UNION query must have the same number of columns` when a query selects `'*'` together with a value under a new name, and it deletes a record or has a sub-query with `after` hooks in `where` or in its data (#1160)

  Fix `create` and `update` that return all columns and have nested writes: they could fail with `each UNION query must have the same number of columns` when the main table has columns in the database that are not defined in the code (#952)

- a66f7508: Fix wrong values when names in `select` overlap with columns that `after` hooks or runtime computed columns require (#1121, #1151)
- 8e3d0bf2: Fix extra and missing columns in the result of a query that has a sub-query (#1109)
- d23a21d1: Fix skipped `parse` of a column selected with `get` or `pluck` when an `after` hook requires columns, and of `pluck` with the Bun adapter (#1104)
- 2480f9f1: Fix `setOnUpdate`, `setOnCreate`, and `before` hooks with `set` applying values only to the first of several nested writes to the same table (#1113)

## 0.73.59

### Patch Changes

- ad51bb94: Fix `date` columns returned with a time, and errors when reading `null` or nested dates and timestamps, with the Bun adapter (#953)
- 98505c21: Call `before` hooks of deeply nested sub-queries with the query of their own table, so `set` no longer sets values in the wrong table (#996)
- 334bf00f: Fix `updateMany`, `updateManyOptional`, and `joinData` failing for enum and array columns (#950)
- 12dad519: Fix `updateMany` saving values to the wrong columns when records have a different order of keys (#1098)
- d7c46bc7: Fix when hooks of sub-queries run and which values they get in `upsert`, `orCreate`, `queryRelated`, and queries that select a relation (#997, #998, #1013, #1014, #1086), and fix invalid SQL of hooks with `createOneFrom`, `createManyFrom`, `selectSql`, and more than 50 sub-queries or columns (#999, #1000, #1061, #1062, #1080, #1081). Fix repeated runs of `create` and `update` queries that select a relation (#1095), and of prepared `orCreate` and `upsert` (#1027)
- b3113682: Fix `create` swapping values of columns with a runtime `default` and columns set by `setOnCreate` or a `before` hook (#964)
- 725304ad: Fix `$transaction` inside `$withOptions` running its queries outside of the transaction (#803)

## 0.73.58

### Patch Changes

- fa0dbe90: Fix `OR` conditions bypassing other conditions in `join`, `whereExists`, `delete` with `join`, and `updateFrom` (#956)
- d2746e6c: Fix migration generation for column type changes such as `integer` to `boolean` and `uuid` to `text` (#962)
- 77329b0a: Fix values from `before` hooks leaking between runs of the same query (#1008)
- ccb1bd80: Fix running the same `update` query again after a run with nothing to set (#1025)
- 4d82c659: Reject queries that start after their transaction has ended, for example because of a missing `await`, instead of running them outside of it (#1009)
- d46ada40: Fix invalid SQL of `join`, `whereExists`, and `updateFrom` with an object of several columns (#1038)
- eeae885b: Fix nested `$transaction` ignoring its `role` and `setConfig` outside of test transactions (#808)
- e240d142: Fix `join` and `whereExists` comparing arrays instead of columns in a sub-query selected with `get` or `getOptional` (#948)
- 77cd4a7b: Fix running the same `insert` or `create` query more than once when a column has a runtime `default` (#1024)
- 2e88bf7c: Fix `role` and `setConfig` of `$withOptions` inside a transaction affecting other queries, and not applying to some caught mutations (#1034)

## 0.73.57

### Patch Changes

- efd66488: Fix nested `get`, `getOptional`, and `pluck` returning `'{'` for enums and other types whose arrays the driver returns as text (#949)

## 0.73.56

### Patch Changes

- 153e011a: Fix escaping of SQL in generated migrations and `db pull` (#966)

## 0.73.55

### Patch Changes

- ad0a054b: Fix updates that only change related records (#947)

## 0.73.54

### Patch Changes

- dc069e4f: Fix after-update and after-save hooks on empty updates (#944)

## 0.73.53

### Patch Changes

- e8aad9b6: Fix selecting from a CTE built on a table with after hooks (#943)

## 0.73.52

### Patch Changes

- 959a6e31: Fix reading SQL computed columns from CTEs, unions, and sub-queries in FROM (#925)

## 0.73.51

### Patch Changes

- 0c5f08f4: Fix `from` and `join` of a CTE that reads a union CTE, and parse aliased columns when reading a union CTE with `from` (#924)

## 0.73.50

### Patch Changes

- c02fcf62: Export `AdapterClass` and the `Adapter` type from `pqb` and `orchid-orm`, and the driver adapter option types `PostgresJsAdapterOptions`, `NodePostgresAdapterOptions`, `BunAdapterOptions` from the driver-specific `orchid-orm` paths

## 0.73.49

### Patch Changes

- 1e5494b1: Support declaring columns in `fromSql` to get a typed query usable as a table in `join`, `whereExists`, `whereIn`, and sub-queries. Fix `whereExists` resolving a column selected under an alias as a table column (#902)

## 0.73.48

### Patch Changes

- 3dc66156: Fix `withSql` referencing a shape column with `name()` by its name instead of the key the CTE declares (#903)

## 0.73.47

### Patch Changes

- 027395f9: Fix `join` and `leftJoin` throwing for a query built with `fromSql` (#901)

## 0.73.46

### Patch Changes

- a8ce6e4c: Support a function returning a query as the first argument of `joinLateral` and `leftJoinLateral` (#900)

## 0.73.45

### Patch Changes

- 9256cbbb: Reduce parser-map copying when selecting multiple plain columns in one call.

## 0.73.44

### Patch Changes

- f12b4b21: Avoid unnecessary traversal of scalar `where` values when building queries

## 0.73.43

### Patch Changes

- cc3cc636: Make tables of an ORM bound to an existing `db` inherit its `log`, `logger`, and `autoPreparedStatements` options (#890)

## 0.73.42

### Patch Changes

- d2b8fff0: Fix repeated queries with CTE hooks under `autoPreparedStatements` with postgres.js (#889)

## 0.73.41

### Patch Changes

- 40bb77a1: Fix dynamic `schema` functions being called during ORM initialization instead of only when building queries (#762)

## 0.73.40

### Patch Changes

- 66b12d2f: Fix `jsonSet`, `jsonReplace`, `jsonInsert`, and `jsonRemove` for path keys containing special characters (#883)

## 0.73.39

### Patch Changes

- 00cb6a5e: Fix `limit(0)` to add `LIMIT 0` instead of returning all records (#883)

## 0.73.38

### Patch Changes

- 075b87a5: Fix SQL injection through column names containing double quotes, such as dynamic `order()` fields (#881).

## 0.73.37

### Patch Changes

- d69524f2: Fix merging relation value subqueries with different parameter values (#876)

## 0.73.36

### Patch Changes

- 01112c37: Fix `chain` queries over direct relations when using `as` or repeating a relation (#864)

## 0.73.35

### Patch Changes

- 37aadf61: Support postgres.js v4, and limit the `postgres` peer dependency to v3 and v4

## 0.73.34

### Patch Changes

- f8e0758d: Fill `column`, `dataType`, `internalPosition`, and `internalQuery` of query errors under postgres.js, as under node-postgres and Bun

## 0.73.33

### Patch Changes

- d704a9d6: Fix `delete` and `update` with an empty `notIn` list changing all records instead of throwing (#847)

## 0.73.32

### Patch Changes

- 378c6807: Fix an empty list in `whereNotIn`, `orWhereIn`, `orWhereNotIn`, or `whereIn` with `orWhere` matching no records, which made `orCreate` and `upsert` insert duplicates (#842). Fix `create` and other insert methods after an empty `whereIn` inserting nothing (#841)

## 0.73.31

### Patch Changes

- 5dba66b0: Fix `then` and `catch` of a `none` query losing the result or the error (#858)

## 0.73.30

### Patch Changes

- bf826cbe: Fix invalid SQL when a `where` or `orWhere` group has only `undefined` values (#850)
- bf826cbe: Fix `orWhere` bypassing relation conditions and `clear('where')` removing them (#845)

## 0.73.29

### Patch Changes

- 88adcf80: Fix `orCreate` and `upsert` of a `none` query: create the record instead of resolving without creating it (#839)

## 0.73.28

### Patch Changes

- a1e9c8c1: Fix aggregates of a `none` query: return `0` for `count` and `null` for other aggregates instead of throwing `NotFoundError` (#827)

## 0.73.27

### Patch Changes

- 3df6576c: Fix `get` and `getOptional` of an aggregate sub-query inside `select` when the record is not found (#832)

## 0.73.26

### Patch Changes

- 0a160f3c: Block the database adapter when a test transaction is rolled back while a transaction started inside it is still open (#798)

## 0.73.25

### Patch Changes

- ed3d58ad: Fix `get` and `getOptional` with a sub-query callback when selected inside `select` (#820), and when called on a relation (#821).

## 0.73.24

### Patch Changes

- 3c6f3286: Fix a test transaction rollback hanging after a caught create or update that selects a relation (#798)

## 0.73.23

### Patch Changes

- b3c1f3b3: Wait for after-commit hooks before rolling back a test transaction (#798)

## 0.73.22

### Patch Changes

- 615648f0: Add the `teardownTimeout` option to `testTransaction.hooks`: a rollback or a close that doesn't end in time rejects and blocks the database adapter, so that the test run fails instead of waiting behind a stuck teardown (#798).

## 0.73.21

### Patch Changes

- afdd377a: Block the database adapter after a test transaction is rolled back together with open inner ones, so that the following tests that use it fail instead of running without isolation (#798).

## 0.73.20

### Patch Changes

- 68230ddb: Fix test transactions failing when instances share an adapter and roll back their test transactions out of order (#798).

## 0.73.19

### Patch Changes

- 64a0ecef: Give savepoints unique names, so that a test transaction rolls back to its own savepoint when a transaction of another instance sharing the adapter is still open inside it (#798).

## 0.73.18

### Patch Changes

- 22406461: Wait for running queries before rolling back a test transaction, and reject queries of a `$withOptions` callback that outlived the outermost one (#798).

## 0.73.17

### Patch Changes

- 4971f33a: `testTransaction.start` cancelled by `rollback` or by its `signal` while waiting for the previous test transaction to roll back rejects at once (#798).

## 0.73.16

### Patch Changes

- 438b8044: Keep the transaction usable after catching an error of `insertMany` or `createMany` split into several queries.

## 0.73.15

### Patch Changes

- e2f935cc: Fixed `isInTransaction()` returning `true` after a test transaction was started while the previous one was still rolling back (#798)
- e2f935cc: Added `testTransaction.hooks` for test hooks that may time out: their `rollback` and `close` end the test transaction of their own `start`. `testTransaction.start` resolves with the started transaction, and accepts a `signal` to cancel the start (#798).

## 0.73.14

### Patch Changes

- 4ca0271e: Apply `withOptions` options, such as `setConfig`, inside a test transaction started on the same instance instead of ignoring them (#798)

## 0.73.13

### Patch Changes

- f660fb8e: Fix `isInTransaction` returning `true` and after-commit hooks never running after a transaction inside `withOptions` has finished
- f660fb8e: Fix an unhandled rejection, which crashes Node by default, when the callback of a `transaction` with `role` or `setConfig` throws before its first `await`
- f660fb8e: Fix `isInTransaction` returning `true` outside of a user transaction, and nested transactions skipping a repeated `role` or `setConfig`, after a transaction callback throws synchronously, which also happens when `testTransaction.rollback` cancels a starting `testTransaction.start` (#798)

## 0.73.12

### Patch Changes

- 5d6f778e: Reject `testTransaction.start` with the database error instead of hanging when its transaction cannot start, for example, when the outer transaction is aborted; `testTransaction.rollback` called while `start` is in progress rolls back that transaction instead of hanging; a failed `SAVEPOINT` rejects with its own error instead of a `ROLLBACK TO` error or hanging (#798)

## 0.73.11

### Patch Changes

- aac8573f: Preserve joins inside `whereExists` and `whereNotExists`, including joins added by query helpers in relation subqueries.

## 0.73.10

### Patch Changes

- 7ad9a5b1: Fix `where` conditions, `create`, `update`, and `delete` when a relation is selected under the key of a table column.

## 0.73.9

### Patch Changes

- 04f52ca2: Fix `where` conditions and relation selects when a value is selected under the key of a table column.
- 04f52ca2: Fix selecting relations after `create` and `update` when the primary key column has a parser.

## 0.73.8

### Patch Changes

- 4c2070a0: Fix selecting a joined table as JSON to exclude columns with `select(false)`.

## 0.73.7

### Patch Changes

- 27ea1e0a: Fix selecting `sql.val` expressions in nested relations and derived tables.

## 0.73.6

### Patch Changes

- 9dc6f7db: Fix scalar relation selections whose alias matches a foreign-key column (#751)

## 0.73.5

### Patch Changes

- 770ebf1a: Fix parameter encoding for JSON containment operators (#754).

## 0.73.4

### Patch Changes

- 81167bf4: Add reusable `db.$prepare` queries with adapter-level prepared statement support (#486)
- 8fa3cce6: Add `sql.val` support to `$select` (#745)
- 29d4b0ae: Fix scalar queries after selecting a taken relation or a deduplicated relation
  value (#747)
- 8feed8cf: Fix using `.chain()` in `db.$select` (#745)

## 0.73.3

### Patch Changes

- 2ae6d24d: Suppress log of Rollback error of a test transaction

## 0.73.2

### Patch Changes

- 6fb601f1: Log savepoint queries (#741)

## 0.73.1

### Patch Changes

- 12d38d16: Fix belongsTo nested create type guard

## 0.73.0

### Minor Changes

- 2c14e41e: Optimize and slightly change HABTM and hasMany operations in nested update/create (#87).

  Nested `hasMany` and `hasAndBelongsToMany` creates and updates can combine supported operations; updates accept multiple update groups and nested upserts.
  Parent upsert branches support the respective nested operations, and nested updates respect relation connections changed in the same payload.

## 0.72.3

### Patch Changes

- 39566098: Enable `none` method type in a `where` callback (#739)
- f4f4c32b: Fix `uuid().primaryKey()` to be marked as having a default on TS level (#740)

## 0.72.2

### Patch Changes

- ac3dfbdf: Add `brand` for branded types for columns (#734)

## 0.72.1

### Patch Changes

- 3fae4dba: Fix joinLateral nested select selection of the joined `table.*` (#738)

## 0.72.0

### Minor Changes

- 5fb41dcd: Introducing new function-style table design (#401)

## 0.71.4

### Patch Changes

- 76097ede: Fix ordering by a column of selected relation, when relation is selected under the same name as the main table (#737)

## 0.71.3

### Patch Changes

- 966848d5: Prevent ref expressions from applying result parsers and transforms inherited from their source query (#735)

## 0.71.2

### Patch Changes

- 4d9b9266: Fix a bug when selecting `select({ col: q => q.get('col') })` and using `where` for this column (#731)
- 8eac98fc: Support `transform` on expressions such as `sql`, `ref`, `column` - on all such things

## 0.71.1

### Patch Changes

- 2bac7b53: Fix a bug in nested selects for optional data (#730)
- fddef227: Add support for deferrable unique constraints across unique declaration APIs and migration generation (#729)

## 0.71.0

### Minor Changes

- 076fb491: Add `nameInDb` for table and view database relation names, and derive table names from `snakeCase` by default when it is enabled (#401)

## 0.70.0

### Minor Changes

- 95bd76be: Rename `join()` (the one without arguments) to `require()`: it serves a purpose to require related records to be present (#724)

### Patch Changes

- 3a8de4ee: Add `notExists()`: the opposite of `exists()` (#725)

## 0.69.0

### Minor Changes

- 52eb904e: Return null for nested-selected null values, undefined for not found (#722)

### Patch Changes

- 69fe4742: Fix filtering by JSON value (#720)

## 0.68.1

### Patch Changes

- 97716c73: Add null-safe `isDistinctFrom` and `isNotDistinctFrom` condition operators that compile to Postgres `IS DISTINCT FROM` and `IS NOT DISTINCT FROM` comparisons. These operators make nullable column filtering available without manual `OR NULL` workarounds. (#723)

## 0.68.0

### Minor Changes

- d5297f38: Infer `belongsTo` requiredness from local column nullability when `required` is omitted, so non-nullable foreign keys behave as required relations by default (#420)

### Patch Changes

- 87ab0e84: Add `sql.join` for composing safe SQL lists from values and expressions
- 8bf9c067: Fix `equals`, `not`, `in`, `notIn` for json array (#720)

## 0.67.7

### Patch Changes

- ccba1514: Fix regression: make `createDb` result assignable to `Db` type (#719)

## 0.67.6

### Patch Changes

- d052e1f1: Add `generatorIgnore = true` on table and view class definitions to keep them queryable while excluding their DDL from generated migrations (#716)
- 1dd28a33: Support ORM query builders as regular view definitions for generated migrations (#717)

## 0.67.5

### Patch Changes

- 54271234: Add first-class regular PostgreSQL view definitions to Orchid ORM with `$views`, relation support, and opt-in migration generation (#360)
- 54271234: Add first-class materialized view definitions, migration generation, and refresh helpers (#360)

## 0.67.4

### Patch Changes

- 4bc6e486: Add `selectSql` for column read projections without changing create and update behavior (#414)

## 0.67.3

### Patch Changes

- 2f2d4fb3: Support nested upsert in update of hasMany and hasAndBelongsToMany relations (#385)

## 0.67.2

### Patch Changes

- 3b63b4af: Add type-level read-only table support that keeps read queries available while gating mutation APIs and relation actions that would mutate read-only tables (#360)

## 0.67.1

### Patch Changes

- 69a881b3: Allow `get`, `getOptional`, and `pluck` to accept query-aware callbacks that return SQL expressions or single-value queries. This matches scalar selection behavior with existing `select` callback semantics, including relation scalar queries and expression helpers such as `q.ref` and `q.column` (#709)

## 0.67.0

### Minor Changes

- 8af75160: Bun SQL support (#601)

## 0.66.8

### Patch Changes

- c677743f: Fix build process to compile package dependencies first to properly resolve d.ts types (#711)

## 0.66.7

### Patch Changes

- 67530de1: Fix table `as` alias to be properly use in `where` callback (#710)
- a0be9a3c: Fix missing `constraint` field in a database error (#584)
- 0c7f752f: Require at least one permissive table RLS policy and default omitted `force` to `true` in Orchid (#611)
- 693c7c81: Add typed PostgreSQL grant and revoke support across ORM metadata, rake-db migrations, generated migration reconciliation, and table-local grant declarations (#611)
- 8d29f90f: Fix `queryHelper.table` to be present at runtime, rename queryHelper `args` and `result` to be prefixed with \_\_ as they are type-only (#712)
- 6b9ea510: Add row-level security policy support for migrations, introspection, and generated migration output (#611)

## 0.66.6

### Patch Changes

- dffaed9b: Fix selecting relation (had a bug for required belongsTo relation) when deleting a record (#708)

## 0.66.5

### Patch Changes

- 31a98562: Fix typing of QueryHelperResult to support unbound orm tables (#705)

## 0.66.4

### Patch Changes

- 8d98a8a0: Fix savepoint handling for postgres-js: rolled back savepoint used to rollback the transaction, now it won't (#702)

## 0.66.3

### Patch Changes

- face9a1f: Fix batch inserts max binding values handling to allow infinite batch inserts (#699)

## 0.66.2

### Patch Changes

- e1a8ac51: Make table classes immutable so you can initiate them twice with no side-effects (#695)

## 0.66.1

### Patch Changes

- b72b95a9: Export `Expression`, `isExpression` as public API
- 716af61c: Add bundleOrchidORMTables and makeOrchidOrmDb to initialize ORM in 2 phases - only bundling the tables first, and configuring database settings second (#691)

## 0.66.0

### Minor Changes

- 925d9000: Prohibit updating and deleting all records with empty `where` conditions, require `all()` for this (#690)

## 0.65.6

### Patch Changes

- 22f06cfd: Re-export `QuerySchema` type from `pqb` and `orchid-orm`

## 0.65.5

### Patch Changes

- aad1bd0e: Support `rls` setting in `orchidORM`, support `enable` and `force` of RLS (#611)

## 0.65.4

### Patch Changes

- 212a97c3: Fix wrong type error when creating a record with a missing field and belongsTo key (#687)

## 0.65.3

### Patch Changes

- 7e9b715f: Support setting role and session config in transactions (#611)

## 0.65.2

### Patch Changes

- cd4b919e: Fix required keys in create for belongsTo relation (#687)

## 0.65.1

### Patch Changes

- 2b4dc329: Fix `whereOneOf`: allow `update` and `delete` after `whereOneOf` (#689)

## 0.65.0

### Minor Changes

- 86f7468a: Refactor db adapters, the only public change is `reconfigure` -> `clone` (#601)

### Patch Changes

- fbded6a9: Update packages build artifacts generation

## 0.64.1

### Patch Changes

- 86c7521b: Fix Query.Order.Arg type

## 0.64.0

### Minor Changes

- 0ab38b0b: Fix type of `relId` returned from `create` for a belongsTo relation: it was wrongfully loosing `null` union, now it won't. Also, made `create` input type stricter: now it won't allow extra properties, they were allowed before. (#687)

## 0.63.0

### Minor Changes

- 92f420ff: Add explicit SQL session scope support via `$withOptions({ role, setConfig })` (#611).

  This adds a new RLS-friendly capability:

  - Set a Postgres role for a callback scope with `role`.
  - Set request-scoped Postgres settings (such as `app.tenant_id`) with `setConfig`.
  - Have those session values automatically applied to queries in that scope, including queries inside explicit transactions.
  - Get automatic restoration of previous session values after the callback completes.

  To keep behavior predictable, nested SQL session scopes are rejected: if an outer scope already defines `role` or `setConfig`, defining them again in an inner scope throws.

### Patch Changes

- c02e1e1f: Export Db, QueryHelperResult, QuerySchema from pqb and orchid-orm (#682)

## 0.62.1

### Patch Changes

- 554f232f: Update pqb exports

## 0.62.0

### Minor Changes

- 3f2a3f2: Support selecting relations in delete queries (#679)

  You can now load related data when deleting records:

  ```ts
  const deleted = await db.order
    .find(orderId)
    .delete()
    .select("*", {
      items: (q) => q.orderItems,
    });
  ```

  Unlike `create` and `update` which load relations in a follow-up query wrapped in a transaction, `delete` uses a CTE to capture relation data **before** the deletion, since the source rows will be gone afterward.

### Patch Changes

- 2bea15d: Remove internal exports from the main pqb entrypoint, move them to `pqb/internal`
- 4251a1d: Add log option to public migration function (#671)

## 0.61.13

### Patch Changes

- 8f8f192: Prevent scopes from being called on startup (#677)

## 0.61.12

### Patch Changes

- a3623ee: Add support for default privileges (#611)

## 0.61.11

### Patch Changes

- 6106f6f: Add `updateMany`, `updateManyOptional`, `updateManyBy`, `updateManyByOptional` (#668)

## 0.61.10

### Patch Changes

- cb09b51: Support managing db roles (#611)

## 0.61.9

### Patch Changes

- bb3a3e1: Support joining relation of a joined table; fix `chain` type to disallow selecting from a parent table (#665)

## 0.61.8

### Patch Changes

- 506bc7b: Updated npm secret in CI - republishing

## 0.61.7

### Patch Changes

- 3e2d5e7: Bump versions to republish

## 0.61.6

### Patch Changes

- 5a09abb: Fix orCreate/upsert calling a data function preemptively (#673)
- 6684e0d: Fix afterSave hook to handle data argument properly (#670)

## 0.61.5

### Patch Changes

- a00fc38: Update transactions nested calls to restore parent transaction search_path; Do a nested transaction call in rake-db `migrate` always, even if already in transaction (#654)

## 0.61.4

### Patch Changes

- 5ca8893: Change `get query()` to `getQuery` in error classes to prevent endless recursion when Vitest tries to print an error (#669)
- 9c4eb6d: Add `transactionSearchPath` for multi-tenancy in migrations (#654)

## 0.61.3

### Patch Changes

- 0637755: Fix pluck().map() to infer an array result type (#661)

## 0.61.2

### Patch Changes

- 1a97bb0: Fix migrator for clock_timestamp() default (#647)

## 0.61.1

### Patch Changes

- e6e197c: Change migration generator to output current `now` values for timestamps (#647)

## 0.61.0

### Minor Changes

- 232526b: Add $getAdapter() method, rename .adapter to .adapterNotInTransaction (#652)
- 9496a1a: Add $withOptions to override `log` and `schema` via AsyncLocalStorage (#648)

## 0.60.6

### Patch Changes

- 38f6105: Allow postgres-js connections to be reopened after close (#656)

## 0.60.5

### Patch Changes

- 5be3ae4: Fix `onConflictDoNothing` with soft-delete (#649)

## 0.60.4

### Patch Changes

- eb92c70: Expose `OrderArg` type (#643)
- 61c25a0: Handle empty array with `in` in `where` (#644)

## 0.60.3

### Patch Changes

- e8e195d: Fix rakeDb.run; add `sql.unsafe`; deprecate `raw` (#637)

## 0.60.2

### Patch Changes

- fe1347d: Rework migrations interface (#622)

  Changing the way how to run migrations programmatically, see breaking changes and [Programmatic use](https://orchid-orm.netlify.app/guide/migration-programmatic-use.html).

  Don't drop the schema specified in `rake-db` schema option when running migrations generator (#633).

  If the `rake-db` schema option is specified, create all tables and other db objects in it.

## 0.60.1

### Patch Changes

- cb44228: Export `_hookSelectColumns` from pqb (#631)

## 0.60.0

### Minor Changes

- e583b8a: Support static and dynamic `schema` property in ORM config and individual tables (#614)

## 0.59.3

### Patch Changes

- 4b8f569: Add `sql.ref` for quoting SQL identifiers

## 0.59.2

### Patch Changes

- 1b4f67f: Fix typing for conditionally selected column or relation in a repo (#621)

## 0.59.1

### Patch Changes

- 5eb7f20: Fix schema handling for INSERT, DELETE and COPY (#614)

## 0.59.0

### Minor Changes

- de0a9a2: Optimizations, and fix upsert with soft delete (#612)

## 0.58.5

### Patch Changes

- 8d5f051: Omit relation columns from a default select when not having named columns

## 0.58.4

### Patch Changes

- df5a123: Internal changes

## 0.58.3

### Patch Changes

- e4a6d1f: Omit FOR UPDATE from UPDATE and INSERT statements in upsert and orCreate (#610)

## 0.58.2

### Patch Changes

- a8d35b5: Stop using implicit savepoints in transaction, add `recoverable` (#606)

## 0.58.1

### Patch Changes

- 60760a2: Fix selecting value from a relation deduplication issue (#603)

## 0.58.0

### Minor Changes

- f4d3a7d: Optimize nested create/connect/connectOrCreate for belongsTo (#550)

## 0.57.7

### Patch Changes

- 16ae87a: Ignore savepoint if not in transaction (#590)

## 0.57.6

### Patch Changes

- eaffb38: Fix savepoint in migration gen (#590)

## 0.57.5

### Patch Changes

- 449985e: Fix catchUniqueError returning type and result (#596)
- 4428542: Wrap computed SQL columns with (parens) (#598)
- 5376a01: Catch queries in transactions with savepoints (#597)

## 0.57.4

### Patch Changes

- 95c535e: Add 'catchUniqueError' helper (#592)
- 8e59669: Fix selecting nested json when a record has only NULL values (#595)

## 0.57.3

### Patch Changes

- 66ca9fb: Prevent columns with runtime defaults being merged in onConflict (#593)

## 0.57.2

### Patch Changes

- d66b05e: Improve insert typing when inserting belongsTo relations (#591)

## 0.57.1

### Patch Changes

- ae4a9ef: Include `typesVersions` package.json setting that is needed when user has moduleResolution: 'node' in their tsconfig
- Updated dependencies [ae4a9ef]
  - orchid-core@0.29.7

## 0.57.0

### Minor Changes

- 9606919: Rename `modify` to `useHelper`, add a simple `modify` instead (#587)

## 0.56.13

### Patch Changes

- 1e4401f: Fix regression in nested select when doing where over expression like `q.relation.count().gt(5)` (#588)

## 0.56.12

### Patch Changes

- 40a323d: Deduplicate joins when selecting multiple values of the same relation (#549)
- 4bc4d08: Fix migrations gen for index where that references camelCase enum (#583)
- d77e2d4: Support `narrowType` on generated columns (#580)
- be4bac3: Fix serializing JSON values with postgres.js for querying (#582)
- a85cec0: Assign constraint and other props to db error when using postgres.js (#584)

## 0.56.11

### Patch Changes

- 17d2ba6: Fix typing bundling typing issues and add safety measures for that (576)
- Updated dependencies [17d2ba6]
  - orchid-core@0.29.6

## 0.56.10

### Patch Changes

- d629a2c: Support `transform` on `none` queries (#554)
- 62ec814: Add `updateFrom` to update records in one table from another (#555)
- 4176cdc: Fix handling column parsing on conflictingly named columns and sub-selects (#549)
- d579696: Improve `where` typing on selected expressions (#552)
- fa8955e: Fix `none().then()` to pass the result properly (#553)
- 21aaa51: Change `narrowType` to take a single type, add `narrowAllTypes` to take multiple (#556)
- Updated dependencies [4176cdc]
- Updated dependencies [21aaa51]
  - orchid-core@0.29.5

## 0.56.9

### Patch Changes

- b097a78: Fix hasOne relation typing problem (#577)

## 0.56.8

### Patch Changes

- 34b3b8c: Support orginal operators in all types where needed (#568)
- bf4bdb5: Support Set in whereIn and where({ column: { in: ... } }) (#559)
- 3453ead: Fix bytea being parsed inconsistently in direct queries vs sub-queries (#557)
- 3669e60: Add index arg to query map (#558)
- 5549b53: Deprecated `asType`, use `narrowType` instead (#556)
- Updated dependencies [bf4bdb5]
- Updated dependencies [3453ead]
- Updated dependencies [3669e60]
- Updated dependencies [5549b53]
  - orchid-core@0.29.4

## 0.56.7

### Patch Changes

- Updated dependencies [d5154b4]
  - orchid-core@0.29.3

## 0.56.6

### Patch Changes

- 2f6c64b: Support raw SQL for values in jsonSet, jsonReplace, jsonInsert (#574)
- 5dd8632: Index, unique, exclude, other indexes: move `name` from being an argument to the options object (#572)
- 8c49177: Remove `column.as(...)` from generated migrations (#573)

## 0.56.5

### Patch Changes

- 1d6636b: Add `createManyFrom` to create many records from a query

  Support creating many records in a chain for `hasMany` and `hasAndBelongsToMany` (#560)

- 35c8828: Rename `createFrom` to `createOneFrom`, rename `createFromMany` to `createForEachFrom`, it is related to the issue (#560)
- Updated dependencies [1d6636b]
  - orchid-core@0.29.2

## 0.56.4

### Patch Changes

- 0bcc60a: Fix postgres error import

## 0.56.3

### Patch Changes

- d334b3c: Fix .get() to throw NotFound in sub queries (#561)

## 0.56.2

### Patch Changes

- 39331d2: Bump packages
- Updated dependencies [39331d2]
  - orchid-core@0.29.1

## 0.56.1

### Patch Changes

- b003feb: Fix get().orCreate() result type (#563)
- db77489: Fix `get` on a relation in a nested select (#565)
- fe746b0: Fix nested select of relation when selecting SQL without specifying a column type (#566)
- 8b2547b: Ignore empty objects in whereOneOf (#567)
- 07621c0: Add runtime validation to findBy and findByOptional (#564)

## 0.56.0

### Minor Changes

- ea7c374: Support porsager/postgres driver

### Patch Changes

- Updated dependencies [ea7c374]
  - orchid-core@0.29.0

## 0.55.1

### Patch Changes

- Updated dependencies [26e65c2]
  - orchid-core@0.28.1

## 0.55.0

### Minor Changes

- a354d61: Support selecting relations in insert and update (#383)

### Patch Changes

- Updated dependencies [a354d61]
  - orchid-core@0.28.0

## 0.54.3

### Patch Changes

- 91021fc: Fix returning count in update when having nested update (#545)

## 0.54.2

### Patch Changes

- fdfb0c8: Provide `columns` array to `beforeCreate`, `setOnCreate`, and to other such hooks (#537)
- 6b19c11: Support `readOnly` columns that can be only updated from the hooks (#537)
- 8513275: Add `setOnCreate`, `setOnUpdate`, `setOnSave` hooks on columns (#537)
- Updated dependencies [fdfb0c8]
- Updated dependencies [6b19c11]
- Updated dependencies [8513275]
  - orchid-core@0.27.2

## 0.54.1

### Patch Changes

- 85babff: Support `set` in `beforeCreate`, `beforeUpdate`, `beforeSave` (#537)
- Updated dependencies [85babff]
  - orchid-core@0.27.1

## 0.54.0

### Minor Changes

- 428c638: Change `create`, `update`, `onConflict().set` methods

  Change `create` methods signature to forbid sql and sub-queries without a callback.

  Drop `updateSql` in favor of supporting sql for values in a regular `update`.

  Change `onConflict().set` accordingly to the update change.

  Drop `createRaw`, `insertRaw`, `createManyRaw`, `insertManyRaw` in favor of regular `create` methods with SQL values.

### Patch Changes

- e0ae8d0: Support auto-batching inserts that have nested inserts
- 90e810f: Support create/update/delete sub-queries inside create and upsert
- Updated dependencies [e0ae8d0]
- Updated dependencies [428c638]
  - orchid-core@0.27.0

## 0.53.0

### Minor Changes

- 51ac366: Rename `queryBuilder` to `qb` for conciseness.

  Add `$query` modifiers such as `$query.records`, `$query.get`, others, see docs (#369)

### Patch Changes

- Updated dependencies [51ac366]
  - orchid-core@0.26.0

## 0.52.3

### Patch Changes

- 8e3430b: snake_case to camelCase in generated migrations (#532)
- dbcbb0e: Optimize relation types
- 4e4548e: Fix `catch` preventing query to return a result (#530)
- Updated dependencies [8e3430b]
  - orchid-core@0.25.2

## 0.52.2

### Patch Changes

- 10dcbeb: Improve custom column types handling in migration generator (#528)
- 640a9d7: Fix empty `join()` to filter out records with selected empty arrays (#527)
- Updated dependencies [10dcbeb]
  - orchid-core@0.25.1

## 0.52.1

### Patch Changes

- e39cc7b: Fix jsonAgg inside nested select (#522)

## 0.52.0

### Minor Changes

- bffa246: Add standalone $afterCommit (#354)

  `afterCommit` hooks used to be awaited when awaiting a transaction or a query,
  now they become detached, won't be awaited by the main flow.
  Make sure to handle their errors inside the hooks or by using `catchAfterCommitError`,
  without error handling the hooks will cause unhandled exception errors.

  `catchAfterCommitError` can be added multiple times now.

### Patch Changes

- 53dc5f7: Remove `parseNull` argument because it is not needed in `parseNull`
- Updated dependencies [bffa246]
  - orchid-core@0.25.0

## 0.51.6

### Patch Changes

- ccaca1e: Fix TS type of enum column to be literal (#521)

## 0.51.5

### Patch Changes

- 6f24d3c: Support migration to change column from enum to text without recreating it (#516)

## 0.51.4

### Patch Changes

- c92d760: Upgrade to Zod v4 (#514)
- d1e3937: Remove `parse`, `parseNull`, `encode` from the generated migration code as it is no needed in migrations (#513)
- Updated dependencies [c92d760]
- Updated dependencies [d1e3937]
  - orchid-core@0.24.2

## 0.51.3

### Patch Changes

- 5d88c9b: Support arbitrary columns in `ref` and `column` helpers for a base query builder (#510)
- 91f621f: Fix migration generation for foreignKey option in hasAndBelongsToMany and belongsTo (#511)
- 8e16646: Fix selecting all in a nested select and after chain in sub select (#512)
  - orchid-core@0.24.1

## 0.51.2

### Patch Changes

- f46f61c: Fix selecting runtime computeds with aliases (#507)
- 59b2b80: Support reusing SQL computed columns (#508)
- 1ea2b92: Support `narrowType` for `get` and `pluck` (#500)
- 84c0694: Fix `then` behavior to throw error if no 2nd callback (#506)
- de6d1e4: Fix nullable enum column migration (#498)
- Updated dependencies [f46f61c]
  - orchid-core@0.24.1

## 0.51.1

### Patch Changes

- 89ed3bb: Change `modify` typing to forbid applying functions created for a different table (#496)
- 5cefa64: Allow omitting `.type(` in SQL computed columns (#497)

## 0.51.0

### Minor Changes

- b691361: Support various db entities in `generatorIgnore`, fix bug in generator when dropping multiple inter-dependent entities at once (#493)

## 0.50.0

### Minor Changes

- 9f32798: Re-implement `chain` to make it much more flexible (#488)

### Patch Changes

- Updated dependencies [9f32798]
  - orchid-core@0.24.0

## 0.49.1

### Patch Changes

- 52cbced: Fix selecting computed column from a relation with decimal column in a sub select (#491)

## 0.49.0

### Minor Changes

- 381d3bd: Change query `map` and `transform` null handling (#490)

### Patch Changes

- Updated dependencies [381d3bd]
  - orchid-core@0.23.3

## 0.48.6

### Patch Changes

- afc3fce: Fix sub query chaining when selecting table with a number column represented as string (#489)

## 0.48.5

### Patch Changes

- cbeb8a5: Return a single record for chained belongsTo and hasOne relations in sub queries with chaining (see an example in BREAKING_CHANGES)
- Updated dependencies [cbeb8a5]
  - orchid-core@0.23.2

## 0.48.4

### Patch Changes

- 7aae879: Fix pluck of selected relation that has softDelete (#483)

## 0.48.3

### Patch Changes

- 5ad0d69: Support using CTEs on relations inside select (#482)

## 0.48.2

### Patch Changes

- b2c4f66: Fix selecting camelCased columns from a nested select when also having a decimal column for select (#480)

## 0.48.1

### Patch Changes

- 2598f25: Publish a minor fix

## 0.48.0

### Minor Changes

- e88a883: Remove SQL queries caching to avoid cache-related bugs (#479)

## 0.47.5

### Patch Changes

- 4aa3040: Fix codegen for index names (#477)
- ff3929c: Fix handling of `expression` option on a column index (#476)
- Updated dependencies [4d508f1]
  - orchid-core@0.23.1

## 0.47.4

### Patch Changes

- 68ef9f7: Fix `map` incorrectly being called on a non-found record of a relation inside `select` callback (#475)

## 0.47.3

### Patch Changes

- 01cdcd5: Fix onConflict().merge returning, it could return nothing even though it was expected to return (#471)
- ce0cfb0: Fix using `get` for a computed column on a relation inside `select` callback (#474)

## 0.47.2

### Patch Changes

- Updated dependencies [98c8c12]
  - orchid-core@0.23.0

## 0.47.1

### Patch Changes

- c9ff49b: Fix selecting null for a single sub-json record which is not found (#468)

## 0.47.0

### Minor Changes

- e9f8a5c: `null` is not longer passed to column `encode` (#464)

### Patch Changes

- b383ae6: Fix join without conditions (#462)

## 0.46.4

### Patch Changes

- ef23f10: Fix camelCasing columns problem in nested select (#466)

## 0.46.3

### Patch Changes

- 9a09788: Make generated columns read-only (#460)
- Updated dependencies [9a09788]
  - orchid-core@0.22.2

## 0.46.2

### Patch Changes

- dc4b453: Fix decimal, bigint, and similar columns loosing precision when returned in records from sub-selects (#459)
- Updated dependencies [dc4b453]
  - orchid-core@0.22.1

## 0.46.1

### Patch Changes

- 62751d6: Support `modify` inside `where` function (#458)

## 0.46.0

### Minor Changes

- 78576b8: Change `take(Optional)`, `find(Optional)` and similar to handle `get(Optional)`, `pluck`, `exec` better (#457)

### Patch Changes

- 5a21d14: Fix none().exists() query and sub query (#456)
- Updated dependencies [78576b8]
  - orchid-core@0.22.0

## 0.45.5

### Patch Changes

- babd3a8: Fix using comparison operators (equals, not, in, notIn) on jsonb values (#344)

## 0.45.4

### Patch Changes

- Updated dependencies [ccc26bc]
  - orchid-core@0.21.6

## 0.45.3

### Patch Changes

- bc09b32: Support `on` option for relations (#336)

## 0.45.2

### Patch Changes

- f773d96: Add `add` to `update` of `hasMany` and `hasAndBelongsToMany`; add `joinData` (#451)

## 0.45.1

### Patch Changes

- 8a3d1bc: Improve makeHelper types for update query case (#449)

## 0.45.0

### Minor Changes

- 0dd0051: Change `modify` to accept `makeHelper` functions (#446)

## 0.44.0

### Minor Changes

- 84576f1: Disallow passing query objects to update for better handling of unknown json column type (#447)

## 0.43.5

### Patch Changes

- 0e4c579: Fix restoring query values from a cached query (#433)
- db98a1c: Fix parsing of array when returned from sub-selects (#442)

## 0.43.4

### Patch Changes

- 340a1cb: Discard 'map' and 'transform' when applying aggregations (#440)
- 07290ae: Add search operators for array column type (#441)

## 0.43.3

### Patch Changes

- c46e693: Fix upsert (#438)

## 0.43.2

### Patch Changes

- 529abe0: Optimize orCreate and upsert (#431)
- 9c58c3b: Fix bytea parsing in nested select (#437)
- e02df5e: Fix TS type when selecting multiple nested selections. Allow accessing column from a different query in `ref`. (#430)
- 26d8b2e: Pass records to query hooks even when nothing is selected (#436)
- 64826ba: Conditional select with `if` (#433)
- 2b3ae9b: Fix integration between upsert and query hooks (#434)
- Updated dependencies [e02df5e]
  - orchid-core@0.21.5

## 0.43.1

### Patch Changes

- d0b5653: Support `autoForeignKeys` option (#322)
- 8313205: Db checks fixes, support many checks on a single column (#418)
- Updated dependencies [8313205]
  - orchid-core@0.21.4

## 0.43.0

### Minor Changes

- e9ee271: Require select before using group (#428)
- bf894cb: Change `group` to reference selected values with a precedence over table columns (#429)

### Patch Changes

- 8c364ed: Fix TS error when selecting a column after selecting object (#428)

## 0.42.9

### Patch Changes

- Updated dependencies [6b780dd]
  - orchid-core@0.21.3

## 0.42.8

### Patch Changes

- 4935042: Support `EXCLUDE` constraints (#419)

## 0.42.7

### Patch Changes

- c8699da: Support generation migration for generated columns (#424)
- Updated dependencies [c8699da]
  - orchid-core@0.21.2

## 0.42.6

### Patch Changes

- a97ebe8: Fix makeHelper/repo in a nested select on same table (#423)

## 0.42.5

### Patch Changes

- f912552: Update build target to es2020 (node v14+)

## 0.42.4

### Patch Changes

- 6210ae0: Make test factories usable disregarding of validation library (#245)

## 0.42.3

### Patch Changes

- c52fdb1: Add `$isInTransaction` (#411)

## 0.42.2

### Patch Changes

- 442061f: Simplify return types in a shallow way to support branded types (#412)
- Updated dependencies [442061f]
  - orchid-core@0.21.1

## 0.42.1

### Patch Changes

- 0d88002: Support parsing db array of jsonb type (#415)

## 0.42.0

### Minor Changes

- 5cd5ac1: Add `queryRelated` and `chain` instead of implicit relation chaining (#351), (#337)

### Patch Changes

- Updated dependencies [5cd5ac1]
  - orchid-core@0.21.0

## 0.41.6

### Patch Changes

- ab7ad6b: Fix typing error in softDelete

## 0.41.5

### Patch Changes

- 74c1232: Support placing select after create/update/delete (#361)
- Updated dependencies [74c1232]
  - orchid-core@0.20.1

## 0.41.4

### Patch Changes

- 374bb5d: Don't log ROLLBACK for error in after\*Commit (#376)

## 0.41.3

### Patch Changes

- 7af0640: Fix `transform`ing value of the samee table in select (#384)

## 0.41.2

### Patch Changes

- 19975ae: Fix typing when defining a non-unique index and a unique one (#392)

## 0.41.1

### Patch Changes

- 6685176: Fix `makeHelper` to respect `hasWhere` and `hasSelect` of both queries of the equasion (#403)

## 0.41.0

### Minor Changes

- d89252d: Stop handling null in column `parse`, add `parseNull` for this instead (#405), (#96)

### Patch Changes

- Updated dependencies [d89252d]
  - orchid-core@0.20.0

## 0.40.12

### Patch Changes

- 0e06547: Support selecting a relation with the same name as the outer table (#407)

## 0.40.11

### Patch Changes

- 1bfe969: Prevent computed columns from getting into default select, and some other snake_case related fixes (#404)

## 0.40.10

### Patch Changes

- 0ab781e: Support whereExists with a single fn argument (#395)

## 0.40.9

### Patch Changes

- d288a45: Add `select(false)` for columns (#393)
- Updated dependencies [d288a45]
  - orchid-core@0.19.13

## 0.40.8

### Patch Changes

- 2218208: Add `ensureTransaction` (#398)

## 0.40.7

### Patch Changes

- 77ab544: Fix quoting empty array in migration (#390)

## 0.40.6

### Patch Changes

- 890dfb4: Add basic support for postgis geography point type
- Updated dependencies [890dfb4]
  - orchid-core@0.19.12

## 0.40.5

### Patch Changes

- dcbd839: Support ignoring table from migration generator

## 0.40.4

### Patch Changes

- b822dd0: Support citext column in generator

## 0.40.3

### Patch Changes

- 5f14844: Do not call query `map` for empty (undefined) query results (#387)
- c6a8975: Support returning scalars from query `map` (#386)
- Updated dependencies [5f14844]
- Updated dependencies [c6a8975]
  - orchid-core@0.19.11

## 0.40.2

### Patch Changes

- 68d1f07: Fix transform on aggregated values (#389)

## 0.40.1

### Patch Changes

- 041f3ac: More precise arg types for aggregate functions + fix parse null for arrgay and money (#391, #353)
- Updated dependencies [041f3ac]
  - orchid-core@0.19.10

## 0.40.0

### Minor Changes

- d7c98b5: Use ARRAY[] for arrays, support native JS bigint for raw values.

## 0.39.4

### Patch Changes

- 2bff8da: Handle after commit hooks inside test transaction without user transaction (#375)

## 0.39.3

### Patch Changes

- c8f9549: Handle after commit hook errors, add `catchAfterCommitError` (#376)
- 216a42a: Fix `onConflict` type error when the table has a composite index (#381)
- Updated dependencies [c8f9549]
- Updated dependencies [b61b6ba]
  - orchid-core@0.19.9

## 0.39.2

### Patch Changes

- c8b03d9: Fix type parsing for SQL computeds (#380)

## 0.39.1

### Patch Changes

- 109287f: Fix text array parsing (#371)
- 9cf9a6d: Make ORM error property `query` to be private to fix serializing problem of Jest (#373)
- Updated dependencies [9dff1fa]
  - orchid-core@0.19.8

## 0.39.0

### Minor Changes

- edfa4cb: Select empty record with empty `select()` (#364)

## 0.38.8

### Patch Changes

- 60596d1: Support JS BigInt in create/update/increment (#365)

## 0.38.7

### Patch Changes

- 8e600c8: Fix `sql` exported from BaseTable and deprecate `sql` as a query method (#336)
  - orchid-core@0.19.7

## 0.38.6

### Patch Changes

- 1de9370: Allow numeric columns in numeric aggregations and in increment (#356)

## 0.38.5

### Patch Changes

- ae0cc21: Fix `afterCreateCommit` (#355)
- Updated dependencies [ae0cc21]
  - orchid-core@0.19.7

## 0.38.4

### Patch Changes

- dec67df: Fix js computed columns when querying `get` (#346)

## 0.38.3

### Patch Changes

- 279f556: Fix empty where when soft deleting and having empty object in where (#347)

## 0.38.2

### Patch Changes

- 15ce29a: Fix `asDate` type to keep base column types (#350)

## 0.38.1

### Patch Changes

- d163e5a: Fix jsonPathQueryFirst type casting when applying a text operator (#343)

## 0.38.0

### Minor Changes

- f8a45d1: Escape special chars in LIKE, allow LIKE for jsonb columns (#342)

## 0.37.0

### Minor Changes

- dc1fb10: Change join behavior so that unprefixed columns are always addressed to the joining table

## 0.36.16

### Patch Changes

- d401313: Make varchar limit optional (#331)
- 637b970: Fix incorrect whereExist query wrapping into a sub query (#333)
- 1073559: Fix: prevent calling `encode` with undefined when creating (#340)
- 684945e: Fix inserting multiple empty records (#339)
- Updated dependencies [d401313]
  - orchid-core@0.19.6

## 0.36.15

### Patch Changes

- 2dca8a5: Change repository types to allow reassigning queries in some cases (#329)
- Updated dependencies [2dca8a5]
  - orchid-core@0.19.5

## 0.36.14

### Patch Changes

- c35175b: Fix `jsonSet` and similar methods for snake case columns (#327)
- b372aaa: Respect `nowSQL` option in soft delete (#328)

## 0.36.13

### Patch Changes

- b658f19: Fix QueryResultType type (#319)

## 0.36.12

### Patch Changes

- 81af2e1: Fix overriding return type when merging queries (#320)

## 0.36.11

### Patch Changes

- 86aead8: Fix deeply nested select \* (#322)

## 0.36.10

### Patch Changes

- Updated dependencies [3db10bd]
  - orchid-core@0.19.4

## 0.36.9

### Patch Changes

- 6bbea86: Fix create result type for tables without relations (#317)

## 0.36.8

### Patch Changes

- 1285118: Fix migration gen: handle column changes together with primaryKey/index/foreignKey/check changes (#316)
- Updated dependencies [1285118]
  - orchid-core@0.19.3

## 0.36.7

### Patch Changes

- e7656c4: Fix migration generation for array columns

## 0.36.6

### Patch Changes

- 15cdb45: Fix callback arg typing in update for a table without relations (#311)

## 0.36.5

### Patch Changes

- 690ecad: Fix passing a callback for a belongsTo foreign key in create

## 0.36.4

### Patch Changes

- c9697c9: Add `whereOneOf` method

## 0.36.3

### Patch Changes

- aa9ee08: Fix using `val` query helper inside select
- Updated dependencies [aa9ee08]
  - orchid-core@0.19.2

## 0.36.2

### Patch Changes

- 57e9e9c: Allow setting `log: true` for a transaction
- Updated dependencies [57e9e9c]
  - orchid-core@0.19.1

## 0.36.1

### Patch Changes

- 8d076c6: Fix typings for selecting all columns and object (#310)

## 0.36.0

### Minor Changes

- f278b19: Improve column casting to snake case in migrations and code gen:

  When the `snakeCase` option is enabled, columns can be written in camelCase in all contexts,
  and will be translated to snake_case.

  This includes columns in primary keys, indexes, foreign keys options.

### Patch Changes

- Updated dependencies [f278b19]
  - orchid-core@0.19.0

## 0.35.7

### Patch Changes

- 3b9228c: Fix nested aliased select return type

## 0.35.6

### Patch Changes

- 1663d8b: Fix selecting count of a joined table

## 0.35.5

### Patch Changes

- Updated dependencies [e8682bf]
  - orchid-core@0.18.2

## 0.35.4

### Patch Changes

- b54bca1: Change types to allow using `Table` type for generics (#301)

## 0.35.3

### Patch Changes

- 7546bc8: Simplify output types
- Updated dependencies [7546bc8]
  - orchid-core@0.18.1

## 0.35.2

### Patch Changes

- c2ee6a9: Removing `primaryKey`, `foreignKey`, `associationForeignKey`, and such, as options for `belongsTo`, `hasMany`, etc.

## 0.35.1

### Patch Changes

- 8cde8eb: Fix: don't mutate query when selecting a computed column

## 0.35.0

### Minor Changes

- 8dd2832: JS computed columns;

  Change `returnType` type to be `undefined` by default.

### Patch Changes

- Updated dependencies [8dd2832]
  - orchid-core@0.18.0

## 0.34.0

### Minor Changes

- 9eb720a: Change `text`, `varchar` types, remove `char` (#277)

  The text no longer accepts min and max: `text(min, max)` -> `text()`

  Varchar's limit becomes required: `varchar(limit?: number)` -> `varchar(limit: number)`

### Patch Changes

- Updated dependencies [9eb720a]
  - orchid-core@0.17.0

## 0.33.2

### Patch Changes

- 353d06a: Fix `json` column type to accept an interface type (#295)

## 0.33.1

### Patch Changes

- 9c82aca: Add `map` helper method similar to `transform` (#281)
- Updated dependencies [9c82aca]
  - orchid-core@0.16.1

## 0.33.0

### Minor Changes

- ee49636: json\* methods rework (#287)

### Patch Changes

- Updated dependencies [ee49636]
  - orchid-core@0.16.0

## 0.32.0

### Minor Changes

- fb7fdf6: Don't JSON.stringify null values for JSON columns (#290)

## 0.31.9

### Patch Changes

- d42bdb3: Fix inserting record with a raw SQL for a json column (#291)

## 0.31.8

### Patch Changes

- 61215ad: Auto-batch inserts when exceeding max binding params limit (#288)
- Updated dependencies [61215ad]
  - orchid-core@0.15.6

## 0.31.7

### Patch Changes

- 9e3f1c9: Make `DO NOTHING` for `merge` when all columns are excluded (#282)

## 0.31.6

### Patch Changes

- 8f06156: Exclude ON CONFLICT target from merge's UPDATE SET (#282)

## 0.31.5

### Patch Changes

- d5390af: Update order and group to not prefix column with table when the column was selected with an expression (#283)

## 0.31.4

### Patch Changes

- 16cbe41: `orWhere` fixes (#278)

## 0.31.3

### Patch Changes

- 77f0c75: rake-db: fix auto schema migration when migrating; fix default column validation schema

## 0.31.2

### Patch Changes

- f0b1e0e: Make `then` configurable to make mocking possible

## 0.31.1

### Patch Changes

- 6a0d06d: Support accessing WITH table value in create, update, delete
- Updated dependencies [6a0d06d]
  - orchid-core@0.15.5

## 0.31.0

### Minor Changes

- f27f8c4: Change `union` and `with`, add `withRecursive` and `withSql`.

  See updated docs for [union](https://orchid-orm.netlify.app/guide/advanced-queries#union-unionall-intersect-intersectall-except-exceptall)
  and [with](https://orchid-orm.netlify.app/guide/advanced-queries.html#with).

## 0.30.7

### Patch Changes

- 5a21099: Accept building expressions in create and update column callbacks
- 5a21099: Support joining relation with alias
- Updated dependencies [5a21099]
- Updated dependencies [5a21099]
  - orchid-core@0.15.4

## 0.30.6

### Patch Changes

- 147091d: Resolve empty whereIn into a none query, handle none query in various selecting and joining cases (#266)
- Updated dependencies [147091d]
  - orchid-core@0.15.3

## 0.30.5

### Patch Changes

- 859c4cd: Accept readonly arrays in enum type (#269)

## 0.30.4

### Patch Changes

- 8095627: Support query builder in `where` column callback:

  ```ts
  db.user.where({
    firstName: (q) => q.ref("lastName"),
  });
  ```

## 0.30.3

### Patch Changes

- 98ad6a6: Change `fn`, export `sql` from the `BaseTable`

  The `fn` query builder accepted a column type via parameter, now it accepts the type via `type` method, see [docs](https://orchid-orm.netlify.app/guide/sql-expressions#fn).

  Instead of importing `raw` from 'orchid-core', as was documented before, export `sql` helper from your `BaseTable` file:

  ```ts
  import { createBaseTable } from "orchid-orm";

  export const BaseTable = createBaseTable();

  export const { sql } = BaseTable;
  ```

- Updated dependencies [98ad6a6]
  - orchid-core@0.15.2

## 0.30.2

### Patch Changes

- 8ef6411: Support using selected aggregated value of relation in `where`

  ```ts
  await db.post
    .select({ commentsCount: (q) => q.comments.count() })
    // using `commentsCount` in the `where` wasn't supported previously:
    .where({ commentsCount: { gt: 5 } })
    .order({ commentsCount: "DESC" });
  ```

- 6ee467f: Add `narrowType` query helper

## 0.30.1

### Patch Changes

- 4e9082f: Improve query `column` method, add `ref` method

  The `column` method was just good for referencing a table column, now it also can be chained with column operators
  to construct SQL expressions.

  The `column` method can only reference a current table's column,
  new `ref` method can reference any available column in the current query.

  ```ts
  await db.table.select({
    // select `("table"."id" = 1 OR "table"."name" = 'name') AS "one"`,
    // returns a boolean
    one: (q) =>
      q.sql<boolean>`${q.column("id")} = ${1} OR ${q.column(
        "name"
      )} = ${"name"}`,

    // selects the same as above, but by building a query
    two: (q) => q.column("id").equals(1).or(q.column("name").equals("name")),
  });
  ```

- Updated dependencies [4e9082f]
  - orchid-core@0.15.1

## 0.30.0

### Minor Changes

- e92cebd: In snake_case mode, make `timestamps()` helper to snakerize a column key instead of default `created_at` and `updated_at`

### Patch Changes

- Updated dependencies [e92cebd]
  - orchid-core@0.15.0

## 0.29.1

### Patch Changes

- bdef5b0: Override certain column types to be non-nullable after creating a _belongs to_ record that defines such columns.

  ```ts
  // let's say a tree optionally belongs to a forest,
  // a tree has a `forestId: number | null`

  const tree = db.tree.create({
    name: "Willow",
    forest: {
      name: "Eerie forest",
    },
  });

  // ok, the `forestId` is not nullable
  const num: number = tree.forestId;
  ```

- Updated dependencies [bdef5b0]
  - orchid-core@0.14.1

## 0.29.0

### Minor Changes

- 1aa1fb3: `onConflict` changes:
  - `onConflictIgnore` is renamed to `onConflictDoNothing` (was closer to Knex, becomes closer to SQL).
  - `onConflict(...).merge` no longer accepts a set for update, only columns for merging.
  - New `onConflict(...).set`: use `set` for setting specific values instead of `merge` as it was previously.
  - `onConflict(...).merge` now can also accept `{ except: string | string[] }` to merge all values except for specified.

## 0.28.0

### Minor Changes

- e254c22: - Rework composite indexes, primary and foreign keys.

  - Change `findBy` to filter only by unique columns.
  - `onConflict` now will require columns for `merge`, and it can also accept a constraint name.

  See the BREAKING_CHANGE.md at orchid-orm 1.26 at the repository root for details.

### Patch Changes

- Updated dependencies [e254c22]
  - orchid-core@0.14.0

## 0.27.7

### Patch Changes

- 907b2b8: Synchronize libraries by publishing them
- Updated dependencies [907b2b8]
  - orchid-core@0.13.4

## 0.27.6

### Patch Changes

- 05590044: Fix bug in nested `whereExists` when relation uses alias
- c94339ad: Support empty array arg in createMany and insertMany (#260)

## 0.27.5

### Patch Changes

- 2385c314: Hide default `parse` method from code generated for timestamps

## 0.27.4

### Patch Changes

- 465827b1: Fix code generation for `timestamps()` with custom name (#256)
- Updated dependencies [465827b1]
  - orchid-core@0.13.3

## 0.27.3

### Patch Changes

- 14465bf7: Allow to customize timestamps names (#256)
- Updated dependencies [14465bf7]
  - orchid-core@0.13.2

## 0.27.2

### Patch Changes

- 0a2795d6: Implicit join lateral (#247)
- Updated dependencies [0a2795d6]
  - orchid-core@0.13.1

## 0.27.1

### Patch Changes

- ca5d8543: Fix json sub-queries for tables with a default scope

  Specifically, this fixes selecting relation data from a table that has `softDelete` enabled.

## 0.27.0

### Minor Changes

- ba3d9c2e: Change behavior of `set` inside `update` in `hasMany` and `hasAndBelongsToMany` relations for when empty array or empty object is given.
  Before, empty array/object was setting to all records, which is a bug.
  Now, empty array/object means "set to no records".
  It will nullify all connected records' foreign keys for `hasMany` and will delete all join table records for `hasAndBelongsToMany`.

### Patch Changes

- Updated dependencies [ba3d9c2e]
  - orchid-core@0.13.0

## 0.26.7

### Patch Changes

- 79da9a41: Re-export orchid-core from orchid-orm for compatibility
- Updated dependencies [79da9a41]
  - orchid-core@0.12.4

## 0.26.6

### Patch Changes

- f6dacede: Fix type in valibot

## 0.26.5

### Patch Changes

- 04e441da: Fix parsing columns of joined record

## 0.26.4

### Patch Changes

- ff771568: Minor column type fix for proper default columns in rake-db
- Updated dependencies [ff771568]
  - orchid-core@0.12.3

## 0.26.3

### Patch Changes

- 216988fc: Support passing join callback arg to repo (#247)

## 0.26.2

### Patch Changes

- Updated dependencies [7e7fb35c]
  - orchid-core@0.12.2

## 0.26.1

### Patch Changes

- f0324edb: Ignore duplicate joins (#242)

## 0.26.0

### Minor Changes

- 012752d0: Add valibot integration

### Patch Changes

- Updated dependencies [012752d0]
  - orchid-core@0.12.1

## 0.25.1

### Patch Changes

- 404dda21: Separate query methods accepting SQL template

## 0.25.0

### Minor Changes

- 46809633: Fix nested subquery `where` problem (#222)

## 0.24.1

### Patch Changes

- cc95e071: Prevent internal query builder error when passing wrong column to subquery select (#236)

## 0.24.0

### Minor Changes

- 851e840e: Significantly optimize types

### Patch Changes

- Updated dependencies [851e840e]
  - orchid-core@0.12.0

## 0.23.5

### Patch Changes

- 32d1a3be: `makeHelper`: ignore input table alias (#232)
- Updated dependencies [32d1a3be]
  - orchid-core@0.11.2

## 0.23.4

### Patch Changes

- 87ef1c7f: Add connectRetry connection option
- Updated dependencies [87ef1c7f]
  - orchid-core@0.11.1

## 0.23.3

### Patch Changes

- 3a3a5d9c: Fix where relation column inside where exits typing

## 0.23.2

### Patch Changes

- d85a5492: Fix jsonSet inside update for default column types

## 0.23.1

### Patch Changes

- 125e17d5: Support null in `jsonPath` operator

## 0.23.0

### Minor Changes

- 74be332e: Optimize types

## 0.22.1

### Patch Changes

- cbe9ad6b: Remove mutative (starting with \_) query methods to make it a bit more lightweight for TS checker

## 0.22.0

### Minor Changes

- 4c7015b4: Support multiple column schemas for various cases

### Patch Changes

- Updated dependencies [4c7015b4]
  - orchid-core@0.11.0

## 0.21.0

### Minor Changes

- c865fa77: Add `softDelete`, rename `unScope` to `unscope`, remove `del` in favor of `delete` (#205)

## 0.20.1

### Patch Changes

- e436974f: Fix scopes: it was mutating query data

## 0.20.0

### Minor Changes

- d6819aa9: Fix `whereNot` behavior to negate a whole condition group

## 0.19.1

### Patch Changes

- 003de3d6: Add the `scopes` feature
- Updated dependencies [003de3d6]
  - orchid-core@0.10.17

## 0.19.0

### Minor Changes

- 49780b94: Support loading of chained relations (#173)

## 0.18.34

### Patch Changes

- 46382c24: Re-export everything from pqb in orchid-orm
- Updated dependencies [46382c24]
  - orchid-core@0.10.16

## 0.18.33

### Patch Changes

- 19bff227: Improve codegen: update relations syntax, output `string` for string column instead of `varchar`

## 0.18.32

### Patch Changes

- 3c089403: Make `delete` to throw when not found when it's chained with `take`, `find`, `findBy`, `value`

## 0.18.31

### Patch Changes

- e4e4f963: Add `QueryHelperResult` type helper (#215)

## 0.18.30

### Patch Changes

- 057b1b5a: Change type of `Query.meta.defaults` from union of string literals to `Record<string, true>`, it is a more correct type for this case and it solves (#213)
- Updated dependencies [057b1b5a]
  - orchid-core@0.10.15

## 0.18.29

### Patch Changes

- f3cfab1a: Support `group` by selected value (#212)

## 0.18.28

### Patch Changes

- c56498d2: Do not turn string for date and timestamp column to Date before saving (#179)

## 0.18.27

### Patch Changes

- 67bafe78: Fix transactions in Bun (#198)

## 0.18.26

### Patch Changes

- 96a6d588: Fix `defaults` type for optional columns (#196)
- Updated dependencies [96a6d588]
  - orchid-core@0.10.14

## 0.18.25

### Patch Changes

- Updated dependencies [3eb3705e]
  - orchid-core@0.10.13

## 0.18.24

### Patch Changes

- 0ea831ae: Return multiple records when chainging relation (#194)

## 0.18.23

### Patch Changes

- 828e22aa: Optimize `select` type. Now object is allowed only as the last arg.

## 0.18.22

### Patch Changes

- 3fcab80e: Fix belongsTo nested create type for a required relation

## 0.18.21

### Patch Changes

- 144e296d: Change generic columns type to the base form because it has conflicts when instantiating ORM

## 0.18.20

### Patch Changes

- 87a0dbae: Fix increment/decrement throwing not found error behavior (#199)

## 0.18.19

### Patch Changes

- 0ce2a897: Optimize exported types of columns and column methods by explicitly writing them instead of inferring
- Updated dependencies [0ce2a897]
  - orchid-core@0.10.12

## 0.18.18

### Patch Changes

- 7f06c119: Remove `JSON.stringify` encoder from `jsonText` column type as it's meant for JSON strings (#195)

## 0.18.17

### Patch Changes

- 7f39e294: Remove computed columns from the table shape for create and update in ORM (#188)
- Updated dependencies [7f39e294]
  - orchid-core@0.10.11

## 0.18.16

### Patch Changes

- eada7f0a: Fix timestamp comparison operators (#187)

## 0.18.15

### Patch Changes

- 56c5ff9f: Add computed columns (#59)
- Updated dependencies [56c5ff9f]
  - orchid-core@0.10.10

## 0.18.14

### Patch Changes

- 18018604: Handle updating with empty set by switching to a `SELECT` query (#185)

## 0.18.13

### Patch Changes

- 2343dad6: Serialize the default value with the encoding function of the column (#183)
- Updated dependencies [2343dad6]
  - orchid-core@0.10.9

## 0.18.12

### Patch Changes

- 2b467899: Override return type to optional when using `onConflict().ignore()` (#177)

## 0.18.11

### Patch Changes

- cb1c4c2c: Change `string` column type to be a varchar with 255 limit by default

## 0.18.10

### Patch Changes

- 4debeb31: Add insert methods that do all the same as create methods, but return row count by default
- Updated dependencies [4debeb31]
  - orchid-core@0.10.8

## 0.18.9

### Patch Changes

- 71a805af: Change db functions to be available equally on the query itself, in select, in having, and to be chainable with column operators
- Updated dependencies [71a805af]
  - orchid-core@0.10.7

## 0.18.8

### Patch Changes

- d733e029: Encode JSON columns with JSON.stringify (#175)
- Updated dependencies [d733e029]
  - orchid-core@0.10.6

## 0.18.7

### Patch Changes

- 5c3fb301: Remove `default` type from the `primaryKey` column method result (#174)
- Updated dependencies [5c3fb301]
  - orchid-core@0.10.5

## 0.18.6

### Patch Changes

- 043f0fbd: Add `data` prop and pass update data to `create` callback in `upsert` (#169)

## 0.18.5

### Patch Changes

- Updated dependencies [2d383dc6]
  - orchid-core@0.10.4

## 0.18.4

### Patch Changes

- 93006a0e: Change type of `create` for case of having multiple `belongsTo` relations to require all needed foreign keys or relation objects (#170)

## 0.18.3

### Patch Changes

- 07448a7f: Add `.asType` to column builder
- Updated dependencies [07448a7f]
  - orchid-core@0.10.3

## 0.18.2

### Patch Changes

- 64873aca: Fix generating code for json column shape (#158)

## 0.18.1

### Patch Changes

- 52ee35f4: Better support of default(null) (#159)
- Updated dependencies [52ee35f4]
  - orchid-core@0.10.2

## 0.18.0

### Minor Changes

- ec43e167: Rename `or` to `orWhere` and remove `and`

## 0.17.10

### Patch Changes

- 73b2beb8: Support a list of migrations in `rakeDb` to use for bundling (#155)

## 0.17.9

### Patch Changes

- 64a2e733: Fix update of JSON column with a sub query after using decrement (#142)

## 0.17.8

### Patch Changes

- 435ec9c1: Add Selectable, Insertable, Updateable, Queryable utility types. Remove TableType.
- Updated dependencies [435ec9c1]
  - orchid-core@0.10.1

## 0.17.7

### Patch Changes

- 634613ad: Allow multiple use of `testTransaction`

## 0.17.6

### Patch Changes

- 1688e82b: Add a dependency on "pg" and "@types/pg"
  - orchid-core@0.10.0

## 0.17.5

### Patch Changes

- f92e76ed: Support relations connected by multiple columns

## 0.17.4

### Patch Changes

- d5011e31: Add `none` method (#111)

## 0.17.3

### Patch Changes

- 3b63faac: Remove `LIMIT 1` SQL from `WHERE EXISTS` as it makes no difference here

## 0.17.2

### Patch Changes

- 607ca901: Add `modify` method to transform a query with a function (#107)

## 0.17.1

### Patch Changes

- ff06f0a6: Refactor relations types

## 0.17.0

### Minor Changes

- 83cf51c2: Rename `toSql` to `toSQL`

### Patch Changes

- Updated dependencies [83cf51c2]
  - orchid-core@0.10.0

## 0.16.6

### Patch Changes

- 52196f7d: Support searching by aggregated value in a `where` callback (#122)

## 0.16.5

### Patch Changes

- 23558c67: Support parsing a column into a different type, while letting to filter by an original type (#140)
- Updated dependencies [23558c67]
  - orchid-core@0.9.1

## 0.16.4

### Patch Changes

- Updated dependencies [ed4ab58c]
  - orchid-core@0.9.0

## 0.16.3

### Patch Changes

- a9e48cd8: Support `create`, `update`, `delete` sub-queries in update (#139)
- Updated dependencies [a9e48cd8]
  - orchid-core@0.8.2

## 0.16.2

### Patch Changes

- d1dad50d: Accept RawSql object in db.query (#138)
- Updated dependencies [d1dad50d]
  - orchid-core@0.8.1

## 0.16.1

### Patch Changes

- 0ef20d80: Support subquery for a `where` column (#104)

## 0.16.0

### Minor Changes

- b7a2d035: Remove JSON types that doesn't make sense for JSON, such as `date`, `map`, `set`

### Patch Changes

- Updated dependencies [b7a2d035]
  - orchid-core@0.8.0

## 0.15.2

### Patch Changes

- 2d860221: Add support for generated columns and for the full text search
- Updated dependencies [2d860221]
  - orchid-core@0.7.1

## 0.15.1

### Patch Changes

- d43af0b2: Add logging to db.query, fix missing logging on a query error (#137)

## 0.15.0

### Minor Changes

- 1b3e98a5: Upgrade aggregate and window functions, having clause

### Patch Changes

- Updated dependencies [1b3e98a5]
  - orchid-core@0.7.0

## 0.14.3

### Patch Changes

- ccc5e2aa: Allow raw sql and values in a single parameter.
- Updated dependencies [ccc5e2aa]
  - orchid-core@0.6.2

## 0.14.2

### Patch Changes

- 7a201dfc: Expose `client` object of the database adapter in the transaction object (#133)
- 52fe89e5: Rename query data structure from `query` to `q` to use the `query` for different purpose
- d5dd3bd6: Allow creating records with some columns defined using a raw SQL
- 1e0e7e7a: Add `$query` and `$queryArrays` fn to the ORM, add `query` and `queryArrays` to `pqb` db.
- Updated dependencies [7a201dfc]
- Updated dependencies [52fe89e5]
- Updated dependencies [1e0e7e7a]
  - orchid-core@0.6.1

## 0.14.1

### Patch Changes

- 3b1bf602: Fix after hooks to call the function even if select is empty

## 0.14.0

### Minor Changes

- b178ee7: Change type and behavior of raw SQL methods for the better

### Patch Changes

- Updated dependencies [b178ee7]
  - orchid-core@0.6.0

## 0.13.3

### Patch Changes

- 81ebb5d: Allow calling update and delete for all records after `all` method

## 0.13.2

### Patch Changes

- Updated dependencies [a7baab8]
  - orchid-core@0.5.2

## 0.13.1

### Patch Changes

- Updated dependencies [695f390]
  - orchid-core@0.5.1

## 0.13.0

### Minor Changes

- 78b65c4: Add query hooks that can select data, run inside transaction, and after commit (#83)

### Patch Changes

- Updated dependencies [78b65c4]
  - orchid-core@0.5.0

## 0.12.5

### Patch Changes

- cbc1121: Fix `upsert` to return value when created when the query is changed with `get` (#121)

## 0.12.4

### Patch Changes

- 3116713: Throw runtime error when updating/deleting without where (#102). Export more query types (#93).

## 0.12.3

### Patch Changes

- c2d3eb0: Fix `transform` function for relations that does not have column parsers (#93)

## 0.12.2

### Patch Changes

- d16ab35: Add `tranform` method to transform query results (#93)
- Updated dependencies [d16ab35]
  - orchid-core@0.4.14

## 0.12.1

### Patch Changes

- 35c437e: Support json methods in the `update` column callback (#105)

## 0.12.0

### Minor Changes

- 96f2cef: Disallow selecting joined tables by only their names, allow selecting them as `table.*`

## 0.11.35

### Patch Changes

- 31e7d23: Add `LIMIT 1` for `get` queries

## 0.11.34

### Patch Changes

- d8bc7cf: Support sub-queries for updating and deleting records (#105)'

## 0.11.33

### Patch Changes

- 275cc73: Support nested select of the same table as above

## 0.11.32

### Patch Changes

- 2881707: Add `makeHelper` function to define query helper
- Updated dependencies [2881707]
  - orchid-core@0.4.13

## 0.11.31

### Patch Changes

- 8ae4fe3: Add pg dependency to pqb

## 0.11.30

### Patch Changes

- e9a4095: Change column.parse function to also process null values
- Updated dependencies [e9a4095]
  - orchid-core@0.4.12

## 0.11.29

### Patch Changes

- 4893640: Rename addParserToQuery to setParserToQuery, add overrideParserInQuery (#92)
- Updated dependencies [4893640]
  - orchid-core@0.4.11

## 0.11.28

### Patch Changes

- 0535450: Fix `then` and `catch` methods
- Updated dependencies [0535450]
  - orchid-core@0.4.10

## 0.11.27

### Patch Changes

- 4287137: Add `sql` method to accept raw SQL via template literals
- Updated dependencies [4287137]
  - orchid-core@0.4.9

## 0.11.26

### Patch Changes

- 2e8e2a3: Support $ syntax in raw method for column names

## 0.11.25

### Patch Changes

- a33d1a1: Update docs links in README.md and in package.json

## 0.11.24

### Patch Changes

- 83d8eed: Support defining hooks on tables (#83)

## 0.11.23

### Patch Changes

- Updated dependencies [9610b44]
  - orchid-core@0.4.8

## 0.11.22

### Patch Changes

- c7298d6: Throw when passing null or undefined to the find method

## 0.11.21

### Patch Changes

- 64353f7: Make identity column optional when creating
- 63934b5: Fix ordering and using where for the column of selected relation
- 23d8a2a: Fix `nowSQL` to be wrapped into parens automatically
- Updated dependencies [23d8a2a]
  - orchid-core@0.4.7

## 0.11.20

### Patch Changes

- Support returning data from a callback for creating record in `upsert`, `orCreate`
- e8a863d: Support `.join()` on relations to have JOIN LATERAL instead of LEFT JOIN LATERAL

## 0.11.19

### Patch Changes

- Allow to customize timestamp default value with `nowSQL` option of base table
- Updated dependencies
  - orchid-core@0.4.6

## 0.11.18

### Patch Changes

- Fix selecting a plain value from a sub query in select

## 0.11.17

### Patch Changes

- Fix aliasing relation sub queries in select; Fix ordering by selected value

## 0.11.16

### Patch Changes

- Fix selecting nested relations

## 0.11.15

### Patch Changes

- Fix selecting relation pluck with query methods like orderBy

## 0.11.14

### Patch Changes

- Handle releations selects with `JOIN LATERAL` internally
- dfc2b87: Remove ability to select a relation with a string in `select` because it may be confusing

## 0.11.13

### Patch Changes

- Change `createFactory` to `tableFactory` and `ormFactory`; Add factory.buildMany and factory.createMany
- 96504ef: Support `as` in joinLateral relation
- Updated dependencies
  - orchid-core@0.4.5

## 0.11.12

### Patch Changes

- cfdc2bb: Support nested transactions
- Add testTransaction utility for tests
  - orchid-core@0.4.4

## 0.11.11

### Patch Changes

- Rename timestampWithoutTimezone to timestampNoTZ; Add methods for it
- Updated dependencies
  - orchid-core@0.4.4

## 0.11.10

### Patch Changes

- Support joining a relation with a callback
- Updated dependencies
  - orchid-core@0.4.3

## 0.11.9

### Patch Changes

- Make passing this not required when customizing column types
- Updated dependencies
  - orchid-core@0.4.2

## 0.11.8

### Patch Changes

- Fix update method type to accept values by '\_\_inputType' of the column instead of 'type'

## 0.11.7

### Patch Changes

- Support joinLateral

## 0.11.6

### Patch Changes

- Support selecting joined table with alias

## 0.11.5

### Patch Changes

- Change result handling to a sync function as optimization

## 0.11.4

### Patch Changes

- Support selecting full joined record
- Updated dependencies
  - orchid-core@0.4.1

## 0.11.3

### Patch Changes

- Updated dependencies
  - orchid-core@0.4.0

## 0.11.2

### Patch Changes

- Accept string, number, Date in date time columns
- Updated dependencies
  - orchid-core@0.3.1

## 0.11.1

### Patch Changes

- Updated dependencies
  - orchid-core@0.3.0

## 0.11.0

### Minor Changes

- Implicitly pass transaction object by using AsyncLocalStorage

### Patch Changes

- Updated dependencies
  - orchid-core@0.2.0

## 0.10.36

### Patch Changes

- Update dependencies

## 0.10.35

### Patch Changes

- Allow ordering by a sub-query in select

## 0.10.34

### Patch Changes

- Initial support for db views
- Updated dependencies
  - orchid-core@0.1.17

## 0.10.33

### Patch Changes

- Favor timestamptz over timestamp
- Updated dependencies
  - orchid-core@0.1.16

## 0.10.32

### Patch Changes

- Support conditional sub query result

## 0.10.31

### Patch Changes

- Support identity columns
- Updated dependencies
  - orchid-core@0.1.15

## 0.10.30

### Patch Changes

- Simplify current_timestamp, transaction_timestamp() to the equivalent now() in db pull

## 0.10.29

### Patch Changes

- Use gen_random_uuid as a default uuid default
- Updated dependencies
  - orchid-core@0.1.14

## 0.10.28

### Patch Changes

- Type-check required columns in createRaw

## 0.10.27

### Patch Changes

- Support NULLS NOT DISTINCT for unique index

## 0.10.26

### Patch Changes

- Change setting order nulls first/last

## 0.10.25

### Patch Changes

- Ignore undefined where values

## 0.10.24

### Patch Changes

- Remove undefined and void from json schema
- Updated dependencies
  - orchid-core@0.1.13

## 0.10.23

### Patch Changes

- Support db table checks and constraints
- Updated dependencies
  - orchid-core@0.1.12

## 0.10.22

### Patch Changes

- Support schema connection option

## 0.10.21

### Patch Changes

- Improve error classes

## 0.10.20

### Patch Changes

- Fix selecting value in a sub select

## 0.10.19

### Patch Changes

- Improve join arg types
- Updated dependencies
  - orchid-core@0.1.11

## 0.10.18

### Patch Changes

- Improve select and from types

## 0.10.17

### Patch Changes

- Improve onConflict without argument behavior
- Updated dependencies
  - orchid-core@0.1.10

## 0.10.16

### Patch Changes

- Fix generating enum column from db pull to ORM
- Updated dependencies
- Updated dependencies [c8df1f9]
  - orchid-core@0.1.9

## 0.10.15

### Patch Changes

- Support validation error messages
- Updated dependencies
  - orchid-core@0.1.8

## 0.10.14

### Patch Changes

- Fix handling undefined values in foreign key when pulling db
- Updated dependencies
  - orchid-core@0.1.7

## 0.10.13

### Patch Changes

- Support snakeCase option
- Updated dependencies
  - orchid-core@0.1.6

## 0.10.12

### Patch Changes

- Support selecting \*

## 0.10.11

### Patch Changes

- Support runtime default; Add createManyRaw and createManyFrom
- Updated dependencies
  - orchid-core@0.1.5

## 0.10.10

### Patch Changes

- Add citext

## 0.10.9

### Patch Changes

- 8d35851: Handle unsupported types

## 0.10.8

### Patch Changes

- Support domain types
- Updated dependencies
  - orchid-core@0.1.4

## 0.10.7

### Patch Changes

- Support database CHECK validation
- Updated dependencies
  - orchid-core@0.1.3

## 0.10.6

### Patch Changes

- Improve .unique code gen, save migration verion after db pull

## 0.10.5

### Patch Changes

- Support raw in a callback in a select

## 0.10.4

### Patch Changes

- Use readonly for table in the table class

## 0.10.3

### Patch Changes

- 384fbfc: Support enum, array columns in db pull
- Updated dependencies
  - orchid-core@0.1.2

## 0.10.2

### Patch Changes

- Fix creating belongsTo relation when id has no default

## 0.10.1

### Patch Changes

- Updated dependencies
  - orchid-core@0.1.1

## 0.10.0

### Minor Changes

- Move common code into separate orchid-core package

### Patch Changes

- Updated dependencies
  - orchid-core@0.1.0

## 0.9.27

### Patch Changes

- Add `raw` to column types to use in defaults

## 0.9.26

### Patch Changes

- Support join subquery

## 0.9.25

### Patch Changes

- Fix pluck in sub query

## 0.9.24

### Patch Changes

- Fix pluck subquery with empty result

## 0.9.23

### Patch Changes

- Fix returning pluck from sub query

## 0.9.22

### Patch Changes

- Fix returning related records in an extra array

## 0.9.21

### Patch Changes

- Add method $from to orm

## 0.9.20

### Patch Changes

- Fix number column operators

## 0.9.19

### Patch Changes

- Support from(query) with proper result, operators, parsers
- aa92f25: Remove `as` argument from `from` method in favor of specific `as` method

## 0.9.18

### Patch Changes

- Leave only dist in shipped packages

## 0.9.17

### Patch Changes

- Fix sub query columns parsing

## 0.9.16

### Patch Changes

- Store error stack trace in error cause

## 0.9.15

### Patch Changes

- Add createEnum and dropEnum to rake-db

## 0.9.14

### Patch Changes

- Fix TS error when using nullable type in migration

## 0.9.13

### Patch Changes

- Restructure for mysql init

## 0.9.13

### Patch Changes

- Restructure for mysql init

## 0.9.12

### Patch Changes

- Add orCreate method

## 0.9.11

### Patch Changes

- Improve code generation, fix ssl databaseUrl option

## 0.9.10

### Patch Changes

- Add init script

## 0.9.9

### Patch Changes

- Override column types via callback

## 0.9.8

### Patch Changes

- ee1961e: Make columnTypes optional in configs

## 0.9.7

### Patch Changes

- Handle table ordering by foreign key when pulling db

## 0.9.6

### Patch Changes

- Fix import timestamps issue

## 0.9.5

### Patch Changes

- Mix query builder into migration db interface

## 0.9.4

### Patch Changes

- Improve esm support

## 0.9.3

### Patch Changes

- Change package.json exports for esm support

## 0.9.2

### Patch Changes

- Improve pulling db structure

## 0.9.1

### Patch Changes

- Add command for pulling database structure into a migration

## 0.9.0

### Minor Changes

- Change index options: column or expression is required, operator renamed to opclass

### Patch Changes

- f1cd5db: Handle multiple indexes and foreignKeys of the column

## 0.8.5

### Patch Changes

- Change inner aspects of columns

## 0.8.4

### Patch Changes

- Add --code cli argument to rake-db
- Improve codegen

## 0.8.3

### Patch Changes

- Fix export

## 0.8.2

### Patch Changes

- Add code generator to change project files after migrations

## 0.8.1

### Patch Changes

- Add ability to convert columns to code

## 0.8.0

### Minor Changes

- 3f25b4d: Rename all model words to table words, because all models here are not models in OOP meaning

## 0.7.13

### Patch Changes

- Refactor create and update of relations

## 0.7.12

### Patch Changes

- Improve usability of raw SQL

## 0.7.11

### Patch Changes

- Allow to open connections after closing

## 0.7.10

### Patch Changes

- Fix incrorrect order on queries for automatic wrapping into transaction

## 0.7.9

### Patch Changes

- Set proper stack trace on errors

## 0.7.8

### Patch Changes

- Change connectionString to databaseURL option, add ssl option

## 0.7.7

### Patch Changes

- Change QueryError implemetation details

## 0.7.6

### Patch Changes

- Remove force flag from update and delete in favor of empty where

## 0.7.5

### Patch Changes

- Make text operators case insensitive by default

## 0.7.4

### Patch Changes

- Update homepage link in package.json

## 0.7.3

### Patch Changes

- Add required min and max parameters to text column

## 0.7.2

### Patch Changes

- 9b8b3d5: Prefix unique columns with sequences in test factory

## 0.7.1

### Patch Changes

- Handle tables without primary key

## 0.7.0

### Minor Changes

- 883c3e4: Add changeset
