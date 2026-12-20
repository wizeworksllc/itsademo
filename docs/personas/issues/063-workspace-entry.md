# 063 — Getting to the right field or control

**Status** Improved and retested locally on December 20, 2026

**Journey** P01, P06, P09 · local changes on 32b9588 · platform/access, desk, scenario-editor and web/public/model

**Severity** Minor usability issue

## Task and expected behavior

Switch to signup in a clean context. In Devices jump to paired computers, pair a fixture, dispatch and revoke it. In Script change the last action to an unknown value. Check the error location and selection, correct the draft and apply.

## Observations and confirmation

| Screen | Previous design / ease and friction | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 13. 4175/ · signup | 9/8 · Password rule is visible. Local mail instructions require a separate window. | The first field receives focus and the local verification instructions are visible before signup. Local mail still opens separately. | 10/9 | `b13` |
| 14. /workspace · Devices | 8/9 · Setup now includes store search. Computer pairing below browser setup. #012 #015 #027 | The paired computer shortcut moved keyboard focus past browser setup. Pairing, dispatch and revocation worked from that section. | 10/10 | `b14` |
| 15. edit · Script | 8/9 · Numbered lines and position on a parse failure. Schema errors can still require search. #030 | A bad action named its scene and step and selected the offending key. The author still needs to know a valid replacement. | 10/9 | `b15` |

**Reproduction** P01/s-b42.mjs, screens/desk42.mjs and P09/s-nine42.mjs. The [retest log](../remaining-eights.md) covers devices, local paths and limits.
