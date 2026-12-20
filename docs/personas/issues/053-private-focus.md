# 053 — Private field visibility after resizing

**Status** Improved and retested locally on December 20, 2026

**Journey** P09 · usability · local changes on 32b9588 · platform/private-panel.mjs

**Severity** Minor usability issue

## Expected outcome

Keep the focused field visible across size changes so private text goes to the intended control.

## Check

Supply a synthetic 1440 × 900 sign-in frame to the real panel. Select an email field at phone width, widen the window, return to 360 px and check all four ring edges are inside the viewport. Fit the screen and cancel.

## Results

| Screen | Original observation at 8/8 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 41. desk · #private-panel | Focus is visible. The text inside the preview is small at phone width. | The highlighted field stayed centered after resizing the simulated sign-in. Real mobile keyboard behavior remains unverified. | 9/9 | `pass41` |

**Reproduction** s-w3541.mjs. The [retest log](../eight-by-eight.md) lists paths, viewport checks and limits.
