---
'orchid-orm': minor
'pqb': patch
---

Run hooks registered in `init` for writes through relations: nested `create`, `update`, and `delete`, `queryRelated`, and `chain`. Reads with `queryRelated` and `chain` run `beforeQuery` and `afterQuery` (#952)

Fix `union`, `intersect`, and `except` in a query that runs `after` hooks of a write: they failed, or saved the record but returned wrong data (#1127)

Fix `get` and `pluck` of an unnamed SQL expression in a query that runs `after` hooks of a sub-query: the value was lost, and `undefined` was returned instead (#1134)

Fix `json()` of a query that returns several columns and has a sub-query with `after` hooks in `where` or `select`: it failed with `each UNION query must have the same number of columns` (#952)

Fix `each UNION query must have the same number of columns` when a query selects `'*'` together with a value under a new name, and it deletes a record or has a sub-query with `after` hooks in `where` or in its data (#1160)

Fix `create` and `update` that return all columns and have nested writes: they could fail with `each UNION query must have the same number of columns` when the main table has columns in the database that are not defined in the code (#952)
