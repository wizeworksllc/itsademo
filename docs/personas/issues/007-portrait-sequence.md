# 007 — Play all shows a second copy behind the sequence

**Status:** fixed locally\
**Severity:** design\
**Found by:** P02 · Luz Café · act 6\
**Surface:** tools · #assembly\
**Filed:** 2026-12-20\
**Fixed:** 2026-12-20\
**Confirmed by:** P02 and P01 · 2026-12-20\
**Blocked on:** —\

## What happened

During Play all an extra portion of the order is visible above and below the preview.

## What should have happened

Show only the active sequence at the saved orientation with one visible total.

## How to reproduce

Local owner on 97f4eff plus P01 fixes, Chrome touch emulation at 360 × 780, both preferences. Open Luz in Edit video after the first portrait sizing change. Tap Play all and observe the two totals in playall.jpg. Evidence in ignored recordings/personas/P02/.

## Why it matters

A false duplicate makes the editor hard to trust even when the exported MP4 is correct.

## Where it lives

platform/scenario-videos.css capped the overlaid sequence player at the landscape height, exposing the taller source beneath it.

## The fix

Scope the cap to the source and title card. Leave the sequence overlay at full stage height. web/public/sequence.mjs brings the preview into view when playback starts.

## Confirmed by

On the same saved edit both players measured 316 × 484 px. Play all showed the corrected time, one order and one total. See seqfixed and seq. P01 replayed the landscape edit with matching 316 × 178 px players, then downloaded the unchanged file. platform/onboarding-check.mjs checks that sequence and stage heights match.

## Rating effect

Editor design 3 → 9, ease 4 → 8. Exact cuts still require frame conversion. See [screen register](../rating.md).
