# 014 — Paired CLI cannot record from a read-only install and points at the website

**Status:** fixed locally\
**Severity:** major\
**Found by:** P06 · Dóra Varga · act 4\
**Surface:** Paired CLI and Production queue\
**Filed:** 2026-12-20\
**Fixed:** 2026-12-20\
**Confirmed by:** P06\
**Blocked on:** —\

## What happened

The terminal said to check Workspace. Workspace suggested changes in the application before any scene started. No file appeared.

## What should have happened

Use writable temporary space for a device recording. Give relevant local troubleshooting without exposing details of the site.

## How to reproduce

Local owner on 97f4eff plus P01 fixes, Chrome family at 1440 × 900 and 360 × 780, both preferences. Run the paired CLI from a read-only checkout with a writable home and request Forge · Calibration handoff. See queue. Evidence in ignored recordings/personas/P06/.

## Why it matters

A lab user cannot edit the installation and has no reason to change the site.

## Where it lives

The CLI staged takes under web/.local inside the installation. The lab also needed the standard Chromium namespace policy.

## The fix

Use a unique temporary directory for paired CLI takes, retain cleanup and give pre-scene device failures specific recovery steps in Workspace and the terminal.

## Confirmed by

The original failed row now points to the paired computer. With browser isolation verified the same read-only installation produced 6.900 s with all four report entries done. Device regression passed.

## Rating effect

Production queue 4 → 8. See [screen register](../rating.md).
