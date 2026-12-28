---
'pqb': patch
'orchid-orm': patch
---

Fix `with` in nested queries: keep it in deeply nested queries (#1211), and declare a CTE before the CTE that reads it (#1240). Writes and queries that must find a record, such as `find`, are not supported in a deeply nested query's `with` clause
