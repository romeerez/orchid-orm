---
'rake-db': patch
'orchid-orm': patch
---

Fix rolling back generated migrations that drop or recreate a view (#1252)

Migrations generated earlier can have wrong options in `dropView`. Before rolling them back, check that the options match the dropped view, especially `securityInvoker`: it is enabled when omitted.
