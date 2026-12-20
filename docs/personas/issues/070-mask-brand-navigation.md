# 070 — Finding boundaries and matching brands

**Status** Improved and retested locally on December 20, 2026

**Journey** P07 · local changes on 32b9588 · web/public/masks and brands

**Severity** Design and usability

## Task and expected behavior

Jump to both ends of the mask on Harbour footage. Search for Harbour, then a missing name. Inspect both matches at 360 px. Press Escape once to clear the filter and check the editor stays open.

## Observations and confirmation

| Screen | Previous design / ease and friction | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 38. tools · #masks | 8/9 · Splits keep continuous frame coverage. Tracking moving objects remains manual. #033 | Boundary controls went to frames 194 and 389 exactly. Following a moving subject still requires manual adjustments. | 10/9 | `b38` |
| 39. tools · #brands | 8/9 · Identity and preview shortcuts. Long brand lists still scroll. #034 | Both Harbour matches fit on a phone. Escape cleared the empty search without closing the brand editor. | 10/10 | `b39` |

**Reproduction** P07/s-br42.mjs. The [retest log](../remaining-eights.md) covers devices, local paths and limits.
