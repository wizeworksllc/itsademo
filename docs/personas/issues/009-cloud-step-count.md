# 009 — The confirmation adds five steps to my scenario

**Status:** fixed locally\
**Severity:** minor\
**Found by:** P04 · Meridian Enablement · act 1\
**Surface:** desk-setup · Record in the cloud\
**Filed:** 2026-12-20\
**Fixed:** 2026-12-20\
**Confirmed by:** P04, P01\
**Blocked on:** —\

## What happened

The saved editor lists 14 steps and the confirmation says 19 steps.

## What should have happened

Show the authored count consistently without weakening the actual input approval.

## How to reproduce

Local owner on 97f4eff plus P01 fixes, Chrome touch emulation at 360 × 780, both preferences. Import live-store.json as Meridian · Catalog audit. Compare editor with Record video → Choose settings. See editor and options. Evidence in ignored recordings/personas/P04/.

## Why it matters

A reviewer cannot tell whether five extra actions were introduced.

## Where it lives

platform/desk-setup.mjs showed the number of compiled instructions, including the opening navigation and caption operations.

## The fix

Use the saved editor count for the exact version. Keep the compiled input authorization unchanged. The CLI does not quote the compiled count here.

## Confirmed by

P04 saw 14 steps and a separate approval for 3 interactions on the next two previews. P01 reopened its local recording and downloaded the unchanged video. The platform/desk-check.mjs confirmation regression passed.

## Rating effect

Record in the cloud 8 design and 5 → 9 ease. See [screen register](../rating.md).
