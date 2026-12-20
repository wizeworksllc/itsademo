# 071 — Finding the current chapter and inspecting a saved version

**Status** Improved and retested locally on December 20, 2026

**Journey** P08 · local changes on 32b9588 · web/public/assembly and cut-playback

**Severity** Design and usability

## Task and expected behavior

Find the selected chapter from the controls. Open a saved version and select the second chapter during preparation. Check the start chapter and step forward. Repeat on a narrow viewport to inspect contrast.

## Observations and confirmation

| Screen | Previous design / ease and friction | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 40. Assembly controls · mix-chapters | 8/9 · Quick jump to controls and back. One pane visible at a time on mobile. #032 | Find selected chapter moved focus straight to the active row. It stayed identifiable in the narrow layout. | 10/10 | `b40` |
| 41. Preview version · playback-saved | 9/8 · Frame stepping works. Rendering takes a wait before first frame. | The chapter selector is legible during preparation. Playback opened at chapter two and stepped forward, but the render still delays inspection. | 10/9 | `b41`, `b41ready` |

**Reproduction** P08/s-tail42.mjs and P08/s-extra8.mjs. The [retest log](../remaining-eights.md) covers devices, local paths and limits.
