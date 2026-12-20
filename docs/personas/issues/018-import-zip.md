# 018 — Choosing the CLI ZIP closes the import dialog

**Status:** fixed locally\
**Severity:** minor\
**Found by:** P08 · Léa Nguyen · act 2\
**Surface:** Scenarios · Import\
**Filed:** 2026-12-20\
**Fixed:** 2026-12-20\
**Confirmed by:** P08 and P04\
**Blocked on:** —\

## What happened

The prompt disappeared and a transient message said “Choose a valid scenario JSON file.”

## What should have happened

Keep the dialog open, name Save project file and distinguish the ZIP.

## How to reproduce

Local owner on 97f4eff plus P01 fixes, Chrome family at 1440 × 900 and 360 × 780, both preferences. Try original.zip, then try atlas.itsademo.json. Evidence in ignored recordings/personas/P08/.

## Why it matters

Both exports contain the logo. The difference is hard to infer from a failed import.

## Where it lives

ZIP contents were parsed only after closing the dialog.

## The fix

Reject a ZIP before dismissal, explain which file to export, clear the error on reselection.

## Confirmed by

Atlas stayed in the dialog and canceled the duplicate. Rechecked in P04 with a JSON replacement, the error cleared and Meridian still downloaded.

## Rating effect

Import 5 → 9. See [screen register](../rating.md).
