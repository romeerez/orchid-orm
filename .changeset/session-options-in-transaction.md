---
'pqb': patch
'orchid-orm': patch
---

Fix `role` and `setConfig` of `$withOptions` inside a transaction affecting other queries, and not applying to some caught mutations (#1034)
