# Migration Generation Guidance

## Decisions

Whenever a generator cannot decide on its own (create or rename an item, add or
rename an enum value, recreate a column with an incompatible type), it asks the
migration decider instead of prompting directly, so that every way of
answering, interactive or not, plugs in at one place.

Questions identify items by database names, never by code keys or display
names, so that an answer prepared in advance keeps referring to the same items
whatever the other answers are: the source by its name in the database before
any changes, the target by the name the code gives it in the database.
Generators change `dbStructure` items in place (a schema rename rewrites
`schemaName` of the tables, enums, and most other items in it), so take sources
from `dbSource`, never from an item's current fields.

Before writing a migration, the generator verifies it: applies it in a
transaction that is rolled back afterwards, and generates again against the
resulting database, expecting no changes. With the migration applied there is
nothing left to decide, so any question means the migration is incomplete.
Verification aborts on the first question instead of asking it, and must never
reuse the answers given for the migration, as that would hide the
incompleteness.

Ask to recreate a column only when the migration cannot change its type,
because recreating loses the data. `ALTER COLUMN ... TYPE` without `USING`
needs a single implicit or assignment cast: PostgreSQL does not chain casts.
`pg_cast` alone is not enough to decide: PostgreSQL also casts a domain as its
underlying type and assigns any type to a string without an entry there.

`rake-db` adds `USING` through `text` when changing to an enum or from one array
to another. There, values that do not fit fail the migration, or are silently
truncated by an explicit cast to a type with a length. Allow more of these
changes only after checking them with data in both directions.

There is usually no automatic cast from a string back to a non-string type, so
changing such a type to a string needs `usingDown`, unless `rake-db` adds
`USING` itself.

## Order of views

Do not detect what a view reads by searching for names in its SQL: it misses
some references and finds false ones, and then breaks an order that works.
Views are created as late as their dependents allow, in the order of the `views`
option.

For views that are already in the database, use the dependencies recorded by
PostgreSQL (`deps` of the introspected view). They have the names from before the
migration, while other items of `dbStructure` can already have the new ones.

## Recreating views because of other changes

Dropping a view silently loses what is attached to it. Never recreate a view if
anything would be lost or changed: refuse with the reason instead. The only view
that is not checked is a changed one that has no relation to other changes of
the migration: it doesn't block a table change, doesn't read another recreated
view, isn't read by other views, and its grants don't change. What views read is
determined by their definitions in the database, before the migration. Do not
try to restore what the code doesn't define: one migration is applied to all
databases, and they can differ in it. Check every database.

## Answers without a terminal

Without a terminal or with `--non-interactive`, the generator does not ask.
It answers the questions that have no given answer provisionally, as if the
item is created or the column recreated, to collect as many questions as one
run can; answering them can bring up further questions in the next run. When a
question is left unanswered or an answer does not fit its question, the run
must not verify, write, or apply the migration.

A rename that matched no question is an error once no questions are left, so
that an intended rename is never silently ignored. Before that, it may still
match a question that comes up after other answers. A create or recreate answer
that matched no question changes nothing and is not an error: for example,
there is no question about creating an item when another answer renames the
last candidate.

The command lists the flags to answer each question, and these flags must read
back as the same answers, including names that need quoting.

## Tests

Generator tests answer questions by mocking `promptSelect` with option indexes
(`selects` in `arrange`), covering the interactive decider together with the
generator. The test utils make stdin look like a terminal for that; to test
answering without a terminal, pass `--non-interactive` to `act` or set
`process.stdin.isTTY` to `false`. To test what a question contains, spy on the
interactive decider and capture the question when it is asked, because
generators change the candidate lists after the answer.

With `prepareDb`, the generator runs inside a transaction, while `db g` runs it
outside of one and only verifies the migration in a transaction. Test a query
that the generator sends to the database both ways, using `commitDb` instead of
`prepareDb` to run the generator outside of a transaction.

Verification does not cover rollback. Call `assert.rollback` in tests of changes
whose order matters or that restore a dropped item. It requires `prepareDb`, and
it doesn't see changes of roles and default privileges.

The set of casts depends on the PostgreSQL version, such as `bytea` to `uuid`
added in 19, so test type changes with casts that all supported versions have.

Jest does not stop a timed-out test, so its code keeps running while the
following tests run. The generator test utils keep each test's adapters,
config, and `prepareDb` transaction to that test. The test's own teardown waits
for its `prepareDb` to finish and then rolls back its transaction, even after
the test timed out; otherwise the open transaction keeps its locks and every
following test in the file times out. An error of `prepareDb` fails the test
that caused it. `act` reads the state of the latest `arrange`, so call it right
after `arrange` returns, without awaiting anything in between. To check this,
delay `prepareDb` of one test beyond the Jest timeout: only that test must
fail.
