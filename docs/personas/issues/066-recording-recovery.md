# 066 — Knowing where a recording goes and how to return

**Status** Improved and retested locally on December 20, 2026

**Journey** P06, P09, P10 · local changes on 32b9588 · platform/desk-setup and storage-panel

**Severity** Minor usability issue

## Task and expected behavior

Open computer recording with no paired device. Then use a paired fixture with a website and change the storage selection. Simulate full storage for Capacity · Local retest and return from storage to the saved scenario.

## Observations and confirmation

| Screen | Previous design / ease and friction | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 23. desk-setup · No computer online | 8/9 · Direct route to Devices. Terminal is separate. | An unpaired workspace now opens pairing in place. An offline computer gets the run command and a manual copy fallback. Similar headings and switching to a terminal still add effort. | 9/9 | `b23`, `b23pair`, `b23offline` |
| 24. desk-setup · Record on a computer | 8/9 · Storage scope is explicit. Approval requires switching windows. #013 | The destination hint changed with the selection and named both uploaded files. Approval still happens on the paired computer. | 10/9 | `b24`, `b24web` |
| 25. desk-setup · Workspace storage is full | 9/8 · Clear route to Manage storage. Requires returning to the scenario. | The recovery path names the saved scenario. After filtering storage, Return opened that project directly. | 10/10 | `b25` |

**Reproduction** P09/s-nine42.mjs, screens/choice42.mjs, screens/offline42.mjs and P10/s-c42.mjs. The [retest log](../remaining-eights.md) covers devices, local paths and limits.
