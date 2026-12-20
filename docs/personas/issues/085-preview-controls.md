# 085 — Checking a connection and returning to a field

**Status** Improved and retested locally on December 20, 2026

**Journey** P04, P09 · local changes on 32b9588 · platform/connections and private-panel

**Severity** Minor usability issue

## Task and expected behavior

Compare a page path with a valid site address, then clear it without saving. On a controlled sign-in page choose a password field, use Find selected field and verify focus before typing. Check the rendered frames contain no private screen.

## Observations and confirmation

| Screen | Original observation at 9/9 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 34. desk · #resource-panel | Symptom help opens inside the connection panel. Choosing the exact external domain can still require an administrator. #045 | The form distinguished an invalid page path from the exact site that would be allowed. Identifying an unfamiliar service still needs help. | 10/9 | `n34` |
| 35. desk · #private-panel | The highlighted field stayed centered after resizing the simulated sign-in. Real mobile keyboard behavior remains unverified. #053 | Find selected field recentered the highlight and restored text focus. The fixture completed sign-in with no private frames. On-screen keyboards on physical phones remain unverified. | 10/9 | `n35` |

**Reproduction** screens/deskN.mjs and screens/privateN.mjs. The [retest log](../nine-by-nine.md) lists local paths, screen sizes and limits.
