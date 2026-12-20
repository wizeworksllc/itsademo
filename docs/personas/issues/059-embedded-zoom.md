# 059 — Reading an embedded recording

**Status** Improved and retested locally on December 20, 2026

**Journey** P08 · local changes on 32b9588 · web/public/player

**Severity** Minor usability issue

## Task and expected behavior

In a 360 × 220 embed, zoom the approved Atlas take by touch, pan with the arrow key and restore Fit by keyboard. Check the viewport actually overflows, then fits again.

## Observations and confirmation

| Screen | Previous design / ease and friction | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 1. 4174/embed | 9/8 · Clean inline playback. Desktop text is small in a phone embed. | Zoom and Fit stay visible in a short embed. At 2×, following a moving detail still requires panning. | 10/9 | `b01` |

**Reproduction** P08/s-a42.mjs. The [retest log](../remaining-eights.md) covers devices, local paths and limits.
