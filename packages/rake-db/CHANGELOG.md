# rake-db

## 2.37.76

### Patch Changes

- 4fcd3e9d: Create views after the tables and columns that they read in generated migrations (#1252)

  Views are created in the order of the `views` option. If a view reads another view, list it after that view.

- e6a35231: Recreate views in generated migrations when they block dropping a column or changing its type (#1252)

  If recreating the view would lose something that isn't defined in the code, such as a trigger, `db g` stops with an error that names the reason.

- ee393db9: Fix rolling back generated migrations that drop or recreate a view (#1252)

  Migrations generated earlier can have wrong options in `dropView`. Before rolling them back, check that the options match the dropped view, especially `securityInvoker`: it is enabled when omitted.

## 2.37.75

### Patch Changes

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

## 2.37.74

### Patch Changes

- Updated dependencies [091b90b2]
- Updated dependencies [9f541e60]
- Updated dependencies [2174ceee]
- Updated dependencies [94cc35fc]
- Updated dependencies [8b2c7512]
  - pqb@0.73.62

## 2.37.73

### Patch Changes

- Updated dependencies [d112a43f]
- Updated dependencies [7818b3e0]
- Updated dependencies [04c282d3]
  - pqb@0.73.61

## 2.37.72

### Patch Changes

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

## 2.37.71

### Patch Changes

- Updated dependencies [ad51bb94]
- Updated dependencies [98505c21]
- Updated dependencies [334bf00f]
- Updated dependencies [12dad519]
- Updated dependencies [d7c46bc7]
- Updated dependencies [b3113682]
- Updated dependencies [725304ad]
  - pqb@0.73.59

## 2.37.70

### Patch Changes

- d2746e6c: Fix migration generation for column type changes such as `integer` to `boolean` and `uuid` to `text` (#962)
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

## 2.37.69

### Patch Changes

- f10fcd62: Fix `transaction: 'per-migration'` applying a migration but failing to save its version on postgres.js v4 and Bun (#1003)
- Updated dependencies [efd66488]
  - pqb@0.73.57

## 2.37.68

### Patch Changes

- 153e011a: Fix escaping of SQL in generated migrations and `db pull` (#966)
- Updated dependencies [153e011a]
  - pqb@0.73.56

## 2.37.67

### Patch Changes

- Updated dependencies [ad0a054b]
  - pqb@0.73.55

## 2.37.66

### Patch Changes

- Updated dependencies [dc069e4f]
  - pqb@0.73.54

## 2.37.65

### Patch Changes

- Updated dependencies [e8aad9b6]
  - pqb@0.73.53

## 2.37.64

### Patch Changes

- Updated dependencies [959a6e31]
  - pqb@0.73.52

## 2.37.63

### Patch Changes

- Updated dependencies [0c5f08f4]
  - pqb@0.73.51

## 2.37.62

### Patch Changes

- Updated dependencies [c02fcf62]
  - pqb@0.73.50

## 2.37.61

### Patch Changes

- Updated dependencies [1e5494b1]
  - pqb@0.73.49

## 2.37.60

### Patch Changes

- Updated dependencies [3dc66156]
  - pqb@0.73.48

## 2.37.59

### Patch Changes

- Updated dependencies [027395f9]
  - pqb@0.73.47

## 2.37.58

### Patch Changes

- Updated dependencies [a8ce6e4c]
  - pqb@0.73.46

## 2.37.57

### Patch Changes

- Updated dependencies [9256cbbb]
  - pqb@0.73.45

## 2.37.56

### Patch Changes

- Updated dependencies [f12b4b21]
  - pqb@0.73.44

## 2.37.55

### Patch Changes

- Updated dependencies [cc3cc636]
  - pqb@0.73.43

## 2.37.54

### Patch Changes

- Updated dependencies [d2b8fff0]
  - pqb@0.73.42

## 2.37.53

### Patch Changes

- Updated dependencies [40bb77a1]
  - pqb@0.73.41

## 2.37.52

### Patch Changes

- Updated dependencies [66b12d2f]
  - pqb@0.73.40

## 2.37.51

### Patch Changes

- Updated dependencies [00cb6a5e]
  - pqb@0.73.39

## 2.37.50

### Patch Changes

- Updated dependencies [075b87a5]
  - pqb@0.73.38

## 2.37.49

### Patch Changes

- Updated dependencies [d69524f2]
  - pqb@0.73.37

## 2.37.48

### Patch Changes

- Updated dependencies [01112c37]
  - pqb@0.73.36

## 2.37.47

### Patch Changes

- 37aadf61: Support postgres.js v4, and limit the `postgres` peer dependency to v3 and v4
- Updated dependencies [37aadf61]
  - pqb@0.73.35

## 2.37.46

### Patch Changes

- Updated dependencies [f8e0758d]
  - pqb@0.73.34

## 2.37.45

### Patch Changes

- Updated dependencies [d704a9d6]
  - pqb@0.73.33

## 2.37.44

### Patch Changes

- Updated dependencies [378c6807]
  - pqb@0.73.32

## 2.37.43

### Patch Changes

- Updated dependencies [5dba66b0]
  - pqb@0.73.31

## 2.37.42

### Patch Changes

- Updated dependencies [bf826cbe]
- Updated dependencies [bf826cbe]
  - pqb@0.73.30

## 2.37.41

### Patch Changes

- Updated dependencies [88adcf80]
  - pqb@0.73.29

## 2.37.40

### Patch Changes

- Updated dependencies [a1e9c8c1]
  - pqb@0.73.28

## 2.37.39

### Patch Changes

- Updated dependencies [3df6576c]
  - pqb@0.73.27

## 2.37.38

### Patch Changes

- Updated dependencies [0a160f3c]
  - pqb@0.73.26

## 2.37.37

### Patch Changes

- Updated dependencies [ed3d58ad]
  - pqb@0.73.25

## 2.37.36

### Patch Changes

- Updated dependencies [3c6f3286]
  - pqb@0.73.24

## 2.37.35

### Patch Changes

- Updated dependencies [b3c1f3b3]
  - pqb@0.73.23

## 2.37.34

### Patch Changes

- Updated dependencies [615648f0]
  - pqb@0.73.22

## 2.37.33

### Patch Changes

- Updated dependencies [afdd377a]
  - pqb@0.73.21

## 2.37.32

### Patch Changes

- Updated dependencies [68230ddb]
  - pqb@0.73.20

## 2.37.31

### Patch Changes

- Updated dependencies [64a0ecef]
  - pqb@0.73.19

## 2.37.30

### Patch Changes

- Updated dependencies [22406461]
  - pqb@0.73.18

## 2.37.29

### Patch Changes

- Updated dependencies [4971f33a]
  - pqb@0.73.17

## 2.37.28

### Patch Changes

- Updated dependencies [438b8044]
  - pqb@0.73.16

## 2.37.27

### Patch Changes

- Updated dependencies [e2f935cc]
- Updated dependencies [e2f935cc]
  - pqb@0.73.15

## 2.37.26

### Patch Changes

- Updated dependencies [4ca0271e]
  - pqb@0.73.14

## 2.37.25

### Patch Changes

- Updated dependencies [f660fb8e]
- Updated dependencies [f660fb8e]
- Updated dependencies [f660fb8e]
  - pqb@0.73.13

## 2.37.24

### Patch Changes

- Updated dependencies [5d6f778e]
  - pqb@0.73.12

## 2.37.23

### Patch Changes

- Updated dependencies [aac8573f]
  - pqb@0.73.11

## 2.37.22

### Patch Changes

- Updated dependencies [7ad9a5b1]
  - pqb@0.73.10

## 2.37.21

### Patch Changes

- Updated dependencies [04f52ca2]
- Updated dependencies [04f52ca2]
  - pqb@0.73.9

## 2.37.20

### Patch Changes

- Updated dependencies [4c2070a0]
  - pqb@0.73.8

## 2.37.19

### Patch Changes

- 10485415: Fix check columns in database introspection when checks in different tables share a name (#783)

## 2.37.18

### Patch Changes

- e1d0a44f: Fix composite primary key column order in database introspection (#783)

## 2.37.17

### Patch Changes

- 01850050: Fix composite foreign key column order in database introspection (#763)

## 2.37.16

### Patch Changes

- Updated dependencies [27ea1e0a]
  - pqb@0.73.7

## 2.37.15

### Patch Changes

- 276ba0e0: Fail with an error instead of hanging when an interactive prompt is needed but stdin is not a TTY (#777)

## 2.37.14

### Patch Changes

- 9c038406: Add `migrationLockKey` option to customize the advisory lock key used for migrations (#771)

## 2.37.13

### Patch Changes

- 6f94181e: Fix `migrate` running a migration from another `migrations` object with the same key (#764)

## 2.37.12

### Patch Changes

- 66424a72: Fix migration generator failing on global default privileges when not connected as `postgres` (#769)

## 2.37.11

### Patch Changes

- 70d44750: Fix migration generator trying to drop the bootstrap superuser when it isn't named `postgres` (#766)

## 2.37.10

### Patch Changes

- Updated dependencies [9dc6f7db]
  - pqb@0.73.6

## 2.37.9

### Patch Changes

- Updated dependencies [770ebf1a]
  - pqb@0.73.5

## 2.37.8

### Patch Changes

- Updated dependencies [81167bf4]
- Updated dependencies [8fa3cce6]
- Updated dependencies [29d4b0ae]
- Updated dependencies [8feed8cf]
  - pqb@0.73.4

## 2.37.7

### Patch Changes

- Updated dependencies [2ae6d24d]
  - pqb@0.73.3

## 2.37.6

### Patch Changes

- 6fb601f1: Log savepoint queries (#741)
- Updated dependencies [6fb601f1]
  - pqb@0.73.2

## 2.37.5

### Patch Changes

- Updated dependencies [12d38d16]
  - pqb@0.73.1

## 2.37.4

### Patch Changes

- Updated dependencies [2c14e41e]
  - pqb@0.73.0

## 2.37.3

### Patch Changes

- Updated dependencies [39566098]
- Updated dependencies [f4f4c32b]
  - pqb@0.72.3

## 2.37.2

### Patch Changes

- Updated dependencies [ac3dfbdf]
  - pqb@0.72.2

## 2.37.1

### Patch Changes

- Updated dependencies [3fae4dba]
  - pqb@0.72.1

## 2.37.0

### Minor Changes

- 5fb41dcd: Introducing new function-style table design (#401)

### Patch Changes

- Updated dependencies [5fb41dcd]
  - pqb@0.72.0

## 2.36.19

### Patch Changes

- Updated dependencies [76097ede]
  - pqb@0.71.4

## 2.36.18

### Patch Changes

- Updated dependencies [966848d5]
  - pqb@0.71.3

## 2.36.17

### Patch Changes

- f55dadd7: Fix array default handling in migrations generator (#732)
- Updated dependencies [4d9b9266]
- Updated dependencies [8eac98fc]
  - pqb@0.71.2

## 2.36.16

### Patch Changes

- fddef227: Add support for deferrable unique constraints across unique declaration APIs and migration generation (#729)
- Updated dependencies [2bac7b53]
- Updated dependencies [fddef227]
  - pqb@0.71.1

## 2.36.15

### Patch Changes

- Updated dependencies [076fb491]
  - pqb@0.71.0

## 2.36.14

### Patch Changes

- 0767f515: Fix respecting log: false by `migrate` function (#658)
- Updated dependencies [3a8de4ee]
- Updated dependencies [95bd76be]
  - pqb@0.70.0

## 2.36.13

### Patch Changes

- 37f3c7f2: Fix createMigrationChangeFn type (#718)
- Updated dependencies [52eb904e]
- Updated dependencies [69fe4742]
  - pqb@0.69.0

## 2.36.12

### Patch Changes

- Updated dependencies [97716c73]
  - pqb@0.68.1

## 2.36.11

### Patch Changes

- Updated dependencies [87ab0e84]
- Updated dependencies [d5297f38]
- Updated dependencies [8bf9c067]
  - pqb@0.68.0

## 2.36.10

### Patch Changes

- Updated dependencies [ccba1514]
  - pqb@0.67.7

## 2.36.9

### Patch Changes

- 24729470: Fix `createMigrationChangeFn` arg type to just `columnTypes` (#718)

## 2.36.8

### Patch Changes

- Updated dependencies [d052e1f1]
- Updated dependencies [1dd28a33]
  - pqb@0.67.6

## 2.36.7

### Patch Changes

- 54271234: Add first-class regular PostgreSQL view definitions to Orchid ORM with `$views`, relation support, and opt-in migration generation (#360)
- 54271234: Add first-class materialized view definitions, migration generation, and refresh helpers (#360)
- 54271234: Add materialized view migration helpers, pull support, generated migrations, and docs (#360)
- Updated dependencies [54271234]
- Updated dependencies [54271234]
  - pqb@0.67.5

## 2.36.6

### Patch Changes

- Updated dependencies [4bc6e486]
  - pqb@0.67.4

## 2.36.5

### Patch Changes

- 2f2d4fb3: Support nested upsert in update of hasMany and hasAndBelongsToMany relations (#385)
- Updated dependencies [2f2d4fb3]
  - pqb@0.67.3

## 2.36.4

### Patch Changes

- 7eed82af: Support renaming enum values in migration generator (#715)

## 2.36.3

### Patch Changes

- Updated dependencies [3b63b4af]
  - pqb@0.67.2

## 2.36.2

### Patch Changes

- 8648dd79: Fix logging config issue for rake-db `migrate` (#658)

## 2.36.1

### Patch Changes

- Updated dependencies [69a881b3]
  - pqb@0.67.1

## 2.36.0

### Minor Changes

- 8af75160: Bun SQL support (#601)

### Patch Changes

- Updated dependencies [8af75160]
  - pqb@0.67.0

## 2.35.1

### Patch Changes

- Updated dependencies [c677743f]
  - pqb@0.66.8

## 2.35.0

### Minor Changes

- 138c9b57: Default rake-db `createView` to `securityInvoker: true` so views over RLS-managed tables use caller permissions and caller policies unless explicitly opted out with `securityInvoker: false` (#611)

### Patch Changes

- 693c7c81: Add typed PostgreSQL grant and revoke support across ORM metadata, rake-db migrations, generated migration reconciliation, and table-local grant declarations (#611)
- 6b9ea510: Add row-level security policy support for migrations, introspection, and generated migration output (#611)
- Updated dependencies [67530de1]
- Updated dependencies [a0be9a3c]
- Updated dependencies [0c7f752f]
- Updated dependencies [693c7c81]
- Updated dependencies [8d29f90f]
- Updated dependencies [6b9ea510]
  - pqb@0.66.7

## 2.34.1

### Patch Changes

- Updated dependencies [dffaed9b]
  - pqb@0.66.6

## 2.34.0

### Minor Changes

- 2da5fa37: Support standalone change helpers in migrations, so constraints and indexes can be added, dropped, or changed with concise forms like `t.add(t.foreignKey(...))` and `t.drop(t.index(...))`. The old `t.noForeignKey()` helper was removed. (#705)

### Patch Changes

- Updated dependencies [31a98562]
  - pqb@0.66.5

## 2.33.12

### Patch Changes

- 8d98a8a0: Fix savepoint handling for postgres-js: rolled back savepoint used to rollback the transaction, now it won't (#702)
- Updated dependencies [8d98a8a0]
  - pqb@0.66.4

## 2.33.11

### Patch Changes

- 12bfa1a0: rake-db migrations: support t.check in t.change, support t.change solely on t.foreignKey, add t.noForeignKey for t.change for dropping the foreign key (#700)

## 2.33.10

### Patch Changes

- Updated dependencies [face9a1f]
  - pqb@0.66.3

## 2.33.9

### Patch Changes

- e1a8ac51: Make table classes immutable so you can initiate them twice with no side-effects (#695)
- Updated dependencies [e1a8ac51]
  - pqb@0.66.2

## 2.33.8

### Patch Changes

- Updated dependencies [b72b95a9]
- Updated dependencies [716af61c]
  - pqb@0.66.1

## 2.33.7

### Patch Changes

- Updated dependencies [925d9000]
  - pqb@0.66.0

## 2.33.6

### Patch Changes

- Updated dependencies [22f06cfd]
  - pqb@0.65.6

## 2.33.5

### Patch Changes

- aad1bd0e: Support `rls` setting in `orchidORM`, support `enable` and `force` of RLS (#611)
- Updated dependencies [aad1bd0e]
  - pqb@0.65.5

## 2.33.4

### Patch Changes

- Updated dependencies [212a97c3]
  - pqb@0.65.4

## 2.33.3

### Patch Changes

- e40de01e: Add "if not exists" logic by default to createRole
- 7e9b715f: Support setting role and session config in transactions (#611)
- Updated dependencies [7e9b715f]
  - pqb@0.65.3

## 2.33.2

### Patch Changes

- Updated dependencies [cd4b919e]
  - pqb@0.65.2

## 2.33.1

### Patch Changes

- Updated dependencies [2b4dc329]
  - pqb@0.65.1

## 2.33.0

### Minor Changes

- 86f7468a: Refactor db adapters, the only public change is `reconfigure` -> `clone` (#601)

### Patch Changes

- fbded6a9: Update packages build artifacts generation
- Updated dependencies [86f7468a]
- Updated dependencies [fbded6a9]
  - pqb@0.65.0

## 2.32.2

### Patch Changes

- Updated dependencies [86c7521b]
  - pqb@0.64.1

## 2.32.1

### Patch Changes

- Updated dependencies [0ab38b0b]
  - pqb@0.64.0

## 2.32.0

### Minor Changes

- 92f420ff: Add explicit SQL session scope support via `$withOptions({ role, setConfig })` (#611).

  This adds a new RLS-friendly capability:

  - Set a Postgres role for a callback scope with `role`.
  - Set request-scoped Postgres settings (such as `app.tenant_id`) with `setConfig`.
  - Have those session values automatically applied to queries in that scope, including queries inside explicit transactions.
  - Get automatic restoration of previous session values after the callback completes.

  To keep behavior predictable, nested SQL session scopes are rejected: if an outer scope already defines `role` or `setConfig`, defining them again in an inner scope throws.

### Patch Changes

- 9ce55f77: Support baseTable, snakeCase, language, noPrimaryKey options in migrate functions (#683)
- c02e1e1f: Export Db, QueryHelperResult, QuerySchema from pqb and orchid-orm (#682)
- c9835a5b: Support `baseTable` in programmatic migrations to set `snakeCase`, `language`; support `noPrimaryKey` option in programmatic migrations (#684)
- Updated dependencies [92f420ff]
- Updated dependencies [c02e1e1f]
  - pqb@0.63.0

## 2.31.1

### Patch Changes

- 554f232f: Update pqb exports
- Updated dependencies [554f232f]
  - pqb@0.62.1

## 2.31.0

### Minor Changes

- 4e89c1e: Migrations programmatic usage refactoring (#671)
  - `makeRakeDbConfig` is dropped — `migrate`, `rollback`, and `redo` now process config parameters on their own.
  - `migrate()` now creates the migrations schema/table when called inside a transaction, so the `createMigrationsSchemaAndTable` pre-creation workaround is no longer needed.
  - `createMigrationChangeFn` is added to create the `change` function used by migration files, optionally accepting `columnTypes` from a `BaseTable` to support custom column types in migrations.
  - `runMigration` now accepts `log` and `logger` options to control console output.

### Patch Changes

- bc0028a: Handle migrations table creation in rake-db in transaction (#671)
- Updated dependencies [2bea15d]
- Updated dependencies [4251a1d]
- Updated dependencies [3f2a3f2]
  - pqb@0.62.0

## 2.30.9

### Patch Changes

- Updated dependencies [8f8f192]
  - pqb@0.61.13

## 2.30.8

### Patch Changes

- a3623ee: Add support for default privileges (#611)
- Updated dependencies [a3623ee]
  - pqb@0.61.12

## 2.30.7

### Patch Changes

- Updated dependencies [6106f6f]
  - pqb@0.61.11

## 2.30.6

### Patch Changes

- cb09b51: Support managing db roles (#611)
- Updated dependencies [cb09b51]
  - pqb@0.61.10

## 2.30.5

### Patch Changes

- Updated dependencies [bb3a3e1]
  - pqb@0.61.9

## 2.30.4

### Patch Changes

- Updated dependencies [506bc7b]
  - pqb@0.61.8

## 2.30.3

### Patch Changes

- Updated dependencies [3e2d5e7]
  - pqb@0.61.7

## 2.30.2

### Patch Changes

- Updated dependencies [5a09abb]
- Updated dependencies [6684e0d]
  - pqb@0.61.6

## 2.30.1

### Patch Changes

- a00fc38: Update transactions nested calls to restore parent transaction search_path; Do a nested transaction call in rake-db `migrate` always, even if already in transaction (#654)
- Updated dependencies [a00fc38]
  - pqb@0.61.5

## 2.30.0

### Minor Changes

- 38f6948: Use `schema` property from db options in `rake-db`, remove `schema` property from `rake-db` config (#664)

### Patch Changes

- 9c4eb6d: Add `transactionSearchPath` for multi-tenancy in migrations (#654)
- Updated dependencies [5ca8893]
- Updated dependencies [9c4eb6d]
  - pqb@0.61.4

## 2.29.10

### Patch Changes

- Updated dependencies [0637755]
  - pqb@0.61.3

## 2.29.9

### Patch Changes

- af36d28: Expose createMigrationsSchemaAndTable to create migrations table (#646)

## 2.29.8

### Patch Changes

- 1a97bb0: Fix migrator for clock_timestamp() default (#647)
- Updated dependencies [1a97bb0]
  - pqb@0.61.2

## 2.29.7

### Patch Changes

- e6e197c: Change migration generator to output current `now` values for timestamps (#647)
- Updated dependencies [e6e197c]
  - pqb@0.61.1

## 2.29.6

### Patch Changes

- Updated dependencies [232526b]
- Updated dependencies [9496a1a]
  - pqb@0.61.0

## 2.29.5

### Patch Changes

- Updated dependencies [38f6105]
  - pqb@0.60.6

## 2.29.4

### Patch Changes

- 138071b: Add missing exports of `createDatabase`, `createSchema`, etc.
- Updated dependencies [5be3ae4]
  - pqb@0.60.5

## 2.29.3

### Patch Changes

- Updated dependencies [eb92c70]
- Updated dependencies [61c25a0]
  - pqb@0.60.4

## 2.29.2

### Patch Changes

- ced3c34: Fix inferring migrations path (#639)

## 2.29.1

### Patch Changes

- e8e195d: Fix rakeDb.run; add `sql.unsafe`; deprecate `raw` (#637)
- Updated dependencies [e8e195d]
  - pqb@0.60.3

## 2.29.0

### Minor Changes

- fe1347d: Rework migrations interface (#622)

  Changing the way how to run migrations programmatically, see breaking changes and [Programmatic use](https://orchid-orm.netlify.app/guide/migration-programmatic-use.html).

  Don't drop the schema specified in `rake-db` schema option when running migrations generator (#633).

  If the `rake-db` schema option is specified, create all tables and other db objects in it.

### Patch Changes

- Updated dependencies [fe1347d]
  - pqb@0.60.2

## 2.28.1

### Patch Changes

- Updated dependencies [cb44228]
  - pqb@0.60.1

## 2.28.0

### Minor Changes

- e583b8a: Support static and dynamic `schema` property in ORM config and individual tables (#614)

### Patch Changes

- Updated dependencies [e583b8a]
  - pqb@0.60.0

## 2.27.33

### Patch Changes

- Updated dependencies [4b8f569]
  - pqb@0.59.3

## 2.27.32

### Patch Changes

- Updated dependencies [1b4f67f]
  - pqb@0.59.2

## 2.27.31

### Patch Changes

- Updated dependencies [5eb7f20]
  - pqb@0.59.1

## 2.27.30

### Patch Changes

- Updated dependencies [de0a9a2]
  - pqb@0.59.0

## 2.27.29

### Patch Changes

- Updated dependencies [8d5f051]
  - pqb@0.58.5

## 2.27.28

### Patch Changes

- Updated dependencies [df5a123]
  - pqb@0.58.4

## 2.27.27

### Patch Changes

- 452a485: Prevent recreating a primary key for an unrelated column change (#609)
- Updated dependencies [e4a6d1f]
  - pqb@0.58.3

## 2.27.26

### Patch Changes

- Updated dependencies [a8d35b5]
  - pqb@0.58.2

## 2.27.25

### Patch Changes

- Updated dependencies [60760a2]
  - pqb@0.58.1

## 2.27.24

### Patch Changes

- f4d3a7d: Optimize nested create/connect/connectOrCreate for belongsTo (#550)
- Updated dependencies [f4d3a7d]
  - pqb@0.58.0

## 2.27.23

### Patch Changes

- Updated dependencies [16ae87a]
  - pqb@0.57.7

## 2.27.22

### Patch Changes

- Updated dependencies [eaffb38]
  - pqb@0.57.6

## 2.27.21

### Patch Changes

- b024695: Fix migration gen handling of array types in SQLs (#590)

## 2.27.20

### Patch Changes

- Updated dependencies [449985e]
- Updated dependencies [4428542]
- Updated dependencies [5376a01]
  - pqb@0.57.5

## 2.27.19

### Patch Changes

- 4163993: Support transaction: 'per-migration' config (#594)
- Updated dependencies [95c535e]
- Updated dependencies [8e59669]
  - pqb@0.57.4

## 2.27.18

### Patch Changes

- Updated dependencies [66ca9fb]
  - pqb@0.57.3

## 2.27.17

### Patch Changes

- Updated dependencies [d66b05e]
  - pqb@0.57.2

## 2.27.16

### Patch Changes

- ae4a9ef: Include `typesVersions` package.json setting that is needed when user has moduleResolution: 'node' in their tsconfig
- Updated dependencies [ae4a9ef]
  - pqb@0.57.1
  - orchid-core@0.29.7

## 2.27.15

### Patch Changes

- Updated dependencies [9606919]
  - pqb@0.57.0

## 2.27.14

### Patch Changes

- Updated dependencies [1e4401f]
  - pqb@0.56.13

## 2.27.13

### Patch Changes

- 60f9baa: Do not close db prematurely when migrating with postgres.js when having recurrent migrations (#581)
- Updated dependencies [40a323d]
- Updated dependencies [4bc4d08]
- Updated dependencies [d77e2d4]
- Updated dependencies [be4bac3]
- Updated dependencies [a85cec0]
  - pqb@0.56.12

## 2.27.12

### Patch Changes

- 17d2ba6: Fix typing bundling typing issues and add safety measures for that (576)
- Updated dependencies [17d2ba6]
  - orchid-core@0.29.6
  - pqb@0.56.11

## 2.27.11

### Patch Changes

- Updated dependencies [d629a2c]
- Updated dependencies [62ec814]
- Updated dependencies [4176cdc]
- Updated dependencies [d579696]
- Updated dependencies [fa8955e]
- Updated dependencies [21aaa51]
  - pqb@0.56.10
  - orchid-core@0.29.5

## 2.27.10

### Patch Changes

- Updated dependencies [b097a78]
  - pqb@0.56.9

## 2.27.9

### Patch Changes

- Updated dependencies [34b3b8c]
- Updated dependencies [bf4bdb5]
- Updated dependencies [3453ead]
- Updated dependencies [3669e60]
- Updated dependencies [5549b53]
  - pqb@0.56.8
  - orchid-core@0.29.4

## 2.27.8

### Patch Changes

- d5154b4: Fix bundling of rake-db adapters to not include full rake-db into each adapter
- Updated dependencies [d5154b4]
  - orchid-core@0.29.3
  - pqb@0.56.7

## 2.27.7

### Patch Changes

- 5dd8632: Index, unique, exclude, other indexes: move `name` from being an argument to the options object (#572)
- 8c49177: Remove `column.as(...)` from generated migrations (#573)
- Updated dependencies [2f6c64b]
- Updated dependencies [5dd8632]
- Updated dependencies [8c49177]
  - pqb@0.56.6

## 2.27.6

### Patch Changes

- Updated dependencies [1d6636b]
- Updated dependencies [35c8828]
  - pqb@0.56.5
  - orchid-core@0.29.2

## 2.27.5

### Patch Changes

- Updated dependencies [0bcc60a]
  - pqb@0.56.4

## 2.27.4

### Patch Changes

- 7d5e9bc: Export adapters from rake-db (#571)

## 2.27.3

### Patch Changes

- Updated dependencies [d334b3c]
  - pqb@0.56.3

## 2.27.2

### Patch Changes

- 39331d2: Bump packages
- b776b63: Close connection after makeConnectAndMigrate
- Updated dependencies [39331d2]
  - orchid-core@0.29.1
  - pqb@0.56.2

## 2.27.1

### Patch Changes

- 913b15c: Support running migrations for dynamically specified databases with makeConnectAndMigrate (#562)
- Updated dependencies [b003feb]
- Updated dependencies [db77489]
- Updated dependencies [fe746b0]
- Updated dependencies [8b2547b]
- Updated dependencies [07621c0]
  - pqb@0.56.1

## 2.27.0

### Minor Changes

- ea7c374: Support porsager/postgres driver

### Patch Changes

- Updated dependencies [ea7c374]
  - pqb@0.56.0
  - orchid-core@0.29.0

## 2.26.0

### Minor Changes

- 26e65c2: Change rake-db to have explicit exports, and export a `migrateFiles` utility function (#548)

### Patch Changes

- Updated dependencies [26e65c2]
  - orchid-core@0.28.1
  - pqb@0.55.1

## 2.25.17

### Patch Changes

- Updated dependencies [a354d61]
  - pqb@0.55.0
  - orchid-core@0.28.0

## 2.25.16

### Patch Changes

- 908abd6: Replace spaces with dashes when generating migrations (#546)
- 1c8d4c8: Prevent non-sequential migrations (#542)
- Updated dependencies [91021fc]
  - pqb@0.54.3

## 2.25.15

### Patch Changes

- Updated dependencies [fdfb0c8]
- Updated dependencies [6b19c11]
- Updated dependencies [8513275]
  - pqb@0.54.2
  - orchid-core@0.27.2

## 2.25.14

### Patch Changes

- Updated dependencies [85babff]
  - pqb@0.54.1
  - orchid-core@0.27.1

## 2.25.13

### Patch Changes

- 1180964: Fix rakeDb.lazy typing (#538)
- Updated dependencies [e0ae8d0]
- Updated dependencies [90e810f]
- Updated dependencies [428c638]
  - pqb@0.54.0
  - orchid-core@0.27.0

## 2.25.12

### Patch Changes

- Updated dependencies [51ac366]
  - pqb@0.53.0
  - orchid-core@0.26.0

## 2.25.11

### Patch Changes

- 8e3430b: snake_case to camelCase in generated migrations (#532)
- Updated dependencies [8e3430b]
- Updated dependencies [dbcbb0e]
- Updated dependencies [4e4548e]
  - pqb@0.52.3
  - orchid-core@0.25.2

## 2.25.10

### Patch Changes

- 10dcbeb: Improve custom column types handling in migration generator (#528)
- ebfc47f: Support migration generation handling of enum arrays (#529)
- Updated dependencies [10dcbeb]
- Updated dependencies [640a9d7]
  - pqb@0.52.2
  - orchid-core@0.25.1

## 2.25.9

### Patch Changes

- 52aab98: Fix `dropEnumValues` in migrations when there is a primary key column using the enum type (#516)
- 261f5b1: Fix creating and dropping a table with a self-referencing foreign key (#524)

## 2.25.8

### Patch Changes

- Updated dependencies [e39cc7b]
  - pqb@0.52.1

## 2.25.7

### Patch Changes

- Updated dependencies [bffa246]
- Updated dependencies [53dc5f7]
  - pqb@0.52.0
  - orchid-core@0.25.0

## 2.25.6

### Patch Changes

- Updated dependencies [ccaca1e]
  - pqb@0.51.6

## 2.25.5

### Patch Changes

- 6f24d3c: Support migration to change column from enum to text without recreating it (#516)
- Updated dependencies [6f24d3c]
  - pqb@0.51.5

## 2.25.4

### Patch Changes

- c92d760: Upgrade to Zod v4 (#514)
- Updated dependencies [c92d760]
- Updated dependencies [d1e3937]
  - pqb@0.51.4
  - orchid-core@0.24.2

## 2.25.3

### Patch Changes

- Updated dependencies [5d88c9b]
- Updated dependencies [91f621f]
- Updated dependencies [8e16646]
  - pqb@0.51.3
  - orchid-core@0.24.1

## 2.25.2

### Patch Changes

- de6d1e4: Fix nullable enum column migration (#498)
- Updated dependencies [f46f61c]
- Updated dependencies [59b2b80]
- Updated dependencies [1ea2b92]
- Updated dependencies [84c0694]
- Updated dependencies [de6d1e4]
  - pqb@0.51.2
  - orchid-core@0.24.1

## 2.25.1

### Patch Changes

- Updated dependencies [89ed3bb]
- Updated dependencies [5cefa64]
  - pqb@0.51.1

## 2.25.0

### Minor Changes

- b691361: Support various db entities in `generatorIgnore`, fix bug in generator when dropping multiple inter-dependent entities at once (#493)

### Patch Changes

- Updated dependencies [b691361]
  - pqb@0.51.0

## 2.24.0

### Minor Changes

- 9f32798: Re-implement `chain` to make it much more flexible (#488)

### Patch Changes

- Updated dependencies [9f32798]
  - pqb@0.50.0
  - orchid-core@0.24.0

## 2.23.52

### Patch Changes

- Updated dependencies [52cbced]
  - pqb@0.49.1

## 2.23.51

### Patch Changes

- Updated dependencies [381d3bd]
  - pqb@0.49.0
  - orchid-core@0.23.3

## 2.23.50

### Patch Changes

- Updated dependencies [afc3fce]
  - pqb@0.48.6

## 2.23.49

### Patch Changes

- Updated dependencies [cbeb8a5]
  - pqb@0.48.5
  - orchid-core@0.23.2

## 2.23.48

### Patch Changes

- 7aae879: Fix pluck of selected relation that has softDelete (#483)
- Updated dependencies [7aae879]
  - pqb@0.48.4

## 2.23.47

### Patch Changes

- 9721b81: Fix handling self-referencing foreign keys in the migration codegen (#482)
- Updated dependencies [5ad0d69]
  - pqb@0.48.3

## 2.23.46

### Patch Changes

- Updated dependencies [b2c4f66]
  - pqb@0.48.2

## 2.23.45

### Patch Changes

- Updated dependencies [2598f25]
  - pqb@0.48.1

## 2.23.44

### Patch Changes

- Updated dependencies [e88a883]
  - pqb@0.48.0

## 2.23.43

### Patch Changes

- 4aa3040: Fix codegen for index names (#477)
- ff3929c: Fix handling of `expression` option on a column index (#476)
- Updated dependencies [4aa3040]
- Updated dependencies [ff3929c]
- Updated dependencies [4d508f1]
  - pqb@0.47.5
  - orchid-core@0.23.1

## 2.23.42

### Patch Changes

- Updated dependencies [68ef9f7]
  - pqb@0.47.4

## 2.23.41

### Patch Changes

- Updated dependencies [01cdcd5]
- Updated dependencies [ce0cfb0]
  - pqb@0.47.3

## 2.23.40

### Patch Changes

- Updated dependencies [98c8c12]
  - orchid-core@0.23.0
  - pqb@0.47.2

## 2.23.39

### Patch Changes

- Updated dependencies [c9ff49b]
  - pqb@0.47.1

## 2.23.38

### Patch Changes

- 2000a95: Forbid top-level `default`, `nullable`, `comment` in the `changeTable` (#463)
- Updated dependencies [b383ae6]
- Updated dependencies [e9f8a5c]
  - pqb@0.47.0

## 2.23.37

### Patch Changes

- ef23f10: Fix camelCasing columns problem in nested select (#466)
- Updated dependencies [ef23f10]
  - pqb@0.46.4

## 2.23.36

### Patch Changes

- Updated dependencies [9a09788]
  - pqb@0.46.3
  - orchid-core@0.22.2

## 2.23.35

### Patch Changes

- dc4b453: Fix decimal, bigint, and similar columns loosing precision when returned in records from sub-selects (#459)
- Updated dependencies [dc4b453]
  - pqb@0.46.2
  - orchid-core@0.22.1

## 2.23.34

### Patch Changes

- Updated dependencies [62751d6]
  - pqb@0.46.1

## 2.23.33

### Patch Changes

- Updated dependencies [78576b8]
- Updated dependencies [5a21d14]
  - pqb@0.46.0
  - orchid-core@0.22.0

## 2.23.32

### Patch Changes

- Updated dependencies [babd3a8]
  - pqb@0.45.5

## 2.23.31

### Patch Changes

- Updated dependencies [ccc26bc]
  - orchid-core@0.21.6
  - pqb@0.45.4

## 2.23.30

### Patch Changes

- Updated dependencies [bc09b32]
  - pqb@0.45.3

## 2.23.29

### Patch Changes

- Updated dependencies [f773d96]
  - pqb@0.45.2

## 2.23.28

### Patch Changes

- Updated dependencies [8a3d1bc]
  - pqb@0.45.1

## 2.23.27

### Patch Changes

- Updated dependencies [0dd0051]
  - pqb@0.45.0

## 2.23.26

### Patch Changes

- Updated dependencies [84576f1]
  - pqb@0.44.0

## 2.23.25

### Patch Changes

- Updated dependencies [0e4c579]
- Updated dependencies [db98a1c]
  - pqb@0.43.5

## 2.23.24

### Patch Changes

- Updated dependencies [340a1cb]
- Updated dependencies [07290ae]
  - pqb@0.43.4

## 2.23.23

### Patch Changes

- Updated dependencies [c46e693]
  - pqb@0.43.3

## 2.23.22

### Patch Changes

- Updated dependencies [529abe0]
- Updated dependencies [9c58c3b]
- Updated dependencies [e02df5e]
- Updated dependencies [26d8b2e]
- Updated dependencies [64826ba]
- Updated dependencies [2b3ae9b]
  - pqb@0.43.2
  - orchid-core@0.21.5

## 2.23.21

### Patch Changes

- 8313205: Db checks fixes, support many checks on a single column (#418)
- Updated dependencies [d0b5653]
- Updated dependencies [8313205]
  - pqb@0.43.1
  - orchid-core@0.21.4

## 2.23.20

### Patch Changes

- Updated dependencies [e9ee271]
- Updated dependencies [bf894cb]
- Updated dependencies [8c364ed]
  - pqb@0.43.0

## 2.23.19

### Patch Changes

- Updated dependencies [6b780dd]
  - orchid-core@0.21.3
  - pqb@0.42.9

## 2.23.18

### Patch Changes

- 4935042: Support `EXCLUDE` constraints (#419)
- Updated dependencies [4935042]
  - pqb@0.42.8

## 2.23.17

### Patch Changes

- f6ef5be: Ignore `exclude` constraints in migration gen (#419)

## 2.23.16

### Patch Changes

- c8699da: Support generation migration for generated columns (#424)
- Updated dependencies [c8699da]
  - pqb@0.42.7
  - orchid-core@0.21.2

## 2.23.15

### Patch Changes

- a97ebe8: Fix makeHelper/repo in a nested select on same table (#423)
- Updated dependencies [a97ebe8]
  - pqb@0.42.6

## 2.23.14

### Patch Changes

- d3de0de: Compress long index and foreign key names (#421)

## 2.23.13

### Patch Changes

- Updated dependencies [f912552]
  - pqb@0.42.5

## 2.23.12

### Patch Changes

- Updated dependencies [6210ae0]
  - pqb@0.42.4

## 2.23.11

### Patch Changes

- Updated dependencies [c52fdb1]
  - pqb@0.42.3

## 2.23.10

### Patch Changes

- Updated dependencies [442061f]
  - pqb@0.42.2
  - orchid-core@0.21.1

## 2.23.9

### Patch Changes

- Updated dependencies [0d88002]
  - pqb@0.42.1

## 2.23.8

### Patch Changes

- dd2a911: Run recurrent migrations on db reset (#413)

## 2.23.7

### Patch Changes

- Updated dependencies [5cd5ac1]
  - pqb@0.42.0
  - orchid-core@0.21.0

## 2.23.6

### Patch Changes

- Updated dependencies [ab7ad6b]
  - pqb@0.41.6

## 2.23.5

### Patch Changes

- Updated dependencies [74c1232]
  - pqb@0.41.5
  - orchid-core@0.20.1

## 2.23.4

### Patch Changes

- Updated dependencies [374bb5d]
  - pqb@0.41.4

## 2.23.3

### Patch Changes

- Updated dependencies [7af0640]
  - pqb@0.41.3

## 2.23.2

### Patch Changes

- Updated dependencies [19975ae]
  - pqb@0.41.2

## 2.23.1

### Patch Changes

- Updated dependencies [6685176]
  - pqb@0.41.1

## 2.23.0

### Minor Changes

- d89252d: Stop handling null in column `parse`, add `parseNull` for this instead (#405), (#96)

### Patch Changes

- Updated dependencies [d89252d]
  - pqb@0.41.0
  - orchid-core@0.20.0

## 2.22.46

### Patch Changes

- Updated dependencies [0e06547]
  - pqb@0.40.12

## 2.22.45

### Patch Changes

- 1bfe969: Prevent computed columns from getting into default select, and some other snake_case related fixes (#404)
- Updated dependencies [1bfe969]
  - pqb@0.40.11

## 2.22.44

### Patch Changes

- Updated dependencies [0ab781e]
  - pqb@0.40.10

## 2.22.43

### Patch Changes

- Updated dependencies [d288a45]
  - pqb@0.40.9
  - orchid-core@0.19.13

## 2.22.42

### Patch Changes

- Updated dependencies [2218208]
  - pqb@0.40.8

## 2.22.41

### Patch Changes

- Updated dependencies [77ab544]
  - pqb@0.40.7

## 2.22.40

### Patch Changes

- 890dfb4: Add basic support for postgis geography point type
- Updated dependencies [890dfb4]
  - pqb@0.40.6
  - orchid-core@0.19.12

## 2.22.39

### Patch Changes

- Updated dependencies [dcbd839]
  - pqb@0.40.5

## 2.22.38

### Patch Changes

- 1d32bb1: Support unquoted custom types in migration

## 2.22.37

### Patch Changes

- b822dd0: Support citext column in generator
- Updated dependencies [b822dd0]
  - pqb@0.40.4

## 2.22.36

### Patch Changes

- Updated dependencies [5f14844]
- Updated dependencies [c6a8975]
  - pqb@0.40.3
  - orchid-core@0.19.11

## 2.22.35

### Patch Changes

- d1590e8: Fix encoding empty array to SQL in migration (#390)
- Updated dependencies [68d1f07]
  - pqb@0.40.2

## 2.22.34

### Patch Changes

- Updated dependencies [041f3ac]
  - pqb@0.40.1
  - orchid-core@0.19.10

## 2.22.33

### Patch Changes

- Updated dependencies [d7c98b5]
  - pqb@0.40.0

## 2.22.32

### Patch Changes

- Updated dependencies [2bff8da]
  - pqb@0.39.4

## 2.22.31

### Patch Changes

- Updated dependencies [c8f9549]
- Updated dependencies [216a42a]
- Updated dependencies [b61b6ba]
  - pqb@0.39.3
  - orchid-core@0.19.9

## 2.22.30

### Patch Changes

- Updated dependencies [c8b03d9]
  - pqb@0.39.2

## 2.22.29

### Patch Changes

- Updated dependencies [9dff1fa]
- Updated dependencies [109287f]
- Updated dependencies [9cf9a6d]
  - orchid-core@0.19.8
  - pqb@0.39.1

## 2.22.28

### Patch Changes

- Updated dependencies [edfa4cb]
  - pqb@0.39.0

## 2.22.27

### Patch Changes

- Updated dependencies [60596d1]
  - pqb@0.38.8

## 2.22.26

### Patch Changes

- Updated dependencies [8e600c8]
  - pqb@0.38.7
  - orchid-core@0.19.7

## 2.22.25

### Patch Changes

- Updated dependencies [1de9370]
  - pqb@0.38.6

## 2.22.24

### Patch Changes

- Updated dependencies [ae0cc21]
  - pqb@0.38.5
  - orchid-core@0.19.7

## 2.22.23

### Patch Changes

- Updated dependencies [dec67df]
  - pqb@0.38.4

## 2.22.22

### Patch Changes

- Updated dependencies [279f556]
  - pqb@0.38.3

## 2.22.21

### Patch Changes

- Updated dependencies [15ce29a]
  - pqb@0.38.2

## 2.22.20

### Patch Changes

- Updated dependencies [d163e5a]
  - pqb@0.38.1

## 2.22.19

### Patch Changes

- Updated dependencies [f8a45d1]
  - pqb@0.38.0

## 2.22.18

### Patch Changes

- Updated dependencies [dc1fb10]
  - pqb@0.37.0

## 2.22.17

### Patch Changes

- Updated dependencies [d401313]
- Updated dependencies [637b970]
- Updated dependencies [1073559]
- Updated dependencies [684945e]
  - pqb@0.36.16
  - orchid-core@0.19.6

## 2.22.16

### Patch Changes

- Updated dependencies [2dca8a5]
  - pqb@0.36.15
  - orchid-core@0.19.5

## 2.22.15

### Patch Changes

- Updated dependencies [c35175b]
- Updated dependencies [b372aaa]
  - pqb@0.36.14

## 2.22.14

### Patch Changes

- Updated dependencies [b658f19]
  - pqb@0.36.13

## 2.22.13

### Patch Changes

- Updated dependencies [81af2e1]
  - pqb@0.36.12

## 2.22.12

### Patch Changes

- Updated dependencies [86aead8]
  - pqb@0.36.11

## 2.22.11

### Patch Changes

- Updated dependencies [3db10bd]
  - orchid-core@0.19.4
  - pqb@0.36.10

## 2.22.10

### Patch Changes

- Updated dependencies [6bbea86]
  - pqb@0.36.9

## 2.22.9

### Patch Changes

- 1285118: Fix migration gen: handle column changes together with primaryKey/index/foreignKey/check changes (#316)
- Updated dependencies [1285118]
  - pqb@0.36.8
  - orchid-core@0.19.3

## 2.22.8

### Patch Changes

- e7656c4: Fix migration generation for array columns
- Updated dependencies [e7656c4]
  - pqb@0.36.7

## 2.22.7

### Patch Changes

- Updated dependencies [15cdb45]
  - pqb@0.36.6

## 2.22.6

### Patch Changes

- Updated dependencies [690ecad]
  - pqb@0.36.5

## 2.22.5

### Patch Changes

- Updated dependencies [c9697c9]
  - pqb@0.36.4

## 2.22.4

### Patch Changes

- Updated dependencies [aa9ee08]
  - pqb@0.36.3
  - orchid-core@0.19.2

## 2.22.3

### Patch Changes

- 57e9e9c: Allow setting `log: true` for a transaction
- Updated dependencies [57e9e9c]
  - pqb@0.36.2
  - orchid-core@0.19.1

## 2.22.2

### Patch Changes

- fa0f367: Fix renaming multiple columns (#309)

## 2.22.1

### Patch Changes

- Updated dependencies [8d076c6]
  - pqb@0.36.1

## 2.22.0

### Minor Changes

- f278b19: Improve column casting to snake case in migrations and code gen:

  When the `snakeCase` option is enabled, columns can be written in camelCase in all contexts,
  and will be translated to snake_case.

  This includes columns in primary keys, indexes, foreign keys options.

### Patch Changes

- Updated dependencies [f278b19]
  - pqb@0.36.0
  - orchid-core@0.19.0

## 2.21.8

### Patch Changes

- Updated dependencies [3b9228c]
  - pqb@0.35.7

## 2.21.7

### Patch Changes

- Updated dependencies [1663d8b]
  - pqb@0.35.6

## 2.21.6

### Patch Changes

- Updated dependencies [e8682bf]
  - orchid-core@0.18.2
  - pqb@0.35.5

## 2.21.5

### Patch Changes

- Updated dependencies [b54bca1]
  - pqb@0.35.4

## 2.21.4

### Patch Changes

- Updated dependencies [7546bc8]
  - pqb@0.35.3
  - orchid-core@0.18.1

## 2.21.3

### Patch Changes

- Updated dependencies [c2ee6a9]
  - pqb@0.35.2

## 2.21.2

### Patch Changes

- Updated dependencies [8cde8eb]
  - pqb@0.35.1

## 2.21.1

### Patch Changes

- Updated dependencies [8dd2832]
  - pqb@0.35.0
  - orchid-core@0.18.0

## 2.21.0

### Minor Changes

- 9eb720a: Change `text`, `varchar` types, remove `char` (#277)

  The text no longer accepts min and max: `text(min, max)` -> `text()`

  Varchar's limit becomes required: `varchar(limit?: number)` -> `varchar(limit: number)`

### Patch Changes

- Updated dependencies [9eb720a]
  - pqb@0.34.0
  - orchid-core@0.17.0

## 2.20.29

### Patch Changes

- Updated dependencies [353d06a]
  - pqb@0.33.2

## 2.20.28

### Patch Changes

- Updated dependencies [9c82aca]
  - pqb@0.33.1
  - orchid-core@0.16.1

## 2.20.27

### Patch Changes

- Updated dependencies [ee49636]
  - pqb@0.33.0
  - orchid-core@0.16.0

## 2.20.26

### Patch Changes

- Updated dependencies [fb7fdf6]
  - pqb@0.32.0

## 2.20.25

### Patch Changes

- Updated dependencies [d42bdb3]
  - pqb@0.31.9

## 2.20.24

### Patch Changes

- 61215ad: Auto-batch inserts when exceeding max binding params limit (#288)
- Updated dependencies [61215ad]
  - pqb@0.31.8
  - orchid-core@0.15.6

## 2.20.23

### Patch Changes

- Updated dependencies [9e3f1c9]
  - pqb@0.31.7

## 2.20.22

### Patch Changes

- Updated dependencies [8f06156]
  - pqb@0.31.6

## 2.20.21

### Patch Changes

- Updated dependencies [d5390af]
  - pqb@0.31.5

## 2.20.20

### Patch Changes

- Updated dependencies [16cbe41]
  - pqb@0.31.4

## 2.20.19

### Patch Changes

- b8589cd: rake-db: fix `snakeCase` in a table returned by `createTable` (#280)

## 2.20.18

### Patch Changes

- 76a0838: Fix getting `snakeCase` from BaseTable in rake-db (#279)

## 2.20.17

### Patch Changes

- 6b484a9: rake-db: fix type of default columns

## 2.20.16

### Patch Changes

- 77f0c75: rake-db: fix auto schema migration when migrating; fix default column validation schema
- Updated dependencies [77f0c75]
  - pqb@0.31.3

## 2.20.15

### Patch Changes

- 5557bf5: rake-db: strip duplicated primary keys from composite pkey SQL

## 2.20.14

### Patch Changes

- Updated dependencies [f0b1e0e]
  - pqb@0.31.2

## 2.20.13

### Patch Changes

- Updated dependencies [6a0d06d]
  - pqb@0.31.1
  - orchid-core@0.15.5

## 2.20.12

### Patch Changes

- Updated dependencies [f27f8c4]
  - pqb@0.31.0

## 2.20.11

### Patch Changes

- Updated dependencies [5a21099]
- Updated dependencies [5a21099]
  - pqb@0.30.7
  - orchid-core@0.15.4

## 2.20.10

### Patch Changes

- Updated dependencies [147091d]
  - pqb@0.30.6
  - orchid-core@0.15.3

## 2.20.9

### Patch Changes

- 56f5fb8: Fix: pass only migrated migrations to rake-db callbacks (#267)

## 2.20.8

### Patch Changes

- 2d0da7b: Support renaming migrations when `migrations` option is set

## 2.20.7

### Patch Changes

- Updated dependencies [859c4cd]
  - pqb@0.30.5

## 2.20.6

### Patch Changes

- Updated dependencies [8095627]
  - pqb@0.30.4

## 2.20.5

### Patch Changes

- 15d8796: Make `import` setting optional in rake-db when the `migration` setting is set

## 2.20.4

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
  - pqb@0.30.3
  - orchid-core@0.15.2

## 2.20.3

### Patch Changes

- Updated dependencies [8ef6411]
- Updated dependencies [6ee467f]
  - pqb@0.30.2

## 2.20.2

### Patch Changes

- Updated dependencies [4e9082f]
  - pqb@0.30.1
  - orchid-core@0.15.1

## 2.20.1

### Patch Changes

- Updated dependencies [e92cebd]
  - pqb@0.30.0
  - orchid-core@0.15.0

## 2.20.0

### Minor Changes

- c7790c4: Require the `import` setting in rake-db config

### Patch Changes

- 9c086a9: Fix: un-hardcode schema migrations table name in generation scripts
- Updated dependencies [bdef5b0]
  - pqb@0.29.1
  - orchid-core@0.14.1

## 2.19.1

### Patch Changes

- Updated dependencies [1aa1fb3]
  - pqb@0.29.0

## 2.19.0

### Minor Changes

- e254c22: - Rework composite indexes, primary and foreign keys.

  - Change `findBy` to filter only by unique columns.
  - `onConflict` now will require columns for `merge`, and it can also accept a constraint name.

  See the BREAKING_CHANGE.md at orchid-orm 1.26 at the repository root for details.

### Patch Changes

- Updated dependencies [e254c22]
  - pqb@0.28.0
  - orchid-core@0.14.0

## 2.18.1

### Patch Changes

- 907b2b8: Synchronize libraries by publishing them
- Updated dependencies [907b2b8]
  - pqb@0.27.7
  - orchid-core@0.13.4

## 2.18.0

### Minor Changes

- 929f49b: Generate migrations from table files, see [generate migrations](https://orchid-orm.netlify.app/guide/orm-and-query-builder.html#generate-migrations) docs.

  Rename utility type `Updateable` to `Updatable`.

  Include `rake-db` migration toolkit to the `orchid-orm` package.
  If you're using `orchid-orm`, remove `rake-db` from dependencies and import `rakeDb` from `orchd-orm/migrations` instead.

## 2.17.8

### Patch Changes

- Updated dependencies [05590044]
- Updated dependencies [c94339ad]
  - pqb@0.27.6

## 2.17.7

### Patch Changes

- Updated dependencies [2385c314]
  - pqb@0.27.5

## 2.17.6

### Patch Changes

- Updated dependencies [465827b1]
  - pqb@0.27.4
  - orchid-core@0.13.3

## 2.17.5

### Patch Changes

- Updated dependencies [14465bf7]
  - pqb@0.27.3
  - orchid-core@0.13.2

## 2.17.4

### Patch Changes

- Updated dependencies [0a2795d6]
  - pqb@0.27.2
  - orchid-core@0.13.1

## 2.17.3

### Patch Changes

- 7bc009e0: Add `changeEnumValues` method to rake-db

## 2.17.2

### Patch Changes

- 2c19eb70: Add migration methods for enums:
  - `addEnumValues`
  - `dropEnumValues`
  - `renameEnumValues`
  - `renameType`
  - `changeTypeSchema`

## 2.17.1

### Patch Changes

- Updated dependencies [ca5d8543]
  - pqb@0.27.1

## 2.17.0

### Minor Changes

- bbe7f4eb: Add `afterChangeCommit`, change callbacks signatures.

  `beforeMigrate`, `afterMigrate`, `beforeRollback`, `afterRollback` were previously receiving only `db` argument,
  now they're receiving an object `{ db, migrations }` where `migrations` is an array of executed migrations.

  `beforeChange`, `afterChange` were previously receiving `db, up, redo` arguments,
  now they're receiving an object `{ db, up, redo, migrations }`.

  `afterChangeCommit` receives object `{ options, up, migrations }` where `options` is for database connection options.

## 2.16.0

### Minor Changes

- 0c67c17c: Return result from rakeDb to have command data; Make `migrate` an alias of `up` eliminating a subtle difference.

## 2.15.11

### Patch Changes

- Updated dependencies [ba3d9c2e]
  - pqb@0.27.0
  - orchid-core@0.13.0

## 2.15.10

### Patch Changes

- Updated dependencies [79da9a41]
  - pqb@0.26.7
  - orchid-core@0.12.4

## 2.15.9

### Patch Changes

- e8f1fe63: Support changing schema with `renameTable`, add `changeTableSchema` migration method
- a9a2dbf7: Export rake-db types for portability

## 2.15.8

### Patch Changes

- Updated dependencies [f6dacede]
  - pqb@0.26.6

## 2.15.7

### Patch Changes

- Updated dependencies [04e441da]
  - pqb@0.26.5

## 2.15.6

### Patch Changes

- f2f0ed5a: Fix bug in rake-db

## 2.15.5

### Patch Changes

- ff771568: Minor column type fix for proper default columns in rake-db
- Updated dependencies [ff771568]
  - pqb@0.26.4
  - orchid-core@0.12.3

## 2.15.4

### Patch Changes

- Updated dependencies [216988fc]
  - pqb@0.26.3

## 2.15.3

### Patch Changes

- 7e7fb35c: Add command `up force` for timestamp migrations
- Updated dependencies [7e7fb35c]
  - orchid-core@0.12.2
  - pqb@0.26.2

## 2.15.2

### Patch Changes

- Updated dependencies [f0324edb]
  - pqb@0.26.1

## 2.15.1

### Patch Changes

- b7505735: rake-db: fix create schemaMigration name column when it was absent

## 2.15.0

### Minor Changes

- acd9e43e: Add serial migration prefix format and use it by default, add `change-ids` and `rebase` commands

## 2.14.5

### Patch Changes

- 59468272: showing list of up & down migrations on pnpm db list
- 4acd5dff: Change rake-db migrations status command

## 2.14.4

### Patch Changes

- 012752d0: Add valibot integration
- Updated dependencies [012752d0]
  - pqb@0.26.0
  - orchid-core@0.12.1

## 2.14.3

### Patch Changes

- 10278b53: Refactor query fetching db structure to a single query
- Updated dependencies [404dda21]
  - pqb@0.25.1

## 2.14.2

### Patch Changes

- Updated dependencies [46809633]
  - pqb@0.25.0

## 2.14.1

### Patch Changes

- Updated dependencies [cc95e071]
  - pqb@0.24.1

## 2.14.0

### Minor Changes

- 506d8c51: Create "schemaMigrations" table if not exists when executing migrations (#238)

## 2.13.0

### Minor Changes

- 851e840e: Significantly optimize types

### Patch Changes

- Updated dependencies [851e840e]
  - pqb@0.24.0
  - orchid-core@0.12.0

## 2.12.7

### Patch Changes

- Updated dependencies [32d1a3be]
  - pqb@0.23.5
  - orchid-core@0.11.2

## 2.12.6

### Patch Changes

- 87ef1c7f: Add connectRetry connection option
- Updated dependencies [87ef1c7f]
  - pqb@0.23.4
  - orchid-core@0.11.1

## 2.12.5

### Patch Changes

- Updated dependencies [3a3a5d9c]
  - pqb@0.23.3

## 2.12.4

### Patch Changes

- Updated dependencies [d85a5492]
  - pqb@0.23.2

## 2.12.3

### Patch Changes

- Updated dependencies [125e17d5]
  - pqb@0.23.1

## 2.12.2

### Patch Changes

- Updated dependencies [74be332e]
  - pqb@0.23.0

## 2.12.1

### Patch Changes

- Updated dependencies [cbe9ad6b]
  - pqb@0.22.1

## 2.12.0

### Minor Changes

- 4c7015b4: Support multiple column schemas for various cases

### Patch Changes

- Updated dependencies [4c7015b4]
  - pqb@0.22.0
  - orchid-core@0.11.0

## 2.11.4

### Patch Changes

- Updated dependencies [c865fa77]
  - pqb@0.21.0

## 2.11.3

### Patch Changes

- Updated dependencies [e436974f]
  - pqb@0.20.1

## 2.11.2

### Patch Changes

- Updated dependencies [d6819aa9]
  - pqb@0.20.0

## 2.11.1

### Patch Changes

- Updated dependencies [003de3d6]
  - pqb@0.19.1
  - orchid-core@0.10.17

## 2.11.0

### Minor Changes

- 913be12e: rake-db: use a single transaction for multiple migrations, use a database lock to prevent concurrency issues

## 2.10.73

### Patch Changes

- Updated dependencies [49780b94]
  - pqb@0.19.0

## 2.10.72

### Patch Changes

- Updated dependencies [46382c24]
  - pqb@0.18.34
  - orchid-core@0.10.16

## 2.10.71

### Patch Changes

- 16eaadbd: Fix getting schema in orchid-orm-schema-to-zod before calling `orchidORM` for the table

## 2.10.70

### Patch Changes

- Updated dependencies [19bff227]
  - pqb@0.18.33

## 2.10.69

### Patch Changes

- Updated dependencies [3c089403]
  - pqb@0.18.32

## 2.10.68

### Patch Changes

- Updated dependencies [e4e4f963]
  - pqb@0.18.31

## 2.10.67

### Patch Changes

- ee7aaeaf: Fix inconsistent order of changes applied when running migration up and down programmatically multiple times (#214)

## 2.10.66

### Patch Changes

- 057b1b5a: Change type of `Query.meta.defaults` from union of string literals to `Record<string, true>`, it is a more correct type for this case and it solves (#213)
- Updated dependencies [057b1b5a]
  - pqb@0.18.30
  - orchid-core@0.10.15

## 2.10.65

### Patch Changes

- Updated dependencies [f3cfab1a]
  - pqb@0.18.29

## 2.10.64

### Patch Changes

- 4781781b: Extract init script into own package and renew it

## 2.10.63

### Patch Changes

- 67eeefd3: Change resolving path to dbScript to support bundling

## 2.10.62

### Patch Changes

- Updated dependencies [c56498d2]
  - pqb@0.18.28

## 2.10.61

### Patch Changes

- Updated dependencies [67bafe78]
  - pqb@0.18.27

## 2.10.60

### Patch Changes

- Updated dependencies [96a6d588]
  - pqb@0.18.26
  - orchid-core@0.10.14

## 2.10.59

### Patch Changes

- Updated dependencies [3eb3705e]
  - orchid-core@0.10.13
  - pqb@0.18.25

## 2.10.58

### Patch Changes

- Updated dependencies [0ea831ae]
  - pqb@0.18.24

## 2.10.57

### Patch Changes

- Updated dependencies [828e22aa]
  - pqb@0.18.23

## 2.10.56

### Patch Changes

- Updated dependencies [3fcab80e]
  - pqb@0.18.22

## 2.10.55

### Patch Changes

- Updated dependencies [144e296d]
  - pqb@0.18.21

## 2.10.54

### Patch Changes

- Updated dependencies [87a0dbae]
  - pqb@0.18.20

## 2.10.53

### Patch Changes

- 0ce2a897: Optimize exported types of columns and column methods by explicitly writing them instead of inferring
- Updated dependencies [0ce2a897]
  - pqb@0.18.19
  - orchid-core@0.10.12

## 2.10.52

### Patch Changes

- Updated dependencies [7f06c119]
  - pqb@0.18.18

## 2.10.51

### Patch Changes

- Updated dependencies [7f39e294]
  - pqb@0.18.17
  - orchid-core@0.10.11

## 2.10.50

### Patch Changes

- Updated dependencies [eada7f0a]
  - pqb@0.18.16

## 2.10.49

### Patch Changes

- f021abb2: Allow overriding config in rakeDb.lazy (#180)

## 2.10.48

### Patch Changes

- 56c5ff9f: Add computed columns (#59)
- Updated dependencies [56c5ff9f]
  - pqb@0.18.15
  - orchid-core@0.10.10

## 2.10.47

### Patch Changes

- Updated dependencies [18018604]
  - pqb@0.18.14

## 2.10.46

### Patch Changes

- 2343dad6: Serialize the default value with the encoding function of the column (#183)
- Updated dependencies [2343dad6]
  - pqb@0.18.13
  - orchid-core@0.10.9

## 2.10.45

### Patch Changes

- Updated dependencies [2b467899]
  - pqb@0.18.12

## 2.10.44

### Patch Changes

- cb1c4c2c: Change `string` column type to be a varchar with 255 limit by default
- Updated dependencies [cb1c4c2c]
  - pqb@0.18.11

## 2.10.43

### Patch Changes

- Updated dependencies [4debeb31]
  - pqb@0.18.10
  - orchid-core@0.10.8

## 2.10.42

### Patch Changes

- Updated dependencies [71a805af]
  - pqb@0.18.9
  - orchid-core@0.10.7

## 2.10.41

### Patch Changes

- Updated dependencies [d733e029]
  - pqb@0.18.8
  - orchid-core@0.10.6

## 2.10.40

### Patch Changes

- Updated dependencies [5c3fb301]
  - pqb@0.18.7
  - orchid-core@0.10.5

## 2.10.39

### Patch Changes

- f4d2493a: Do not drop index when dropping a column in `changeTable` because it's done by db (#172)

## 2.10.38

### Patch Changes

- Updated dependencies [043f0fbd]
  - pqb@0.18.6

## 2.10.37

### Patch Changes

- Updated dependencies [2d383dc6]
  - orchid-core@0.10.4
  - pqb@0.18.5

## 2.10.36

### Patch Changes

- 5d693378: Add `rakeDb.lazy`, handle default exports in migrations (#167)

## 2.10.35

### Patch Changes

- Updated dependencies [93006a0e]
  - pqb@0.18.4

## 2.10.34

### Patch Changes

- Updated dependencies [07448a7f]
  - pqb@0.18.3
  - orchid-core@0.10.3

## 2.10.33

### Patch Changes

- 7d11ab40: Fix order of migrations for rollback when passing migrations record to rake-db config (#162)

## 2.10.32

### Patch Changes

- 8468dbc3: Fix order of calling `change` functions in rake-db `redo` command (#161)

## 2.10.31

### Patch Changes

- 64873aca: Fix generating code for json column shape (#158)
- Updated dependencies [64873aca]
  - pqb@0.18.2

## 2.10.30

### Patch Changes

- b79f647e: Don't add database `DEFAULT` to the column if default value is a function (#160)

## 2.10.29

### Patch Changes

- 52ee35f4: Better support of default(null) (#159)
- Updated dependencies [52ee35f4]
  - pqb@0.18.1
  - orchid-core@0.10.2

## 2.10.28

### Patch Changes

- Updated dependencies [ec43e167]
  - pqb@0.18.0

## 2.10.27

### Patch Changes

- cc626464: Throw error when calling rake-db script without suffix

## 2.10.26

### Patch Changes

- 73b2beb8: Support a list of migrations in `rakeDb` to use for bundling (#155)
- Updated dependencies [73b2beb8]
  - pqb@0.17.10

## 2.10.25

### Patch Changes

- 61991b5b: Automatically create a db schema if not exists in `db migrate` command

## 2.10.24

### Patch Changes

- Updated dependencies [64a2e733]
  - pqb@0.17.9

## 2.10.23

### Patch Changes

- a02a86bb: Allow omitting `t.add` in `changeTable`

## 2.10.22

### Patch Changes

- Updated dependencies [435ec9c1]
  - pqb@0.17.8
  - orchid-core@0.10.1

## 2.10.21

### Patch Changes

- Updated dependencies [634613ad]
  - pqb@0.17.7

## 2.10.20

### Patch Changes

- 5dcbaf93: Add the `pull` command to help output of rake-db

## 2.10.19

### Patch Changes

- Updated dependencies [1688e82b]
  - pqb@0.17.6
  - orchid-core@0.10.0

## 2.10.18

### Patch Changes

- 12e88c30: Support creating a databaase without specifying a user

## 2.10.17

### Patch Changes

- f92e76ed: Support relations connected by multiple columns
- Updated dependencies [f92e76ed]
  - pqb@0.17.5

## 2.10.16

### Patch Changes

- Updated dependencies [d5011e31]
  - pqb@0.17.4

## 2.10.15

### Patch Changes

- 352b58b4: rake-db: fix create and drop the table with options but without columns

## 2.10.14

### Patch Changes

- 3b63faac: rake-db: add `createIfNotExists` and `dropIfExists` to table options; allow creating empty table
- Updated dependencies [3b63faac]
  - pqb@0.17.3

## 2.10.13

### Patch Changes

- Updated dependencies [607ca901]
  - pqb@0.17.2

## 2.10.12

### Patch Changes

- Updated dependencies [ff06f0a6]
  - pqb@0.17.1

## 2.10.11

### Patch Changes

- Updated dependencies [83cf51c2]
  - pqb@0.17.0
  - orchid-core@0.10.0

## 2.10.10

### Patch Changes

- Updated dependencies [52196f7d]
  - pqb@0.16.6

## 2.10.9

### Patch Changes

- Updated dependencies [23558c67]
  - pqb@0.16.5
  - orchid-core@0.9.1

## 2.10.8

### Patch Changes

- Updated dependencies [ed4ab58c]
  - orchid-core@0.9.0
  - pqb@0.16.4

## 2.10.7

### Patch Changes

- Updated dependencies [a9e48cd8]
  - pqb@0.16.3
  - orchid-core@0.8.2

## 2.10.6

### Patch Changes

- Updated dependencies [d1dad50d]
  - pqb@0.16.2
  - orchid-core@0.8.1

## 2.10.5

### Patch Changes

- Updated dependencies [0ef20d80]
  - pqb@0.16.1

## 2.10.4

### Patch Changes

- 3735f9dd: rake-db: drop column default before setting a new one when chaning column type

## 2.10.3

### Patch Changes

- Updated dependencies [b7a2d035]
  - pqb@0.16.0
  - orchid-core@0.8.0

## 2.10.2

### Patch Changes

- 2d860221: Add support for generated columns and for the full text search
- Updated dependencies [2d860221]
  - pqb@0.15.2
  - orchid-core@0.7.1

## 2.10.1

### Patch Changes

- Updated dependencies [d43af0b2]
  - pqb@0.15.1

## 2.10.0

### Minor Changes

- 1b3e98a5: Upgrade aggregate and window functions, having clause

### Patch Changes

- Updated dependencies [1b3e98a5]
  - pqb@0.15.0
  - orchid-core@0.7.0

## 2.9.3

### Patch Changes

- Updated dependencies [ccc5e2aa]
  - pqb@0.14.3
  - orchid-core@0.6.2

## 2.9.2

### Patch Changes

- Updated dependencies [7a201dfc]
- Updated dependencies [52fe89e5]
- Updated dependencies [d5dd3bd6]
- Updated dependencies [1e0e7e7a]
  - pqb@0.14.2
  - orchid-core@0.6.1

## 2.9.1

### Patch Changes

- Updated dependencies [3b1bf602]
  - pqb@0.14.1

## 2.9.0

### Minor Changes

- b178ee7: Change type and behavior of raw SQL methods for the better

### Patch Changes

- Updated dependencies [b178ee7]
  - pqb@0.14.0
  - orchid-core@0.6.0

## 2.8.50

### Patch Changes

- Updated dependencies [81ebb5d]
  - pqb@0.13.3

## 2.8.49

### Patch Changes

- 3e52bce: Add `createCollation` and `dropCollation` migration methods.
  Fix bug when specifying a collation for the column.

## 2.8.48

### Patch Changes

- Updated dependencies [a7baab8]
  - orchid-core@0.5.2
  - pqb@0.13.2

## 2.8.47

### Patch Changes

- 695f390: Internal change: change filePath property of BaseTable and extended tables to the getFilePath method
- Updated dependencies [695f390]
  - orchid-core@0.5.1
  - pqb@0.13.1

## 2.8.46

### Patch Changes

- Updated dependencies [78b65c4]
  - pqb@0.13.0
  - orchid-core@0.5.0

## 2.8.45

### Patch Changes

- Updated dependencies [cbc1121]
  - pqb@0.12.5

## 2.8.44

### Patch Changes

- Updated dependencies [3116713]
  - pqb@0.12.4

## 2.8.43

### Patch Changes

- Updated dependencies [c2d3eb0]
  - pqb@0.12.3

## 2.8.42

### Patch Changes

- Updated dependencies [d16ab35]
  - pqb@0.12.2
  - orchid-core@0.4.14

## 2.8.41

### Patch Changes

- Updated dependencies [35c437e]
  - pqb@0.12.1

## 2.8.40

### Patch Changes

- Updated dependencies [96f2cef]
  - pqb@0.12.0

## 2.8.39

### Patch Changes

- Updated dependencies [31e7d23]
  - pqb@0.11.35

## 2.8.38

### Patch Changes

- Updated dependencies [d8bc7cf]
  - pqb@0.11.34

## 2.8.37

### Patch Changes

- Updated dependencies [275cc73]
  - pqb@0.11.33

## 2.8.36

### Patch Changes

- Updated dependencies [2881707]
  - pqb@0.11.32
  - orchid-core@0.4.13

## 2.8.35

### Patch Changes

- Updated dependencies [8ae4fe3]
  - pqb@0.11.31

## 2.8.34

### Patch Changes

- e9a4095: Change column.parse function to also process null values
- Updated dependencies [e9a4095]
  - pqb@0.11.30
  - orchid-core@0.4.12

## 2.8.33

### Patch Changes

- Updated dependencies [4893640]
  - pqb@0.11.29
  - orchid-core@0.4.11

## 2.8.32

### Patch Changes

- Updated dependencies [0535450]
  - pqb@0.11.28
  - orchid-core@0.4.10

## 2.8.31

### Patch Changes

- 4287137: Add `sql` method to accept raw SQL via template literals
- Updated dependencies [4287137]
  - pqb@0.11.27
  - orchid-core@0.4.9

## 2.8.30

### Patch Changes

- Updated dependencies [2e8e2a3]
  - pqb@0.11.26

## 2.8.29

### Patch Changes

- Updated dependencies [a33d1a1]
  - pqb@0.11.25

## 2.8.28

### Patch Changes

- Updated dependencies [83d8eed]
  - pqb@0.11.24

## 2.8.27

### Patch Changes

- Updated dependencies [9610b44]
  - orchid-core@0.4.8
  - pqb@0.11.23

## 2.8.26

### Patch Changes

- Updated dependencies [c7298d6]
  - pqb@0.11.22

## 2.8.25

### Patch Changes

- 64353f7: Make identity column optional when creating
- 63934b5: Fix ordering and using where for the column of selected relation
- 23d8a2a: Fix `nowSQL` to be wrapped into parens automatically
- Updated dependencies [64353f7]
- Updated dependencies [63934b5]
- Updated dependencies [23d8a2a]
  - pqb@0.11.21
  - orchid-core@0.4.7

## 2.8.24

### Patch Changes

- Support ESM in ORM codegen

## 2.8.23

### Patch Changes

- Fix importing of ORM in the ORM codegen

## 2.8.22

### Patch Changes

- Move ORM codegen module to a separate bundle

## 2.8.21

### Patch Changes

- Ignore directories in migrations dir when migrating

## 2.8.20

### Patch Changes

- Add recurrent migrations

## 2.8.19

### Patch Changes

- Updated dependencies
- Updated dependencies [e8a863d]
  - pqb@0.11.20

## 2.8.18

### Patch Changes

- Allow to customize timestamp default value with `nowSQL` option of base table
- Updated dependencies
  - pqb@0.11.19
  - orchid-core@0.4.6

## 2.8.17

### Patch Changes

- Updated dependencies
  - pqb@0.11.18

## 2.8.16

### Patch Changes

- Updated dependencies
  - pqb@0.11.17

## 2.8.15

### Patch Changes

- Updated dependencies
  - pqb@0.11.16

## 2.8.14

### Patch Changes

- Updated dependencies
  - pqb@0.11.15

## 2.8.13

### Patch Changes

- Updated dependencies
- Updated dependencies [dfc2b87]
  - pqb@0.11.14

## 2.8.12

### Patch Changes

- Updated dependencies
- Updated dependencies [96504ef]
  - pqb@0.11.13
  - orchid-core@0.4.5

## 2.8.11

### Patch Changes

- Add testTransaction utility for tests
- Updated dependencies [cfdc2bb]
- Updated dependencies
  - pqb@0.11.12
  - orchid-core@0.4.4

## 2.8.10

### Patch Changes

- Rename timestampWithoutTimezone to timestampNoTZ; Add methods for it
- Updated dependencies
  - pqb@0.11.11
  - orchid-core@0.4.4

## 2.8.9

### Patch Changes

- Updated dependencies
  - pqb@0.11.10
  - orchid-core@0.4.3

## 2.8.8

### Patch Changes

- Make passing this not required when customizing column types
- Updated dependencies
  - pqb@0.11.9
  - orchid-core@0.4.2

## 2.8.7

### Patch Changes

- Updated dependencies
  - pqb@0.11.8

## 2.8.6

### Patch Changes

- Updated dependencies
  - pqb@0.11.7

## 2.8.5

### Patch Changes

- Updated dependencies
  - pqb@0.11.6

## 2.8.4

### Patch Changes

- Updated dependencies
  - pqb@0.11.5

## 2.8.3

### Patch Changes

- Updated dependencies
  - pqb@0.11.4
  - orchid-core@0.4.1

## 2.8.2

### Patch Changes

- Remove unneeded dependencies

## 2.8.1

### Patch Changes

- Automaticly define relations from db pull or after running migrations

## 2.8.0

### Minor Changes

- Change appCodeUpdater config to take path and name of the base table from baseTable option

### Patch Changes

- Updated dependencies
  - orchid-core@0.4.0
  - pqb@0.11.3

## 2.7.2

### Patch Changes

- Fix import error

## 2.7.1

### Patch Changes

- Updated dependencies
  - pqb@0.11.2
  - orchid-core@0.3.1

## 2.7.0

### Minor Changes

- Support overriden column types in rake-db

### Patch Changes

- Updated dependencies
  - orchid-core@0.3.0
  - pqb@0.11.1

## 2.6.0

### Minor Changes

- Remove cli columns parsing when generating new migration

## 2.5.0

### Minor Changes

- Implicitly pass transaction object by using AsyncLocalStorage

### Patch Changes

- Updated dependencies
  - pqb@0.11.0
  - orchid-core@0.2.0

## 2.4.44

### Patch Changes

- Better support for custom schema in rake-db

## 2.4.43

### Patch Changes

- Update dependencies
- Updated dependencies
  - pqb@0.10.36

## 2.4.42

### Patch Changes

- Updated dependencies
  - pqb@0.10.35

## 2.4.41

### Patch Changes

- Initial support for db views
- Updated dependencies
  - orchid-core@0.1.17
  - pqb@0.10.34

## 2.4.40

### Patch Changes

- Favor timestamptz over timestamp
- Updated dependencies
  - orchid-core@0.1.16
  - pqb@0.10.33

## 2.4.39

### Patch Changes

- Updated dependencies
  - pqb@0.10.32

## 2.4.38

### Patch Changes

- Support identity columns
- Updated dependencies
  - orchid-core@0.1.15
  - pqb@0.10.31

## 2.4.37

### Patch Changes

- Simplify current_timestamp, transaction_timestamp() to the equivalent now() in db pull
- Updated dependencies
  - pqb@0.10.30

## 2.4.36

### Patch Changes

- Return table interface from createTable

## 2.4.35

### Patch Changes

- Use gen_random_uuid as a default uuid default
- Updated dependencies
  - orchid-core@0.1.14
  - pqb@0.10.29

## 2.4.34

### Patch Changes

- Updated dependencies
  - pqb@0.10.28

## 2.4.33

### Patch Changes

- Hide internal query log in migrations

## 2.4.32

### Patch Changes

- Support NULLS NOT DISTINCT for unique index
- Updated dependencies
  - pqb@0.10.27

## 2.4.31

### Patch Changes

- Updated dependencies
  - pqb@0.10.26

## 2.4.30

### Patch Changes

- Updated dependencies
  - pqb@0.10.25

## 2.4.29

### Patch Changes

- Remove undefined and void from json schema
- Updated dependencies
  - orchid-core@0.1.13
  - pqb@0.10.24

## 2.4.28

### Patch Changes

- Support db table checks and constraints
- Updated dependencies
  - orchid-core@0.1.12
  - pqb@0.10.23

## 2.4.27

### Patch Changes

- Updated dependencies
  - pqb@0.10.22

## 2.4.26

### Patch Changes

- Updated dependencies
  - pqb@0.10.21

## 2.4.25

### Patch Changes

- Updated dependencies
  - pqb@0.10.20

## 2.4.24

### Patch Changes

- Updated dependencies
  - orchid-core@0.1.11
  - pqb@0.10.19

## 2.4.23

### Patch Changes

- Updated dependencies
  - pqb@0.10.18

## 2.4.22

### Patch Changes

- Add `db redo` command, rename `db g` to `db new`

## 2.4.21

### Patch Changes

- Updated dependencies
  - orchid-core@0.1.10
  - pqb@0.10.17

## 2.4.20

### Patch Changes

- Fix generating enum column from db pull to ORM
- Updated dependencies
- Updated dependencies [c8df1f9]
  - orchid-core@0.1.9
  - pqb@0.10.16

## 2.4.19

### Patch Changes

- Updated dependencies
  - orchid-core@0.1.8
  - pqb@0.10.15

## 2.4.18

### Patch Changes

- Fix handling undefined values in foreign key when pulling db
- Updated dependencies
  - orchid-core@0.1.7
  - pqb@0.10.14

## 2.4.17

### Patch Changes

- Support snakeCase option
- Updated dependencies
  - orchid-core@0.1.6
  - pqb@0.10.13

## 2.4.16

### Patch Changes

- Updated dependencies
  - pqb@0.10.12

## 2.4.15

### Patch Changes

- Support runtime default; Add createManyRaw and createManyFrom
- Updated dependencies
  - orchid-core@0.1.5
  - pqb@0.10.11

## 2.4.14

### Patch Changes

- Add citext
- Updated dependencies
  - pqb@0.10.10

## 2.4.13

### Patch Changes

- Improve handling of array and domains in db pull

## 2.4.12

### Patch Changes

- Fix pulling domain column

## 2.4.11

### Patch Changes

- Fix db pull

## 2.4.10

### Patch Changes

- 8d35851: Handle unsupported types
- Updated dependencies [8d35851]
  - pqb@0.10.9

## 2.4.9

### Patch Changes

- Support domain types
- Updated dependencies
  - orchid-core@0.1.4
  - pqb@0.10.8

## 2.4.8

### Patch Changes

- Support database CHECK validation
- Updated dependencies
  - orchid-core@0.1.3
  - pqb@0.10.7

## 2.4.7

### Patch Changes

- Improve .unique code gen, save migration verion after db pull
- Updated dependencies
  - pqb@0.10.6

## 2.4.6

### Patch Changes

- Run appCodeUpdater after db pull

## 2.4.5

### Patch Changes

- Updated dependencies
  - pqb@0.10.5

## 2.4.4

### Patch Changes

- Updated dependencies
  - pqb@0.10.4

## 2.4.3

### Patch Changes

- Add log to appCodeUpdater, change file pathes to urls when logging
- 2b6dd66: Run appCodeUpdater after commit in migrations
- 384fbfc: Support enum, array columns in db pull
- Updated dependencies
- Updated dependencies [384fbfc]
  - orchid-core@0.1.2
  - pqb@0.10.3

## 2.4.2

### Patch Changes

- Updated dependencies
  - pqb@0.10.2

## 2.4.1

### Patch Changes

- Updated dependencies
  - orchid-core@0.1.1
  - pqb@0.10.1

## 2.4.0

### Minor Changes

- Move common code into separate orchid-core package

### Patch Changes

- Updated dependencies
  - orchid-core@0.1.0
  - pqb@0.10.0

## 2.3.44

### Patch Changes

- Fix rake-db import on windows in ESM

## 2.3.43

### Patch Changes

- Add `raw` to column types to use in defaults
- Updated dependencies
  - pqb@0.9.27

## 2.3.42

### Patch Changes

- Updated dependencies
  - pqb@0.9.26

## 2.3.41

### Patch Changes

- Updated dependencies
  - pqb@0.9.25

## 2.3.40

### Patch Changes

- Updated dependencies
  - pqb@0.9.24

## 2.3.39

### Patch Changes

- Updated dependencies
  - pqb@0.9.23

## 2.3.38

### Patch Changes

- Updated dependencies
  - pqb@0.9.22

## 2.3.37

### Patch Changes

- Fix migrating multiple databases

## 2.3.36

### Patch Changes

- Fix migration path resolution on windows

## 2.3.35

### Patch Changes

- Updated dependencies
  - pqb@0.9.21

## 2.3.34

### Patch Changes

- Updated dependencies
  - pqb@0.9.20

## 2.3.33

### Patch Changes

- Remove myqb from rake-db deps

## 2.3.32

### Patch Changes

- Updated dependencies
- Updated dependencies [aa92f25]
  - pqb@0.9.19

## 2.3.31

### Patch Changes

- Leave only dist in shipped packages
- Updated dependencies
  - pqb@0.9.18

## 2.3.30

### Patch Changes

- Updated dependencies
  - pqb@0.9.17

## 2.3.29

### Patch Changes

- Updated dependencies
  - pqb@0.9.16

## 2.3.28

### Patch Changes

- Support enum in rake-db

## 2.3.26

### Patch Changes

- Add createEnum and dropEnum to rake-db
- Updated dependencies
  - pqb@0.9.15

## 2.3.25

### Patch Changes

- Updated dependencies
  - pqb@0.9.14

## 2.3.24

### Patch Changes

- Handle ssl required case in db create; Confirm db creation before asking for creds

## 2.3.23

### Patch Changes

- Updated dependencies
  - pqb@0.9.13

## 2.3.22

### Patch Changes

- Fix file resolution in CI

## 2.3.21

### Patch Changes

- Improve windows support for path resolution

## 2.3.20

### Patch Changes

- Fix path resolution

## 2.3.19

### Patch Changes

- Fix path resolution

## 2.3.18

### Patch Changes

- Relative path in rakeDb config

## 2.3.17

### Patch Changes

- Updated dependencies
  - pqb@0.9.12

## 2.3.16

### Patch Changes

- Updated dependencies
  - pqb@0.9.11

## 2.3.15

### Patch Changes

- Updated dependencies
  - pqb@0.9.10

## 2.3.14

### Patch Changes

- Updated dependencies
  - pqb@0.9.9

## 2.3.13

### Patch Changes

- ee1961e: Make columnTypes optional in configs
- Updated dependencies [ee1961e]
  - pqb@0.9.8

## 2.3.12

### Patch Changes

- Handle table ordering by foreign key when pulling db
- Updated dependencies
  - pqb@0.9.7

## 2.3.11

### Patch Changes

- Add generating extension to db pull

## 2.3.10

### Patch Changes

- Add custom commands to rake-db

## 2.3.9

### Patch Changes

- Add migrate and rollback callbacks

## 2.3.8

### Patch Changes

- Updated dependencies
  - pqb@0.9.6

## 2.3.7

### Patch Changes

- Mix query builder into migration db interface
- Updated dependencies
  - pqb@0.9.5

## 2.3.6

### Patch Changes

- Improve esm support
- Updated dependencies
  - pqb@0.9.4

## 2.3.5

### Patch Changes

- Change package.json exports for esm support
- Updated dependencies
  - pqb@0.9.3

## 2.3.4

### Patch Changes

- Remove createJoinTable

## 2.3.3

### Patch Changes

- Improve pullindg db structure

## 2.3.2

### Patch Changes

- Improve pulling db structure
- Updated dependencies
  - pqb@0.9.2

## 2.3.1

### Patch Changes

- Add command for pulling database structure into a migration
- Updated dependencies
  - pqb@0.9.1

## 2.3.0

### Minor Changes

- Change index options: column or expression is required, operator renamed to opclass

### Patch Changes

- f1cd5db: Handle multiple indexes and foreignKeys of the column
- Updated dependencies
- Updated dependencies [f1cd5db]
  - pqb@0.9.0

## 2.2.6

### Patch Changes

- Change inner aspects of columns
- Updated dependencies
  - pqb@0.8.5

## 2.2.5

### Patch Changes

- Fix useCodeUpdater option default

## 2.2.4

### Patch Changes

- Add --code cli argument to rake-db
- Improve codegen
- Updated dependencies
- Updated dependencies
  - pqb@0.8.4

## 2.2.3

### Patch Changes

- Updated dependencies
  - pqb@0.8.3

## 2.2.2

### Patch Changes

- Add code generator to change project files after migrations
- Updated dependencies
  - pqb@0.8.2

## 2.2.1

### Patch Changes

- Updated dependencies
  - pqb@0.8.1

## 2.2.0

### Minor Changes

- 3f25b4d: Rename all model words to table words, because all models here are not models in OOP meaning

### Patch Changes

- Updated dependencies [3f25b4d]
  - pqb@0.8.0

## 2.1.18

### Patch Changes

- Updated dependencies
  - pqb@0.7.13

## 2.1.17

### Patch Changes

- Support composite primary key by setting primaryKey on multiple columns

## 2.1.16

### Patch Changes

- Updated dependencies
  - pqb@0.7.12

## 2.1.15

### Patch Changes

- Fix creating a transaction

## 2.1.14

### Patch Changes

- Updated dependencies
  - pqb@0.7.11

## 2.1.13

### Patch Changes

- Updated dependencies
  - pqb@0.7.10

## 2.1.12

### Patch Changes

- Updated dependencies
  - pqb@0.7.9

## 2.1.11

### Patch Changes

- Change connectionString to databaseURL option, add ssl option
- Updated dependencies
  - pqb@0.7.8

## 2.1.10

### Patch Changes

- Updated dependencies
  - pqb@0.7.7

## 2.1.9

### Patch Changes

- Updated dependencies
  - pqb@0.7.6

## 2.1.8

### Patch Changes

- Updated dependencies
  - pqb@0.7.5

## 2.1.7

### Patch Changes

- Update homepage link in package.json
- Updated dependencies
  - pqb@0.7.4

## 2.1.6

### Patch Changes

- Add required min and max parameters to text column
- Updated dependencies
  - pqb@0.7.3

## 2.1.5

### Patch Changes

- Updated dependencies [9b8b3d5]
  - pqb@0.7.2

## 2.1.4

### Patch Changes

- Handle tables without primary key
- ecd7521: Support copy
- Updated dependencies
  - pqb@0.7.1

## 2.1.3

### Patch Changes

- 06b0182: Support changing compression, index, and foreign key to changeTable migration

## 2.1.0

### Minor Changes

- 883c3e4: Add changeset

### Patch Changes

- Updated dependencies [883c3e4]
  - pqb@0.7.0
