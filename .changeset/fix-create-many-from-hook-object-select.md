---
'pqb': patch
'orchid-orm': patch
---

Fix `createManyFrom` failing when a `beforeCreate` hook sets a value and the source query selects several columns in one object (#1000)
