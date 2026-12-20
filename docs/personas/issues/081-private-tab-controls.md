# 081 — Returning to a linked tab and keeping capture paused

**Status** Improved and retested locally on December 20, 2026

**Journey** P03 · local changes on 32b9588 · platform/tab-authoring, extension/popup, movie and review

**Severity** Minor usability issue

## Task and expected behavior

Inspect the wrong-tab and matching-tab prompts. Pause action capture and review popup controls. Start video, verify the private checkpoint and both tab shortcuts. The extension check asserts that the stream is inactive after the shortcut. Continue explicitly, then check the private result.

## Observations and confirmation

| Screen | Original observation at 9/9 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 21. tab · Capture off · Private sign-in | Go to sign-in tab worked with capture off and the timer hidden. On a phone the action is below the steps and continuation still uses the toolbar. #064 | The sign-in action now appears before the mobile step list. Going to the tab left capture off. Resuming still requires the extension. | 10/9 | `nx-private` |
| 22. tab · Recording video | Watch in tab sits beside Stop and discard. Phone users need to scroll past the editor and monitoring still spans two tabs. #064 | Recording status, Watch in tab and Stop are grouped above the steps on phones. Monitoring the site still takes another tab. | 10/9 | `nx-24` |
| 23. popup.html · waiting | The toolbar distinguishes playback and action capture. Reopening it on the right site still takes attention. #049 | The popup distinguishes a matching site from a wrong tab. The user still has to change tabs and reopen the toolbar when the site is wrong. | 10/9 | `nx-26` |
| 24. popup.html · paused | Paused state and resume action distinct. Desktop toolbar only. | Paused explains what stays private and offers a way back to Workspace. Reopening the popup is still necessary after interacting with the page. | 10/9 | `nx-28` |
| 25. review.html · Capture off | Capture off is explicit. Resume requires returning to the workflow. | Go to sign-in tab focused the linked page without starting capture. Capture off and the hidden timer remained consistent until explicit continuation. | 10/10 | `nx-35` |

**Reproduction** screens/extN.mjs --devices and platform/extension-check.mjs. The [retest log](../nine-by-nine.md) lists local paths, screen sizes and limits.
