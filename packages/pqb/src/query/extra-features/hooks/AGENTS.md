# Hooks Guidance

## Values from `before` hooks

Values that a hook passes to `set` belong to one run. An application can run the
same query object for different users, also in parallel, so don't leave the
values in the data of the query or its sub-queries.

When hooks are async, the order of `set` calls decides which value wins, not the
order of the hooks.

Test a later run in which the hook doesn't call `set`. `set({})` doesn't replace
this case: it takes another path when the SQL is built.
