# 067 — Deciding whether to open a cloud or extension session

**Status** Improved and retested locally on December 20, 2026

**Journey** P03, P04, P09 · local changes on 32b9588 · platform/desk, desk-setup, scenario-editor and tab-authoring

**Severity** Minor usability issue

## Task and expected behavior

Compare the approval with authored steps and attempt to continue without approval. Inspect a two-scenario private batch. Retry an absent extension, then cancel both cloud dialogs. No real cloud start was used.

## Observations and confirmation

| Screen | Previous design / ease and friction | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 26. desk-setup · Record in the cloud | 8/9 · Count matches editor. Approval is separate. #009 | Step count matched the editor and the cloud start cost was visible before the separate approval. Continuing without approval submitted no job. | 10/10 | `b26` |
| 27. desk · Sign in privately | 9/8 · Private sign-in explained. Interrupts batch flow. | The batch explains why sign-in is private and lists the affected scenarios. Users must still handle each sign-in separately. | 9/9 | `b27` |
| 28. scenario-editor · Capture actions in the cloud? | 8/9 · Clear cost and duration, another confirmation for each click. | The site, time limit, cost and no-video scope stand out. Reviewing actions individually still takes time. | 10/9 | `b28` |
| 29. scenario-editor · Open live browser? | 8/9 · Start and cancel distinct. Requires reading scope before opening. | The summary gives the origin, duration and cost in one glance. Cancel exited without opening a browser or spending a start. | 10/10 | `b29` |
| 30. tab-authoring · Connect the browser extension | 9/8 · Store search and profile guidance now available. Still requires a refresh. #027 | Check again reported the missing extension and explained how to recover. Refresh can still be necessary after installation. | 9/9 | `b30` |

**Reproduction** screens/desk42.mjs, screens/prop42.mjs and P09/s-nine42.mjs. The [retest log](../remaining-eights.md) covers devices, local paths and limits.
