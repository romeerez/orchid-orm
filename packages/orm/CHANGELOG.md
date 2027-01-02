# orchid-orm

## 1.79.4

### Patch Changes

- 9a113023: Fix `db g` failing with "SAVEPOINT can only be used in transaction blocks" when a view from the code exists in the database (#1251)
- 4fcd3e9d: Create views after the tables and columns that they read in generated migrations (#1252)

  Views are created in the order of the `views` option. If a view reads another view, list it after that view.

- e6a35231: Recreate views in generated migrations when they block dropping a column or changing its type (#1252)

  If recreating the view would lose something that isn't defined in the code, such as a trigger, `db g` stops with an error that names the reason.

- ee393db9: Fix rolling back generated migrations that drop or recreate a view (#1252)

  Migrations generated earlier can have wrong options in `dropView`. Before rolling them back, check that the options match the dropped view, especially `securityInvoker`: it is enabled when omitted.

- Updated dependencies [4fcd3e9d]
- Updated dependencies [e6a35231]
- Updated dependencies [ee393db9]
  - rake-db@2.37.76

## 1.79.3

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
- Updated dependencies [10d1a12d]
- Updated dependencies [10d1a12d]
- Updated dependencies [1310fd07]
- Updated dependencies [62488ea6]
- Updated dependencies [10d1a12d]
- Updated dependencies [8a5d970d]
- Updated dependencies [3c038bd7]
- Updated dependencies [10d1a12d]
- Updated dependencies [0ac4cd5f]
- Updated dependencies [a9fe0af1]
- Updated dependencies [23f380a4]
- Updated dependencies [23f380a4]
  - pqb@0.73.63
  - rake-db@2.37.75

## 1.79.2

### Patch Changes

- 091b90b2: Security: treat plain objects passed as column values to `create`, `insert`, and `update` as data, even when they resemble internal SQL expressions
- 9f541e60: Fix after-commit hooks: don't run those of a nested `$transaction` that was rolled back, and don't lose those added inside `$withOptions` (#1208, #1204, #1006)
- 2174ceee: Security: don't treat undocumented `ON`, `EXISTS`, and `SEARCH` keys of a plain object as internal conditions in `where`
- 94cc35fc: Security: don't treat plain objects, such as parsed JSON, as sub-queries in `where` conditions and operators
- 8b2c7512: Security: throw on a non-empty invalid sort direction in `order`, `search`, window functions, and aggregates
- Updated dependencies [091b90b2]
- Updated dependencies [9f541e60]
- Updated dependencies [2174ceee]
- Updated dependencies [94cc35fc]
- Updated dependencies [8b2c7512]
  - pqb@0.73.62
  - rake-db@2.37.74

## 1.79.1

### Patch Changes

- d112a43f: Preserve the original query error when `$transaction` with `role` fails inside a test transaction, instead of reporting `current transaction is aborted` (#1037)
- 7818b3e0: Export `OrchidOrmError`, `AfterCommitError`, `AfterCommitErrorResult`, `TransactionEndedError`, `MoreThanOneRowError`, and `UnhandledTypeError` (#935)
- 04c282d3: Reject `$transaction` and don't run its after-commit hooks when PostgreSQL did not commit it: when `COMMIT` fails with `postgres-js`, for example, because of a deferred constraint, and with any driver when the callback catches the error of a failed query using `try/catch`. Code that silently lost data this way now receives an error, which can be the new `TransactionRolledBackError` (#931)
- Updated dependencies [d112a43f]
- Updated dependencies [7818b3e0]
- Updated dependencies [04c282d3]
  - pqb@0.73.61
  - rake-db@2.37.73

## 1.79.0

### Minor Changes

- b7bb656e: Run hooks registered in `init` for writes through relations: nested `create`, `update`, and `delete`, `queryRelated`, and `chain`. Reads with `queryRelated` and `chain` run `beforeQuery` and `afterQuery` (#952)

  Fix `union`, `intersect`, and `except` in a query that runs `after` hooks of a write: they failed, or saved the record but returned wrong data (#1127)

  Fix `get` and `pluck` of an unnamed SQL expression in a query that runs `after` hooks of a sub-query: the value was lost, and `undefined` was returned instead (#1134)

  Fix `json()` of a query that returns several columns and has a sub-query with `after` hooks in `where` or `select`: it failed with `each UNION query must have the same number of columns` (#952)

  Fix `each UNION query must have the same number of columns` when a query selects `'*'` together with a value under a new name, and it deletes a record or has a sub-query with `after` hooks in `where` or in its data (#1160)

  Fix `create` and `update` that return all columns and have nested writes: they could fail with `each UNION query must have the same number of columns` when the main table has columns in the database that are not defined in the code (#952)

### Patch Changes

- f167fb5d: Fix `delete` ignoring `find` and other conditions when a `join` has raw SQL with `OR` (#1176)
- f8b59663: Fix `delete` removing all records when it selects a relation and conditions are empty (#1162)
- cb026d0f: Fix `delete` that selects a relation: it could delete the wrong record after a similar query selected the primary key under another name (#1163), or when it selected a runtime computed column of a joined table (#1168). It also returned extra columns, and passed wrong values to `afterDelete` hooks (#1120)

  Fix missing values of runtime computed columns that the main query selects under the name of another column (#1120)

- c0c41030: Fix `delete` removing extra records when it selects a relation and the primary key has `selectSql` (#1170)
- b2a9954b: Fix `after` hooks of sub-queries: call a function shared by several tables or operations for each of them, and pass only the records of the sub-queries that have the hook (#988, #1187)
- a66f7508: Fix wrong values when names in `select` overlap with columns that `after` hooks or runtime computed columns require (#1121, #1151)
- 8e3d0bf2: Fix extra and missing columns in the result of a query that has a sub-query (#1109)
- d23a21d1: Fix skipped `parse` of a column selected with `get` or `pluck` when an `after` hook requires columns, and of `pluck` with the Bun adapter (#1104)
- 933c0b52: Fix setting an already connected `hasOne` record with a non-nullable foreign key when the related table has a primary key without `selectSql` (#1108)
- 2480f9f1: Fix `setOnUpdate`, `setOnCreate`, and `before` hooks with `set` applying values only to the first of several nested writes to the same table (#1113)
- Updated dependencies [f167fb5d]
- Updated dependencies [f8b59663]
- Updated dependencies [cb026d0f]
- Updated dependencies [c0c41030]
- Updated dependencies [b2a9954b]
- Updated dependencies [b7bb656e]
- Updated dependencies [a66f7508]
- Updated dependencies [8e3d0bf2]
- Updated dependencies [d23a21d1]
- Updated dependencies [2480f9f1]
  - pqb@0.73.60
  - rake-db@2.37.72

## 1.78.71

### Patch Changes

- ad51bb94: Fix `date` columns returned with a time, and errors when reading `null` or nested dates and timestamps, with the Bun adapter (#953)
- 98505c21: Call `before` hooks of deeply nested sub-queries with the query of their own table, so `set` no longer sets values in the wrong table (#996)
- 334bf00f: Fix `updateMany`, `updateManyOptional`, and `joinData` failing for enum and array columns (#950)
- 12dad519: Fix `updateMany` saving values to the wrong columns when records have a different order of keys (#1098)
- d7c46bc7: Fix when hooks of sub-queries run and which values they get in `upsert`, `orCreate`, `queryRelated`, and queries that select a relation (#997, #998, #1013, #1014, #1086), and fix invalid SQL of hooks with `createOneFrom`, `createManyFrom`, `selectSql`, and more than 50 sub-queries or columns (#999, #1000, #1061, #1062, #1080, #1081). Fix repeated runs of `create` and `update` queries that select a relation (#1095), and of prepared `orCreate` and `upsert` (#1027)
- b3113682: Fix `create` swapping values of columns with a runtime `default` and columns set by `setOnCreate` or a `before` hook (#964)
- 725304ad: Fix `$transaction` inside `$withOptions` running its queries outside of the transaction (#803)
- Updated dependencies [ad51bb94]
- Updated dependencies [98505c21]
- Updated dependencies [334bf00f]
- Updated dependencies [12dad519]
- Updated dependencies [d7c46bc7]
- Updated dependencies [b3113682]
- Updated dependencies [725304ad]
  - pqb@0.73.59
  - rake-db@2.37.71

## 1.78.70

### Patch Changes

- fa0dbe90: Fix `OR` conditions bypassing other conditions in `join`, `whereExists`, `delete` with `join`, and `updateFrom` (#956)
- d2746e6c: Fix migration generation for column type changes such as `integer` to `boolean` and `uuid` to `text` (#962)
- 77329b0a: Fix values from `before` hooks leaking between runs of the same query (#1008)
- ccb1bd80: Fix running the same `update` query again after a run with nothing to set (#1025)
- 4d82c659: Reject queries that start after their transaction has ended, for example because of a missing `await`, instead of running them outside of it (#1009)
- d46ada40: Fix invalid SQL of `join`, `whereExists`, and `updateFrom` with an object of several columns (#1038)
- eeae885b: Fix nested `$transaction` ignoring its `role` and `setConfig` outside of test transactions (#808)
- e240d142: Fix `join` and `whereExists` comparing arrays instead of columns in a sub-query selected with `get` or `getOptional` (#948)
- fe597079: Fix migration generation when recreating a renamed column or an array column (#1015)
- 77cd4a7b: Fix running the same `insert` or `create` query more than once when a column has a runtime `default` (#1024)
- 2e88bf7c: Fix `role` and `setConfig` of `$withOptions` inside a transaction affecting other queries, and not applying to some caught mutations (#1034)
- Updated dependencies [fa0dbe90]
- Updated dependencies [d2746e6c]
- Updated dependencies [77329b0a]
- Updated dependencies [ccb1bd80]
- Updated dependencies [4d82c659]
- Updated dependencies [d46ada40]
- Updated dependencies [eeae885b]
- Updated dependencies [e240d142]
- Updated dependencies [77cd4a7b]
- Updated dependencies [2e88bf7c]
  - pqb@0.73.58
  - rake-db@2.37.70

## 1.78.69

### Patch Changes

- efd66488: Fix nested `get`, `getOptional`, and `pluck` returning `'{'` for enums and other types whose arrays the driver returns as text (#949)
- f10fcd62: Fix `transaction: 'per-migration'` applying a migration but failing to save its version on postgres.js v4 and Bun (#1003)
- Updated dependencies [efd66488]
- Updated dependencies [f10fcd62]
  - pqb@0.73.57
  - rake-db@2.37.69

## 1.78.68

### Patch Changes

- 153e011a: Fix escaping of SQL in generated migrations and `db pull` (#966)
- Updated dependencies [153e011a]
  - pqb@0.73.56
  - rake-db@2.37.68

## 1.78.67

### Patch Changes

- 0c95b4af: Fix migration generation for tables with schema-qualified enum or domain columns (#951)

## 1.78.66

### Patch Changes

- ad0a054b: Fix updates that only change related records (#947)
- Updated dependencies [ad0a054b]
  - pqb@0.73.55
  - rake-db@2.37.67

## 1.78.65

### Patch Changes

- dc069e4f: Fix after-update and after-save hooks on empty updates (#944)
- Updated dependencies [dc069e4f]
  - pqb@0.73.54
  - rake-db@2.37.66

## 1.78.64

### Patch Changes

- e8aad9b6: Fix selecting from a CTE built on a table with after hooks (#943)
- Updated dependencies [e8aad9b6]
  - pqb@0.73.53
  - rake-db@2.37.65

## 1.78.63

### Patch Changes

- Updated dependencies [959a6e31]
  - pqb@0.73.52
  - rake-db@2.37.64

## 1.78.62

### Patch Changes

- Updated dependencies [0c5f08f4]
  - pqb@0.73.51
  - rake-db@2.37.63

## 1.78.61

### Patch Changes

- c02fcf62: Export `AdapterClass` and the `Adapter` type from `pqb` and `orchid-orm`, and the driver adapter option types `PostgresJsAdapterOptions`, `NodePostgresAdapterOptions`, `BunAdapterOptions` from the driver-specific `orchid-orm` paths
- Updated dependencies [c02fcf62]
  - pqb@0.73.50
  - rake-db@2.37.62

## 1.78.60

### Patch Changes

- 1e5494b1: Support declaring columns in `fromSql` to get a typed query usable as a table in `join`, `whereExists`, `whereIn`, and sub-queries. Fix `whereExists` resolving a column selected under an alias as a table column (#902)
- Updated dependencies [1e5494b1]
  - pqb@0.73.49
  - rake-db@2.37.61

## 1.78.59

### Patch Changes

- 3dc66156: Fix `withSql` referencing a shape column with `name()` by its name instead of the key the CTE declares (#903)
- Updated dependencies [3dc66156]
  - pqb@0.73.48
  - rake-db@2.37.60

## 1.78.58

### Patch Changes

- 027395f9: Fix `join` and `leftJoin` throwing for a query built with `fromSql` (#901)
- Updated dependencies [027395f9]
  - pqb@0.73.47
  - rake-db@2.37.59

## 1.78.57

### Patch Changes

- a8ce6e4c: Support a function returning a query as the first argument of `joinLateral` and `leftJoinLateral` (#900)
- Updated dependencies [a8ce6e4c]
  - pqb@0.73.46
  - rake-db@2.37.58

## 1.78.56

### Patch Changes

- 9256cbbb: Reduce parser-map copying when selecting multiple plain columns in one call.
- Updated dependencies [9256cbbb]
  - pqb@0.73.45
  - rake-db@2.37.57

## 1.78.55

### Patch Changes

- f12b4b21: Avoid unnecessary traversal of scalar `where` values when building queries
- Updated dependencies [f12b4b21]
  - pqb@0.73.44
  - rake-db@2.37.56

## 1.78.54

### Patch Changes

- cc3cc636: Make tables of an ORM bound to an existing `db` inherit its `log`, `logger`, and `autoPreparedStatements` options (#890)
- Updated dependencies [cc3cc636]
  - pqb@0.73.43
  - rake-db@2.37.55

## 1.78.53

### Patch Changes

- d2b8fff0: Fix repeated queries with CTE hooks under `autoPreparedStatements` with postgres.js (#889)
- Updated dependencies [d2b8fff0]
  - pqb@0.73.42
  - rake-db@2.37.54

## 1.78.52

### Patch Changes

- 40bb77a1: Fix dynamic `schema` functions being called during ORM initialization instead of only when building queries (#762)
- Updated dependencies [40bb77a1]
  - pqb@0.73.41
  - rake-db@2.37.53

## 1.78.51

### Patch Changes

- 66b12d2f: Fix `jsonSet`, `jsonReplace`, `jsonInsert`, and `jsonRemove` for path keys containing special characters (#883)
- Updated dependencies [66b12d2f]
  - pqb@0.73.40
  - rake-db@2.37.52

## 1.78.50

### Patch Changes

- 00cb6a5e: Fix `limit(0)` to add `LIMIT 0` instead of returning all records (#883)
- Updated dependencies [00cb6a5e]
  - pqb@0.73.39
  - rake-db@2.37.51

## 1.78.49

### Patch Changes

- 075b87a5: Fix SQL injection through column names containing double quotes, such as dynamic `order()` fields (#881).
- Updated dependencies [075b87a5]
  - pqb@0.73.38
  - rake-db@2.37.50

## 1.78.48

### Patch Changes

- d69524f2: Fix merging relation value subqueries with different parameter values (#876)
- Updated dependencies [d69524f2]
  - pqb@0.73.37
  - rake-db@2.37.49

## 1.78.47

### Patch Changes

- 01112c37: Fix `chain` queries over direct relations when using `as` or repeating a relation (#864)
- Updated dependencies [01112c37]
  - pqb@0.73.36
  - rake-db@2.37.48

## 1.78.46

### Patch Changes

- 37aadf61: Support postgres.js v4, and limit the `postgres` peer dependency to v3 and v4
- Updated dependencies [37aadf61]
  - pqb@0.73.35
  - rake-db@2.37.47

## 1.78.45

### Patch Changes

- f8e0758d: Fill `column`, `dataType`, `internalPosition`, and `internalQuery` of query errors under postgres.js, as under node-postgres and Bun
- Updated dependencies [f8e0758d]
  - pqb@0.73.34
  - rake-db@2.37.46

## 1.78.44

### Patch Changes

- d704a9d6: Fix `delete` and `update` with an empty `notIn` list changing all records instead of throwing (#847)
- Updated dependencies [d704a9d6]
  - pqb@0.73.33
  - rake-db@2.37.45

## 1.78.43

### Patch Changes

- 05792472: Fix nested `belongsTo` `delete` and `upsert` failing in a `chain` query or a query with `as`, and ignoring `withSchema` and the scopes of the query (#849)

## 1.78.42

### Patch Changes

- 378c6807: Fix an empty list in `whereNotIn`, `orWhereIn`, `orWhereNotIn`, or `whereIn` with `orWhere` matching no records, which made `orCreate` and `upsert` insert duplicates (#842). Fix `create` and other insert methods after an empty `whereIn` inserting nothing (#841)
- Updated dependencies [378c6807]
  - pqb@0.73.32
  - rake-db@2.37.44

## 1.78.41

### Patch Changes

- 5dba66b0: Fix `then` and `catch` of a `none` query losing the result or the error (#858)
- Updated dependencies [5dba66b0]
  - pqb@0.73.31
  - rake-db@2.37.43

## 1.78.40

### Patch Changes

- bf826cbe: Fix `orWhere` bypassing relation conditions and `clear('where')` removing them (#845)
- Updated dependencies [bf826cbe]
- Updated dependencies [bf826cbe]
  - pqb@0.73.30
  - rake-db@2.37.42

## 1.78.39

### Patch Changes

- 88adcf80: Fix `orCreate` and `upsert` of a `none` query: create the record instead of resolving without creating it (#839)
- Updated dependencies [88adcf80]
  - pqb@0.73.29
  - rake-db@2.37.41

## 1.78.38

### Patch Changes

- a1e9c8c1: Fix aggregates of a `none` query: return `0` for `count` and `null` for other aggregates instead of throwing `NotFoundError` (#827)
- Updated dependencies [a1e9c8c1]
  - pqb@0.73.28
  - rake-db@2.37.40

## 1.78.37

### Patch Changes

- 3df6576c: Fix `get` and `getOptional` of an aggregate sub-query inside `select` when the record is not found (#832)
- Updated dependencies [3df6576c]
  - pqb@0.73.27
  - rake-db@2.37.39

## 1.78.36

### Patch Changes

- 0a160f3c: Block the database adapter when a test transaction is rolled back while a transaction started inside it is still open (#798)
- Updated dependencies [0a160f3c]
  - pqb@0.73.26
  - rake-db@2.37.38

## 1.78.35

### Patch Changes

- ed3d58ad: Fix `get` and `getOptional` with a sub-query callback when selected inside `select` (#820), and when called on a relation (#821).
- Updated dependencies [ed3d58ad]
  - pqb@0.73.25
  - rake-db@2.37.37

## 1.78.34

### Patch Changes

- 3c6f3286: Fix a test transaction rollback hanging after a caught create or update that selects a relation (#798)
- Updated dependencies [3c6f3286]
  - pqb@0.73.24
  - rake-db@2.37.36

## 1.78.33

### Patch Changes

- b3c1f3b3: Wait for after-commit hooks before rolling back a test transaction (#798)
- Updated dependencies [b3c1f3b3]
  - pqb@0.73.23
  - rake-db@2.37.35

## 1.78.32

### Patch Changes

- 615648f0: Add the `teardownTimeout` option to `testTransaction.hooks`: a rollback or a close that doesn't end in time rejects and blocks the database adapter, so that the test run fails instead of waiting behind a stuck teardown (#798).
- Updated dependencies [615648f0]
  - pqb@0.73.22
  - rake-db@2.37.34

## 1.78.31

### Patch Changes

- afdd377a: Block the database adapter after a test transaction is rolled back together with open inner ones, so that the following tests that use it fail instead of running without isolation (#798).
- Updated dependencies [afdd377a]
  - pqb@0.73.21
  - rake-db@2.37.33

## 1.78.30

### Patch Changes

- 68230ddb: Fix test transactions failing when instances share an adapter and roll back their test transactions out of order (#798).
- Updated dependencies [68230ddb]
  - pqb@0.73.20
  - rake-db@2.37.32

## 1.78.29

### Patch Changes

- 64a0ecef: Give savepoints unique names, so that a test transaction rolls back to its own savepoint when a transaction of another instance sharing the adapter is still open inside it (#798).
- Updated dependencies [64a0ecef]
  - pqb@0.73.19
  - rake-db@2.37.31

## 1.78.28

### Patch Changes

- 22406461: Wait for running queries before rolling back a test transaction, and reject queries of a `$withOptions` callback that outlived the outermost one (#798).
- Updated dependencies [22406461]
  - pqb@0.73.18
  - rake-db@2.37.30

## 1.78.27

### Patch Changes

- 4971f33a: `testTransaction.start` cancelled by `rollback` or by its `signal` while waiting for the previous test transaction to roll back rejects at once (#798).
- Updated dependencies [4971f33a]
  - pqb@0.73.17
  - rake-db@2.37.29

## 1.78.26

### Patch Changes

- 438b8044: Keep the transaction usable after catching an error of `insertMany` or `createMany` split into several queries.
- Updated dependencies [438b8044]
  - pqb@0.73.16
  - rake-db@2.37.28

## 1.78.25

### Patch Changes

- e2f935cc: Added `testTransaction.hooks` for test hooks that may time out: their `rollback` and `close` end the test transaction of their own `start`. `testTransaction.start` resolves with the started transaction, and accepts a `signal` to cancel the start (#798).
- Updated dependencies [e2f935cc]
- Updated dependencies [e2f935cc]
  - pqb@0.73.15
  - rake-db@2.37.27

## 1.78.24

### Patch Changes

- Updated dependencies [4ca0271e]
  - pqb@0.73.14
  - rake-db@2.37.26

## 1.78.23

### Patch Changes

- Updated dependencies [f660fb8e]
- Updated dependencies [f660fb8e]
- Updated dependencies [f660fb8e]
  - pqb@0.73.13
  - rake-db@2.37.25

## 1.78.22

### Patch Changes

- Updated dependencies [5d6f778e]
  - pqb@0.73.12
  - rake-db@2.37.24

## 1.78.21

### Patch Changes

- aac8573f: Preserve joins inside `whereExists` and `whereNotExists`, including joins added by query helpers in relation subqueries.
- Updated dependencies [aac8573f]
  - pqb@0.73.11
  - rake-db@2.37.23

## 1.78.20

### Patch Changes

- 7ad9a5b1: Fix `where` conditions, `create`, `update`, and `delete` when a relation is selected under the key of a table column.
- Updated dependencies [7ad9a5b1]
  - pqb@0.73.10
  - rake-db@2.37.22

## 1.78.19

### Patch Changes

- 04f52ca2: Fix `where` conditions and relation selects when a value is selected under the key of a table column.
- 04f52ca2: Fix selecting relations after `create` and `update` when the primary key column has a parser.
- Updated dependencies [04f52ca2]
- Updated dependencies [04f52ca2]
  - pqb@0.73.9
  - rake-db@2.37.21

## 1.78.18

### Patch Changes

- 4c2070a0: Fix selecting a joined table as JSON to exclude columns with `select(false)`.
- Updated dependencies [4c2070a0]
  - pqb@0.73.8
  - rake-db@2.37.20

## 1.78.17

### Patch Changes

- Updated dependencies [10485415]
  - rake-db@2.37.19

## 1.78.16

### Patch Changes

- Updated dependencies [e1d0a44f]
  - rake-db@2.37.18

## 1.78.15

### Patch Changes

- Updated dependencies [01850050]
  - rake-db@2.37.17

## 1.78.14

### Patch Changes

- 27ea1e0a: Fix selecting `sql.val` expressions in nested relations and derived tables.
- Updated dependencies [27ea1e0a]
  - pqb@0.73.7
  - rake-db@2.37.16

## 1.78.13

### Patch Changes

- ccdf072b: Add `--rename`, `--create`, and `--recreate` flags to answer migration generator questions. If questions remain unanswered without a terminal or with `--non-interactive`, the command lists them with the flags to answer them and writes no migration (#777)

## 1.78.12

### Patch Changes

- Updated dependencies [276ba0e0]
  - rake-db@2.37.15

## 1.78.11

### Patch Changes

- Updated dependencies [9c038406]
  - rake-db@2.37.14

## 1.78.10

### Patch Changes

- Updated dependencies [6f94181e]
  - rake-db@2.37.13

## 1.78.9

### Patch Changes

- 66424a72: Fix migration generator failing on global default privileges when not connected as `postgres` (#769)
- Updated dependencies [66424a72]
  - rake-db@2.37.12

## 1.78.8

### Patch Changes

- 70d44750: Fix migration generator trying to drop the bootstrap superuser when it isn't named `postgres` (#766)
- Updated dependencies [70d44750]
  - rake-db@2.37.11

## 1.78.7

### Patch Changes

- Updated dependencies [9dc6f7db]
  - pqb@0.73.6
  - rake-db@2.37.10

## 1.78.6

### Patch Changes

- Updated dependencies [770ebf1a]
  - pqb@0.73.5
  - rake-db@2.37.9

## 1.78.5

### Patch Changes

- 81167bf4: Add reusable `db.$prepare` queries with adapter-level prepared statement support (#486)
- 8fa3cce6: Add `sql.val` support to `$select` (#745)
- 29d4b0ae: Fix scalar queries after selecting a taken relation or a deduplicated relation
  value (#747)
- 8feed8cf: Fix using `.chain()` in `db.$select` (#745)
- Updated dependencies [81167bf4]
- Updated dependencies [8fa3cce6]
- Updated dependencies [29d4b0ae]
- Updated dependencies [8feed8cf]
  - pqb@0.73.4
  - rake-db@2.37.8

## 1.78.4

### Patch Changes

- Updated dependencies [2ae6d24d]
  - pqb@0.73.3
  - rake-db@2.37.7

## 1.78.3

### Patch Changes

- 0e0030b1: Optimize has-many and has-and-belongs-to-many connect and connectOrCreate when creating too many records

## 1.78.2

### Patch Changes

- 6fb601f1: Log savepoint queries (#741)
- d11ce222: Add defineTable extensions and factory table defaults (#744)
- 38349cc4: Add `$select` for batching independent selections into one query (#742)
- Updated dependencies [6fb601f1]
  - rake-db@2.37.6
  - pqb@0.73.2

## 1.78.1

### Patch Changes

- 12d38d16: Fix belongsTo nested create type guard
- Updated dependencies [12d38d16]
  - pqb@0.73.1
  - rake-db@2.37.5

## 1.78.0

### Minor Changes

- 2c14e41e: Optimize and slightly change HABTM and hasMany operations in nested update/create (#87).

  Nested `hasMany` and `hasAndBelongsToMany` creates and updates can combine supported operations; updates accept multiple update groups and nested upserts.
  Parent upsert branches support the respective nested operations, and nested updates respect relation connections changed in the same payload.

### Patch Changes

- Updated dependencies [2c14e41e]
  - pqb@0.73.0
  - rake-db@2.37.4

## 1.77.3

### Patch Changes

- f4f4c32b: Fix `uuid().primaryKey()` to be marked as having a default on TS level (#740)
- Updated dependencies [39566098]
- Updated dependencies [f4f4c32b]
  - pqb@0.72.3
  - rake-db@2.37.3

## 1.77.2

### Patch Changes

- ac3dfbdf: Add `brand` for branded types for columns (#734)
- Updated dependencies [ac3dfbdf]
  - pqb@0.72.2
  - rake-db@2.37.2

## 1.77.1

### Patch Changes

- 3fae4dba: Fix joinLateral nested select selection of the joined `table.*` (#738)
- Updated dependencies [3fae4dba]
  - pqb@0.72.1
  - rake-db@2.37.1

## 1.77.0

### Minor Changes

- 5fb41dcd: Introducing new function-style table design (#401)

### Patch Changes

- Updated dependencies [5fb41dcd]
  - rake-db@2.37.0
  - pqb@0.72.0

## 1.76.5

### Patch Changes

- Updated dependencies [76097ede]
  - pqb@0.71.4
  - rake-db@2.36.19

## 1.76.4

### Patch Changes

- 966848d5: Prevent ref expressions from applying result parsers and transforms inherited from their source query (#735)
- Updated dependencies [966848d5]
  - pqb@0.71.3
  - rake-db@2.36.18

## 1.76.3

### Patch Changes

- f55dadd7: Fix array default handling in migrations generator (#732)
- Updated dependencies [f55dadd7]
- Updated dependencies [4d9b9266]
- Updated dependencies [8eac98fc]
  - rake-db@2.36.17
  - pqb@0.71.2

## 1.76.2

### Patch Changes

- 2bac7b53: Fix a bug in nested selects for optional data (#730)
- fddef227: Add support for deferrable unique constraints across unique declaration APIs and migration generation (#729)
- Updated dependencies [2bac7b53]
- Updated dependencies [fddef227]
  - pqb@0.71.1
  - rake-db@2.36.16

## 1.76.1

### Patch Changes

- f82a88e4: Fix scopes being incorrectly applied when joining a relation (includeDeleted() did not work) (#728)

## 1.76.0

### Minor Changes

- 076fb491: Add `nameInDb` for table and view database relation names, and derive table names from `snakeCase` by default when it is enabled (#401)

### Patch Changes

- Updated dependencies [076fb491]
  - pqb@0.71.0
  - rake-db@2.36.15

## 1.75.0

### Minor Changes

- 95bd76be: Rename `join()` (the one without arguments) to `require()`: it serves a purpose to require related records to be present (#724)

### Patch Changes

- f48afe4a: `belongsTo` is no longer `required` by default if the relation has soft delete enabled (#420)
- Updated dependencies [3a8de4ee]
- Updated dependencies [0767f515]
- Updated dependencies [95bd76be]
  - pqb@0.70.0
  - rake-db@2.36.14

## 1.74.0

### Minor Changes

- 52eb904e: Return null for nested-selected null values, undefined for not found (#722)

### Patch Changes

- Updated dependencies [37f3c7f2]
- Updated dependencies [52eb904e]
- Updated dependencies [69fe4742]
  - rake-db@2.36.13
  - pqb@0.69.0

## 1.73.1

### Patch Changes

- 97716c73: Add null-safe `isDistinctFrom` and `isNotDistinctFrom` condition operators that compile to Postgres `IS DISTINCT FROM` and `IS NOT DISTINCT FROM` comparisons. These operators make nullable column filtering available without manual `OR NULL` workarounds. (#723)
- Updated dependencies [97716c73]
  - pqb@0.68.1
  - rake-db@2.36.12

## 1.73.0

### Minor Changes

- d5297f38: Infer `belongsTo` requiredness from local column nullability when `required` is omitted, so non-nullable foreign keys behave as required relations by default (#420)

### Patch Changes

- 87ab0e84: Add `sql.join` for composing safe SQL lists from values and expressions
- Updated dependencies [87ab0e84]
- Updated dependencies [d5297f38]
- Updated dependencies [8bf9c067]
  - pqb@0.68.0
  - rake-db@2.36.11

## 1.72.11

### Patch Changes

- Updated dependencies [ccba1514]
  - pqb@0.67.7
  - rake-db@2.36.10

## 1.72.10

### Patch Changes

- Updated dependencies [24729470]
  - rake-db@2.36.9

## 1.72.9

### Patch Changes

- d052e1f1: Add `generatorIgnore = true` on table and view class definitions to keep them queryable while excluding their DDL from generated migrations (#716)
- 1dd28a33: Support ORM query builders as regular view definitions for generated migrations (#717)
- Updated dependencies [d052e1f1]
- Updated dependencies [1dd28a33]
  - pqb@0.67.6
  - rake-db@2.36.8

## 1.72.8

### Patch Changes

- 54271234: Add first-class regular PostgreSQL view definitions to Orchid ORM with `$views`, relation support, and opt-in migration generation (#360)
- 54271234: Add first-class materialized view definitions, migration generation, and refresh helpers (#360)
- 54271234: Add materialized view migration helpers, pull support, generated migrations, and docs (#360)
- Updated dependencies [54271234]
- Updated dependencies [54271234]
- Updated dependencies [54271234]
  - pqb@0.67.5
  - rake-db@2.36.7

## 1.72.7

### Patch Changes

- 4bc6e486: Add `selectSql` for column read projections without changing create and update behavior (#414)
- Updated dependencies [4bc6e486]
  - pqb@0.67.4
  - rake-db@2.36.6

## 1.72.6

### Patch Changes

- 2f2d4fb3: Support nested upsert in update of hasMany and hasAndBelongsToMany relations (#385)
- Updated dependencies [2f2d4fb3]
  - rake-db@2.36.5
  - pqb@0.67.3

## 1.72.5

### Patch Changes

- 7eed82af: Support renaming enum values in migration generator (#715)
- Updated dependencies [7eed82af]
  - rake-db@2.36.4

## 1.72.4

### Patch Changes

- 3b63b4af: Add type-level read-only table support that keeps read queries available while gating mutation APIs and relation actions that would mutate read-only tables (#360)
- Updated dependencies [3b63b4af]
  - pqb@0.67.2
  - rake-db@2.36.3

## 1.72.3

### Patch Changes

- Updated dependencies [8648dd79]
  - rake-db@2.36.2

## 1.72.2

### Patch Changes

- 69a881b3: Allow `get`, `getOptional`, and `pluck` to accept query-aware callbacks that return SQL expressions or single-value queries. This matches scalar selection behavior with existing `select` callback semantics, including relation scalar queries and expression helpers such as `q.ref` and `q.column` (#709)
- Updated dependencies [69a881b3]
  - pqb@0.67.1
  - rake-db@2.36.1

## 1.72.1

### Patch Changes

- 46349210: Expose static table names on helpers returned by `bundleOrchidORMTables` while keeping bundled table entries non-queryable (#707)

## 1.72.0

### Minor Changes

- 8af75160: Bun SQL support (#601)

### Patch Changes

- Updated dependencies [8af75160]
  - rake-db@2.36.0
  - pqb@0.67.0

## 1.71.1

### Patch Changes

- c677743f: Fix build process to compile package dependencies first to properly resolve d.ts types (#711)
- Updated dependencies [c677743f]
  - pqb@0.66.8
  - rake-db@2.35.1

## 1.71.0

### Minor Changes

- 138c9b57: Default rake-db `createView` to `securityInvoker: true` so views over RLS-managed tables use caller permissions and caller policies unless explicitly opted out with `securityInvoker: false` (#611)

### Patch Changes

- 67530de1: Fix table `as` alias to be properly use in `where` callback (#710)
- 0c7f752f: Require at least one permissive table RLS policy and default omitted `force` to `true` in Orchid (#611)
- 693c7c81: Add typed PostgreSQL grant and revoke support across ORM metadata, rake-db migrations, generated migration reconciliation, and table-local grant declarations (#611)
- 8d29f90f: Fix `queryHelper.table` to be present at runtime, rename queryHelper `args` and `result` to be prefixed with \_\_ as they are type-only (#712)
- 6b9ea510: Add row-level security policy support for migrations, introspection, and generated migration output (#611)
- Updated dependencies [67530de1]
- Updated dependencies [a0be9a3c]
- Updated dependencies [0c7f752f]
- Updated dependencies [138c9b57]
- Updated dependencies [693c7c81]
- Updated dependencies [8d29f90f]
- Updated dependencies [6b9ea510]
  - pqb@0.66.7
  - rake-db@2.35.0

## 1.70.1

### Patch Changes

- dffaed9b: Fix selecting relation (had a bug for required belongsTo relation) when deleting a record (#708)
- 9b7064e0: Fix `makeHelper` of the unbound orm to have proper typing (#706)
- Updated dependencies [dffaed9b]
  - pqb@0.66.6
  - rake-db@2.34.1

## 1.70.0

### Minor Changes

- 2da5fa37: Support standalone change helpers in migrations, so constraints and indexes can be added, dropped, or changed with concise forms like `t.add(t.foreignKey(...))` and `t.drop(t.index(...))`. The old `t.noForeignKey()` helper was removed. (#705)

### Patch Changes

- 31a98562: Fix typing of QueryHelperResult to support unbound orm tables (#705)
- Updated dependencies [2da5fa37]
- Updated dependencies [31a98562]
  - rake-db@2.34.0
  - pqb@0.66.5

## 1.69.5

### Patch Changes

- 8d98a8a0: Fix savepoint handling for postgres-js: rolled back savepoint used to rollback the transaction, now it won't (#702)
- Updated dependencies [8d98a8a0]
  - rake-db@2.33.12
  - pqb@0.66.4

## 1.69.4

### Patch Changes

- Updated dependencies [12bfa1a0]
  - rake-db@2.33.11

## 1.69.3

### Patch Changes

- Updated dependencies [face9a1f]
  - pqb@0.66.3
  - rake-db@2.33.10

## 1.69.2

### Patch Changes

- e1a8ac51: Make table classes immutable so you can initiate them twice with no side-effects (#695)
- Updated dependencies [e1a8ac51]
  - rake-db@2.33.9
  - pqb@0.66.2

## 1.69.1

### Patch Changes

- 716af61c: Add bundleOrchidORMTables and makeOrchidOrmDb to initialize ORM in 2 phases - only bundling the tables first, and configuring database settings second (#691)
- Updated dependencies [b72b95a9]
- Updated dependencies [716af61c]
  - pqb@0.66.1
  - rake-db@2.33.8

## 1.69.0

### Minor Changes

- 925d9000: Prohibit updating and deleting all records with empty `where` conditions, require `all()` for this (#690)

### Patch Changes

- 11f909de: Fix migration generator to change enum column default (#694)
- Updated dependencies [925d9000]
  - pqb@0.66.0
  - rake-db@2.33.7

## 1.68.6

### Patch Changes

- 22f06cfd: Re-export `QuerySchema` type from `pqb` and `orchid-orm`
- Updated dependencies [22f06cfd]
  - pqb@0.65.6
  - rake-db@2.33.6

## 1.68.5

### Patch Changes

- aad1bd0e: Support `rls` setting in `orchidORM`, support `enable` and `force` of RLS (#611)
- Updated dependencies [aad1bd0e]
  - pqb@0.65.5
  - rake-db@2.33.5

## 1.68.4

### Patch Changes

- 212a97c3: Fix wrong type error when creating a record with a missing field and belongsTo key (#687)
- Updated dependencies [212a97c3]
  - pqb@0.65.4
  - rake-db@2.33.4

## 1.68.3

### Patch Changes

- 7e9b715f: Support setting role and session config in transactions (#611)
- Updated dependencies [e40de01e]
- Updated dependencies [7e9b715f]
  - rake-db@2.33.3
  - pqb@0.65.3

## 1.68.2

### Patch Changes

- cd4b919e: Fix required keys in create for belongsTo relation (#687)
- Updated dependencies [cd4b919e]
  - pqb@0.65.2
  - rake-db@2.33.2

## 1.68.1

### Patch Changes

- Updated dependencies [2b4dc329]
  - pqb@0.65.1
  - rake-db@2.33.1

## 1.68.0

### Minor Changes

- 86f7468a: Refactor db adapters, the only public change is `reconfigure` -> `clone` (#601)

### Patch Changes

- fbded6a9: Update packages build artifacts generation
- Updated dependencies [86f7468a]
- Updated dependencies [fbded6a9]
  - rake-db@2.33.0
  - pqb@0.65.0

## 1.67.0

### Minor Changes

- 0ab38b0b: Fix type of `relId` returned from `create` for a belongsTo relation: it was wrongfully loosing `null` union, now it won't. Also, made `create` input type stricter: now it won't allow extra properties, they were allowed before. (#687)

### Patch Changes

- Updated dependencies [0ab38b0b]
  - pqb@0.64.0
  - rake-db@2.32.1

## 1.66.0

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
- c9835a5b: Support `baseTable` in programmatic migrations to set `snakeCase`, `language`; support `noPrimaryKey` option in programmatic migrations (#684)
- Updated dependencies [9ce55f77]
- Updated dependencies [92f420ff]
- Updated dependencies [c02e1e1f]
- Updated dependencies [c9835a5b]
  - rake-db@2.32.0
  - pqb@0.63.0

## 1.65.1

### Patch Changes

- 554f232f: Update pqb exports
- Updated dependencies [554f232f]
  - rake-db@2.31.1
  - pqb@0.62.1

## 1.65.0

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

- 4e89c1e: Migrations programmatic usage refactoring (#671)
  - `makeRakeDbConfig` is dropped — `migrate`, `rollback`, and `redo` now process config parameters on their own.
  - `migrate()` now creates the migrations schema/table when called inside a transaction, so the `createMigrationsSchemaAndTable` pre-creation workaround is no longer needed.
  - `createMigrationChangeFn` is added to create the `change` function used by migration files, optionally accepting `columnTypes` from a `BaseTable` to support custom column types in migrations.
  - `runMigration` now accepts `log` and `logger` options to control console output.

### Patch Changes

- Updated dependencies [2bea15d]
- Updated dependencies [4251a1d]
- Updated dependencies [3f2a3f2]
- Updated dependencies [4e89c1e]
- Updated dependencies [bc0028a]
  - pqb@0.62.0
  - rake-db@2.31.0

## 1.64.10

### Patch Changes

- Updated dependencies [8f8f192]
  - pqb@0.61.13
  - rake-db@2.30.9

## 1.64.9

### Patch Changes

- a3623ee: Add support for default privileges (#611)
- Updated dependencies [a3623ee]
  - rake-db@2.30.8
  - pqb@0.61.12

## 1.64.8

### Patch Changes

- Updated dependencies [6106f6f]
  - pqb@0.61.11
  - rake-db@2.30.7

## 1.64.7

### Patch Changes

- 3eb1b19: Fix inherited table instance cache in `BaseTable`

## 1.64.6

### Patch Changes

- cb09b51: Support managing db roles (#611)
- Updated dependencies [cb09b51]
  - rake-db@2.30.6
  - pqb@0.61.10

## 1.64.5

### Patch Changes

- bb3a3e1: Support joining relation of a joined table; fix `chain` type to disallow selecting from a parent table (#665)
- Updated dependencies [bb3a3e1]
  - pqb@0.61.9
  - rake-db@2.30.5

## 1.64.4

### Patch Changes

- Updated dependencies [506bc7b]
  - pqb@0.61.8
  - rake-db@2.30.4

## 1.64.3

### Patch Changes

- 3e2d5e7: Bump versions to republish
- Updated dependencies [3e2d5e7]
  - pqb@0.61.7
  - rake-db@2.30.3

## 1.64.2

### Patch Changes

- 6684e0d: Fix afterSave hook to handle data argument properly (#670)
- Updated dependencies [5a09abb]
- Updated dependencies [6684e0d]
  - pqb@0.61.6
  - rake-db@2.30.2

## 1.64.1

### Patch Changes

- Updated dependencies [a00fc38]
  - rake-db@2.30.1
  - pqb@0.61.5

## 1.64.0

### Minor Changes

- 38f6948: Use `schema` property from db options in `rake-db`, remove `schema` property from `rake-db` config (#664)

### Patch Changes

- 9c4eb6d: Add `transactionSearchPath` for multi-tenancy in migrations (#654)
- Updated dependencies [5ca8893]
- Updated dependencies [9c4eb6d]
- Updated dependencies [38f6948]
  - pqb@0.61.4
  - rake-db@2.30.0

## 1.63.5

### Patch Changes

- Updated dependencies [0637755]
  - pqb@0.61.3
  - rake-db@2.29.10

## 1.63.4

### Patch Changes

- Updated dependencies [af36d28]
  - rake-db@2.29.9

## 1.63.3

### Patch Changes

- 7074748: Fix clock_timestamp migration (#647)

## 1.63.2

### Patch Changes

- 1a97bb0: Fix migrator for clock_timestamp() default (#647)
- Updated dependencies [1a97bb0]
  - rake-db@2.29.8
  - pqb@0.61.2

## 1.63.1

### Patch Changes

- e6e197c: Change migration generator to output current `now` values for timestamps (#647)
- Updated dependencies [e6e197c]
  - rake-db@2.29.7
  - pqb@0.61.1

## 1.63.0

### Minor Changes

- 232526b: Add $getAdapter() method, rename .adapter to .adapterNotInTransaction (#652)
- 9496a1a: Add $withOptions to override `log` and `schema` via AsyncLocalStorage (#648)

### Patch Changes

- Updated dependencies [232526b]
- Updated dependencies [9496a1a]
  - pqb@0.61.0
  - rake-db@2.29.6

## 1.62.5

### Patch Changes

- Updated dependencies [38f6105]
  - pqb@0.60.6
  - rake-db@2.29.5

## 1.62.4

### Patch Changes

- Updated dependencies [138071b]
- Updated dependencies [5be3ae4]
  - rake-db@2.29.4
  - pqb@0.60.5

## 1.62.3

### Patch Changes

- 5db3963: Fix `autoForeignKeys` type for type utilities to work (#642)
- Updated dependencies [eb92c70]
- Updated dependencies [61c25a0]
  - pqb@0.60.4
  - rake-db@2.29.3

## 1.62.2

### Patch Changes

- Updated dependencies [ced3c34]
  - rake-db@2.29.2

## 1.62.1

### Patch Changes

- Updated dependencies [e8e195d]
  - rake-db@2.29.1
  - pqb@0.60.3

## 1.62.0

### Minor Changes

- fe1347d: Rework migrations interface (#622)

  Changing the way how to run migrations programmatically, see breaking changes and [Programmatic use](https://orchid-orm.netlify.app/guide/migration-programmatic-use.html).

  Don't drop the schema specified in `rake-db` schema option when running migrations generator (#633).

  If the `rake-db` schema option is specified, create all tables and other db objects in it.

### Patch Changes

- Updated dependencies [fe1347d]
  - rake-db@2.29.0
  - pqb@0.60.2

## 1.61.2

### Patch Changes

- Updated dependencies [cb44228]
  - pqb@0.60.1
  - rake-db@2.28.1

## 1.61.1

### Patch Changes

- 502b5ab: Optmize hasOne and hasMany nested create/connect/connectOrCreate

## 1.61.0

### Minor Changes

- e583b8a: Support static and dynamic `schema` property in ORM config and individual tables (#614)

### Patch Changes

- Updated dependencies [e583b8a]
  - rake-db@2.28.0
  - pqb@0.60.0

## 1.60.5

### Patch Changes

- 4b8f569: Add `sql.ref` for quoting SQL identifiers
- Updated dependencies [4b8f569]
  - pqb@0.59.3
  - rake-db@2.27.33

## 1.60.4

### Patch Changes

- 1b4f67f: Fix typing for conditionally selected column or relation in a repo (#621)
- Updated dependencies [1b4f67f]
  - pqb@0.59.2
  - rake-db@2.27.32

## 1.60.3

### Patch Changes

- Updated dependencies [5eb7f20]
  - pqb@0.59.1
  - rake-db@2.27.31

## 1.60.2

### Patch Changes

- 1dd32d9: Fix before hooks typing (#615)

## 1.60.1

### Patch Changes

- 9d0b66b: Export root migrations module (#613)

## 1.60.0

### Minor Changes

- de0a9a2: Optimizations, and fix upsert with soft delete (#612)

### Patch Changes

- Updated dependencies [de0a9a2]
  - pqb@0.59.0
  - rake-db@2.27.30

## 1.59.5

### Patch Changes

- 6a4e786: Fix: serial id was still required in a nested create in hasOne/hasMany
- Updated dependencies [8d5f051]
  - pqb@0.58.5
  - rake-db@2.27.29

## 1.59.4

### Patch Changes

- df5a123: Internal changes
- Updated dependencies [df5a123]
  - pqb@0.58.4
  - rake-db@2.27.28

## 1.59.3

### Patch Changes

- 452a485: Prevent recreating a primary key for an unrelated column change (#609)
- 39fd9af: Exclude `log` param from driver options (#607)
- Updated dependencies [e4a6d1f]
- Updated dependencies [452a485]
  - pqb@0.58.3
  - rake-db@2.27.27

## 1.59.2

### Patch Changes

- a8d35b5: Stop using implicit savepoints in transaction, add `recoverable` (#606)
- Updated dependencies [a8d35b5]
  - pqb@0.58.2
  - rake-db@2.27.26

## 1.59.1

### Patch Changes

- 60760a2: Fix selecting value from a relation deduplication issue (#603)
- Updated dependencies [60760a2]
  - pqb@0.58.1
  - rake-db@2.27.25

## 1.59.0

### Minor Changes

- f4d3a7d: Optimize nested create/connect/connectOrCreate for belongsTo (#550)

### Patch Changes

- Updated dependencies [f4d3a7d]
  - pqb@0.58.0
  - rake-db@2.27.24

## 1.58.10

### Patch Changes

- c148cb9: Fix enum column type in migration generator when combining table types to compare SQLs (#590)

## 1.58.9

### Patch Changes

- Updated dependencies [16ae87a]
  - pqb@0.57.7
  - rake-db@2.27.23

## 1.58.8

### Patch Changes

- eaffb38: Fix savepoint in migration gen (#590)
- Updated dependencies [eaffb38]
  - pqb@0.57.6
  - rake-db@2.27.22

## 1.58.7

### Patch Changes

- b024695: Fix migration gen handling of array types in SQLs (#590)
- Updated dependencies [b024695]
  - rake-db@2.27.21

## 1.58.6

### Patch Changes

- Updated dependencies [449985e]
- Updated dependencies [4428542]
- Updated dependencies [5376a01]
  - pqb@0.57.5
  - rake-db@2.27.20

## 1.58.5

### Patch Changes

- 7bef478: Fix quoting types like type(arg) in the migration gen (#590)

## 1.58.4

### Patch Changes

- 8e59669: Fix selecting nested json when a record has only NULL values (#595)
- ee81c12: Fix index recreation in migrations gen when adding a new enum type to the table (#590)
- Updated dependencies [95c535e]
- Updated dependencies [4163993]
- Updated dependencies [8e59669]
  - pqb@0.57.4
  - rake-db@2.27.19

## 1.58.3

### Patch Changes

- 66ca9fb: Prevent columns with runtime defaults being merged in onConflict (#593)
- Updated dependencies [66ca9fb]
  - pqb@0.57.3
  - rake-db@2.27.18

## 1.58.2

### Patch Changes

- d66b05e: Improve insert typing when inserting belongsTo relations (#591)
- Updated dependencies [d66b05e]
  - pqb@0.57.2
  - rake-db@2.27.17

## 1.58.1

### Patch Changes

- ae4a9ef: Include `typesVersions` package.json setting that is needed when user has moduleResolution: 'node' in their tsconfig
- Updated dependencies [ae4a9ef]
  - rake-db@2.27.16
  - pqb@0.57.1
  - orchid-core@0.29.7

## 1.58.0

### Minor Changes

- 9606919: Rename `modify` to `useHelper`, add a simple `modify` instead (#587)

### Patch Changes

- Updated dependencies [9606919]
  - pqb@0.57.0
  - rake-db@2.27.15

## 1.57.8

### Patch Changes

- Updated dependencies [1e4401f]
  - pqb@0.56.13
  - rake-db@2.27.14

## 1.57.7

### Patch Changes

- 40a323d: Deduplicate joins when selecting multiple values of the same relation (#549)
- 4bc4d08: Fix migrations gen for index where that references camelCase enum (#583)
- be4bac3: Fix serializing JSON values with postgres.js for querying (#582)
- Updated dependencies [40a323d]
- Updated dependencies [60f9baa]
- Updated dependencies [4bc4d08]
- Updated dependencies [d77e2d4]
- Updated dependencies [be4bac3]
- Updated dependencies [a85cec0]
  - pqb@0.56.12
  - rake-db@2.27.13

## 1.57.6

### Patch Changes

- 17d2ba6: Fix typing bundling typing issues and add safety measures for that (576)
- Updated dependencies [17d2ba6]
  - orchid-core@0.29.6
  - pqb@0.56.11
  - rake-db@2.27.12

## 1.57.5

### Patch Changes

- d629a2c: Support `transform` on `none` queries (#554)
- 62ec814: Add `updateFrom` to update records in one table from another (#555)
- 4176cdc: Fix handling column parsing on conflictingly named columns and sub-selects (#549)
- d579696: Improve `where` typing on selected expressions (#552)
- fa8955e: Fix `none().then()` to pass the result properly (#553)
- 21aaa51: Change `narrowType` to take a single type, add `narrowAllTypes` to take multiple (#556)
- Updated dependencies [d629a2c]
- Updated dependencies [62ec814]
- Updated dependencies [4176cdc]
- Updated dependencies [d579696]
- Updated dependencies [fa8955e]
- Updated dependencies [21aaa51]
  - pqb@0.56.10
  - orchid-core@0.29.5
  - rake-db@2.27.11

## 1.57.4

### Patch Changes

- b097a78: Fix hasOne relation typing problem (#577)
- Updated dependencies [b097a78]
  - pqb@0.56.9
  - rake-db@2.27.10

## 1.57.3

### Patch Changes

- Updated dependencies [34b3b8c]
- Updated dependencies [bf4bdb5]
- Updated dependencies [3453ead]
- Updated dependencies [3669e60]
- Updated dependencies [5549b53]
  - pqb@0.56.8
  - orchid-core@0.29.4
  - rake-db@2.27.9

## 1.57.2

### Patch Changes

- Updated dependencies [d5154b4]
  - rake-db@2.27.8
  - orchid-core@0.29.3
  - pqb@0.56.7

## 1.57.1

### Patch Changes

- 5dd8632: Index, unique, exclude, other indexes: move `name` from being an argument to the options object (#572)
- 8c49177: Remove `column.as(...)` from generated migrations (#573)
- Updated dependencies [2f6c64b]
- Updated dependencies [5dd8632]
- Updated dependencies [8c49177]
  - pqb@0.56.6
  - rake-db@2.27.7

## 1.57.0

### Minor Changes

- 35c8828: Rename `createFrom` to `createOneFrom`, rename `createFromMany` to `createForEachFrom`, it is related to the issue (#560)

### Patch Changes

- 1d6636b: Add `createManyFrom` to create many records from a query

  Support creating many records in a chain for `hasMany` and `hasAndBelongsToMany` (#560)

- Updated dependencies [1d6636b]
- Updated dependencies [35c8828]
  - pqb@0.56.5
  - orchid-core@0.29.2
  - rake-db@2.27.6

## 1.56.5

### Patch Changes

- Updated dependencies [0bcc60a]
  - pqb@0.56.4
  - rake-db@2.27.5

## 1.56.4

### Patch Changes

- Updated dependencies [7d5e9bc]
  - rake-db@2.27.4

## 1.56.3

### Patch Changes

- d334b3c: Fix .get() to throw NotFound in sub queries (#561)
- Updated dependencies [d334b3c]
  - pqb@0.56.3
  - rake-db@2.27.3

## 1.56.2

### Patch Changes

- 39331d2: Bump packages
- Updated dependencies [39331d2]
- Updated dependencies [b776b63]
  - orchid-core@0.29.1
  - pqb@0.56.2
  - rake-db@2.27.2

## 1.56.1

### Patch Changes

- b003feb: Fix get().orCreate() result type (#563)
- 913b15c: Support running migrations for dynamically specified databases with makeConnectAndMigrate (#562)
- 07621c0: Add runtime validation to findBy and findByOptional (#564)
- Updated dependencies [b003feb]
- Updated dependencies [db77489]
- Updated dependencies [fe746b0]
- Updated dependencies [8b2547b]
- Updated dependencies [913b15c]
- Updated dependencies [07621c0]
  - pqb@0.56.1
  - rake-db@2.27.1

## 1.56.0

### Minor Changes

- ea7c374: Support porsager/postgres driver

### Patch Changes

- Updated dependencies [ea7c374]
  - rake-db@2.27.0
  - pqb@0.56.0
  - orchid-core@0.29.0

## 1.55.1

### Patch Changes

- 26e65c2: Change rake-db to have explicit exports, and export a `migrateFiles` utility function (#548)
- Updated dependencies [26e65c2]
  - rake-db@2.26.0
  - orchid-core@0.28.1
  - pqb@0.55.1

## 1.55.0

### Minor Changes

- a354d61: Support selecting relations in insert and update (#383)

### Patch Changes

- Updated dependencies [a354d61]
  - pqb@0.55.0
  - orchid-core@0.28.0
  - rake-db@2.25.17

## 1.54.1

### Patch Changes

- 91021fc: Fix returning count in update when having nested update (#545)
- d770b88: Fix migration gen to ignore a different order of enum values (#547)
- Updated dependencies [91021fc]
- Updated dependencies [908abd6]
- Updated dependencies [1c8d4c8]
  - pqb@0.54.3
  - rake-db@2.25.16

## 1.54.0

### Minor Changes

- 6b19c11: Support `readOnly` columns that can be only updated from the hooks (#537)

### Patch Changes

- fdfb0c8: Provide `columns` array to `beforeCreate`, `setOnCreate`, and to other such hooks (#537)
- 8513275: Add `setOnCreate`, `setOnUpdate`, `setOnSave` hooks on columns (#537)
- Updated dependencies [fdfb0c8]
- Updated dependencies [6b19c11]
- Updated dependencies [8513275]
  - pqb@0.54.2
  - orchid-core@0.27.2
  - rake-db@2.25.15

## 1.53.0

### Minor Changes

- 85babff: Support `set` in `beforeCreate`, `beforeUpdate`, `beforeSave` (#537)

### Patch Changes

- Updated dependencies [85babff]
  - pqb@0.54.1
  - orchid-core@0.27.1
  - rake-db@2.25.14

## 1.52.0

### Minor Changes

- 428c638: Change `create`, `update`, `onConflict().set` methods

  Change `create` methods signature to forbid sql and sub-queries without a callback.

  Drop `updateSql` in favor of supporting sql for values in a regular `update`.

  Change `onConflict().set` accordingly to the update change.

  Drop `createRaw`, `insertRaw`, `createManyRaw`, `insertManyRaw` in favor of regular `create` methods with SQL values.

### Patch Changes

- Updated dependencies [1180964]
- Updated dependencies [e0ae8d0]
- Updated dependencies [90e810f]
- Updated dependencies [428c638]
  - rake-db@2.25.13
  - pqb@0.54.0
  - orchid-core@0.27.0

## 1.51.0

### Minor Changes

- 51ac366: Rename `queryBuilder` to `qb` for conciseness.

  Add `$query` modifiers such as `$query.records`, `$query.get`, others, see docs (#369)

### Patch Changes

- Updated dependencies [51ac366]
  - pqb@0.53.0
  - orchid-core@0.26.0
  - rake-db@2.25.12

## 1.50.5

### Patch Changes

- 8e3430b: snake_case to camelCase in generated migrations (#532)
- dbcbb0e: Optimize relation types
- Updated dependencies [8e3430b]
- Updated dependencies [dbcbb0e]
- Updated dependencies [4e4548e]
  - rake-db@2.25.11
  - pqb@0.52.3
  - orchid-core@0.25.2

## 1.50.4

### Patch Changes

- 10dcbeb: Improve custom column types handling in migration generator (#528)
- ebfc47f: Support migration generation handling of enum arrays (#529)
- 640a9d7: Fix empty `join()` to filter out records with selected empty arrays (#527)
- Updated dependencies [10dcbeb]
- Updated dependencies [ebfc47f]
- Updated dependencies [640a9d7]
  - rake-db@2.25.10
  - pqb@0.52.2
  - orchid-core@0.25.1

## 1.50.3

### Patch Changes

- 52aab98: Fix `dropEnumValues` in migrations when there is a primary key column using the enum type (#516)
- Updated dependencies [52aab98]
- Updated dependencies [261f5b1]
  - rake-db@2.25.9

## 1.50.2

### Patch Changes

- a65a15b: Fix comparing sql in migration generator when it is wrapped in `()` on when side but is not wrapped on the other side (#494)

## 1.50.1

### Patch Changes

- Updated dependencies [e39cc7b]
  - pqb@0.52.1
  - rake-db@2.25.8

## 1.50.0

### Minor Changes

- bffa246: Add standalone $afterCommit (#354)

  `afterCommit` hooks used to be awaited when awaiting a transaction or a query,
  now they become detached, won't be awaited by the main flow.
  Make sure to handle their errors inside the hooks or by using `catchAfterCommitError`,
  without error handling the hooks will cause unhandled exception errors.

  `catchAfterCommitError` can be added multiple times now.

### Patch Changes

- Updated dependencies [bffa246]
- Updated dependencies [53dc5f7]
  - pqb@0.52.0
  - orchid-core@0.25.0
  - rake-db@2.25.7

## 1.49.8

### Patch Changes

- 55af920: Fix migration generator logic for the case of creating enum and a enum column with a default value (#525)
- Updated dependencies [ccaca1e]
  - pqb@0.51.6
  - rake-db@2.25.6

## 1.49.7

### Patch Changes

- 2d29f1e: Fix `set` in update in hasMany and hasOne when setting to the same record when the foreign key column is not nullable (#520)

## 1.49.6

### Patch Changes

- 54e7014: Support aggregation in sub-select `chain` queries (#519)

## 1.49.5

### Patch Changes

- 6f24d3c: Support migration to change column from enum to text without recreating it (#516)
- Updated dependencies [6f24d3c]
  - rake-db@2.25.5
  - pqb@0.51.5

## 1.49.4

### Patch Changes

- c92d760: Upgrade to Zod v4 (#514)
- d1e3937: Remove `parse`, `parseNull`, `encode` from the generated migration code as it is no needed in migrations (#513)
- Updated dependencies [c92d760]
- Updated dependencies [d1e3937]
  - rake-db@2.25.4
  - pqb@0.51.4
  - orchid-core@0.24.2

## 1.49.3

### Patch Changes

- 91f621f: Fix migration generation for foreignKey option in hasAndBelongsToMany and belongsTo (#511)
- 8e16646: Fix selecting all in a nested select and after chain in sub select (#512)
- Updated dependencies [5d88c9b]
- Updated dependencies [91f621f]
- Updated dependencies [8e16646]
  - pqb@0.51.3
  - rake-db@2.25.3
  - orchid-core@0.24.1

## 1.49.2

### Patch Changes

- 59b2b80: Support reusing SQL computed columns (#508)
- de6d1e4: Fix nullable enum column migration (#498)
- Updated dependencies [f46f61c]
- Updated dependencies [59b2b80]
- Updated dependencies [1ea2b92]
- Updated dependencies [84c0694]
- Updated dependencies [de6d1e4]
  - pqb@0.51.2
  - orchid-core@0.24.1
  - rake-db@2.25.2

## 1.49.1

### Patch Changes

- 5cefa64: Allow omitting `.type(` in SQL computed columns (#497)
- Updated dependencies [89ed3bb]
- Updated dependencies [5cefa64]
  - pqb@0.51.1
  - rake-db@2.25.1

## 1.49.0

### Minor Changes

- b691361: Support various db entities in `generatorIgnore`, fix bug in generator when dropping multiple inter-dependent entities at once (#493)

### Patch Changes

- Updated dependencies [b691361]
  - rake-db@2.25.0
  - pqb@0.51.0

## 1.48.0

### Minor Changes

- 9f32798: Re-implement `chain` to make it much more flexible (#488)

### Patch Changes

- Updated dependencies [9f32798]
  - rake-db@2.24.0
  - pqb@0.50.0
  - orchid-core@0.24.0

## 1.47.1

### Patch Changes

- 52cbced: Fix selecting computed column from a relation with decimal column in a sub select (#491)
- Updated dependencies [52cbced]
  - pqb@0.49.1
  - rake-db@2.23.52

## 1.47.0

### Minor Changes

- 381d3bd: Change query `map` and `transform` null handling (#490)

### Patch Changes

- Updated dependencies [381d3bd]
  - pqb@0.49.0
  - orchid-core@0.23.3
  - rake-db@2.23.51

## 1.46.1

### Patch Changes

- Updated dependencies [afc3fce]
  - pqb@0.48.6
  - rake-db@2.23.50

## 1.46.0

### Minor Changes

- cbeb8a5: Return a single record for chained belongsTo and hasOne relations in sub queries with chaining (see an example in BREAKING_CHANGES)

### Patch Changes

- Updated dependencies [cbeb8a5]
  - pqb@0.48.5
  - orchid-core@0.23.2
  - rake-db@2.23.49

## 1.45.4

### Patch Changes

- 28d6e25: Fix codegen for foreign key on a column with a custom name (#485)
- 7aae879: Fix pluck of selected relation that has softDelete (#483)
- Updated dependencies [7aae879]
  - rake-db@2.23.48
  - pqb@0.48.4

## 1.45.3

### Patch Changes

- 5ad0d69: Support using CTEs on relations inside select (#482)
- 9721b81: Fix handling self-referencing foreign keys in the migration codegen (#482)
- Updated dependencies [5ad0d69]
- Updated dependencies [9721b81]
  - pqb@0.48.3
  - rake-db@2.23.47

## 1.45.2

### Patch Changes

- Updated dependencies [b2c4f66]
  - pqb@0.48.2
  - rake-db@2.23.46

## 1.45.1

### Patch Changes

- Updated dependencies [2598f25]
  - pqb@0.48.1
  - rake-db@2.23.45

## 1.45.0

### Minor Changes

- e88a883: Remove SQL queries caching to avoid cache-related bugs (#479)

### Patch Changes

- Updated dependencies [e88a883]
  - pqb@0.48.0
  - rake-db@2.23.44

## 1.44.3

### Patch Changes

- 4aa3040: Fix codegen for index names (#477)
- 4d508f1: Fix codegen for db extensions: quote extension names when needed (#478)
- Updated dependencies [4aa3040]
- Updated dependencies [ff3929c]
- Updated dependencies [4d508f1]
  - rake-db@2.23.43
  - pqb@0.47.5
  - orchid-core@0.23.1

## 1.44.2

### Patch Changes

- 68ef9f7: Fix `map` incorrectly being called on a non-found record of a relation inside `select` callback (#475)
- Updated dependencies [68ef9f7]
  - pqb@0.47.4
  - rake-db@2.23.42

## 1.44.1

### Patch Changes

- ce0cfb0: Fix using `get` for a computed column on a relation inside `select` callback (#474)
- Updated dependencies [01cdcd5]
- Updated dependencies [ce0cfb0]
  - pqb@0.47.3
  - rake-db@2.23.41

## 1.44.0

### Minor Changes

- 98c8c12: Change `Selectable` to include all selectable columns, add `DefaultSelect` to include only ones selected by default (#470)

### Patch Changes

- Updated dependencies [98c8c12]
  - orchid-core@0.23.0
  - pqb@0.47.2
  - rake-db@2.23.40

## 1.43.1

### Patch Changes

- Updated dependencies [c9ff49b]
  - pqb@0.47.1
  - rake-db@2.23.39

## 1.43.0

### Minor Changes

- e9f8a5c: `null` is not longer passed to column `encode` (#464)

### Patch Changes

- Updated dependencies [b383ae6]
- Updated dependencies [2000a95]
- Updated dependencies [e9f8a5c]
  - pqb@0.47.0
  - rake-db@2.23.38

## 1.42.4

### Patch Changes

- Updated dependencies [ef23f10]
  - rake-db@2.23.37
  - pqb@0.46.4

## 1.42.3

### Patch Changes

- Updated dependencies [9a09788]
  - pqb@0.46.3
  - orchid-core@0.22.2
  - rake-db@2.23.36

## 1.42.2

### Patch Changes

- dc4b453: Fix decimal, bigint, and similar columns loosing precision when returned in records from sub-selects (#459)
- Updated dependencies [dc4b453]
  - rake-db@2.23.35
  - pqb@0.46.2
  - orchid-core@0.22.1

## 1.42.1

### Patch Changes

- Updated dependencies [62751d6]
  - pqb@0.46.1
  - rake-db@2.23.34

## 1.42.0

### Minor Changes

- 78576b8: Change `take(Optional)`, `find(Optional)` and similar to handle `get(Optional)`, `pluck`, `exec` better (#457)

### Patch Changes

- Updated dependencies [78576b8]
- Updated dependencies [5a21d14]
  - pqb@0.46.0
  - orchid-core@0.22.0
  - rake-db@2.23.33

## 1.41.2

### Patch Changes

- Updated dependencies [babd3a8]
  - pqb@0.45.5
  - rake-db@2.23.32

## 1.41.1

### Patch Changes

- Updated dependencies [ccc26bc]
  - orchid-core@0.21.6
  - pqb@0.45.4
  - rake-db@2.23.31

## 1.41.0

### Minor Changes

- bc09b32: Support `on` option for relations (#336)

### Patch Changes

- Updated dependencies [bc09b32]
  - pqb@0.45.3
  - rake-db@2.23.30

## 1.40.2

### Patch Changes

- f773d96: Add `add` to `update` of `hasMany` and `hasAndBelongsToMany`; add `joinData` (#451)
- Updated dependencies [f773d96]
  - pqb@0.45.2
  - rake-db@2.23.29

## 1.40.1

### Patch Changes

- Updated dependencies [8a3d1bc]
  - pqb@0.45.1
  - rake-db@2.23.28

## 1.40.0

### Minor Changes

- 0dd0051: Change `modify` to accept `makeHelper` functions (#446)

### Patch Changes

- Updated dependencies [0dd0051]
  - pqb@0.45.0
  - rake-db@2.23.27

## 1.39.0

### Minor Changes

- 84576f1: Disallow passing query objects to update for better handling of unknown json column type (#447)

### Patch Changes

- Updated dependencies [84576f1]
  - pqb@0.44.0
  - rake-db@2.23.26

## 1.38.5

### Patch Changes

- Updated dependencies [0e4c579]
- Updated dependencies [db98a1c]
  - pqb@0.43.5
  - rake-db@2.23.25

## 1.38.4

### Patch Changes

- Updated dependencies [340a1cb]
- Updated dependencies [07290ae]
  - pqb@0.43.4
  - rake-db@2.23.24

## 1.38.3

### Patch Changes

- Updated dependencies [c46e693]
  - pqb@0.43.3
  - rake-db@2.23.23

## 1.38.2

### Patch Changes

- 35ae5dd: Fix a concurrency problem when generating a migration with many SQL expressions (#435)
- 8024665: Fix generating columns/excludes migrations with custom USING (#419)
- Updated dependencies [529abe0]
- Updated dependencies [9c58c3b]
- Updated dependencies [e02df5e]
- Updated dependencies [26d8b2e]
- Updated dependencies [64826ba]
- Updated dependencies [2b3ae9b]
  - pqb@0.43.2
  - orchid-core@0.21.5
  - rake-db@2.23.22

## 1.38.1

### Patch Changes

- d0b5653: Support `autoForeignKeys` option (#322)
- 8313205: Db checks fixes, support many checks on a single column (#418)
- Updated dependencies [d0b5653]
- Updated dependencies [8313205]
  - pqb@0.43.1
  - rake-db@2.23.21
  - orchid-core@0.21.4

## 1.38.0

### Minor Changes

- bf894cb: Change `group` to reference selected values with a precedence over table columns (#429)

### Patch Changes

- Updated dependencies [e9ee271]
- Updated dependencies [bf894cb]
- Updated dependencies [8c364ed]
  - pqb@0.43.0
  - rake-db@2.23.20

## 1.37.12

### Patch Changes

- Updated dependencies [6b780dd]
  - orchid-core@0.21.3
  - pqb@0.42.9
  - rake-db@2.23.19

## 1.37.11

### Patch Changes

- 4935042: Support `EXCLUDE` constraints (#419)
- Updated dependencies [4935042]
  - rake-db@2.23.18
  - pqb@0.42.8

## 1.37.10

### Patch Changes

- Updated dependencies [f6ef5be]
  - rake-db@2.23.17

## 1.37.9

### Patch Changes

- c8699da: Support generation migration for generated columns (#424)
- Updated dependencies [c8699da]
  - rake-db@2.23.16
  - pqb@0.42.7
  - orchid-core@0.21.2

## 1.37.8

### Patch Changes

- a97ebe8: Fix makeHelper/repo in a nested select on same table (#423)
- Updated dependencies [a97ebe8]
  - rake-db@2.23.15
  - pqb@0.42.6

## 1.37.7

### Patch Changes

- d3de0de: Compress long index and foreign key names (#421)
- Updated dependencies [d3de0de]
  - rake-db@2.23.14

## 1.37.6

### Patch Changes

- Updated dependencies [f912552]
  - pqb@0.42.5
  - rake-db@2.23.13

## 1.37.5

### Patch Changes

- Updated dependencies [6210ae0]
  - pqb@0.42.4
  - rake-db@2.23.12

## 1.37.4

### Patch Changes

- c52fdb1: Add `$isInTransaction` (#411)
- Updated dependencies [c52fdb1]
  - pqb@0.42.3
  - rake-db@2.23.11

## 1.37.3

### Patch Changes

- 442061f: Simplify return types in a shallow way to support branded types (#412)
- Updated dependencies [442061f]
  - pqb@0.42.2
  - orchid-core@0.21.1
  - rake-db@2.23.10

## 1.37.2

### Patch Changes

- Updated dependencies [0d88002]
  - pqb@0.42.1
  - rake-db@2.23.9

## 1.37.1

### Patch Changes

- Updated dependencies [dd2a911]
  - rake-db@2.23.8

## 1.37.0

### Minor Changes

- 5cd5ac1: Add `queryRelated` and `chain` instead of implicit relation chaining (#351), (#337)

### Patch Changes

- Updated dependencies [5cd5ac1]
  - pqb@0.42.0
  - orchid-core@0.21.0
  - rake-db@2.23.7

## 1.36.6

### Patch Changes

- Updated dependencies [ab7ad6b]
  - pqb@0.41.6
  - rake-db@2.23.6

## 1.36.5

### Patch Changes

- Updated dependencies [74c1232]
  - pqb@0.41.5
  - orchid-core@0.20.1
  - rake-db@2.23.5

## 1.36.4

### Patch Changes

- Updated dependencies [374bb5d]
  - pqb@0.41.4
  - rake-db@2.23.4

## 1.36.3

### Patch Changes

- Updated dependencies [7af0640]
  - pqb@0.41.3
  - rake-db@2.23.3

## 1.36.2

### Patch Changes

- Updated dependencies [19975ae]
  - pqb@0.41.2
  - rake-db@2.23.2

## 1.36.1

### Patch Changes

- Updated dependencies [6685176]
  - pqb@0.41.1
  - rake-db@2.23.1

## 1.36.0

### Minor Changes

- d89252d: Stop handling null in column `parse`, add `parseNull` for this instead (#405), (#96)

### Patch Changes

- Updated dependencies [d89252d]
  - pqb@0.41.0
  - orchid-core@0.20.0
  - rake-db@2.23.0

## 1.35.20

### Patch Changes

- 0e06547: Support selecting a relation with the same name as the outer table (#407)
- Updated dependencies [0e06547]
  - pqb@0.40.12
  - rake-db@2.22.46

## 1.35.19

### Patch Changes

- 1bfe969: Prevent computed columns from getting into default select, and some other snake_case related fixes (#404)
- Updated dependencies [1bfe969]
  - rake-db@2.22.45
  - pqb@0.40.11

## 1.35.18

### Patch Changes

- 0ab781e: Support whereExists with a single fn argument (#395)
- Updated dependencies [0ab781e]
  - pqb@0.40.10
  - rake-db@2.22.44

## 1.35.17

### Patch Changes

- d288a45: Add `select(false)` for columns (#393)
- Updated dependencies [d288a45]
  - pqb@0.40.9
  - orchid-core@0.19.13
  - rake-db@2.22.43

## 1.35.16

### Patch Changes

- 2218208: Add `ensureTransaction` (#398)
- Updated dependencies [2218208]
  - pqb@0.40.8
  - rake-db@2.22.42

## 1.35.15

### Patch Changes

- 77ab544: Fix quoting empty array in migration (#390)
- Updated dependencies [77ab544]
  - pqb@0.40.7
  - rake-db@2.22.41

## 1.35.14

### Patch Changes

- 890dfb4: Add basic support for postgis geography point type
- Updated dependencies [890dfb4]
  - rake-db@2.22.40
  - pqb@0.40.6
  - orchid-core@0.19.12

## 1.35.13

### Patch Changes

- Updated dependencies [dcbd839]
  - pqb@0.40.5
  - rake-db@2.22.39

## 1.35.12

### Patch Changes

- 71a0c9e: Support ignoring tables in the migration generator (#400)

## 1.35.11

### Patch Changes

- Updated dependencies [1d32bb1]
  - rake-db@2.22.38

## 1.35.10

### Patch Changes

- Updated dependencies [b822dd0]
  - pqb@0.40.4
  - rake-db@2.22.37

## 1.35.9

### Patch Changes

- 945b99f: Support citext column in generator

## 1.35.8

### Patch Changes

- Updated dependencies [5f14844]
- Updated dependencies [c6a8975]
  - pqb@0.40.3
  - orchid-core@0.19.11
  - rake-db@2.22.36

## 1.35.7

### Patch Changes

- Updated dependencies [68d1f07]
- Updated dependencies [d1590e8]
  - pqb@0.40.2
  - rake-db@2.22.35

## 1.35.6

### Patch Changes

- Updated dependencies [041f3ac]
  - pqb@0.40.1
  - orchid-core@0.19.10
  - rake-db@2.22.34

## 1.35.5

### Patch Changes

- Updated dependencies [d7c98b5]
  - pqb@0.40.0
  - rake-db@2.22.33

## 1.35.4

### Patch Changes

- Updated dependencies [2bff8da]
  - pqb@0.39.4
  - rake-db@2.22.32

## 1.35.3

### Patch Changes

- Updated dependencies [c8f9549]
- Updated dependencies [216a42a]
- Updated dependencies [b61b6ba]
  - pqb@0.39.3
  - orchid-core@0.19.9
  - rake-db@2.22.31

## 1.35.2

### Patch Changes

- Updated dependencies [c8b03d9]
  - pqb@0.39.2
  - rake-db@2.22.30

## 1.35.1

### Patch Changes

- Updated dependencies [9dff1fa]
- Updated dependencies [109287f]
- Updated dependencies [9cf9a6d]
  - orchid-core@0.19.8
  - pqb@0.39.1
  - rake-db@2.22.29

## 1.35.0

### Minor Changes

- edfa4cb: Select empty record with empty `select()` (#364)

### Patch Changes

- Updated dependencies [edfa4cb]
  - pqb@0.39.0
  - rake-db@2.22.28

## 1.34.9

### Patch Changes

- Updated dependencies [60596d1]
  - pqb@0.38.8
  - rake-db@2.22.27

## 1.34.8

### Patch Changes

- 8e600c8: Fix `sql` exported from BaseTable and deprecate `sql` as a query method (#336)
- Updated dependencies [8e600c8]
  - pqb@0.38.7
  - orchid-core@0.19.7
  - rake-db@2.22.26

## 1.34.7

### Patch Changes

- Updated dependencies [1de9370]
  - pqb@0.38.6
  - rake-db@2.22.25

## 1.34.6

### Patch Changes

- Updated dependencies [ae0cc21]
  - pqb@0.38.5
  - orchid-core@0.19.7
  - rake-db@2.22.24

## 1.34.5

### Patch Changes

- Updated dependencies [dec67df]
  - pqb@0.38.4
  - rake-db@2.22.23

## 1.34.4

### Patch Changes

- Updated dependencies [279f556]
  - pqb@0.38.3
  - rake-db@2.22.22

## 1.34.3

### Patch Changes

- 30c16e4: Fix migration generator: do not add a foreign key when unrelated column is added (#348)

## 1.34.2

### Patch Changes

- 68dd117: Fix `nowSQL` option in softDelete (#350)
- Updated dependencies [15ce29a]
  - pqb@0.38.2
  - rake-db@2.22.21

## 1.34.1

### Patch Changes

- Updated dependencies [d163e5a]
  - pqb@0.38.1
  - rake-db@2.22.20

## 1.34.0

### Minor Changes

- f8a45d1: Escape special chars in LIKE, allow LIKE for jsonb columns (#342)

### Patch Changes

- Updated dependencies [f8a45d1]
  - pqb@0.38.0
  - rake-db@2.22.19

## 1.33.1

### Patch Changes

- 3289064: Fix deriving validation schema when table has relations (#335)

## 1.33.0

### Minor Changes

- dc1fb10: Change join behavior so that unprefixed columns are always addressed to the joining table

### Patch Changes

- Updated dependencies [dc1fb10]
  - pqb@0.37.0
  - rake-db@2.22.18

## 1.32.19

### Patch Changes

- d401313: Make varchar limit optional (#331)
- Updated dependencies [d401313]
- Updated dependencies [637b970]
- Updated dependencies [1073559]
- Updated dependencies [684945e]
  - pqb@0.36.16
  - orchid-core@0.19.6
  - rake-db@2.22.17

## 1.32.18

### Patch Changes

- 2dca8a5: Change repository types to allow reassigning queries in some cases (#329)
- Updated dependencies [2dca8a5]
  - pqb@0.36.15
  - orchid-core@0.19.5
  - rake-db@2.22.16

## 1.32.17

### Patch Changes

- c35175b: Fix `jsonSet` and similar methods for snake case columns (#327)
- Updated dependencies [c35175b]
- Updated dependencies [b372aaa]
  - pqb@0.36.14
  - rake-db@2.22.15

## 1.32.16

### Patch Changes

- Updated dependencies [b658f19]
  - pqb@0.36.13
  - rake-db@2.22.14

## 1.32.15

### Patch Changes

- Updated dependencies [81af2e1]
  - pqb@0.36.12
  - rake-db@2.22.13

## 1.32.14

### Patch Changes

- Updated dependencies [86aead8]
  - pqb@0.36.11
  - rake-db@2.22.12

## 1.32.13

### Patch Changes

- 082a958: Make validation schema `querySchema` partial (#305)

## 1.32.12

### Patch Changes

- 3db10bd: Add validation schemas `createSchema` and `updateSchema` (#305)
- Updated dependencies [3db10bd]
  - orchid-core@0.19.4
  - pqb@0.36.10
  - rake-db@2.22.11

## 1.32.11

### Patch Changes

- 6bbea86: Fix create result type for tables without relations (#317)
- Updated dependencies [6bbea86]
  - pqb@0.36.9
  - rake-db@2.22.10

## 1.32.10

### Patch Changes

- 1285118: Fix migration gen: handle column changes together with primaryKey/index/foreignKey/check changes (#316)
- Updated dependencies [1285118]
  - rake-db@2.22.9
  - pqb@0.36.8
  - orchid-core@0.19.3

## 1.32.9

### Patch Changes

- b30d7a2: Ignore computed columns in the migration generator (#315)

## 1.32.8

### Patch Changes

- e7656c4: Fix migration generation for array columns
- Updated dependencies [e7656c4]
  - rake-db@2.22.8
  - pqb@0.36.7

## 1.32.7

### Patch Changes

- 15cdb45: Fix callback arg typing in update for a table without relations (#311)
- Updated dependencies [15cdb45]
  - pqb@0.36.6
  - rake-db@2.22.7

## 1.32.6

### Patch Changes

- 690ecad: Fix passing a callback for a belongsTo foreign key in create
- Updated dependencies [690ecad]
  - pqb@0.36.5
  - rake-db@2.22.6

## 1.32.5

### Patch Changes

- Updated dependencies [c9697c9]
  - pqb@0.36.4
  - rake-db@2.22.5

## 1.32.4

### Patch Changes

- Updated dependencies [aa9ee08]
  - pqb@0.36.3
  - orchid-core@0.19.2
  - rake-db@2.22.4

## 1.32.3

### Patch Changes

- 57e9e9c: Allow setting `log: true` for a transaction
- Updated dependencies [57e9e9c]
  - rake-db@2.22.3
  - pqb@0.36.2
  - orchid-core@0.19.1

## 1.32.2

### Patch Changes

- Updated dependencies [fa0f367]
  - rake-db@2.22.2

## 1.32.1

### Patch Changes

- Updated dependencies [8d076c6]
  - pqb@0.36.1
  - rake-db@2.22.1

## 1.32.0

### Minor Changes

- f278b19: Improve column casting to snake case in migrations and code gen:

  When the `snakeCase` option is enabled, columns can be written in camelCase in all contexts,
  and will be translated to snake_case.

  This includes columns in primary keys, indexes, foreign keys options.

### Patch Changes

- Updated dependencies [f278b19]
  - rake-db@2.22.0
  - pqb@0.36.0
  - orchid-core@0.19.0

## 1.31.7

### Patch Changes

- 3b9228c: Fix nested aliased select return type
- Updated dependencies [3b9228c]
  - pqb@0.35.7
  - rake-db@2.21.8

## 1.31.6

### Patch Changes

- Updated dependencies [1663d8b]
  - pqb@0.35.6
  - rake-db@2.21.7

## 1.31.5

### Patch Changes

- Updated dependencies [e8682bf]
  - orchid-core@0.18.2
  - pqb@0.35.5
  - rake-db@2.21.6

## 1.31.4

### Patch Changes

- b54bca1: Change types to allow using `Table` type for generics (#301)
- Updated dependencies [b54bca1]
  - pqb@0.35.4
  - rake-db@2.21.5

## 1.31.3

### Patch Changes

- 7546bc8: Simplify output types
- Updated dependencies [7546bc8]
  - pqb@0.35.3
  - orchid-core@0.18.1
  - rake-db@2.21.4

## 1.31.2

### Patch Changes

- c2ee6a9: Removing `primaryKey`, `foreignKey`, `associationForeignKey`, and such, as options for `belongsTo`, `hasMany`, etc.
- Updated dependencies [c2ee6a9]
  - pqb@0.35.2
  - rake-db@2.21.3

## 1.31.1

### Patch Changes

- Updated dependencies [8cde8eb]
  - pqb@0.35.1
  - rake-db@2.21.2

## 1.31.0

### Minor Changes

- 8dd2832: JS computed columns;

  Change `returnType` type to be `undefined` by default.

### Patch Changes

- Updated dependencies [8dd2832]
  - pqb@0.35.0
  - orchid-core@0.18.0
  - rake-db@2.21.1

## 1.30.0

### Minor Changes

- 9eb720a: Change `text`, `varchar` types, remove `char` (#277)

  The text no longer accepts min and max: `text(min, max)` -> `text()`

  Varchar's limit becomes required: `varchar(limit?: number)` -> `varchar(limit: number)`

### Patch Changes

- Updated dependencies [9eb720a]
  - rake-db@2.21.0
  - pqb@0.34.0
  - orchid-core@0.17.0

## 1.29.2

### Patch Changes

- Updated dependencies [353d06a]
  - pqb@0.33.2
  - rake-db@2.20.29

## 1.29.1

### Patch Changes

- Updated dependencies [9c82aca]
  - pqb@0.33.1
  - orchid-core@0.16.1
  - rake-db@2.20.28

## 1.29.0

### Minor Changes

- ee49636: json\* methods rework (#287)

### Patch Changes

- Updated dependencies [ee49636]
  - pqb@0.33.0
  - orchid-core@0.16.0
  - rake-db@2.20.27

## 1.28.14

### Patch Changes

- Updated dependencies [fb7fdf6]
  - pqb@0.32.0
  - rake-db@2.20.26

## 1.28.13

### Patch Changes

- Updated dependencies [d42bdb3]
  - pqb@0.31.9
  - rake-db@2.20.25

## 1.28.12

### Patch Changes

- Updated dependencies [61215ad]
  - rake-db@2.20.24
  - pqb@0.31.8
  - orchid-core@0.15.6

## 1.28.11

### Patch Changes

- Updated dependencies [9e3f1c9]
  - pqb@0.31.7
  - rake-db@2.20.23

## 1.28.10

### Patch Changes

- Updated dependencies [8f06156]
  - pqb@0.31.6
  - rake-db@2.20.22

## 1.28.9

### Patch Changes

- Updated dependencies [d5390af]
  - pqb@0.31.5
  - rake-db@2.20.21

## 1.28.8

### Patch Changes

- 16cbe41: `orWhere` fixes (#278)
- Updated dependencies [16cbe41]
  - pqb@0.31.4
  - rake-db@2.20.20

## 1.28.7

### Patch Changes

- Updated dependencies [b8589cd]
  - rake-db@2.20.19

## 1.28.6

### Patch Changes

- 76a0838: Fix getting `snakeCase` from BaseTable in rake-db (#279)
- Updated dependencies [76a0838]
  - rake-db@2.20.18

## 1.28.5

### Patch Changes

- Updated dependencies [6b484a9]
  - rake-db@2.20.17

## 1.28.4

### Patch Changes

- Updated dependencies [77f0c75]
  - rake-db@2.20.16
  - pqb@0.31.3

## 1.28.3

### Patch Changes

- 5557bf5: rake-db: strip duplicated primary keys from composite pkey SQL
- c7dc1ef: Fix code gen for multiple has and belongs to many relations
- Updated dependencies [5557bf5]
  - rake-db@2.20.15

## 1.28.2

### Patch Changes

- Updated dependencies [f0b1e0e]
  - pqb@0.31.2
  - rake-db@2.20.14

## 1.28.1

### Patch Changes

- Updated dependencies [6a0d06d]
  - pqb@0.31.1
  - orchid-core@0.15.5
  - rake-db@2.20.13

## 1.28.0

### Minor Changes

- f27f8c4: Change `union` and `with`, add `withRecursive` and `withSql`.

  See updated docs for [union](https://orchid-orm.netlify.app/guide/advanced-queries#union-unionall-intersect-intersectall-except-exceptall)
  and [with](https://orchid-orm.netlify.app/guide/advanced-queries.html#with).

### Patch Changes

- Updated dependencies [f27f8c4]
  - pqb@0.31.0
  - rake-db@2.20.12

## 1.27.10

### Patch Changes

- 5a21099: Accept building expressions in create and update column callbacks
- 5a21099: Support joining relation with alias
- Updated dependencies [5a21099]
- Updated dependencies [5a21099]
  - pqb@0.30.7
  - orchid-core@0.15.4
  - rake-db@2.20.11

## 1.27.9

### Patch Changes

- 147091d: Resolve empty whereIn into a none query, handle none query in various selecting and joining cases (#266)
- Updated dependencies [147091d]
  - pqb@0.30.6
  - orchid-core@0.15.3
  - rake-db@2.20.10

## 1.27.8

### Patch Changes

- Updated dependencies [56f5fb8]
  - rake-db@2.20.9

## 1.27.7

### Patch Changes

- Updated dependencies [2d0da7b]
  - rake-db@2.20.8

## 1.27.6

### Patch Changes

- Updated dependencies [859c4cd]
  - pqb@0.30.5
  - rake-db@2.20.7

## 1.27.5

### Patch Changes

- Updated dependencies [8095627]
  - pqb@0.30.4
  - rake-db@2.20.6

## 1.27.4

### Patch Changes

- 15d8796: Make `import` setting optional in rake-db when the `migration` setting is set
- Updated dependencies [15d8796]
  - rake-db@2.20.5

## 1.27.3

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
  - rake-db@2.20.4
  - pqb@0.30.3
  - orchid-core@0.15.2

## 1.27.2

### Patch Changes

- 8ef6411: Support using selected aggregated value of relation in `where`

  ```ts
  await db.post
    .select({ commentsCount: (q) => q.comments.count() })
    // using `commentsCount` in the `where` wasn't supported previously:
    .where({ commentsCount: { gt: 5 } })
    .order({ commentsCount: "DESC" });
  ```

- Updated dependencies [8ef6411]
- Updated dependencies [6ee467f]
  - pqb@0.30.2
  - rake-db@2.20.3

## 1.27.1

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
  - pqb@0.30.1
  - orchid-core@0.15.1
  - rake-db@2.20.2

## 1.27.0

### Minor Changes

- e92cebd: In snake_case mode, make `timestamps()` helper to snakerize a column key instead of default `created_at` and `updated_at`

### Patch Changes

- Updated dependencies [e92cebd]
  - pqb@0.30.0
  - orchid-core@0.15.0
  - rake-db@2.20.1

## 1.26.3

### Patch Changes

- 9c086a9: Fix: un-hardcode schema migrations table name in generation scripts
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

- Updated dependencies [c7790c4]
- Updated dependencies [9c086a9]
- Updated dependencies [bdef5b0]
  - rake-db@2.20.0
  - pqb@0.29.1
  - orchid-core@0.14.1

## 1.26.2

### Patch Changes

- 8ba2483: Fix importing db file on Windows

## 1.26.1

### Patch Changes

- Updated dependencies [1aa1fb3]
  - pqb@0.29.0
  - rake-db@2.19.1

## 1.26.0

### Minor Changes

- e254c22: - Rework composite indexes, primary and foreign keys.

  - Change `findBy` to filter only by unique columns.
  - `onConflict` now will require columns for `merge`, and it can also accept a constraint name.

  See the BREAKING_CHANGE.md at orchid-orm 1.26 at the repository root for details.

### Patch Changes

- Updated dependencies [e254c22]
  - rake-db@2.19.0
  - pqb@0.28.0
  - orchid-core@0.14.0

## 1.25.3

### Patch Changes

- dd816f9: Downgrade tsx dep in create-orm script because 4.9.1 is broken

## 1.25.2

### Patch Changes

- 42f5248: Fix generated dbScript for tsx, fix `db pull` for test database

## 1.25.1

### Patch Changes

- 907b2b8: Synchronize libraries by publishing them
- Updated dependencies [907b2b8]
  - rake-db@2.18.1
  - pqb@0.27.7
  - orchid-core@0.13.4

## 1.25.0

### Minor Changes

- 929f49b: Generate migrations from table files, see [generate migrations](https://orchid-orm.netlify.app/guide/orm-and-query-builder.html#generate-migrations) docs.

  Rename utility type `Updateable` to `Updatable`.

  Include `rake-db` migration toolkit to the `orchid-orm` package.
  If you're using `orchid-orm`, remove `rake-db` from dependencies and import `rakeDb` from `orchd-orm/migrations` instead.

### Patch Changes

- Updated dependencies [929f49b]
  - rake-db@2.18.0

## 1.24.7

### Patch Changes

- 05590044: Fix bug in nested `whereExists` when relation uses alias
- Updated dependencies [05590044]
- Updated dependencies [c94339ad]
  - pqb@0.27.6

## 1.24.6

### Patch Changes

- Updated dependencies [2385c314]
  - pqb@0.27.5

## 1.24.5

### Patch Changes

- 465827b1: Fix code generation for `timestamps()` with custom name (#256)
- Updated dependencies [465827b1]
  - pqb@0.27.4
  - orchid-core@0.13.3

## 1.24.4

### Patch Changes

- Updated dependencies [14465bf7]
  - pqb@0.27.3
  - orchid-core@0.13.2

## 1.24.3

### Patch Changes

- 0a2795d6: Implicit join lateral (#247)
- Updated dependencies [0a2795d6]
  - pqb@0.27.2
  - orchid-core@0.13.1

## 1.24.2

### Patch Changes

- 2c19eb70: Add migration methods for enums:
  - `addEnumValues`
  - `dropEnumValues`
  - `renameEnumValues`
  - `renameType`
  - `changeTypeSchema`

## 1.24.1

### Patch Changes

- Updated dependencies [ca5d8543]
  - pqb@0.27.1

## 1.24.0

### Minor Changes

- ba3d9c2e: Change behavior of `set` inside `update` in `hasMany` and `hasAndBelongsToMany` relations for when empty array or empty object is given.
  Before, empty array/object was setting to all records, which is a bug.
  Now, empty array/object means "set to no records".
  It will nullify all connected records' foreign keys for `hasMany` and will delete all join table records for `hasAndBelongsToMany`.

### Patch Changes

- Updated dependencies [ba3d9c2e]
  - pqb@0.27.0
  - orchid-core@0.13.0

## 1.23.11

### Patch Changes

- 79da9a41: Re-export orchid-core from orchid-orm for compatibility
- Updated dependencies [79da9a41]
  - pqb@0.26.7
  - orchid-core@0.12.4

## 1.23.10

### Patch Changes

- Updated dependencies [f6dacede]
  - pqb@0.26.6

## 1.23.9

### Patch Changes

- Updated dependencies [04e441da]
  - pqb@0.26.5

## 1.23.8

### Patch Changes

- 76798e65: Fix enforcing strict: true when instantiating ORM

## 1.23.7

### Patch Changes

- ce23936a: Add TS check to enforce strict: true when creating ORM instance

## 1.23.6

### Patch Changes

- Updated dependencies [ff771568]
  - pqb@0.26.4
  - orchid-core@0.12.3

## 1.23.5

### Patch Changes

- 216988fc: Support passing join callback arg to repo (#247)
- Updated dependencies [216988fc]
  - pqb@0.26.3

## 1.23.4

### Patch Changes

- Updated dependencies [7e7fb35c]
  - orchid-core@0.12.2
  - pqb@0.26.2

## 1.23.3

### Patch Changes

- f0324edb: Ignore duplicate joins (#242)
- Updated dependencies [f0324edb]
  - pqb@0.26.1

## 1.23.2

### Patch Changes

- 012752d0: Add valibot integration
- Updated dependencies [012752d0]
  - pqb@0.26.0
  - orchid-core@0.12.1

## 1.23.1

### Patch Changes

- 404dda21: Separate query methods accepting SQL template
- Updated dependencies [404dda21]
  - pqb@0.25.1

## 1.23.0

### Minor Changes

- 46809633: Fix nested subquery `where` problem (#222)

### Patch Changes

- Updated dependencies [46809633]
  - pqb@0.25.0

## 1.22.1

### Patch Changes

- Updated dependencies [cc95e071]
  - pqb@0.24.1

## 1.22.0

### Minor Changes

- 851e840e: Significantly optimize types

### Patch Changes

- Updated dependencies [851e840e]
  - pqb@0.24.0
  - orchid-core@0.12.0

## 1.21.6

### Patch Changes

- 32d1a3be: `makeHelper`: ignore input table alias (#232)
- Updated dependencies [32d1a3be]
  - pqb@0.23.5
  - orchid-core@0.11.2

## 1.21.5

### Patch Changes

- Updated dependencies [87ef1c7f]
  - pqb@0.23.4
  - orchid-core@0.11.1

## 1.21.4

### Patch Changes

- 3a3a5d9c: Fix where relation column inside where exits typing
- Updated dependencies [3a3a5d9c]
  - pqb@0.23.3

## 1.21.3

### Patch Changes

- Updated dependencies [d85a5492]
  - pqb@0.23.2

## 1.21.2

### Patch Changes

- ceace54f: Expose columnTypes from BaseTable

## 1.21.1

### Patch Changes

- Updated dependencies [125e17d5]
  - pqb@0.23.1

## 1.21.0

### Minor Changes

- 74be332e: Optimize types

### Patch Changes

- Updated dependencies [74be332e]
  - pqb@0.23.0

## 1.20.1

### Patch Changes

- cbe9ad6b: Remove mutative (starting with \_) query methods to make it a bit more lightweight for TS checker
- Updated dependencies [cbe9ad6b]
  - pqb@0.22.1

## 1.20.0

### Minor Changes

- 4c7015b4: Support multiple column schemas for various cases

### Patch Changes

- Updated dependencies [4c7015b4]
  - pqb@0.22.0
  - orchid-core@0.11.0

## 1.19.0

### Minor Changes

- c865fa77: Add `softDelete`, rename `unScope` to `unscope`, remove `del` in favor of `delete` (#205)

### Patch Changes

- Updated dependencies [c865fa77]
  - pqb@0.21.0

## 1.18.3

### Patch Changes

- Updated dependencies [e436974f]
  - pqb@0.20.1

## 1.18.2

### Patch Changes

- Updated dependencies [d6819aa9]
  - pqb@0.20.0

## 1.18.1

### Patch Changes

- 003de3d6: Add the `scopes` feature
- Updated dependencies [003de3d6]
  - pqb@0.19.1
  - orchid-core@0.10.17

## 1.18.0

### Minor Changes

- 49780b94: Support loading of chained relations (#173)

### Patch Changes

- Updated dependencies [49780b94]
  - pqb@0.19.0

## 1.17.38

### Patch Changes

- 46382c24: Re-export everything from pqb in orchid-orm
- Updated dependencies [46382c24]
  - pqb@0.18.34
  - orchid-core@0.10.16

## 1.17.37

### Patch Changes

- 16eaadbd: Fix getting schema in orchid-orm-schema-to-zod before calling `orchidORM` for the table

## 1.17.36

### Patch Changes

- 4d71aa88: Fix codegen `belongsTo`

## 1.17.35

### Patch Changes

- bdae988c: Improve codegen: update relations syntax

## 1.17.34

### Patch Changes

- 19bff227: Improve codegen: update relations syntax, output `string` for string column instead of `varchar`
- Updated dependencies [19bff227]
  - pqb@0.18.33

## 1.17.33

### Patch Changes

- e92bf8fa: Fix codegen when generating relations for new tables
- Updated dependencies [3c089403]
  - pqb@0.18.32

## 1.17.32

### Patch Changes

- Updated dependencies [e4e4f963]
  - pqb@0.18.31

## 1.17.31

### Patch Changes

- 057b1b5a: Change type of `Query.meta.defaults` from union of string literals to `Record<string, true>`, it is a more correct type for this case and it solves (#213)
- Updated dependencies [057b1b5a]
  - pqb@0.18.30
  - orchid-core@0.10.15

## 1.17.30

### Patch Changes

- Updated dependencies [f3cfab1a]
  - pqb@0.18.29

## 1.17.29

### Patch Changes

- 4781781b: Extract init script into own package and renew it

## 1.17.28

### Patch Changes

- Updated dependencies [c56498d2]
  - pqb@0.18.28

## 1.17.27

### Patch Changes

- Updated dependencies [67bafe78]
  - pqb@0.18.27

## 1.17.26

### Patch Changes

- 96a6d588: Fix `defaults` type for optional columns (#196)
- Updated dependencies [96a6d588]
  - pqb@0.18.26
  - orchid-core@0.10.14

## 1.17.25

### Patch Changes

- Updated dependencies [3eb3705e]
  - orchid-core@0.10.13
  - pqb@0.18.25

## 1.17.24

### Patch Changes

- 0ea831ae: Return multiple records when chainging relation (#194)
- Updated dependencies [0ea831ae]
  - pqb@0.18.24

## 1.17.23

### Patch Changes

- Updated dependencies [828e22aa]
  - pqb@0.18.23

## 1.17.22

### Patch Changes

- 3fcab80e: Fix belongsTo nested create type for a required relation
- Updated dependencies [3fcab80e]
  - pqb@0.18.22

## 1.17.21

### Patch Changes

- 144e296d: Change generic columns type to the base form because it has conflicts when instantiating ORM
- Updated dependencies [144e296d]
  - pqb@0.18.21

## 1.17.20

### Patch Changes

- Updated dependencies [87a0dbae]
  - pqb@0.18.20

## 1.17.19

### Patch Changes

- 0ce2a897: Optimize exported types of columns and column methods by explicitly writing them instead of inferring
- Updated dependencies [0ce2a897]
  - pqb@0.18.19
  - orchid-core@0.10.12

## 1.17.18

### Patch Changes

- Updated dependencies [7f06c119]
  - pqb@0.18.18

## 1.17.17

### Patch Changes

- 7f39e294: Remove computed columns from the table shape for create and update in ORM (#188)
- Updated dependencies [7f39e294]
  - pqb@0.18.17
  - orchid-core@0.10.11

## 1.17.16

### Patch Changes

- Updated dependencies [eada7f0a]
  - pqb@0.18.16

## 1.17.15

### Patch Changes

- 56c5ff9f: Add computed columns (#59)
- Updated dependencies [56c5ff9f]
  - pqb@0.18.15
  - orchid-core@0.10.10

## 1.17.14

### Patch Changes

- Updated dependencies [18018604]
  - pqb@0.18.14

## 1.17.13

### Patch Changes

- Updated dependencies [2343dad6]
  - pqb@0.18.13
  - orchid-core@0.10.9

## 1.17.12

### Patch Changes

- Updated dependencies [2b467899]
  - pqb@0.18.12

## 1.17.11

### Patch Changes

- Updated dependencies [cb1c4c2c]
  - pqb@0.18.11

## 1.17.10

### Patch Changes

- 4debeb31: Add insert methods that do all the same as create methods, but return row count by default
- Updated dependencies [4debeb31]
  - pqb@0.18.10
  - orchid-core@0.10.8

## 1.17.9

### Patch Changes

- 71a805af: Change db functions to be available equally on the query itself, in select, in having, and to be chainable with column operators
- Updated dependencies [71a805af]
  - pqb@0.18.9
  - orchid-core@0.10.7

## 1.17.8

### Patch Changes

- Updated dependencies [d733e029]
  - pqb@0.18.8
  - orchid-core@0.10.6

## 1.17.7

### Patch Changes

- Updated dependencies [5c3fb301]
  - pqb@0.18.7
  - orchid-core@0.10.5

## 1.17.6

### Patch Changes

- Updated dependencies [043f0fbd]
  - pqb@0.18.6

## 1.17.5

### Patch Changes

- Updated dependencies [2d383dc6]
  - orchid-core@0.10.4
  - pqb@0.18.5

## 1.17.4

### Patch Changes

- 93006a0e: Change type of `create` for case of having multiple `belongsTo` relations to require all needed foreign keys or relation objects (#170)
- Updated dependencies [93006a0e]
  - pqb@0.18.4

## 1.17.3

### Patch Changes

- Updated dependencies [07448a7f]
  - pqb@0.18.3
  - orchid-core@0.10.3

## 1.17.2

### Patch Changes

- 64873aca: Fix generating code for json column shape (#158)
- Updated dependencies [64873aca]
  - pqb@0.18.2

## 1.17.1

### Patch Changes

- Updated dependencies [52ee35f4]
  - pqb@0.18.1
  - orchid-core@0.10.2

## 1.17.0

### Minor Changes

- ec43e167: Rename `or` to `orWhere` and remove `and`

### Patch Changes

- Updated dependencies [ec43e167]
  - pqb@0.18.0

## 1.16.2

### Patch Changes

- Updated dependencies [73b2beb8]
  - pqb@0.17.10

## 1.16.1

### Patch Changes

- Updated dependencies [64a2e733]
  - pqb@0.17.9

## 1.16.0

### Minor Changes

- 435ec9c1: Add Selectable, Insertable, Updateable, Queryable utility types. Remove TableType.

### Patch Changes

- 0b6625a0: Replace `tableToZod` utility with `schemaProvider` config in the `BaseTable`
- Updated dependencies [435ec9c1]
  - pqb@0.17.8
  - orchid-core@0.10.1

## 1.15.2

### Patch Changes

- Updated dependencies [634613ad]
  - pqb@0.17.7

## 1.15.1

### Patch Changes

- 1688e82b: Add a dependency on "pg" and "@types/pg"
- Updated dependencies [1688e82b]
  - pqb@0.17.6
  - orchid-core@0.10.0

## 1.15.0

### Minor Changes

- f92e76ed: Support relations connected by multiple columns

### Patch Changes

- Updated dependencies [f92e76ed]
  - pqb@0.17.5

## 1.14.4

### Patch Changes

- Updated dependencies [d5011e31]
  - pqb@0.17.4

## 1.14.3

### Patch Changes

- 3b63faac: Remove `LIMIT 1` SQL from `WHERE EXISTS` as it makes no difference here
- Updated dependencies [3b63faac]
  - pqb@0.17.3

## 1.14.2

### Patch Changes

- Updated dependencies [607ca901]
  - pqb@0.17.2

## 1.14.1

### Patch Changes

- ff06f0a6: Refactor relations types
- Updated dependencies [ff06f0a6]
  - pqb@0.17.1

## 1.14.0

### Minor Changes

- 83cf51c2: Rename `toSql` to `toSQL`

### Patch Changes

- Updated dependencies [83cf51c2]
  - pqb@0.17.0
  - orchid-core@0.10.0

## 1.13.9

### Patch Changes

- 52196f7d: Support searching by aggregated value in a `where` callback (#122)
- Updated dependencies [52196f7d]
  - pqb@0.16.6

## 1.13.8

### Patch Changes

- Updated dependencies [23558c67]
  - pqb@0.16.5
  - orchid-core@0.9.1

## 1.13.7

### Patch Changes

- Updated dependencies [ed4ab58c]
  - orchid-core@0.9.0
  - pqb@0.16.4

## 1.13.6

### Patch Changes

- Updated dependencies [a9e48cd8]
  - pqb@0.16.3
  - orchid-core@0.8.2

## 1.13.5

### Patch Changes

- Updated dependencies [d1dad50d]
  - pqb@0.16.2
  - orchid-core@0.8.1

## 1.13.4

### Patch Changes

- Updated dependencies [0ef20d80]
  - pqb@0.16.1

## 1.13.3

### Patch Changes

- Updated dependencies [b7a2d035]
  - pqb@0.16.0
  - orchid-core@0.8.0

## 1.13.2

### Patch Changes

- 2d860221: Add support for generated columns and for the full text search
- Updated dependencies [2d860221]
  - pqb@0.15.2
  - orchid-core@0.7.1

## 1.13.1

### Patch Changes

- Updated dependencies [d43af0b2]
  - pqb@0.15.1

## 1.13.0

### Minor Changes

- 1b3e98a5: Upgrade aggregate and window functions, having clause

### Patch Changes

- Updated dependencies [1b3e98a5]
  - pqb@0.15.0
  - orchid-core@0.7.0

## 1.12.3

### Patch Changes

- Updated dependencies [ccc5e2aa]
  - pqb@0.14.3
  - orchid-core@0.6.2

## 1.12.2

### Patch Changes

- 52fe89e5: Rename query data structure from `query` to `q` to use the `query` for different purpose
- d5dd3bd6: Allow creating records with some columns defined using a raw SQL
- 1e0e7e7a: Add `$query` and `$queryArrays` fn to the ORM, add `query` and `queryArrays` to `pqb` db.
- Updated dependencies [7a201dfc]
- Updated dependencies [52fe89e5]
- Updated dependencies [d5dd3bd6]
- Updated dependencies [1e0e7e7a]
  - pqb@0.14.2
  - orchid-core@0.6.1

## 1.12.1

### Patch Changes

- Updated dependencies [3b1bf602]
  - pqb@0.14.1

## 1.12.0

### Minor Changes

- b178ee7: Change type and behavior of raw SQL methods for the better

### Patch Changes

- Updated dependencies [b178ee7]
  - pqb@0.14.0
  - orchid-core@0.6.0

## 1.11.4

### Patch Changes

- Updated dependencies [81ebb5d]
  - pqb@0.13.3

## 1.11.3

### Patch Changes

- 754d962: Add `import` function to `rakeDb` in the project init

## 1.11.2

### Patch Changes

- Updated dependencies [a7baab8]
  - orchid-core@0.5.2
  - pqb@0.13.2

## 1.11.1

### Patch Changes

- 695f390: Internal change: change filePath property of BaseTable and extended tables to the getFilePath method
- Updated dependencies [695f390]
  - orchid-core@0.5.1
  - pqb@0.13.1

## 1.11.0

### Minor Changes

- 78b65c4: Add query hooks that can select data, run inside transaction, and after commit (#83)

### Patch Changes

- Updated dependencies [78b65c4]
  - pqb@0.13.0
  - orchid-core@0.5.0

## 1.10.6

### Patch Changes

- Updated dependencies [cbc1121]
  - pqb@0.12.5

## 1.10.5

### Patch Changes

- 0bc5919: Fix querying a relation which is absent and not required (#110)

## 1.10.4

### Patch Changes

- Updated dependencies [3116713]
  - pqb@0.12.4

## 1.10.3

### Patch Changes

- Updated dependencies [c2d3eb0]
  - pqb@0.12.3

## 1.10.2

### Patch Changes

- Updated dependencies [d16ab35]
  - pqb@0.12.2
  - orchid-core@0.4.14

## 1.10.1

### Patch Changes

- Updated dependencies [35c437e]
  - pqb@0.12.1

## 1.10.0

### Minor Changes

- 96f2cef: Disallow selecting joined tables by only their names, allow selecting them as `table.*`

### Patch Changes

- Updated dependencies [96f2cef]
  - pqb@0.12.0

## 1.9.43

### Patch Changes

- 31e7d23: Add `LIMIT 1` for `get` queries
- Updated dependencies [31e7d23]
  - pqb@0.11.35

## 1.9.42

### Patch Changes

- d8bc7cf: Support sub-queries for updating and deleting records (#105)'
- Updated dependencies [d8bc7cf]
  - pqb@0.11.34

## 1.9.41

### Patch Changes

- 275cc73: Support nested select of the same table as above
- Updated dependencies [275cc73]
  - pqb@0.11.33

## 1.9.40

### Patch Changes

- 2881707: Add `makeHelper` function to define query helper
- Updated dependencies [2881707]
  - pqb@0.11.32
  - orchid-core@0.4.13

## 1.9.39

### Patch Changes

- ee740c6: Add TableType utility (#95)

## 1.9.38

### Patch Changes

- Updated dependencies [8ae4fe3]
  - pqb@0.11.31

## 1.9.37

### Patch Changes

- Updated dependencies [e9a4095]
  - pqb@0.11.30
  - orchid-core@0.4.12

## 1.9.36

### Patch Changes

- Updated dependencies [4893640]
  - pqb@0.11.29
  - orchid-core@0.4.11

## 1.9.35

### Patch Changes

- Updated dependencies [0535450]
  - pqb@0.11.28
  - orchid-core@0.4.10

## 1.9.34

### Patch Changes

- 4287137: Add `sql` method to accept raw SQL via template literals
- Updated dependencies [4287137]
  - pqb@0.11.27
  - orchid-core@0.4.9

## 1.9.33

### Patch Changes

- Updated dependencies [2e8e2a3]
  - pqb@0.11.26

## 1.9.32

### Patch Changes

- a33d1a1: Update docs links in README.md and in package.json
- Updated dependencies [a33d1a1]
  - pqb@0.11.25

## 1.9.31

### Patch Changes

- 83d8eed: Support defining hooks on tables (#83)
- Updated dependencies [83d8eed]
  - pqb@0.11.24

## 1.9.30

### Patch Changes

- Updated dependencies [9610b44]
  - orchid-core@0.4.8
  - pqb@0.11.23

## 1.9.29

### Patch Changes

- Updated dependencies [c7298d6]
  - pqb@0.11.22

## 1.9.28

### Patch Changes

- 64353f7: Make identity column optional when creating
- 63934b5: Fix ordering and using where for the column of selected relation
- 5046e74: Fix codegen for relations when re-appliying migrations
- 23d8a2a: Fix `nowSQL` to be wrapped into parens automatically
- Updated dependencies [64353f7]
- Updated dependencies [63934b5]
- Updated dependencies [23d8a2a]
  - pqb@0.11.21
  - orchid-core@0.4.7

## 1.9.27

### Patch Changes

- Support ESM in ORM codegen

## 1.9.26

### Patch Changes

- Fix importing of ORM in the ORM codegen

## 1.9.25

### Patch Changes

- Fix exporting codegen from the ORM

## 1.9.24

### Patch Changes

- Fix exporting codegen from ORM

## 1.9.23

### Patch Changes

- Move ORM codegen module to a separate bundle

## 1.9.22

### Patch Changes

- Support returning data from a callback for creating record in `upsert`, `orCreate`
- e8a863d: Support `.join()` on relations to have JOIN LATERAL instead of LEFT JOIN LATERAL
- Updated dependencies
- Updated dependencies [e8a863d]
  - pqb@0.11.20

## 1.9.21

### Patch Changes

- Allow to customize timestamp default value with `nowSQL` option of base table
- Updated dependencies
  - pqb@0.11.19
  - orchid-core@0.4.6

## 1.9.20

### Patch Changes

- Fix selecting a plain value from a sub query in select
- Updated dependencies
  - pqb@0.11.18

## 1.9.19

### Patch Changes

- Fix aliasing relation sub queries in select; Fix ordering by selected value
- Updated dependencies
  - pqb@0.11.17

## 1.9.18

### Patch Changes

- Fix selecting nested relations
- Updated dependencies
  - pqb@0.11.16

## 1.9.17

### Patch Changes

- Fix selecting relation pluck with query methods like orderBy
- Updated dependencies
  - pqb@0.11.15

## 1.9.16

### Patch Changes

- Handle releations selects with `JOIN LATERAL` internally
- dfc2b87: Remove ability to select a relation with a string in `select` because it may be confusing
- Updated dependencies
- Updated dependencies [dfc2b87]
  - pqb@0.11.14

## 1.9.15

### Patch Changes

- Change `createFactory` to `tableFactory` and `ormFactory`; Add factory.buildMany and factory.createMany
- 96504ef: Support `as` in joinLateral relation
- Updated dependencies
- Updated dependencies [96504ef]
  - pqb@0.11.13
  - orchid-core@0.4.5

## 1.9.14

### Patch Changes

- Add testTransaction utility for tests
- Updated dependencies [cfdc2bb]
- Updated dependencies
  - pqb@0.11.12
  - orchid-core@0.4.4

## 1.9.13

### Patch Changes

- Updated dependencies
  - pqb@0.11.11
  - orchid-core@0.4.4

## 1.9.12

### Patch Changes

- Support joining a relation with a callback
- Updated dependencies
  - pqb@0.11.10
  - orchid-core@0.4.3

## 1.9.11

### Patch Changes

- Make passing this not required when customizing column types
- Updated dependencies
  - pqb@0.11.9
  - orchid-core@0.4.2

## 1.9.10

### Patch Changes

- Updated dependencies
  - pqb@0.11.8

## 1.9.9

### Patch Changes

- Support joinLateral
- Updated dependencies
  - pqb@0.11.7

## 1.9.8

### Patch Changes

- Updated dependencies
  - pqb@0.11.6

## 1.9.7

### Patch Changes

- Change result handling to a sync function as optimization
- Updated dependencies
  - pqb@0.11.5

## 1.9.6

### Patch Changes

- Updated dependencies
  - pqb@0.11.4
  - orchid-core@0.4.1

## 1.9.5

### Patch Changes

- Remove unneeded dependencies

## 1.9.4

### Patch Changes

- Replace pluralize with inflection for es module support

## 1.9.3

### Patch Changes

- Automaticly define relations from db pull or after running migrations

## 1.9.2

### Patch Changes

- Fix orchid-orm init

## 1.9.1

### Patch Changes

- Fix orchid-orm init

## 1.9.0

### Minor Changes

- Change appCodeUpdater config to take path and name of the base table from baseTable option

### Patch Changes

- Updated dependencies
  - orchid-core@0.4.0
  - pqb@0.11.3

## 1.8.1

### Patch Changes

- Updated dependencies
  - pqb@0.11.2
  - orchid-core@0.3.1

## 1.8.0

### Minor Changes

- Support overriden column types in rake-db

### Patch Changes

- Updated dependencies
  - orchid-core@0.3.0
  - pqb@0.11.1

## 1.7.0

### Minor Changes

- Implicitly pass transaction object by using AsyncLocalStorage

### Patch Changes

- Updated dependencies
  - pqb@0.11.0
  - orchid-core@0.2.0

## 1.6.40

### Patch Changes

- Update dependencies
- Updated dependencies
  - pqb@0.10.36

## 1.6.39

### Patch Changes

- Updated dependencies
  - pqb@0.10.35

## 1.6.38

### Patch Changes

- Initial support for db views
- Updated dependencies
  - orchid-core@0.1.17
  - pqb@0.10.34

## 1.6.37

### Patch Changes

- Updated dependencies
  - orchid-core@0.1.16
  - pqb@0.10.33

## 1.6.36

### Patch Changes

- Updated dependencies
  - pqb@0.10.32

## 1.6.35

### Patch Changes

- Support identity columns
- Updated dependencies
  - orchid-core@0.1.15
  - pqb@0.10.31

## 1.6.34

### Patch Changes

- Updated dependencies
  - pqb@0.10.30

## 1.6.33

### Patch Changes

- Updated dependencies
  - orchid-core@0.1.14
  - pqb@0.10.29

## 1.6.32

### Patch Changes

- Updated dependencies
  - pqb@0.10.28

## 1.6.31

### Patch Changes

- Support NULLS NOT DISTINCT for unique index
- Updated dependencies
  - pqb@0.10.27

## 1.6.30

### Patch Changes

- Updated dependencies
  - pqb@0.10.26

## 1.6.29

### Patch Changes

- Updated dependencies
  - pqb@0.10.25

## 1.6.28

### Patch Changes

- Remove undefined and void from json schema
- Updated dependencies
  - orchid-core@0.1.13
  - pqb@0.10.24

## 1.6.27

### Patch Changes

- Support db table checks and constraints
- Updated dependencies
  - orchid-core@0.1.12
  - pqb@0.10.23

## 1.6.26

### Patch Changes

- Support schema connection option
- Updated dependencies
  - pqb@0.10.22

## 1.6.25

### Patch Changes

- Improve error classes
- Updated dependencies
  - pqb@0.10.21

## 1.6.24

### Patch Changes

- Updated dependencies
  - pqb@0.10.20

## 1.6.23

### Patch Changes

- Updated dependencies
  - orchid-core@0.1.11
  - pqb@0.10.19

## 1.6.22

### Patch Changes

- Improve select and from types
- Updated dependencies
  - pqb@0.10.18

## 1.6.21

### Patch Changes

- Updated dependencies
  - orchid-core@0.1.10
  - pqb@0.10.17

## 1.6.20

### Patch Changes

- c8df1f9: Fix camelCase and PascalCase table names in codegen
- Updated dependencies
- Updated dependencies [c8df1f9]
  - orchid-core@0.1.9
  - pqb@0.10.16

## 1.6.19

### Patch Changes

- Updated dependencies
  - orchid-core@0.1.8
  - pqb@0.10.15

## 1.6.18

### Patch Changes

- Updated dependencies
  - orchid-core@0.1.7
  - pqb@0.10.14

## 1.6.17

### Patch Changes

- Support snakeCase option
- Updated dependencies
  - orchid-core@0.1.6
  - pqb@0.10.13

## 1.6.16

### Patch Changes

- Support selecting \*
- Updated dependencies
  - pqb@0.10.12

## 1.6.15

### Patch Changes

- Support runtime default; Add createManyRaw and createManyFrom
- Updated dependencies
  - orchid-core@0.1.5
  - pqb@0.10.11

## 1.6.14

### Patch Changes

- Add citext
- Updated dependencies
  - pqb@0.10.10

## 1.6.13

### Patch Changes

- 8d35851: Handle unsupported types
- Updated dependencies [8d35851]
  - pqb@0.10.9

## 1.6.12

### Patch Changes

- Support domain types
- Updated dependencies
  - orchid-core@0.1.4
  - pqb@0.10.8

## 1.6.11

### Patch Changes

- Support database CHECK validation
- Updated dependencies
  - orchid-core@0.1.3
  - pqb@0.10.7

## 1.6.10

### Patch Changes

- Make swc optional in init

## 1.6.9

### Patch Changes

- Updated dependencies
  - pqb@0.10.6

## 1.6.8

### Patch Changes

- Updated dependencies
  - pqb@0.10.5

## 1.6.7

### Patch Changes

- Show current path as a hint in init script

## 1.6.6

### Patch Changes

- Handle cancel in init script

## 1.6.5

### Patch Changes

- Choose project path in init script

## 1.6.4

### Patch Changes

- Use readonly for table in the table class
- Updated dependencies
  - pqb@0.10.4

## 1.6.3

### Patch Changes

- Add log to appCodeUpdater, change file pathes to urls when logging
- Updated dependencies
- Updated dependencies [384fbfc]
  - orchid-core@0.1.2
  - pqb@0.10.3

## 1.6.2

### Patch Changes

- Fix creating belongsTo relation when id has no default
- Updated dependencies
  - pqb@0.10.2

## 1.6.1

### Patch Changes

- Updated dependencies
  - orchid-core@0.1.1
  - pqb@0.10.1

## 1.6.0

### Minor Changes

- Move common code into separate orchid-core package

### Patch Changes

- Updated dependencies
  - orchid-core@0.1.0
  - pqb@0.10.0

## 1.5.39

### Patch Changes

- Updated dependencies
  - pqb@0.9.27

## 1.5.38

### Patch Changes

- Support join subquery
- Updated dependencies
  - pqb@0.9.26

## 1.5.37

### Patch Changes

- Fix pluck in sub query
- Updated dependencies
  - pqb@0.9.25

## 1.5.36

### Patch Changes

- Fix pluck subquery with empty result
- Updated dependencies
  - pqb@0.9.24

## 1.5.35

### Patch Changes

- Fix returning pluck from sub query
- Updated dependencies
  - pqb@0.9.23

## 1.5.34

### Patch Changes

- Fix returning related records in an extra array
- Updated dependencies
  - pqb@0.9.22

## 1.5.33

### Patch Changes

- Add method $from to orm
- Updated dependencies
  - pqb@0.9.21

## 1.5.32

### Patch Changes

- Fix number column operators
- Updated dependencies
  - pqb@0.9.20

## 1.5.31

### Patch Changes

- Updated dependencies
- Updated dependencies [aa92f25]
  - pqb@0.9.19

## 1.5.30

### Patch Changes

- Leave only dist in shipped packages
- Updated dependencies
  - pqb@0.9.18

## 1.5.29

### Patch Changes

- Updated dependencies
  - pqb@0.9.17

## 1.5.28

### Patch Changes

- Updated dependencies
  - pqb@0.9.16

## 1.5.27

### Patch Changes

- Updated dependencies
  - pqb@0.9.15

## 1.5.26

### Patch Changes

- Updated dependencies
  - pqb@0.9.14

## 1.5.25

### Patch Changes

- Change relative paths in rake-db config generated by init script

## 1.5.24

### Patch Changes

- Updated dependencies
  - pqb@0.9.13

## 1.5.23

### Patch Changes

- Fix relative path resolution on windows for orm codegen

## 1.5.22

### Patch Changes

- Make codegen to not add table to the main file when the key already exist

## 1.5.21

### Patch Changes

- Fix baseTablePath in orm codegen

## 1.5.20

### Patch Changes

- Relative path in rakeDb config

## 1.5.19

### Patch Changes

- Improve init script

## 1.5.18

### Patch Changes

- Add orCreate method
- Updated dependencies
  - pqb@0.9.12

## 1.5.17

### Patch Changes

- Improve code generation, fix ssl databaseUrl option
- Updated dependencies
  - pqb@0.9.11

## 1.5.16

### Patch Changes

- Improve code generation

## 1.5.15

### Patch Changes

- Improve init script

## 1.5.14

### Patch Changes

- Improve init script

## 1.5.13

### Patch Changes

- Fix init script

## 1.5.12

### Patch Changes

- Add init script
- Updated dependencies
  - pqb@0.9.10

## 1.5.11

### Patch Changes

- Override column types via callback
- Updated dependencies
  - pqb@0.9.9

## 1.5.10

### Patch Changes

- ee1961e: Make columnTypes optional in configs
- Updated dependencies [ee1961e]
  - pqb@0.9.8

## 1.5.9

### Patch Changes

- Updated dependencies
  - pqb@0.9.7

## 1.5.8

### Patch Changes

- Fix import path on windows in generated code

## 1.5.7

### Patch Changes

- Updated dependencies
  - pqb@0.9.6

## 1.5.6

### Patch Changes

- Updated dependencies
  - pqb@0.9.5

## 1.5.5

### Patch Changes

- ESM support for orm

## 1.5.4

### Patch Changes

- Updated dependencies
  - pqb@0.9.4

## 1.5.3

### Patch Changes

- Change package.json exports for esm support
- Updated dependencies
  - pqb@0.9.3

## 1.5.2

### Patch Changes

- Updated dependencies
  - pqb@0.9.2

## 1.5.1

### Patch Changes

- Updated dependencies
  - pqb@0.9.1

## 1.5.0

### Minor Changes

- Change index options: column or expression is required, operator renamed to opclass

### Patch Changes

- f1cd5db: Handle multiple indexes and foreignKeys of the column
- Updated dependencies
- Updated dependencies [f1cd5db]
  - pqb@0.9.0

## 1.4.22

### Patch Changes

- Change inner aspects of columns
- Updated dependencies
  - pqb@0.8.5

## 1.4.21

### Patch Changes

- Add --code cli argument to rake-db
- Improve codegen
- Updated dependencies
- Updated dependencies
  - pqb@0.8.4

## 1.4.19

### Patch Changes

- Updated dependencies
  - pqb@0.8.3

## 1.4.18

### Patch Changes

- Add code generator to change project files after migrations
- Updated dependencies
  - pqb@0.8.2

## 1.4.17

### Patch Changes

- Updated dependencies
  - pqb@0.8.1

## 2.0.0

### Minor Changes

- 3f25b4d: Rename all model words to table words, because all models here are not models in OOP meaning

### Patch Changes

- Updated dependencies [3f25b4d]
  - pqb@0.8.0
  - rake-db@2.2.0

## 1.3.16

### Patch Changes

- Refactor create and update of relations
- Updated dependencies
  - pqb@0.7.13

## 1.3.15

### Patch Changes

- Updated dependencies
  - pqb@0.7.12

## 1.3.14

### Patch Changes

- Updated dependencies
  - pqb@0.7.11

## 1.3.13

### Patch Changes

- Updated dependencies
  - pqb@0.7.10

## 1.3.12

### Patch Changes

- Updated dependencies
  - pqb@0.7.9

## 1.3.11

### Patch Changes

- Change connectionString to databaseURL option, add ssl option
- Updated dependencies
  - pqb@0.7.8

## 1.3.10

### Patch Changes

- Updated dependencies
  - pqb@0.7.7

## 1.3.9

### Patch Changes

- Updated dependencies
  - pqb@0.7.6

## 1.3.8

### Patch Changes

- Updated dependencies
  - pqb@0.7.5

## 1.3.7

### Patch Changes

- Update homepage link in package.json
- Updated dependencies
  - pqb@0.7.4

## 1.3.6

### Patch Changes

- Add required min and max parameters to text column
- Updated dependencies
  - pqb@0.7.3

## 1.3.5

### Patch Changes

- Check if through and source relations are defined

## 1.3.4

### Patch Changes

- Updated dependencies [9b8b3d5]
  - pqb@0.7.2

## 1.3.3

### Patch Changes

- Handle tables without primary key
- Updated dependencies
  - pqb@0.7.1

## 1.3.2

### Patch Changes

- 1147182: Run relation callbacks when creating/updating/deleting in a nested way

## 1.3.0

### Minor Changes

- 883c3e4: Add changeset

### Patch Changes

- Updated dependencies [883c3e4]
  - pqb@0.7.0
