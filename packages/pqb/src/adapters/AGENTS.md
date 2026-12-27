# Adapters Guidance

## Transaction session context tests

After a transaction sets a custom setting, the connection that ran it reports
that setting as `''` rather than `NULL`. Assertions that a setting did not leak
out of a transaction must treat `''` and `NULL` as unset, because the pool may
run the follow-up query on that connection or on a fresh one.

## Transaction outcome

A transaction must reject whenever PostgreSQL did not commit it, and its
after-commit hooks must not run.

When a nested transaction is rolled back, its after-commit hooks must not run,
and neither must those of the transactions that succeeded inside it.
`$afterCommit` hooks that the parent adds in the meantime must still run.

PostgreSQL answers `COMMIT` of an aborted transaction with the `ROLLBACK`
command tag and no error, so every driver adapter must check the tag. Checking
the transaction before `COMMIT` is not enough: a query that the callback did not
await can still abort it.

Send nothing for a transaction after its `COMMIT`, even if it failed: the
connection may already run a transaction of other code.

For a query whose failure the transaction must recover from, use the client of a
savepoint. postgres.js rolls back after a failed query on the client of the
transaction, even if the callback handles the error.

Check what was committed from another connection.

## Session context of queries in a transaction

Queries of a transaction share a connection. Set `role` and `setConfig` of
`withOptions`, run the query, and restore them without awaiting in between;
otherwise, a concurrent query can inherit the role or settings of another one.

Use transaction-local settings only: `SET ROLE` and `set_config(..., false)`
outlive `COMMIT` on the pooled connection, giving the role and tenant to whoever
takes it next.

The same applies to `role` and `setConfig` of a nested transaction: apply them
around each of its queries, because the parent can run queries in parallel with
it. Test transactions set them for the savepoint, so a test using `useTestDatabase`
doesn't cover this path.

A failed query aborts the transaction, so restoring fails as well: reject with
the error of the query.

Exercise it with parallel queries on a pool of one connection, and check the
connection after the transaction as well.

## Queries after the end of a transaction

Reject them in the transaction adapter. Don't rely on the drivers: node-postgres
and postgres.js v3 send a late query to the released connection, possibly inside
the transaction of other code.

Don't let such a rejection roll back a savepoint of the driver, even if
application code wraps the error. postgres.js v3 would send `ROLLBACK TO`, which
fails on the released connection and aborts the transaction of other code.
Exercise it on a pool of one connection.

## Savepoints

A failed `SAVEPOINT` leaves no savepoint to roll back to: running
`ROLLBACK TO SAVEPOINT` for it replaces the original error. Callers release or
roll back a hacky savepoint even after its `SAVEPOINT` failed.

To make `SAVEPOINT` fail in a test, abort the transaction with a failed query.

Name savepoints of transactions and of caught queries with
`generateSavepointName`, never by a number kept in the async state. Inside a
test transaction, instances sharing an adapter run on one connection, each with
its own state, so numbers kept per state repeat. `ROLLBACK TO` and `RELEASE`
then go to the latest savepoint with that name: one of another instance, or of a
later test when code of a timed-out test ends late.

Exercise it under node-postgres or Bun: postgres.js prefixes names with its own
counter and never releases savepoints. Assert savepoint SQL with
`expect.stringMatching`, not by a fixed name.

## postgres.js versions

The postgres.js adapter supports v3 and v4 with the same code, typed by v4.
Apply a workaround for one version only when its runtime has a feature of that
version, as the v3 array parser patch checks `options.shared.typeArrayMap`, and
map an error property named differently by the versions to an array of names in
`errorFields`.

Leave `infer` unset, to the driver's default.

Keep `query.execute()` in `queryClient`: otherwise postgres.js v4 sends a
`SAVEPOINT` of a nested transaction before the setup queries of its parent.

Run tests with `ADAPTER=postgres-js-v3` to exercise v3.

The `postgres` peer dependency of `pqb` lists only the supported majors, and
`create-orm` installs the latest of them. Update both when supporting a new
major.
