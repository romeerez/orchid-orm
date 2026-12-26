---
'pqb': patch
'orchid-orm': patch
---

Fix `delete` that selects a relation: it could delete the wrong record after a similar query selected the primary key under another name (#1163), or when it selected a runtime computed column of a joined table (#1168). It also returned extra columns, and passed wrong values to `afterDelete` hooks (#1120)

Fix missing values of runtime computed columns that the main query selects under the name of another column (#1120)
