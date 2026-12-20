# 021 — Long demo name is cut off midword without warning

**Status:** fixed locally\
**Severity:** minor\
**Found by:** P10 · Elise Müller · act 1\
**Surface:** Upload screen recording · New demo name\
**Filed:** 2026-12-20\
**Fixed:** 2026-12-20\
**Confirmed by:** P10 and P02\
**Blocked on:** —\

## What happened

The requested title ended with “norther” after pasting. No warning was visible.

## What should have happened

Keep the full text visible and explain the limit before starting an upload.

## How to reproduce

Local owner on 97f4eff plus P01 fixes, Chrome family at 1440 × 900 and 360 × 780, both preferences. Paste Nordlicht’s winter opening schedule for the thirteen northern branches. Evidence in ignored recordings/personas/P10/.

## Why it matters

A returning owner could mistake similarly truncated names for each other.

## Where it lives

The upload dialog used native maxlength, so pasted text disappeared before validation.

## The fix

Keep the input intact, report the limit inline and clear validation on correction in desk-screen.mjs.

## Confirmed by

P10 and P02 pasted the exact title, corrected it and reached their short title or existing edit. test:onboarding passed.

## Rating effect

Upload naming 6 → 9. See [screen register](../rating.md).
