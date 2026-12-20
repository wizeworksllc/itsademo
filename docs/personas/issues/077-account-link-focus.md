# 077 — Following account emails

**Status** Improved and retested locally on December 20, 2026

**Journey** P01, P07, P10 · local changes on 32b9588 · platform/access and app

**Severity** Minor usability issue

## Task and expected behavior

Create a fictional account at port 4175, resend verification, use the latest local message and confirm. Request a password reset, follow that link, change the password and sign in again. Account-link focus initially ran while the form was hidden. Repeat after revealing it first.

## Observations and confirmation

| Screen | Original observation at 9/9 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 11. 4175/ · reset | Clear session warning. Requires a fresh sign-in after saving. | The reset link focused the password field. Saving explained the next sign-in and focused email. Entering the account again is still required. | 10/9 | `n11` |
| 12. 4175/ · verify | Single clear action. Would benefit from displaying the intended account. | The heading received focus and the instructions say to check the recipient. The verification page still lacks a trusted account identifier. | 9/9 | `n12` |
| 13. 4175/ · resend | Resend action prominent and local delivery confirmed. Mail opens separately. | Resend focused the retained address and showed where local verification is delivered. Reading the newest message still means switching windows. | 10/9 | `n13` |

**Reproduction** P07/s-authN.mjs. The [retest log](../nine-by-nine.md) lists local paths, screen sizes and limits.
