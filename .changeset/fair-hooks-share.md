---
'pqb': patch
'orchid-orm': patch
---

Fix `after` hooks of sub-queries: call a function shared by several tables or operations for each of them, and pass only the records of the sub-queries that have the hook (#988, #1187)
