# 079 — Reviewing changes and finding a scene

**Status** Improved and retested locally on December 20, 2026

**Journey** P09, P10 · local changes on 32b9588 · platform/desk and scenario-videos

**Severity** Minor usability issue

## Task and expected behavior

Save two revisions with seven different waits. Open the comparison and check the last changed step. In a recorded scenario open Videos, select a scene above the player and check playback.

## Observations and confirmation

| Screen | Original observation at 9/9 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 17. Scenarios · Versions | Compare isolates changed steps before opening a draft. Summaries list up to four changed positions and give a count for the rest. #040 | A comparison with seven timing edits showed every changed position in order without exposing input values or website addresses. | 10/10 | `n17`, `n17all` |
| 18. edit · Videos | Consistent reference in the list and selected take. Scene controls still require scrolling on phones. #002 #006 #022 #024 #039 | Go to scene is beside playback actions above the video. Selecting a timestamp jumped directly to playback and kept the detailed scene list available. | 10/10 | `n18` |

**Reproduction** screens/versionN.mjs and screens/deskN.mjs. The [retest log](../nine-by-nine.md) lists local paths, screen sizes and limits.
