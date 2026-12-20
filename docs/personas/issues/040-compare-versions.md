# 040 — Compare a saved version in place

**Status** Fixed and checked locally\
**Found by** P09 · usability · base 32b9588 · December 20, 2026

## First attempt

On the Versions tab the only way to inspect changes was to open the older draft and leave the comparison behind. The editor shortcut returned to the top of the list on small screens.

## Expected behavior

Show the changes on demand beside each version. Keep earlier drafts and the current scenario unchanged until the user explicitly opens a draft and saves it.

## Confirmation

`platform/desk.mjs` compares an earlier version with the current draft on demand. P09 observed a step 6 target change on v3 against v4 by keyboard and touch. Returning from editor history kept v4 current. `platform/desk-check.mjs` proved the timing change on step 1 before opening the earlier draft. Evidence in `recordings/personas/screens/40version*` and `recordings/personas/P09/versionReturn.jpg`. Desktop and 360 px checks used light and dark system preferences with the fixed light palette.
