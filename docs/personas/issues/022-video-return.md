# 022 — Reload loses the older cut and the keyboard loses its place

**Status:** fixed locally\
**Severity:** major\
**Found by:** P10 · Elise Müller · act 2\
**Surface:** Scenario editor · Videos\
**Filed:** 2026-12-20\
**Fixed:** 2026-12-20\
**Confirmed by:** P10 and P01\
**Blocked on:** —\

## What happened

Loading the thirteenth video dropped focus to the page. Reload after opening it returned to the step editor.

## What should have happened

Keep the selected video on refresh and focus the first added row.

## How to reproduce

Local owner on 97f4eff plus P01 fixes, Chrome family at 1440 × 900 and 360 × 780, both preferences. Open Videos with 13 takes, activate Load older videos using Enter, select last and reload. See old and reload. Evidence in ignored recordings/personas/P10/.

## Why it matters

A reviewer can easily share the latest internal version instead of the approved earlier one.

## Where it lives

The editor always booted in Editor mode. Replacing rows discarded focus, and pagination could mistake a separately pinned original for an already loaded row.

## The fix

Save the selected ID and ordinal in the current history entry. Fetch the needed pages again, preserve focus and deduplicate against actual rows.

## Confirmed by

Elise reached the 13th unique video with Enter. Reload kept December 2025. Nia also kept her selected recording after reload.

## Rating effect

Videos 5 → 9. See [screen register](../rating.md).
