# 074 — Inspecting takes and recording instructions

**Status** Improved and retested locally on December 20, 2026

**Journey** P08 · local changes on 32b9588 · web/public/history, record and review

**Severity** Minor usability issue

## Task and expected behavior

Filter Atlas to its latest take, restore all takes and open recording preparation. Expand every scene, check all 15 instructions, collapse again, then open the take and jump to instruction ten. Move the playhead back half a second and compare the times.

## Observations and confirmation

| Screen | Original observation at 9/9 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 3. local · #history | Scene and take counts identify each version. Long histories still crowd the phone with actions. #042 | Latest take per version reduced four entries to one in Atlas. All takes and named versions remained available in the same selector. | 10/10 | `n03` |
| 4. local · #capture | Authored steps and extra instructions now distinct. Scene details collapsed. #026 | One keyboard action exposed all 15 instructions across 11 authored steps. Collapsing restored the compact view. | 10/10 | `n04` |
| 5. Review details · show-run | Instruction count now labeled. Jump times are estimates. #026 | The half-second controls sit beside the timing hint and moved the paused video accurately. The initial jump still uses an estimate. | 10/9 | `n05` |

**Reproduction** P08/s-a40.mjs. The [retest log](../nine-by-nine.md) lists local paths, screen sizes and limits.
