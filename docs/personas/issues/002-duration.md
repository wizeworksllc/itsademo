# 002 — My video changes length when I open it

**Status:** fixed
**Severity:** minor
**Found by:** P01 · Fieldnotes Training · acts 5–6
**Surface:** Videos, queue, review and editor
**Filed:** 2026-12-20
**Fixed:** 2026-12-20
**Confirmed by:** Opened the same two files in Videos, Review, Home, Recordings, queue and storage. Original 0:10, edit 0:09.
**Blocked on:** —

## What happened

Chrome 159, local build 97f4eff. A ten-second request yielded 299 frames at 30 fps. Queue and Videos showed 0:09, while the editor showed 0:09.97. After a 30-frame trim, Videos showed 0:08 for the file described as 9.0 s in review.

## What should happen

The rounded duration should agree across summary surfaces. Retain exact frame timing for edits. A trainer comparing source and export should know the first second was removed.

## Reproduction

Record the guide, trim 30 frames, export and compare durations in Videos and Review. The decoded file contains 269 frames. Check both widths.

## Fix and regression

The shared display helper in platform/desk-ui.mjs rounds total seconds before formatting. Chapter and scene seeks retain original offsets. Rechecked the private download from Recordings by keyboard and compared its bytes. The disposable run checks Videos against Review.

## Rating effect

Videos and queue · Ease 6 → 9. Review · 7 → 9. Home · 7 → 8. See [screen ratings](../rating.md).
