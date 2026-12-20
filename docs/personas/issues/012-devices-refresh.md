# 012 — Reloading the phone after sending loses the cancellation controls

**Status:** fixed locally\
**Severity:** major\
**Found by:** P05 · Avery Chen · act 2\
**Surface:** Workspace · Devices\
**Filed:** 2026-12-20\
**Fixed:** 2026-12-20\
**Confirmed by:** P05 and P02\
**Blocked on:** —\

## What happened

After Send request, reloading showed Home and Available to record. Oak desk still had the pending request.

## What should have happened

Keep Devices and its cancellation control reachable on refresh until expiry.

## How to reproduce

Local owner on 97f4eff plus P01 fixes, Chrome family at 1440 × 900 and 360 × 780, both preferences. Send from the narrow controller and reload. See sent-360l and received-1440l. Evidence in ignored recordings/personas/P05/.

## Why it matters

Avery needs to know whether the request is still live before sending another.

## Where it lives

Workspace discarded the Devices address on navigation.

## The fix

Preserve the existing workspace-specific Devices route on navigation and on reload.

## Confirmed by

The phone reloaded, canceled by touch and reloaded the next pending request. P02 also reloaded Devices at 360 px, reopened Upload screen recording and replayed her downloaded edit to completion. The device suite passed.

## Rating effect

Devices usability 8 → 4 → 8. See [screen register](../rating.md).
