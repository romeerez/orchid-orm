---
'rake-db': patch
'orchid-orm': patch
---

Fix `transaction: 'per-migration'` applying a migration but failing to save its version on postgres.js v4 and Bun (#1003)
