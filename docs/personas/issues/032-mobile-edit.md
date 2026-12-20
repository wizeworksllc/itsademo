# 032 — Mobile editing controls and camera framing

**Status** Fixed and checked locally\
**Found by** P07, P08 · design · December 20, 2026 · follow-up to 2321840

## Reproduction

At 360 px the timeline separates the preview from the chapter controls. Camera framing is limited by the small canvas and overlay handles are hard to touch.

## Intended result

Provide quick navigation between preview and controls, a larger working preview and touch-friendly overlay targeting.

## Confirmation

At 360 px, P07 opened the current Harbour edit, jumped from preview to Chapters, switched to Camera, panned the enlarged view, returned and opened Overlays. P08 enlarged Atlas from 338 to 575 px. A touch drag 18 px from the tail moved only the tail by 45 px. Undid the change and removed the test arrow. See P07/controls32, camera32, P08/arrow32, moved32 and screens/32controls, 32camera and 32overlay.
