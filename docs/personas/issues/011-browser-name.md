# 011 — Pairing rejected Cedar · Oak desk

**Status:** fixed locally\
**Severity:** major\
**Found by:** P05 · Avery Chen · act 1\
**Surface:** desk-devices · Pair this browser\
**Filed:** 2026-12-20\
**Fixed:** 2026-12-20\
**Confirmed by:** P05, first pairing customer\
**Blocked on:** —\

## What happened

Typed Cedar · Oak desk. The dialog closed and the device list stayed empty. Only a generic name restriction appeared.

## What should have happened

Keep the label and accept a middle dot between words. Keep invalid entries editable.

## How to reproduce

Local owner on 97f4eff plus P01 fixes, Chrome family at 1440 × 900 and 360 × 780, both preferences. Settings → Devices → Pair this browser on a clean profile. See pair and paired. Evidence in ignored recordings/personas/P05/.

## Why it matters

The designated office computer cannot receive the lesson.

## Where it lives

Two server validators only allowed ASCII punctuation and the browser dialog closed before validation.

## The fix

Share one validator across browser and CLI pairing. Permit the middle dot and surface errors in the still-open form.

## Confirmed by

Paired “Cedar · Oak desk” in the fixed local preview. Invalid !Oak stayed editable. Devices test verified one persisted pairing and a private upload.

## Rating effect

Pairing usability 3 → 9. See [screen register](../rating.md).
