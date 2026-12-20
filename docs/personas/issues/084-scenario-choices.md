# 084 — Starting a private batch, assembling footage and adding a scene

**Status** Improved and retested locally on December 20, 2026

**Journey** P03, P09 · local changes on 32b9588 · platform/desk, desk-ui, scenario-editor and tab-authoring

**Severity** Minor usability issue

## Task and expected behavior

Select two private scenarios and choose the second without dispatching. Open Combine videos with actual fixture footage. Check the total duration and alternate instructions. Reject a blank scene, change action, add a 2.5 second wait and undo. Retry a missing extension without refreshing the editor.

## Observations and confirmation

| Screen | Original observation at 9/9 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 30. desk · Sign in privately | The batch explains why sign-in is private and lists the affected scenarios. Users must still handle each sign-in separately. #067 | The summary gives the blocked count and confirms no job started. A single selector replaced repeated instructions. Each session still needs a separate sign-in. | 10/9 | `n30` |
| 31. desk · Combine videos | Counts identify scenarios with usable footage. Combining across scenarios still involves the CLI. #052 | The selected scenario shows available footage and total time. An ordered command example helps, but combining different scenarios still takes a terminal. | 10/9 | `n31` |
| 32. scenario-editor · Add scene | One named input and clear cancel. Steps added separately. | The form rejected a blank name, hid wait duration for a click and created a 2.5 second wait in one submission. Undo removed it. | 10/10 | `n32` |
| 33. tab-authoring · Connect the browser extension | Check again reported the missing extension and explained how to recover. Refresh can still be necessary after installation. #067 | Retry and refresh instructions appear once. A missing extension still requires a store search and potentially a refresh. | 9/9 | `n33` |

**Reproduction** screens/propN.mjs, screens/deskN.mjs and P09/s-nineN.mjs. The [retest log](../nine-by-nine.md) lists local paths, screen sizes and limits.
