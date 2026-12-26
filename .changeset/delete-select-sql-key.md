---
'pqb': patch
'orchid-orm': patch
---

Fix `delete` removing extra records when it selects a relation and the primary key has `selectSql` (#1170)
