# 039 — Similar recordings are hard to distinguish

**Status** Fixed and checked locally\
**Found by** P09, P10 · usability · base 32b9588 · December 20, 2026

## First attempt

Nearby runs show the same name and minute in Queue and Recordings. Finding the right take requires opening multiple players.

## Expected behavior

Show a consistent time down to the second and a stable short take reference across Queue, Runs and Recordings.

## Confirmation

`platform/desk-ui.mjs`, `desk.mjs` and `scenario-videos.mjs` share a time and short reference. P09 followed a single reference through Queue, Runs, Recordings and Videos. P10 searched in lower case among 13 recordings, got exactly one result and cleared the search with Escape. The mobile actions stay below the thumbnail and details. Evidence in `recordings/personas/screens/39*`. Desktop and 360 px checks used light and dark system preferences with the fixed light palette.
