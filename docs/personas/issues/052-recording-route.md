# 052 — Choosing a recording method

**Status** Improved and retested locally on December 20, 2026

**Journey** P09 · usability · local changes on 32b9588 · platform/desk-setup.mjs and platform/desk.mjs

**Severity** Minor usability issue

## Expected outcome

Resolve blocked recordings without losing edits or accidentally starting partial batches.

## Check

Open options for a sign-in scenario and focus the extension. Inspect methods and site connections, open action capture and the recording combiner. Select a mixed blocked batch in both orders and check both reasons before any job.

## Results

| Screen | Original observation at 8/8 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 34. desk-setup · Recording requirements (formerly Open scenario) | Explains why to open the editor. Adds a stop before recording. | Show extension controls focused the right button and preserved the draft. At 360 px the heading and action each wrap to two lines. | 9/10 | `pass34` |
| 35. desk-setup · Recording options | Manage site connections nested. | The method list contains only recording devices. The separate missing-content action opened site settings directly. | 10/10 | `pass35` |
| 36. desk · Capture my actions | Explains review clearly. Separate linking step follows. | The capture form explains review and that no video is being recorded. Linking the application tab remains a separate step. | 10/9 | `pass36` |
| 37. desk · Recording setup needed | Useful next action. Order of selection determines first obstacle. | Both selection orders exposed every blocked scenario and its remedy. The user can choose which to fix before jobs start. | 10/10 | `pass37a` and `pass37b` |
| 38. desk · Combine videos | Scenario limit and CLI handoff now explicit. #020 | Counts identify scenarios with usable footage. Combining across scenarios still involves the CLI. | 9/9 | `pass38` |

**Reproduction** screens/w55.mjs and P09/s-w3541.mjs. The [retest log](../eight-by-eight.md) lists paths, viewport checks and limits.
