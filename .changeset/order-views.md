---
'rake-db': patch
'orchid-orm': patch
---

Create views after the tables and columns that they read in generated migrations (#1252)

Views are created in the order of the `views` option. If a view reads another view, list it after that view.
