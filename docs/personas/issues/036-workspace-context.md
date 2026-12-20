# 036 — Workspace and account context on small screens

**Status** Fixed and checked locally\
**Found by** P09, P01 · usability · base 32b9588 · December 20, 2026

## First attempt

The drawer hides the active workspace. On Settings, Sign out started at y=899 in a 780 px viewport. The new workspace and device name dialogs lack useful requirements before a failed attempt.

## Expected behavior

Identify the active workspace, make account controls accessible at entry and show naming requirements beside their fields.

## Confirmation

`platform/desk.mjs`, `desk-setup.mjs`, `desk-devices.mjs` and `desk.css` show the current workspace, put Account first and explain the naming rules. At 360 px Sign out started at y=179. P01 submitted spaces, corrected the name, checked the length limit and dismissed back to New workspace by keyboard. P09 repeated the Settings path. Evidence in `recordings/personas/screens/36*`. The paired extension check verified the hint before typing, preserved an invalid entry, accepted the corrected name and reloaded the saved browser. The dialog fit at both 360 and 1440 px with light and dark preferences. Evidence in `platform/.local/desk-p9emBG/pair-*.png`.
