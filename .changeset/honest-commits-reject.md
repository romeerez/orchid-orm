---
'pqb': patch
'orchid-orm': patch
---

Reject `$transaction` and don't run its after-commit hooks when PostgreSQL did not commit it: when `COMMIT` fails with `postgres-js`, for example, because of a deferred constraint, and with any driver when the callback catches the error of a failed query using `try/catch`. Code that silently lost data this way now receives an error, which can be the new `TransactionRolledBackError` (#931)
