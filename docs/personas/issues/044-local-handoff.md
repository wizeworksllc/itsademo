# 044 — Recording commands and take navigation

**Status** Improved and retested locally on December 20, 2026

**Journey** P08 · usability · local changes on 32b9588 · web/public/editor.mjs

**Severity** Minor usability issue

## Expected outcome

Move from a verified take to the right recording command without transcription errors.

## Check

Copy both commands by keyboard with an in-memory clipboard, simulate denied clipboard access and inspect the selected command. Jump from player to details and back by touch.

## Results

| Screen | Original observation at 8/8 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 5. local · #handoff | Clear ZIP commands, manual extraction. | Separate copy buttons keep both commands legible at 360 px and select the text on failure. Extracting the ZIP is manual. | 10/9 | `pass05` |
| 6. local · #review | Large player. Details fall below it on narrow screens. | Player and detail shortcuts moved focus in both directions on a phone without losing the recording. | 10/10 | `pass06` |

**Reproduction** s-one9plus.mjs. The [retest log](../eight-by-eight.md) lists paths, viewport checks and limits.
