---
'pqb': patch
'orchid-orm': patch
---

Fix skipped `parse` of a column selected with `get` or `pluck` when an `after` hook requires columns, and of `pluck` with the Bun adapter (#1104)
