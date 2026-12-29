---
'pqb': patch
'orchid-orm': patch
---

Fix selecting the full record (`table.*`) of a query joined with `joinLateral`: include the record of another table that the callback selects, and don't throw when the callback selects a runtime computed column of another table together with its dependencies (#1212)
