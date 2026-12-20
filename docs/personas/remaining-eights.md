# The 42 remaining screens with an 8 on either measure

December 20, 2026 · local changes on 32b9588 · Chrome and Chromium

**18 of 42 cleared the target.** Fourteen finished at 10/9, one at 9/10 and nine at 9/9. This was the group left after the [55-screen pass](eight-by-eight.md). Each row is a separate reassessment of design and ease. The [register](rating.md) preserves earlier scores. These are internal judgments, independent of whether a functional test passed.

## How to inspect the results

The numbered links give the original observation, the repeat task, what changed and remaining friction. Local evidence lives under `recordings/personas/screens/`. Append `-1440l.jpg`, `-1440d.jpg`, `-360l.jpg` or `-360d.jpg` to a stem for 1440 × 900 and 360 × 780 under light and dark system preferences. There are 168 primary images. The app uses a fixed light palette. The Chrome popup also ran at 330 px. Browser scripts in the issue notes are relative to `recordings/personas/` and stay local with the profiles. Permanent checks live in `platform/` and `web/qa/`.

Keyboard and emulated touch were used across the tasks. The P09 missing-extension check and P10 capacity recovery used the local test workspace. Full storage and eligible cloud resources were simulated. Device checks used a local Chromium extension, a test website and a disposable paired computer. Cloud dialogs were checked without a paid start. A local recording was rendered and reopened for editing. The provider checkpoint used a local fixture. No production accounts or external messages were involved.

**Not checked** Physical phones, actual account email delivery, live cloud starts and the published extension were outside this local pass. Clipboard content for the assistant example and pairing command was checked in memory. The offline check simulated denied clipboard access. No external assistant was invoked. The runs measured task outcomes, without timing a fresh signup or an unaided human session.

## Individual results

| # | Screen | Before | After | Issue | Evidence |
| ---: | --- | --- | --- | --- | --- |
| 1 | 4174/embed | 9/8 | 10/9 | [059](issues/059-embedded-zoom.md) | `b01` |
| 2 | 4174/workspace | 8/9 | 9/9 | [060](issues/060-local-transfer.md) | `b02` |
| 3 | local · #projects | 8/9 | 10/10 | [060](issues/060-local-transfer.md) | `b03` |
| 4 | local · #backup | 8/9 | 10/9 | [060](issues/060-local-transfer.md) | `b04` |
| 5 | Link type · share-approved | 9/8 | 10/10 | [061](issues/061-approved-feedback.md) | `b05` |
| 6 | Review details · show-inbox | 8/9 | 10/10 | [061](issues/061-approved-feedback.md) | `b06` |
| 7 | 4174/ | 9/8 | 10/10 | [062](issues/062-guide-navigation.md) | `b07` |
| 8 | 4174/your-ai | 9/8 | 10/10 | [062](issues/062-guide-navigation.md) | `b08` |
| 9 | 4174/recording-storage | 9/8 | 10/10 | [062](issues/062-guide-navigation.md) | `b09` |
| 10 | 4174/recorder | 9/8 | 10/10 | [062](issues/062-guide-navigation.md) | `b10` |
| 11 | 4174/recorder-privacy | 9/8 | 10/10 | [062](issues/062-guide-navigation.md) | `b11` |
| 12 | site · #guide | 8/9 | 10/9 | [062](issues/062-guide-navigation.md) | `b12` |
| 13 | 4175/ · signup | 9/8 | 10/9 | [063](issues/063-workspace-entry.md) | `b13` |
| 14 | /workspace · Devices | 8/9 | 10/10 | [063](issues/063-workspace-entry.md) | `b14` |
| 15 | edit · Script | 8/9 | 10/9 | [063](issues/063-workspace-entry.md) | `b15` |
| 16 | tab · waiting | 9/8 | 9/9 | [064](issues/064-linked-tab-return.md) | `e42-31wait` |
| 17 | tab · Capture off · Private sign-in | 9/8 | 9/9 | [064](issues/064-linked-tab-return.md) | `e42-private` |
| 18 | tab · Recording video | 9/8 | 9/9 | [064](issues/064-linked-tab-return.md) | `e42-24` |
| 19 | popup.html · recording | 9/8 | 10/9 | [064](issues/064-linked-tab-return.md) | `e42-27` |
| 20 | desk-devices · Record video | 8/9 | 10/10 | [065](issues/065-recording-review.md) | `b20`, `b20web` |
| 21 | desk-handoff · Review proposed scenario | 8/9 | 10/9 | [065](issues/065-recording-review.md) | `b21` |
| 22 | desk-screen · Upload screen recording | 8/9 | 10/10 | [065](issues/065-recording-review.md) | `b22` |
| 23 | desk-setup · No computer online | 8/9 | 9/9 | [066](issues/066-recording-recovery.md) | `b23`, `b23pair`, `b23offline` |
| 24 | desk-setup · Record on a computer | 8/9 | 10/9 | [066](issues/066-recording-recovery.md) | `b24`, `b24web` |
| 25 | desk-setup · Workspace storage is full | 9/8 | 10/10 | [066](issues/066-recording-recovery.md) | `b25` |
| 26 | desk-setup · Record in the cloud | 8/9 | 10/10 | [067](issues/067-recording-decisions.md) | `b26` |
| 27 | desk · Sign in privately | 9/8 | 9/9 | [067](issues/067-recording-decisions.md) | `b27` |
| 28 | scenario-editor · Capture actions in the cloud? | 8/9 | 10/9 | [067](issues/067-recording-decisions.md) | `b28` |
| 29 | scenario-editor · Open live browser? | 8/9 | 10/10 | [067](issues/067-recording-decisions.md) | `b29` |
| 30 | tab-authoring · Connect the browser extension | 9/8 | 9/9 | [067](issues/067-recording-decisions.md) | `b30` |
| 31 | desk · #storage-panel | 8/9 | 10/9 | [068](issues/068-storage-recovery.md) | `b31` |
| 32 | Show files · stored-videos | 8/9 | 10/9 | [068](issues/068-storage-recovery.md) | `b32`, `b32many` |
| 33 | Show files · trashed-videos | 8/9 | 10/10 | [068](issues/068-storage-recovery.md) | `b33` |
| 34 | tools · #assembly | 9/8 | 9/10 | [069](issues/069-timeline-inspection.md) | `b34` |
| 35 | tools · #swap-screen | 9/8 | 10/9 | [069](issues/069-timeline-inspection.md) | `b35` |
| 36 | tools · #chapter-selection | 8/9 | 10/10 | [069](issues/069-timeline-inspection.md) | `b36` |
| 37 | tools · #cut-importing | 9/8 | 9/9 | [069](issues/069-timeline-inspection.md) | `b37` |
| 38 | tools · #masks | 8/9 | 10/9 | [070](issues/070-mask-brand-navigation.md) | `b38` |
| 39 | tools · #brands | 8/9 | 10/10 | [070](issues/070-mask-brand-navigation.md) | `b39` |
| 40 | Assembly controls · mix-chapters | 8/9 | 10/10 | [071](issues/071-chapter-return.md) | `b40` |
| 41 | Preview version · playback-saved | 9/8 | 10/9 | [071](issues/071-chapter-return.md) | `b41`, `b41ready` |
| 42 | checkpoint · Sign in privately | 9/8 | 9/9 | [072](issues/072-private-checkpoint.md) | `58` |
