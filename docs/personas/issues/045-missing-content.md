# 045 — Missing website content

**Status** Improved and retested locally on December 20, 2026

**Journey** P01, P09 · usability · local changes on 32b9588 · web/public/site-connections.html and platform/desk.html

**Severity** Minor copy issue

## Expected outcome

Identify a missing dependency without granting unrelated sites access.

## Check

Open the symptom guide by keyboard, then use the recording setup shortcut to expand help in the connection panel. Leave the allowed sites unchanged.

## Results

| Screen | Original observation at 8/8 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 10. 4174/site-connections | Symptoms lead into checks. Requires knowing which service supplies missing content. | The symptom guide explains how to identify a missing service. Finding its exact domain can still need help. | 9/9 | `pass10` |
| 40. desk · #resource-panel | Extra connections separate, requires knowing domains. | Symptom help opens inside the connection panel. Choosing the exact external domain can still require an administrator. | 9/9 | `pass40` |

**Reproduction** P01/s-ten.mjs and P09/s-w3541.mjs. The [retest log](../eight-by-eight.md) lists paths, viewport checks and limits.
