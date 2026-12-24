---
'pqb': patch
'orchid-orm': patch
---

Fix `join` and `whereExists` comparing arrays instead of columns in a sub-query selected with `get` or `getOptional` (#948)
