---
'pqb': patch
'orchid-orm': patch
---

Security: treat plain objects passed as column values to `create`, `insert`, and `update` as data, even when they resemble internal SQL expressions
