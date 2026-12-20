# 065 — Reviewing a proposal or choosing an existing recording

**Status** Improved and retested locally on December 20, 2026

**Journey** P02, P03, P04, P05, P09, P10 · local changes on 32b9588 · platform/desk-devices, desk-handoff and desk-screen

**Severity** Minor usability issue

## Task and expected behavior

Compare the short device list with cloud, computer and upload together. Choose file by keyboard. Review a proposed script with private steps. Load the portrait file, jump to approval and verify it is still unchecked before allowing the private fixture upload.

## Observations and confirmation

| Screen | Previous design / ease and friction | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 20. desk-devices · Record video | 8/9 · Clear recommendation. Some alternatives need scrolling. | The recommendation is distinct. With three options, the existing video button selected upload and changed the action to Choose file without submitting. | 10/10 | `b20`, `b20web` |
| 21. desk-handoff · Review proposed scenario | 8/9 · Shows proposed steps before saving. Long steps wrap in the dialog. | The summary flags private sign-in and groups the ordered steps separately from the script. Long proposals still require scrolling. | 10/9 | `b21` |
| 22. desk-screen · Upload screen recording | 8/9 · Paste retains the full title with a corrective hint. Approval still moves below the fold. #021 | Go to upload approval focused the unchecked consent box, preserving the decision. The private portrait video downloaded and reopened. | 10/10 | `b22` |

**Reproduction** screens/desk42.mjs, screens/choice42.mjs, screens/prop42.mjs and screens/onboarding42.mjs. The [retest log](../remaining-eights.md) covers devices, local paths and limits.
