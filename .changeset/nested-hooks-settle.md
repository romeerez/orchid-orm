---
'pqb': patch
'orchid-orm': patch
---

Fix when hooks of sub-queries run and which values they get in `upsert`, `orCreate`, `queryRelated`, and queries that select a relation (#997, #998, #1013, #1014, #1086), and fix invalid SQL of hooks with `createOneFrom`, `createManyFrom`, `selectSql`, and more than 50 sub-queries or columns (#999, #1000, #1061, #1062, #1080, #1081). Fix repeated runs of `create` and `update` queries that select a relation (#1095), and of prepared `orCreate` and `upsert` (#1027)
