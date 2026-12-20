# 047 — Scenario timing, effects and step creation

**Status** Improved and retested locally on December 20, 2026

**Journey** P09 · usability · local changes on 32b9588 · platform/scenario-editor.mjs

**Severity** Minor usability issue

## Expected outcome

Configure a step once and see which effects, timing and position will be saved.

## Check

Set two seconds, type 500 ms, toggle an effect, return from Runs, then configure a text step. Switch to Select and back before inserting it. Check the stored locator, test string and insertion point.

## Results

| Screen | Original observation at 8/8 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 13. edit · Editor | Recognizable hold in seconds. Precision field retains milliseconds. #004 | Visible seconds changed with both the 2 s preset and 500 ms entry. Script retained the exact duration. | 10/10 | `pass13` |
| 14. edit · Style | Clear effects, separate library. Sample action copy fixed in confirmation #016. | The effect count and labeled switches share one panel. Seeing the actual combined effect still takes a preview. | 10/9 | `pass14` |
| 15. edit · Runs | Editor keeps the scenario name visible. Run detail separated from steps. | Run history names the exact step to return to. Details and step configuration remain separate. | 10/9 | `pass15` |
| 39. scenario-editor · Add step | Simple choice. Action needs configuration in a separate pane. | The dialog names the insertion point, uses field labels for text entry and retains values across action changes. The configured step appeared in place. | 10/10 | `pass39` |

**Reproduction** screens/w55.mjs and platform/desk-check.mjs. The [retest log](../eight-by-eight.md) lists paths, viewport checks and limits.
