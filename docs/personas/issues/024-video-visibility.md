# 024 — Videos still says Private after creating an unlisted link

**Status:** fixed locally\
**Severity:** major\
**Found by:** P10 · Elise Müller · act 3\
**Surface:** Scenario editor · Videos · Review & share\
**Filed:** 2026-12-20\
**Fixed:** 2026-12-20\
**Confirmed by:** P10 and P01\
**Blocked on:** —\

## What happened

The oldest row and player stayed Private after creating a link and closing Review, even after the eight-second refresh. The link was intentionally created and was then revoked.

## What should have happened

Display Public · Link only immediately for that video and change back when revoked.

## How to reproduce

Local owner on 97f4eff plus P01 fixes, Chrome family at 1440 × 900 and 360 × 780, both preferences. Share the local December 2025 video from page two. Close Review. See after-share and after-poll. Evidence in ignored recordings/personas/P10/.

## Why it matters

A stale label could leave someone unaware that a watch link is active.

## Where it lives

The review dialog updated the main catalog. The editor had its own rows, and the periodic refresh fetched only the newest 12.

## The fix

Pass completed visibility changes from watch-access.mjs and desk.mjs to the selected row and paused player in scenario-videos.mjs.

## Confirmed by

Elise repeated the share and revoke on the address-free December 2025 cut. Only one row and its player changed to Public, survived the next poll and went back to Private. Confirmed no active links across all 13. Nia kept her existing private review. See openlabel and privatelabel.

## Rating effect

Videos 3 → 9. See [screen register](../rating.md).
