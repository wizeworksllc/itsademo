# 041 — Sample and script navigation

**Status** Improved and retested locally on December 20, 2026

**Journey** P08 · usability · local changes on 32b9588 · web/public/editor.mjs

**Severity** Minor usability issue

## Expected outcome

Find the right scene or fit the sample without navigating line by line or losing context.

## Check

Open the sample at maximum size, fit it, then open the generated script, jump to its last scene and reopen it.

## Results

| Screen | Original observation at 8/8 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 1. local · #large-view | Zoom and script fit checked. Panning needed at higher magnifications. #028 | Zoom and Fit are together. Fit returned to 100% in one action and reopening reset the view. | 10/10 | `pass01` |
| 7. Viewer · preview | Sample expands with zoom. Panning still required at high zoom. #028 | The full sample fits immediately with a visible reset. Reading magnified edges still takes panning. | 10/9 | `pass07` |
| 8. Viewer · script | Expanded, wrapped JSON. Long scripts still require vertical scrolling. #028 | The scene picker reached the last scene without searching JSON. Reopening returned to Start with wrapped lines. | 10/10 | `pass08` |

**Reproduction** s-one9.mjs and s-one9plus.mjs. The [retest log](../eight-by-eight.md) lists paths, viewport checks and limits.
