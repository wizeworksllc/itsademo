# 038 — Check a scenario before adding it

**Status** Fixed and checked locally\
**Found by** P08, P09 · usability · base 32b9588 · December 20, 2026

## First attempt

Import shows a filename without the location or contents. Invalid JSON closes the dialog before reporting the problem.

## Expected behavior

Show the destination, site, scenes and action types before importing without displaying input values. Enable correction in place.

## Confirmation

`platform/desk-ui.mjs` and `desk.mjs` now validate on file selection. P08 replaced invalid JSON with a two-action file, verified the host, counts and verbs with no private test string visible and then replaced it with a credentials URL. The stale preview cleared and the dialog stayed open. `platform/desk-check.mjs` repeated ZIP recovery and imported the valid branded file. Evidence in `recordings/personas/screens/38*`. Desktop and 360 px checks used light and dark system preferences with the fixed light palette.
