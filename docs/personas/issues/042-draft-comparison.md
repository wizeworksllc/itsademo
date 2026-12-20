# 042 — Version history and comparisons

**Status** Improved and retested locally on December 20, 2026

**Journey** P08 · usability · local changes on 32b9588 · web/public/history.mjs

**Severity** Minor usability issue

## Expected outcome

Identify the correct version and compare it without restoring older work.

## Check

Inspect an imported take, compare a saved version to the draft, swap the two sides, close and check the draft again.

## Results

| Screen | Original observation at 8/8 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 2. local · #history | History distinguishes versions and takes. Older actions require expanding the version. | Scene and take counts identify each version. Long histories still crowd the phone with actions. | 9/9 | `pass02` |
| 4. local · #comparison | Unchanged draft is clear. Comparing requires returning to History. | Each version opens against the draft. Swap reverses the two labeled choices in place without changing either draft. | 10/10 | `pass04` |

**Reproduction** s-one9.mjs and web/qa/history.mjs. The [retest log](../eight-by-eight.md) lists paths, viewport checks and limits.
