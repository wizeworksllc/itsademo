# 061 — Reaching approved footage and reviewer notes

**Status** Improved and retested locally on December 20, 2026

**Journey** P08 · local changes on 32b9588 · web/public/history, share and feedback

**Severity** Minor usability issue

## Task and expected behavior

Start from an approved version, create a local link and revoke it. Reopen review at phone width, tap Feedback, confirm inbox focus and return to the player.

## Observations and confirmation

| Screen | Previous design / ease and friction | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 5. Link type · share-approved | 9/8 · Approval identifies the intended take. Separate link creation step. | Sharing from the approved take preselected the right target. Creation stayed explicit and the test link was revocable. | 10/10 | `b05` |
| 6. Review details · show-inbox | 8/9 · Timed note appeared with the reviewer name. Below the fold on mobile. | Feedback and the player now link both ways. A tap at phone width opened the inbox and moved focus there. | 10/10 | `b06` |

**Reproduction** P08/s-a42.mjs and P08/s-extra8.mjs. The [retest log](../remaining-eights.md) covers devices, local paths and limits.
