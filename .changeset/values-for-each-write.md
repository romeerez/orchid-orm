---
'pqb': patch
'orchid-orm': patch
---

Fix `setOnUpdate`, `setOnCreate`, and `before` hooks with `set` applying values only to the first of several nested writes to the same table (#1113)
