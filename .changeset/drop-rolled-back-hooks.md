---
'pqb': patch
'orchid-orm': patch
---

Fix after-commit hooks: don't run those of a nested `$transaction` that was rolled back, and don't lose those added inside `$withOptions` (#1208, #1204, #1006)
