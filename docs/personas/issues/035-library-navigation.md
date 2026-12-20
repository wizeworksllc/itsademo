# 035 — Selection is hard to follow on a phone

**Status** Fixed and checked locally\
**Found by** P09, P01 · usability · base 32b9588 · December 20, 2026

## First attempt

On Relay at 360 × 780, tapping the third result left the details starting at y=734. The primary actions sat beyond another screen of content. Replacing the list also lost keyboard focus.

## Expected behavior

Maintain selection and keyboard focus, put relevant actions in reach, and return directly to the same result without clearing search, grid mode or multi-selection.

## Confirmation

In `platform/desk.mjs` and `platform/desk.css`, the narrow layout brings the selected detail into view, exposes the main actions first and offers a return to the selected result. Relay’s third scenario now shows both actions at y=187 in the 780 px viewport. P09 checked list and grid, filtered empty results, checkbox selection, tabs and keyboard focus. P01 repeated round trips on Applications and Scenarios. Evidence in `recordings/personas/P09/thirdAfter.jpg`, `envAfter.jpg` and `recordings/personas/screens/35*`. Desktop and 360 px checks used light and dark system preferences with the fixed light palette.
