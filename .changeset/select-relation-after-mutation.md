---
'pqb': patch
'orchid-orm': patch
---

Fix missing relations in the result of `create`, `update`, and the update branch of `upsert` when the record doesn't match the conditions of the query after the change. Prevent writes in these conditions from running twice (#1088)
