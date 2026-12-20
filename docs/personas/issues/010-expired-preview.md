# 010 — Private preview timeout blames the website

**Status:** fixed locally\
**Severity:** copy\
**Found by:** P04 · Priya Raman · act 3\
**Surface:** Workspace · take status\
**Filed:** 2026-12-20\
**Fixed:** 2026-12-20\
**Confirmed by:** P04 and P01\
**Blocked on:** —\

## What happened

After 0:17 remaining, the preview closed. “Recording failed” suggested checking the application for changes.

## What should have happened

Explain that sign-in time ran out and a fresh preview is needed. Do not imply that recording started.

## How to reproduce

Local owner on 97f4eff plus P01 fixes, Chrome family at 1440 × 900 and 360 × 780, both preferences. Let the full three-minute private browser time run out before approving. See expired.jpg. Evidence in ignored recordings/personas/P04/.

## Why it matters

A compliance trainer needs to know whether the private session was recorded.

## Where it lives

A private session that ended before scene one fell through to generic capture failure advice.

## The fix

Explain how to restart sign-in when a private preview ends before recording.

## Confirmed by

The original failed job and a fresh full timeout at 03:51:42 show “Private preview ended” and no video. The P01 download still plays.

## Rating effect

Queue 5 → 8. See [screen register](../rating.md).
