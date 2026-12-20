# 056 — Inspecting brand cards

**Status** Improved and retested locally on December 20, 2026

**Journey** P07 · usability · local changes on 32b9588 · web/public/brands.mjs

**Severity** Minor usability issue

## Expected outcome

Check the artwork at a readable size before exporting a branded movie.

## Check

For opening, frame and closing previews, enlarge by touch, pan by keyboard, fit with Enter and compare scroll width to viewport width.

## Results

| Screen | Original observation at 8/8 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 50. Preview card · intro | Artwork and contrast preview. Small phone canvas. | Enlarge and Fit make the opening title readable. Long titles require horizontal panning at high zoom. | 10/9 | `pass50` |
| 51. Preview card · frame | Artwork and contrast preview. Small phone canvas. | The frame can be inspected with keyboard or touch and reset in one action. Magnified edges still need panning. | 10/9 | `pass51` |
| 52. Preview card · outro | Artwork and contrast preview. Small phone canvas. | The centered closing mark stayed visible when enlarged. Fit restored the complete card in one action. | 10/10 | `pass52` |

**Reproduction** s-tm50.mjs and web/qa/brands.mjs. The [retest log](../eight-by-eight.md) lists paths, viewport checks and limits.
