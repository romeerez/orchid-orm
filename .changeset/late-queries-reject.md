---
'pqb': patch
'orchid-orm': patch
---

Reject queries that start after their transaction has ended, for example because of a missing `await`, instead of running them outside of it (#1009)
