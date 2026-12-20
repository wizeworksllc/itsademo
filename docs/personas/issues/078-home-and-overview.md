# 078 — Finding a recent take from Home or a scenario

**Status** Improved and retested locally on December 20, 2026

**Journey** P01, P02, P05, P09, P10 · local changes on 32b9588 · platform/desk

**Severity** Minor usability issue

## Task and expected behavior

Open Home with original and edited footage. Inspect both previews at 360 px. From Application settings open pairing as owner and cancel. Open a completed scenario and play its latest take. Close review and verify the original detail view returns.

## Observations and confirmation

| Screen | Original observation at 9/9 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 14. /workspace · Home | Uploads resume in Edit video with the full frame. Thumbnails remain small. #002 #005 #006 | Larger previews kept the edited result and original visually distinct. The reference, privacy and playback actions fit below each phone thumbnail. | 10/10 | `n14` |
| 15. Applications · Settings | Recording options now fit by touch. Device setup still leaves the application. #035 | Application settings opened pairing directly for an owner. Cancelling preserved the application and allowed environment editing immediately. | 10/10 | `n15` |
| 16. Scenarios · Overview | Edit video replaces the placeholder step. Access to all versions still requires Videos. #005 | Play latest video reached a playable take from Overview. Closing review restored the scenario and the separate Videos action remained available for older takes. | 10/10 | `n16`, `n16open` |

**Reproduction** screens/deskN.mjs and screens/openN.mjs. The [retest log](../nine-by-nine.md) lists local paths, screen sizes and limits.
