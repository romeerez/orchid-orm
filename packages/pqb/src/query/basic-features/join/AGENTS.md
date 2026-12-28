# Join Guidance

Resolve correlated references in the scope of the referenced query. Preserve
local aliases when resolving an outer query alias, and keep reusable query
data unchanged during SQL generation.

Test alias resolution with both renamed and unchanged outer queries. Include
repeated relations and verify that rendering a renamed query does not affect
the source query.

Merge scalar relation selections into a shared lateral join only when the SQL
outside the selection and its parameter values match. Compare parameter values
deeply with their types preserved, including parameters in nested subqueries;
do not use JSON serialization as an equality key.

Keep regression coverage in `deduplicating-joins.test.ts`. Check generated SQL,
bound parameters, and returned values for different relation filters. Include
an A/B/A filter sequence to verify that matching queries still share a join
after a different parameter variant, and distinct instances of equal compound
parameters to verify value comparison.

`joinLateral` and `leftJoinLateral` accept every first-argument form of `join`:
a query, a relation name, a `with` table name, and a function returning a query.
A relation query returned by the function must still get the relation join
conditions. Cover the function form in `join-lateral.test.ts` and its relation
variant in the ORM relation tests.

A joined query that is not wrapped into a sub-query, such as the source of
`whereExists`, exposes the columns of its `FROM`: resolve its columns, in join
arguments and in the join callback, by its `selectShape`, not by the table
shape. Cover it with a query whose `FROM` is replaced, such as a `fromSql`
query built on a table with a renamed column.

Derive the output columns of a `JOIN LATERAL` sub-query from its selection, not
by its name or alias: an outer query can have the same name.

Test it by nesting a relation back to the table of the main query and executing
the SQL. Give that table a `decimal` or `selectSql` column: `row_to_json` can
hide a wrong set of columns.

A `JOIN LATERAL` sub-query outputs every column under a key, with `selectSql` and
the SQL of computed columns applied. Outside of it, read the column by that key
and never apply its SQL again. Test it with a `selectSql` that changes its own
result when applied twice, and with a column selected under another key.

For `table.*`, omit only extra columns appended for runtime computations.
A join callback can describe only part of the row. Preserve the existing
record expression, casts, visible aliases and duplicate keys. Exercise both
JSON paths against PostgreSQL, including a partial CTE column list, a
repeated key, an unmatched left join and a dependency reused under an alias.

Joins with the same name must keep the same SQL when only their dependencies
differ, or they stop being merged into one. Don't omit columns from records
inside such joins, at any depth. Test it with two nested queries, one of which
selects the dependency explicitly.

When relation values share a lateral join, use the original query of each value
to identify its dependencies. The shared join has only the sources of the first
query. Queries built from the same base query share this join too, and `merge`
relies on it. If a value name is reused, keep its dependencies.
Test both orders of the values.

Every condition that is joined with others by `AND` must be in parentheses when
it has a top-level `OR`; otherwise one branch bypasses the other conditions, and
`delete` or `updateFrom` changes unrelated records. A condition without `OR` or
with nothing to combine keeps its SQL without extra parentheses. Test it on
real records, with one that only the bypassing branch can match.
