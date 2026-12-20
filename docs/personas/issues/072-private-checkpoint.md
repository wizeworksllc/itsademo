# 072 — Returning to the private sign-in checkpoint

**Status** Improved and retested locally on December 20, 2026

**Journey** P06 · local changes on 32b9588 · src/checkpoint.html

**Severity** Minor usability issue

## Task and expected behavior

Start the local provider fixture, inspect the private instructions and exercise the checkpoint suite. All 16 cases passed, including cancellation and early return. No live OAuth or real credentials were used.

## Observations and confirmation

| Screen | Previous design / ease and friction | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 42. checkpoint · Sign in privately | 9/8 · Capture state clear. Return to control tab required. | The checkpoint names the tab to find and confirms capture is off. Returning still depends on browser tab switching. | 9/9 | `58` |

**Reproduction** screens/checkpoints.mjs. The [retest log](../remaining-eights.md) covers devices, local paths and limits.
