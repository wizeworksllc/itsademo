# 068 — Recovering the correct recording

**Status** Improved and retested locally on December 20, 2026

**Journey** P01, P10 · local changes on 32b9588 · platform/storage-panel and desk

**Severity** Minor usability issue

## Task and expected behavior

Filter the current page to no matches, clear the filter and preview a private recording. Move the test file to Trash, check where permanent deletion lives and restore. Repeat filtering with the longer library.

## Observations and confirmation

| Screen | Previous design / ease and friction | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 31. desk · #storage-panel | 8/9 · Retention and storage breakdown stay visible. Confirmation repeats seconds, duration and size. #023 | Usage, retention and the two file counts are grouped above the list. Comparing file sizes still involves scanning rows. | 10/9 | `b31` |
| 32. Show files · stored-videos | 8/9 · Thirteen distinguishable rows. Preview confirms the month. #002 #023 | A labeled filter and result count made an empty result recoverable. Search is limited to the current page. | 10/9 | `b32`, `b32many` |
| 33. Show files · trashed-videos | 8/9 · Local deadline and restore are clear. Permanent action sits beside restore. | Restore is the visible recovery action. Delete forever required opening More actions. The restored recording stayed private. | 10/10 | `b33` |

**Reproduction** screens/desk42.mjs and P10/s-c42.mjs. The [retest log](../remaining-eights.md) covers devices, local paths and limits.
