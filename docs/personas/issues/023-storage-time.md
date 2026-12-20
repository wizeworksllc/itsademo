# 023 — Multiple monthly cuts look identical in Storage and Trash

**Status:** fixed locally\
**Severity:** major\
**Found by:** P10 · Elise Müller · act 4\
**Surface:** Storage & trash · Videos and confirmation\
**Filed:** 2026-12-20\
**Fixed:** 2026-12-20\
**Confirmed by:** P10 and P01\
**Blocked on:** —\

## What happened

Only nine distinct labels for thirteen videos. The confirmation repeats minute and rounded file size and omits duration.

## What should have happened

Match the seconds shown in Videos and repeat the duration at confirmation.

## How to reproduce

Local owner on 97f4eff plus P01 fixes, Chrome family at 1440 × 900 and 360 × 780, both preferences. Open Storage & trash with 13 rapid uploads. Compare similar items, choose Move to trash and cancel. See ambiguous. Evidence in ignored recordings/personas/P10/.

## Why it matters

Owners need a reliable way to tell similar cuts apart before removing one.

## Where it lives

Storage used minute precision and rounded bytes for confirmation.

## The fix

Show local seconds and reuse the duration, time and size from the row in the confirmation.

## Confirmed by

Thirteen unique rows after the fix. Preview, trash and touch restore matched the same ID. P01 checked and canceled the dialog.

## Rating effect

Storage 5 → 9. See [screen register](../rating.md).
