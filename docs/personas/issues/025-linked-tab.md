# 025 — Saving a capture disconnects the linked tab

**Status:** fixed locally\
**Severity:** major\
**Found by:** P03 release regression, December 20, 2026\
**Surface:** Editor → Review captured steps

## What happened

The disposable Store walkthrough repeatedly reported “Workspace reloaded” after inserting the reviewed steps. The saved steps were present but the tab could no longer play them.

## Reproduce and expected result

Capture text, select a color, follow the next-page link and verify an element. Finish in Workspace, supply the test value, insert, undo, redo, then save from Script. Switching to Editor should still show the linked tab and offer a single step run.

## Cause and repair

The Videos refresh fix called replaceState on every editor repaint even with no selected take. Chromium reported navigation to the recorder. In platform/desk.mjs write history only when the selected video changes. Keep the extension's protection against real navigation in place.

## Confirmation

December 20. P03's Store regression passed single, range and full playback, captured a marked video, uploaded privately and opened it for editing. Actual reload still disconnected the link. See platform/extension-check.mjs and the ignored platform/.local/desk-htTxdw/rendered.mp4. Ease 6 → 3 → 8.
