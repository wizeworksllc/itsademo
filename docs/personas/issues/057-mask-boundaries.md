# 057 — Checking a masked copy

**Status** Improved and retested locally on December 20, 2026

**Journey** P07 · usability · local changes on 32b9588 · platform/workspace-cuts.mjs

**Severity** Minor usability issue

## Expected outcome

Check the privacy boundary at both ends before using the downloaded video.

## Check

Use the boundary menu to inspect the first and last protected frames. Save the silent copy and play the file independently. Local evidence includes P07/bounds53.mp4.

## Results

| Screen | Original observation at 8/8 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 53. review · #masked-title | Silent copy warning clear. Download only. | The silent copy is clearly labeled. Both mask boundaries were reachable and the downloaded MP4 replayed independently. | 10/10 | `pass53` |

**Reproduction** s-tm53.mjs. The [retest log](../eight-by-eight.md) lists paths, viewport checks and limits.
