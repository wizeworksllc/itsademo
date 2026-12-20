# 087 — Returning to the controls after private sign-in

**Status** Improved and retested locally on December 20, 2026

**Journey** P06 · local changes on 32b9588 · src/checkpoint.html and src/signin.js

**Severity** Minor usability issue

## Task and expected behavior

Verify automatic return starts unchecked. Opt in on one redirect fixture. Check that a visible password field prevents a match. After a stable permissions match the control tab should come forward once. Confirm video time remains frozen until a trusted recording decision. Repeat the full checkpoint suite with the other cases using the default.

## Observations and confirmation

| Screen | Original observation at 9/9 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 39. checkpoint · Stop at the permissions screen | Numbered instructions separate sign-in from capture. The person still needs to switch windows at the right moment. #058 | The choice to return automatically is visible before sign-in and starts unchecked. The fixture honored the selection while keeping recording paused. | 10/10 | `n39` |
| 40. checkpoint · Sign in privately | The checkpoint names the tab to find and confirms capture is off. Returning still depends on browser tab switching. #072 | After a stable match the opted-in controls came forward with capture still off. A missed match still requires finding the controls manually. | 10/9 | `n40`, `n40ready` |

**Reproduction** screens/checkpointN.mjs and test/checkpoint.test.js. The [retest log](../nine-by-nine.md) lists local paths, screen sizes and limits.
