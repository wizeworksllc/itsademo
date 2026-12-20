# 051 — Computer pairing and terminal instructions

**Status** Improved and retested locally on December 20, 2026

**Journey** P06 · usability · local changes on 32b9588 · platform/desk-setup.mjs

**Severity** Minor usability issue

## Expected outcome

Identify the computer and workspace before trusting the terminal handoff.

## Check

Pair a disposable computer, confirm the workspace, inspect the run command and verify job acceptance and revocation. No personal devices involved.

## Results

| Screen | Original observation at 8/8 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 32. desk-setup · Pair a computer | Code instructions clear. Local origin long on phone. | The command and code entry fit a phone. Preview setup still needs a separate origin setting. | 9/9 | `pass32` |
| 33. desk-setup · Finish in the terminal | Terminal handoff explicit. Requires switching windows. | The workspace and computer are named beside the copyable run command. Final confirmation happens in another window. | 10/9 | `pass33` |

**Reproduction** screens/w55.mjs. The [retest log](../eight-by-eight.md) lists paths, viewport checks and limits.
