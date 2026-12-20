# 033 — Moving a privacy mask partway through a take

**Status** Fixed and checked locally\
**Found by** P07 · minor · December 20, 2026 · follow-up to 2321840

## Reproduction

When a private detail changes position, moving a box changes its position for the entire range. Manually dividing the range risks a missed frame.

## Intended result

Split a mask at the playhead into adjacent ranges with identical coverage before moving the second box.

## Confirmation

P07 split frames 194–389 at 280 and adjusted the latter box. The intervals were 194–279 and 280–389. Verified independent X values of 355 and 360, rendered and replayed P07/Harbour-split.mp4. The masks regression checked the disabled start boundary, cloned geometry, output pixels, reload and original integrity. See screens/33split.
