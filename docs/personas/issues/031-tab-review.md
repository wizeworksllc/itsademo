# 031 — Linking a tab and recognizing captured steps

**Status** Fixed and checked locally\
**Found by** P03 · minor · December 20, 2026 · follow-up to 2321840

## Reproduction

Start without a linked tab. Idle gives generic directions, the waiting text puts several choices together and capture review shows literal selectors.

## Intended result

Keep the user in control of linking and clarify toolbar choices. Make familiar test identifiers readable with the exact selector still available.

## Confirmation

P03 inspected idle, waiting and review in a disposable installed extension. The review showed name, color, favorite and next, with the original selectors intact. Tested private field omission, range and full playback, private upload and reopening the edit. See screens/low-31idle, low-31wait and low-31review.
