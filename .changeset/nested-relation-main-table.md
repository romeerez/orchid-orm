---
'pqb': patch
'orchid-orm': patch
---

Fix selecting a relation back to the table of the main query, in nested selects and after `chain`, when the table has a `decimal` or `selectSql` column (#1119)

Fix applying `selectSql` twice to columns of a selected `hasOne` or `belongsTo` relation, and to columns selected by `joinLateral` (#1131)
