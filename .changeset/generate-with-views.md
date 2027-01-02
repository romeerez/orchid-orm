---
'orchid-orm': patch
---

Fix `db g` failing with "SAVEPOINT can only be used in transaction blocks" when a view from the code exists in the database (#1251)
