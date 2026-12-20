# 048 — Linked tab capture and replay

**Status** Improved and retested locally on December 20, 2026

**Journey** P03 · usability · local changes on 32b9588 · platform/tab-authoring.mjs

**Severity** Minor usability issue

## Expected outcome

See which tab receives real actions and when capture is paused before handling private details.

## Check

Link the fixture tab, capture test actions, pause, pick a target, review, provide test text and run the inserted steps. Check that the callback excludes typed data.

## Results

| Screen | Original observation at 8/8 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 16. tab · paused | Pause is visible. Manual checkpoint is separate. | Capture off and the linked host are clear before Resume. Confirming private information is hidden requires the site tab. | 10/9 | `low-pass16` |
| 17. tab · recording | Count and mode are clear but the site is in another tab. | The host, count and action-only state sit next to Go to tab. Watching the actions still takes a tab switch. | 10/9 | `low-pass17` |
| 18. tab · picking | Clear prompt. Must switch focus to the linked tab to pick. | Go to tab is prominent. The picker verified the target without activating it and paused afterward. | 10/10 | `low-23` |
| 19. tab · review | Readable identifiers supplement selectors. Positional selectors remain approximate. #025 #031 | Names lead each captured step and longer selectors can fold away. Position-based targets need verification after a layout change. | 9/9 | `low-31review` |
| 20. tab · Playing in your tab | Playback visible in Workspace. Actual action occurs in the other tab. | Progress and the next action appear beside Stop. Watching the actual result still requires the linked tab. | 10/9 | `low-25` |
| 21. tab · Tab linked | Progress is precise. Long selectors fill narrow rows. | The linked host and separate starting points for a step and a full run are explicit. Replay returned to the linked state. | 10/10 | `low-pass21` |

**Reproduction** screens/passExt.mjs and platform/extension-check.mjs. The [retest log](../eight-by-eight.md) lists paths, viewport checks and limits.
