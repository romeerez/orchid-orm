---
'pqb': patch
'orchid-orm': patch
---

Fix nested `get`, `getOptional`, and `pluck` returning `'{'` for enums and other types whose arrays the driver returns as text (#949)
