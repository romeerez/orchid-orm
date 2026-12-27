---
'pqb': patch
'orchid-orm': patch
---

Preserve the original query error when `$transaction` with `role` fails inside a test transaction, instead of reporting `current transaction is aborted` (#1037)
