---
'pqb': patch
'orchid-orm': patch
---

Fix using the default schema of another query: after `before` hooks, in the first call of a `$prepare` query, in sub-queries inside raw `$query`, and in `toSQL` of `truncate` and `copyTableData` (#923)
