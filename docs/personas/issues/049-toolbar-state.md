# 049 — Toolbar state and next action

**Status** Improved and retested locally on December 20, 2026

**Journey** P03 · usability · local changes on 32b9588 · extension/popup.js and extension/worker.js

**Severity** Minor usability issue

## Expected outcome

Tell which action the extension offers without starting an unintended capture or playback.

## Check

Check the toolbar when idle and on a different tab. On the matching site invoke Capture actions, pick, return to review, then link for playback and observe progress. The background waiting screenshot covers the wrong-tab hint. The native popup assertion covers the correct tab.

## Results

| Screen | Original observation at 8/8 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 22. popup.html · waiting | Ready to capture. Requires finding the toolbar again after tab changes. | The toolbar distinguishes playback and action capture. Reopening it on the right site still takes attention. | 9/9 | `low-26` |
| 23. popup.html · picking | Selection instructions visible. Must return to the page. | The short instructions explain the visibility check and automatic pause. Cancel stays available and the verified button did not fire. | 10/10 | `low-29` |
| 24. popup.html · ready | Linked state visible. Playback starts in Workspace. | The status names the site and Return to Workspace leads the next actions. Disconnect is separate from running a scenario. | 10/10 | `low-30` |
| 25. popup.html · running | Running state clear. Short steps pass quickly. | The popup distinguishes playback and video and shows progress. Brief steps can pass between refreshes. | 10/9 | `low-31` |
| 26. popup.html · review | Review handoff visible. Requires returning to Workspace to insert. | Return to Workspace is the single clear next action. Review leaves steps uncommitted until the user adds them. | 10/10 | `low-32` |
| 27. extension/popup.html | Idle state distinguishes steps and playback. Workspace still needed. #031 | One clear Workspace action and pinning instructions fit the toolbar. The user still has to find the scenario. | 10/9 | `low-31idle` |

**Reproduction** screens/passExt.mjs and platform/extension-check.mjs. The [retest log](../eight-by-eight.md) lists paths, viewport checks and limits.
