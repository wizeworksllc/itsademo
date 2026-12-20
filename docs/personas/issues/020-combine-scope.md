# 020 — Combine videos does not say that both clips must belong to one scenario

**Status:** fixed locally\
**Severity:** copy\
**Found by:** P09 · Malik Ali · act 6\
**Surface:** Recordings · Combine videos\
**Filed:** 2026-12-20\
**Fixed:** 2026-12-20\
**Confirmed by:** P09\
**Blocked on:** —\

## What happened

Two video entries in different lessons lead to a scenario picker and only one available clip.

## What should have happened

Explain the scenario limit before asking the trainer to open the editor.

## How to reproduce

Local owner on 97f4eff plus P01 fixes, Chrome family at 1440 × 900 and 360 × 780, both preferences. Choose Combine videos and select Read the response. Only its 12.3 second recording appears. Evidence in ignored recordings/personas/P09/.

## Why it matters

A trainer may keep looking for a missing clip.

## Where it lives

Scenario filter appeared without scope guidance.

## The fix

State the limit and give a local route for combining cross-scenario downloads.

## Confirmed by

Malik repeated Combine videos, saw the scope guidance and used CLI join successfully.

## Rating effect

Combine 5 → 8. See [screen register](../rating.md).
