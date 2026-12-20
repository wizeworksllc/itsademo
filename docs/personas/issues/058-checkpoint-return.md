# 058 — Permissions and early return

**Status** Improved and retested locally on December 20, 2026

**Journey** P06 · usability · local changes on 32b9588 · src/checkpoint.html

**Severity** Minor copy issue

## Expected outcome

Know when capture is safe and what can still be saved after an early return.

## Check

Use controlled local providers to exercise a manual permission checkpoint, early return, app-only save and discard. All 16 checks passed. No third-party consent was granted.

## Results

| Screen | Original observation at 8/8 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 54. checkpoint · Stop at the permissions screen | First instruction clear. Timing depends on switching windows. | Numbered instructions separate sign-in from capture. The person still needs to switch windows at the right moment. | 9/9 | `57` |
| 55. checkpoint · ItsaDemo stopped the return | App-only save clearly labeled. Several warnings before the action. | The recovery screen distinguishes app-only footage from permissions. Save and discard produced separate, verified outcomes. | 10/10 | `59` |

**Reproduction** screens/checkpoints.mjs. The [retest log](../eight-by-eight.md) lists paths, viewport checks and limits.
