# 086 — Checking an import, comparing versions and downloading

**Status** Improved and retested locally on December 20, 2026

**Journey** P01, P08, P10 · local changes on 32b9588 · web/public/assembly, production-dialogs and record, platform/desk-review

**Severity** Minor usability issue

## Task and expected behavior

Import Atlas.mp4, verify the new chapter and undo. Compare the saved version with the current edit and check the match appears above the player. Jump from the review header to Download MP4. Recheck the phone title after moving the shortcut to a separate row.

## Observations and confirmation

| Screen | Original observation at 9/9 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 36. tools · #cut-importing | File size and elapsed time distinguish an active import from a stall. There is still no indication of how much work remains. #069 | The import names the current stage alongside size and elapsed time. The clip was added and undone. Time remaining within a stage is still unknown. | 10/9 | `n36` |
| 37. Preview version · playback-current | Footage position preserved. Matched time appears below the player. | The matched time appears beside the comparison controls above the player. Switching to the current edit matched footage at 0:00.03. | 10/10 | `n37` |
| 38. review · #review-title | Portrait uses available space. Access settings and download can require scrolling past chapters. #002 #006 | Download and share moved focus directly to the MP4 from the review header. The phone layout leaves a full row for the shortcut and preserves the title. | 10/10 | `n38` |

**Reproduction** P08/s-tailN.mjs, screens/deskN.mjs and screens/openN.mjs. The [retest log](../nine-by-nine.md) lists local paths, screen sizes and limits.
