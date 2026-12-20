# 054 — Replace, preview and reuse footage

**Status** Improved and retested locally on December 20, 2026

**Journey** P08 · usability · local changes on 32b9588 · web/public/replacement.mjs, saved-cuts.mjs, cut-playback.mjs and chapter-reuse.mjs

**Severity** Minor copy issue

## Expected outcome

Identify the clip and destination before replacing footage or inserting a chapter.

## Check

Jump between source and timing, cancel the swap and open a saved cut. Preview without expanding it, wait for the timer to clear, then inspect the chapter destination. Verify inserts, undo and export separately.

## Results

| Screen | Original observation at 8/8 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 42. tools · #swap | Both frames visible. Timing controls take scrolling. | Both frame previews are labeled. Source and timing shortcuts returned focus to the chosen controls without replacing the clip. | 10/10 | `pass42` |
| 43. tools · #saved-cuts | Saved name visible immediately. Reuse controls inside the disclosure. | Preview and Use chapter are visible on a closed cut. Both opened the correct tools without expanding comparison details. | 10/10 | `pass43` |
| 44. tools · #cut-playback | Preparation state visible. Wait length unknown. | The visible elapsed counter cleared once the movie loaded. Time remaining is unknown. | 10/9 | `pass44` |
| 45. tools · #chapter-reuse | Insertion target explicit. Two chapter lists need careful reading. | Source and destination are shown together above insertion. Reuse, undo and restored chapter order passed. | 10/10 | `pass45` |

**Reproduction** s-tm42.mjs and web/qa/chapter-reuse.mjs. The [retest log](../eight-by-eight.md) lists paths, viewport checks and limits.
