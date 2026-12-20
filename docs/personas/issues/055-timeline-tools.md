# 055 — Precise editing and returning to the preview

**Status** Improved and retested locally on December 20, 2026

**Journey** P08 · usability · local changes on 32b9588 · web/public/assembly.mjs, camera.mjs and annotations.mjs

**Severity** Minor usability issue

## Expected outcome

Adjust an edit precisely and get back to the preview without hunting through the timeline.

## Check

Visit each editing tab by touch, nudge camera and overlay and undo. Return to the preview and reopen controls on each tab. Check all 90 motion and 100 annotation frames separately from the fixed watermark.

## Results

| Screen | Original observation at 8/8 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 46. Assembly controls · cam-tab | Enlarged preview with horizontal pan. View position separate from camera framing. #032 | One-pixel moves sit next to the framing overview and preserve undo. The full preview is separate on a phone. | 10/9 | `pass46` |
| 47. Assembly controls · ann-tab | Larger touch targets. Nearby controls can still overlap. #032 | The selected overlay has dedicated movement buttons and undo. Resizing nearby handles can still require precision. | 10/9 | `pass47` |
| 48. Assembly controls · cap-tab | Burn option and timing are explicit. Requires scrolling back to preview at 360 px. | The phone panel separates adding from importing. Back to preview returned focus directly and the active tab survived the round trip. | 10/10 | `pass48` |
| 49. Assembly controls · mix-tab | Independent starts and level, scroll required. | Voiceover and music remain distinct. The preview shortcut returned to playback without searching past the timeline. | 10/10 | `pass49` |

**Reproduction** s-tm46.mjs, web/qa/camera.mjs and web/qa/annotations.mjs. The [retest log](../eight-by-eight.md) lists paths, viewport checks and limits.
