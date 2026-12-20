# 069 — Checking timing and edits before applying them

**Status** Improved and retested locally on December 20, 2026

**Journey** P01, P02, P07, P08 · local changes on 32b9588 · web/public/assembly, replacement and chapter-selection

**Severity** Minor usability issue

## Task and expected behavior

In Atlas, enter 2.5 seconds, start replacement preview, play just the source, then review the proposed order without applying changes. Import Atlas.mp4 and inspect size and elapsed time. Check the original chapter count after undoing an append.

## Observations and confirmation

| Screen | Previous design / ease and friction | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 34. tools · #assembly | 9/8 · Portrait and Play all now show one readable image. Precise cuts require frame conversion. #006 #007 | Entering 2.5 source seconds selected frame 75 directly. The phone timeline and numeric controls still compete for space. | 9/10 | `b34` |
| 35. tools · #swap-screen | 9/8 · Clear return to replacement. Full preview takes time to render. | Play replacement only returned to a playable clip while the full preview was preparing. Checking the complete cut still takes a render. | 10/9 | `b35` |
| 36. tools · #chapter-selection | 8/9 · Selection count and action visible. Many options on a phone. | Review order moved focus to the proposed chapter list. It was possible to check the result and close without applying edits. | 10/10 | `b36` |
| 37. tools · #cut-importing | 9/8 · Visible import progress. Completion time varies by file. | File size and elapsed time distinguish an active import from a stall. There is still no indication of how much work remains. | 9/9 | `b37` |

**Reproduction** P08/s-tail42.mjs. The [retest log](../remaining-eights.md) covers devices, local paths and limits.
