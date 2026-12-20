# 008 — The item I clicked flashes by at the end

**Status:** fixed locally\
**Severity:** major\
**Found by:** P03 · Bici Norte · act 5\
**Surface:** extension/review.html\
**Filed:** 2026-12-20\
**Fixed:** 2026-12-20\
**Confirmed by:** P03 first extension customer, plus extension playback regression\
**Blocked on:** —\

## What happened

The last still of the bike light is only 33 ms long even after waiting 2.8 seconds. The extension says 8 of 8 completed.

## What should have happened

Hold the detail for the scripted duration and align scene times with the MP4.

## How to reproduce

Local owner on 97f4eff plus P01 fixes, Chromium 1440 × 900, both preferences. Use Bici v4 with sign-in first, sort, click, verify and wait. Repeated on two takes at about 6.4 s each. Last detail frame starts at 6.322 s. Evidence in ignored recordings/personas/P03/.

## Why it matters

The trainee cannot read the price.

## Where it lives

extension/review.js requested frames from a clean canvas even when Chrome stopped painting. Both the marked download and the clean upload lost still time.

## The fix

Request a steady frame rate on the linked track and repaint a pixel unchanged on both outputs.

## Confirmed by

Replayed Bici v4 on December 20. The original 6.36 s became 11.31 s, with the detail visible for over four seconds. The private render matched to a frame. See P03/after.jpg and final.jpg. The VP9 static hold regression in platform/extension-check.mjs passed.

## Rating effect

Recorder review design 8, ease 2 → 8. A long page separates the player from approval. See [ratings](../rating.md).
