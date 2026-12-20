# 017 — Local project list shows 15 steps for an 11-step script

**Status:** fixed locally\
**Severity:** minor\
**Found by:** P08 · Léa Nguyen · act 1\
**Surface:** Local Projects\
**Filed:** 2026-12-20\
**Fixed:** 2026-12-20\
**Confirmed by:** P08\
**Blocked on:** —\

## What happened

The scene rows show 2 + 4 + 5. The project row says 15 steps.

## What should have happened

Use the number of editable steps here and in Workspace. Keep the generated script intact.

## How to reproduce

Local owner on 97f4eff plus P01 fixes, Chrome family at 1440 × 900 and 360 × 780, both preferences. Enable scene captions in the Atlas sample and open Projects. Evidence in ignored recordings/personas/P08/.

## Why it matters

Léa may believe the transfer lost four actions.

## Where it lives

local-workspace counted generated steps.

## The fix

Validate the script but count editable rows in the project listing.

## Confirmed by

Reopened Projects with the same Atlas data. Both libraries now count 11. The CLI still validates all 15 generated steps.

## Rating effect

Projects 6 → 9. See [screen register](../rating.md).
