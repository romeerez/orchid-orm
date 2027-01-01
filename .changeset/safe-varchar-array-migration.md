---
"rake-db": patch
---

Reject overlong values instead of silently truncating them when changing array elements to a length-limited varchar (#1039).
