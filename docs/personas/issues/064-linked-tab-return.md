# 064 — Getting back to the linked tab without resuming capture

**Status** Improved and retested locally on December 20, 2026

**Journey** P03 · local changes on 32b9588 · platform/tab-authoring and extension/worker, popup

**Severity** Minor usability issue

## Task and expected behavior

Link the owned shop fixture in Chromium. Capture actions, pause in the popup, run a video and use Go to sign-in tab during the private step. Check capture stays off with the timer hidden. Finish in the local test browser and reopen the rendered take.

## Observations and confirmation

| Screen | Previous design / ease and friction | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 16. tab · waiting | 9/8 · Three instructions include the destination host. Requires the browser toolbar. #031 | The waiting state identifies the site and explains pinning. Finding the extension in browser controls still takes a separate step. | 9/9 | `e42-31wait` |
| 17. tab · Capture off · Private sign-in | 9/8 · Capture state clear. Continue is in the toolbar. | Go to sign-in tab worked with capture off and the timer hidden. On a phone the action is below the steps and continuation still uses the toolbar. | 9/9 | `e42-private` |
| 18. tab · Recording video | 9/8 · Recording state distinct. Tab and editor are separate surfaces. | Watch in tab sits beside Stop and discard. Phone users need to scroll past the editor and monitoring still spans two tabs. | 9/9 | `e42-24` |
| 19. popup.html · recording | 9/8 · Pause action clear. Popup closes when interacting with the site. | The REC badge explanation stays next to Pause. The popup still closes on return to the site. | 10/9 | `e42-27` |

**Reproduction** screens/ext42.mjs --devices. The [retest log](../remaining-eights.md) covers devices, local paths and limits.
