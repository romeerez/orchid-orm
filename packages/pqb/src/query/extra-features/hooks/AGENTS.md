# Hooks Guidance

## Values from `before` hooks

Values that a hook passes to `set` belong to one run. An application can run the
same query object for different users, also in parallel, so don't leave the
values in the data of the query or its sub-queries.

When hooks are async, the order of `set` calls decides which value wins, not the
order of the hooks.

Test a later run in which the hook doesn't call `set`. `set({})` doesn't replace
this case: it takes another path when the SQL is built.

## Calls of `before` hooks for sub-queries

Queries of a table share the functions of its hooks. Each nested write to a
relation of the main query gets its own call, because the values belong to one
write.

Don't add calls when a sub-query is cloned or prepared again while the SQL is
built, or when it is dropped from the SQL, for example by `none` or a later
`set`. Otherwise, the hook runs for a write that doesn't happen, and can fail
the whole query.

Test the number of calls after several `toSQL()` calls and runs of one query
object.
