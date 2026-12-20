# 027 — No path to get the extension

**Status:** fixed locally

**Found by:** P09 · major · December 20, 2026 · 2321840

## Observation and reproduction

Choose Use browser extension without an installed extension. The instructions assume an existing folder and send every Chrome user through developer mode.

## Repair

Share the installation guide in platform/desk-ui.mjs between platform/tab-authoring.mjs and platform/desk-devices.mjs. Put Chrome Web Store search and profile instructions first. Keep manual installation in its own disclosure. The editor also mentions the cloud option when available.

## Confirmation

December 20, 2026. P09 opened the prompt from the same scenario without an extension and expanded manual instructions by keyboard. The store search was also reachable in Devices. P01 opened both sections in Devices. The installed-recorder regression passed capture, insertion, save, playback, private upload and editing. No external installation performed. Editor ease 4 → 8, device setup 5 → 9. See 46fixed, 46devices and 46nia in [the follow-up log](../remaining-screens.md).
