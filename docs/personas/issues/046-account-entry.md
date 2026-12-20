# 046 — Sign-in and password reset

**Status** Improved and retested locally on December 20, 2026

**Journey** P01 · usability · local changes on 32b9588 · platform/access.mjs and platform/style.css

**Severity** Minor copy issue

## Expected outcome

Recognize the right entry path and start recovery without unnecessary form navigation.

## Check

Start signed out, switch to account creation and back, then open Forgot password and check focus. No mail sent by this step.

## Results

| Screen | Original observation at 8/8 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 11. 4175/ · login | Create account takes less visual space than the returning-user action. | Sign in, password recovery and the distinct Create account button fit the phone. Keyboard switching worked in both directions. | 10/10 | `pass11` |
| 12. 4175/ · forgot | Clear single field. Neutral response and a long local preview mail hint. | The single email field takes focus immediately. Local reset delivery still involves finding the right mail file. | 10/9 | `pass12` |

**Reproduction** s-ten.mjs. The [retest log](../eight-by-eight.md) lists paths, viewport checks and limits.
