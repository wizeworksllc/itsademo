# 082 — Choosing the right setup command

**Status** Improved and retested locally on December 20, 2026

**Journey** P06, P09 · local changes on 32b9588 · platform/desk-setup

**Severity** Minor usability issue

## Task and expected behavior

Open computer recording without a device. Jump to pairing and check both shell variants on the local preview. Exercise the paired but offline state with denied clipboard access and verify selection of the command. Use a fixture to check the job and revocation.

## Observations and confirmation

| Screen | Original observation at 9/9 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 26. desk-setup · Pair a computer | The command and code entry fit a phone. Preview setup still needs a separate origin setting. #051 | PowerShell and macOS or Linux produced different commands with the local origin included. The user still has to run one outside Workspace. | 10/9 | `n26` |
| 27. desk-setup · No computer online | An unpaired workspace now opens pairing in place. An offline computer gets the run command and a manual copy fallback. Similar headings and switching to a terminal still add effort. #066 | The dialog distinguishes first pairing from an offline computer. A blocked clipboard selected the run command for manual copying. Both cases still need a terminal. | 10/9 | `n27`, `n27offline` |

**Reproduction** P09/s-nineN.mjs, screens/offlineN.mjs and screens/deskN.mjs. The [retest log](../nine-by-nine.md) lists local paths, screen sizes and limits.
