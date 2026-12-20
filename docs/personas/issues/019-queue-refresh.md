# 019 — Reloading a batch returns to Home instead of the queue

**Status:** fixed locally\
**Severity:** minor\
**Found by:** P09 · Malik Ali · act 5\
**Surface:** Production queue\
**Filed:** 2026-12-20\
**Fixed:** 2026-12-20\
**Confirmed by:** P09 and P01\
**Blocked on:** —\

## What happened

Reload during Malik’s two-job batch exited Production queue. Dóra saw the same issue for a paired take.

## What should have happened

Stay on the current queue after a refresh without requesting either job again.

## How to reproduce

Local owner on 97f4eff plus P01 fixes, Chrome family at 1440 × 900 and 360 × 780, both preferences. Confirm two lessons, open the queue and reload. Evidence in ignored recordings/personas/P09/.

## Why it matters

The Home summary does not show full job history or recovery actions.

## Where it lives

Navigation discarded the existing queue route.

## The fix

Keep a workspace and scenario scoped queue URL.

## Confirmed by

Reopened the actual batch after reload. Both completed jobs were listed once. P01 queue reload showed both private takes too.

## Rating effect

Queue 5 → 9. See [screen register](../rating.md).
