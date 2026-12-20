# 073 — Reaching review notes and taking a project into Workspace

**Status** Improved and retested locally on December 20, 2026

**Journey** P08 · local changes on 32b9588 · web/public/player and local-workspace

**Severity** Major for the incompatible transfer format, minor for review navigation

## Task and expected behavior

Open a private Atlas review, play a moment and tap Note this moment. Check pause and keyboard return. Revoke the local link. Save the portable file from the transfer guide. Verify that the signed-in importer recognizes the project without saving a duplicate. The original transfer hint incorrectly recommended a CLI ZIP.

## Observations and confirmation

| Screen | Original observation at 9/9 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 1. 4174/watch | Reviewer could play and send a timed note. Notes sit below the player. | Note this moment paused the private review and focused the note on a phone. Back to video restored focus without losing the timestamp. | 10/10 | `n01` |
| 2. 4174/workspace | Export and the correct account destination are together. Moving a local script still means transferring a file. #060 | Save project file produced the right portable format. Workspace recognized all three scenes and 11 steps. Moving the file is still manual. | 10/9 | `n02`, `n02preview` |

**Reproduction** P08/s-a40.mjs and P08/s-transferN.mjs. The [retest log](../nine-by-nine.md) lists local paths, screen sizes and limits.
