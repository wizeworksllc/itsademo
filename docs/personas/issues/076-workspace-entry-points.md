# 076 — Choosing a workspace, starting and replaying

**Status** Improved and retested locally on December 20, 2026

**Journey** P01, P10 · local changes on 32b9588 · platform/desk and watch

**Severity** Minor usability issue

## Task and expected behavior

Create a second disposable workspace and use the phone header to switch back. Check privacy on first entry, then use the example shortcut from New demo. Separately, play the test recording through its local link, replay by keyboard, make it private and reload the link.

## Observations and confirmation

| Screen | Original observation at 9/9 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 7. 4175/workspace | Mobile header identifies the current workspace. Changing it still requires opening navigation. #036 | The phone header shows the active workspace and switches directly. The original workspace reopened with its own Home state. | 10/10 | `n07` |
| 8. 4175/watch | Unlisted playback is direct. Revocation explains how to request a current link. | Play again appeared when the video ended and restarted it by keyboard. Reopening the revoked link showed the recovery message. | 10/10 | `n08` |
| 9. Home · New demo | Clear return path. Practice option comes after the start choices on mobile. | The phone shortcut reached the sample heading without scrolling through the creation choices. The example was usable in a fresh workspace. | 10/10 | `n09` |
| 10. Home · Welcome to ItsaDemo! | Correct first choice and useful descriptions. Privacy guidance requires scrolling on mobile. | The privacy default now precedes the first choice. Personal website, sample, upload and import paths stayed distinct at phone width. | 10/10 | `n10` |

**Reproduction** screens/on40.mjs and screens/deskN.mjs. The [retest log](../nine-by-nine.md) lists local paths, screen sizes and limits.
