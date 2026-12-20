# 080 — Linking the intended site and completing a capture

**Status** Improved and retested locally on December 20, 2026

**Journey** P03, P05 · local changes on 32b9588 · platform/tab-authoring and desk.css

**Severity** Minor usability issue

## Task and expected behavior

Open the controlled shop. Check the waiting instructions and capture actions. Finish with six steps, use Find empty text field and confirm that an empty submission is refused. Supply test text, remove one step and insert the reviewed steps.

## Observations and confirmation

| Screen | Original observation at 9/9 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 19. tab · waiting | The waiting state identifies the site and explains pinning. Finding the extension in browser controls still takes a separate step. #064 | The website action appears above the pinning instructions. Opening the extension on the intended tab still requires the browser toolbar. | 10/9 | `nx-31wait` |
| 20. tab · review | Names lead each captured step and longer selectors can fold away. Position-based targets need verification after a layout change. #048 | Find empty text field focused the missing test input in a six-step capture. Position-based selectors still need human review. | 10/9 | `nx-31review` |

**Reproduction** screens/extN.mjs --devices. The [retest log](../nine-by-nine.md) lists local paths, screen sizes and limits.
