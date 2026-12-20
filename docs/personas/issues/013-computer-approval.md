# 013 — A single click reads as “the 1 clicks” and the terminal still calls it Studio

**Status:** fixed locally\
**Severity:** copy\
**Found by:** P06 · Dóra Varga · act 3\
**Surface:** Recording confirmation · CLI\
**Filed:** 2026-12-20\
**Fixed:** 2026-12-20\
**Confirmed by:** P06\
**Blocked on:** —\

## What happened

The website says “I approve the 1 clicks or inputs” and the terminal calls this a “Studio request”.

## What should have happened

Use singular wording and the current Workspace name.

## How to reproduce

Local owner on 97f4eff plus P01 fixes, Chrome family at 1440 × 900 and 360 × 780, both preferences. Choose computer with the Forge one-click draft and read both prompts. Evidence in ignored recordings/personas/P06/.

## Why it matters

Dóra needs to match an approval with the exact request before letting a machine act.

## Where it lives

Separate hardcoded strings in desk-setup and src/device.

## The fix

Share the count wording. Identify each terminal recording request with its workspace.

## Confirmed by

Forge now reads “1 click or input” and “Recording request”. Workspace regression exercised plural approval.

## Rating effect

Confirmation 6 → 9. See [screen register](../rating.md).
