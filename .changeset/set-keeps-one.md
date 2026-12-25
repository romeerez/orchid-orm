---
'orchid-orm': patch
---

Fix setting an already connected `hasOne` record with a non-nullable foreign key when the related table has a primary key without `selectSql` (#1108)
