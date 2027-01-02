---
'rake-db': patch
'orchid-orm': patch
---

Recreate views in generated migrations when they block dropping a column or changing its type (#1252)

If recreating the view would lose something that isn't defined in the code, such as a trigger, `db g` stops with an error that names the reason.
