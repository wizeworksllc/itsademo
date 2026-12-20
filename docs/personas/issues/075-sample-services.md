# 075 — Matching missing content to a service

**Status** Improved and retested locally on December 20, 2026

**Journey** P08 · local changes on 32b9588 · web/public/site-connections

**Severity** Minor usability issue

## Task and expected behavior

In the example store turn photos off, then restore prices and photos one at a time. Compare the clue with the missing items at each stage. No service is authorized by this example.

## Observations and confirmation

| Screen | Original observation at 9/9 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 6. 4174/site-connections | The symptom guide explains how to identify a missing service. Finding its exact domain can still need help. #045 | Toggling price and photo updated the exact sample addresses independently. Real service ownership still needs confirmation. | 10/9 | `n06` |

**Reproduction** P08/s-a40.mjs. The [retest log](../nine-by-nine.md) lists local paths, screen sizes and limits.
