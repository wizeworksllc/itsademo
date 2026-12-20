# 060 — Finding a local project and moving it safely

**Status** Improved and retested locally on December 20, 2026

**Journey** P08 · local changes on 32b9588 · web/public/local-workspace and backup

**Severity** Minor usability issue

## Task and expected behavior

Expand the transfer guide, verify the account destination and open script export. Clear a failed search, find Atlas and open backup. Confirm the restore instructions before cancelling. The backup suite also restores in a fresh profile.

## Observations and confirmation

| Screen | Previous design / ease and friction | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 2. 4174/workspace | 8/9 · Local storage and account destination visible. Transfer remains manual. #028 | Export and the correct account destination are together. Moving a local script still means transferring a file. | 9/9 | `b02` |
| 3. local · #projects | 8/9 · Authored actions now match. Backup separate. #017 | Clear is beside the empty search. Enter restored the list and kept focus ready to find Atlas. | 10/10 | `b03` |
| 4. local · #backup | 8/9 · Counts and unencrypted notice clear. New file type. | The contents, unencrypted file warning and restore route are together. A new user still has to distinguish a backup from a script. | 10/9 | `b04` |

**Reproduction** P08/s-a42.mjs. The [retest log](../remaining-eights.md) covers devices, local paths and limits.
