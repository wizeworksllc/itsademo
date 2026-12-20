# 006 — Phone playback shrinks the order to a third of the screen

**Status:** fixed locally\
**Severity:** design\
**Found by:** P02 · Luz Café · act 3\
**Surface:** review · #review-title, edit · Videos, tools · #assembly\
**Filed:** 2026-12-20\
**Fixed:** 2026-12-20\
**Confirmed by:** P02 and P01 · 2026-12-20\
**Blocked on:** —\

## What happened

A 344 px player gives a portrait clip only 109 px and leaves large black bars on both sides.

## What should have happened

Use the available phone width and keep every edge visible.

## How to reproduce

Local owner on 97f4eff plus P01 fixes, Chrome touch emulation at 360 × 780, both preferences. Play the saved Luz recording and open Videos and Edit video. All three previews shrink it. See review, videos and edit. Evidence in ignored recordings/personas/P02/.

## Why it matters

The time and total are hard to check without zooming or downloading.

## Where it lives

platform/desk.css and platform/scenario-videos.css forced 16 by 9 playback even after a vertical movie loaded. Posters cropped the image.

## The fix

Use the movie’s intrinsic aspect ratio with phone height limits and contain the poster. web/public/assembly.mjs marks vertical clips so the Workspace edit stage can grow without altering the export.

## Confirmed by

Review grew from 193 to 562 px tall, with about 316 px of picture width. Videos reached 530 px and the source editor 484 px. Both amounts and time were visible. See reviewFinal, sourceVideos, editTall and touch. The original download matched byte for byte. Nia’s landscape video retained its proportions in review and Videos, and the download matched her prior file. See platform/onboarding-check.mjs for repeat coverage.

## Rating effect

Review design 4 → 9, ease 5 → 9. Videos 5 → 9 and 5 → 8. Editor 5 → 8 and 5 → 7 before #007. Recordings design 8 → 9. Scrolling is still needed for details. See [screen register](../rating.md).
