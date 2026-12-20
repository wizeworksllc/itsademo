# 083 — Checking the URL and selected tab

**Status** Improved and retested locally on December 20, 2026

**Journey** P01, P05 · local changes on 32b9588 · platform/desk and desk-website

**Severity** Minor usability issue

## Task and expected behavior

Reject a credential-bearing address, enter a sample hostname without a scheme and inspect the default name. Select and replace a tab. Check the first stream ends, enlarge the replacement preview, measure the pan area, fit it and finish the short private recording. The first zoom retest caught a conflicting width rule.

## Observations and confirmation

| Screen | Original observation at 9/9 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 28. desk-website · Record on this device | Change tab recovers wrong selections. Preview remains small on narrow screens. #001 #003 | The preview enlarged and fit again. Changing tabs stopped the old stream, and the approved replacement produced a private MP4. | 10/10 | `n28` |
| 29. desk · Record my website | Range visible before input. Optional name still follows the technical URL. #004 | Typing a site without a scheme previewed its hostname as the default demo name. Invalid credentials were rejected before saving. | 10/10 | `n29` |

**Reproduction** screens/on40.mjs. The [retest log](../nine-by-nine.md) lists local paths, screen sizes and limits.
