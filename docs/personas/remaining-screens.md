# Follow-up on the remaining 59 screens

December 20, 2026 · Windows · Chromium · release 2321840 plus the local changes in [026](issues/026-record-instructions.md) and [027](issues/027-recorder-installation.md).

The [register](rating.md) records the scores and friction. These checks extend the original customer journeys. They include targeted fixture tests, so a persona ID identifies the use case and does not always indicate a repeat login to that customer's account. No new physical-device, real provider, external mail delivery or store installation test was performed. Individual screen completion times and per-control touch coverage were not measured in this pass.

## Release check before this pass

[Pull request 32](https://github.com/wizeworksllc/itsademo/pull/32) merged and the [deployment](https://github.com/wizeworksllc/itsademo/actions/runs/50672047033) completed. This included the linked-tab regression found during testing. The downloadable recorder was 0.5.7 and the store channel stayed at 0.5.6.

Separately from the local personas, the private RocketEase walkthrough in the designated live test workspace played, sought to five chapter starts and downloaded byte-for-byte unchanged (2,103,266 bytes, 1,025 frames). Reload preserved the selected take and its private setting. No new recording or permission change was needed.

The rest of the live check is incomplete. A Queue reload returned 502 for assets. Subsequent public HTTPS requests failed during connection setup. All four Azure workloads reported ready with zero restarts. The cluster service proxy timed out and is outside the normal ingress path. Recheck Queue and Devices after refresh, then long and short names in the upload dialog without submitting. The local screen scores do not establish current public availability.

## What happened

- **1–12, P08.** Opened Atlas history and compared the unchanged draft. Recording now distinguishes 11 authored steps from 15 instructions. The 27.667 s take completed. After reopening History, selecting the tenth instruction by keyboard jumped to 20.035 s. A separate signed-out viewer played the approved take and embed. A review recipient sent “Le dossier est visible. Merci !” as André. The author saw the timestamped note after refreshing Feedback. Revoked both links, then reloaded each viewer and saw the unavailable state.
- **13–18, P08 and P07.** Read the four guidance pages and checked access to the CLI dialog. Repeated signup in a disposable local account and checked the resend outcome in local mail.
- **19–22 and 40, P05 and P09.** Switched the test application to Staging and confirmed the saved label. Checked the Settings handoff, scenario runs in the list and the editor's own run history.
- **23–35, P03.** Used a temporary extension profile with the local Store fixture. Captured, paused, picked a verification element, reviewed the actions and replayed them. Checked recording and capture-off states around a test sign-in. Exercised the actual toolbar and captured its document separately for layout comparisons. This remains a desktop extension test.
- **36–39 and 41–42, P03, P06, P09 and P10.** Reviewed a proposed sign-in and wait before saving. Checked CLI pairing with and without dispatch permission and unpaired the test device. Simulated full storage in the local browser response and followed Manage storage. No disk was filled. Reversing batch selection order exposed both the private sign-in prompt and the missing setup prompt. No real batch was sent.
- **43–46, P09.** Opened and canceled cloud start, Add scene and Add step without changing the scenario. After repairing installation help, checked the store search and expanded manual setup in the editor and Devices. Repeated Devices with P01. The separate installed-extension regression successfully saved and replayed the captured steps, privately rendered and reopened a video for editing.
- **47–56, P08.** Imported the 29.7 s Atlas MP4 as a second clip, inspected camera settings, previewed replacement footage and backed out. Saved “Version équipe”, renamed the current chapter “Dossier final”, selected both chapters and inspected reuse without inserting. Switched between rendered saved and current previews, matched footage and stepped frames. Total 27.667 + 29.7 = 57.367 s, displayed as 57.37 s.
- **57–59, P06.** Ran a local substitute provider through the CLI checkpoint. Sign-in stayed paused. The return was blocked, the app-only movie saved and the decoded footage contained the test app frames only.

## Evidence index

In the ignored folder `recordings/personas/screens/`, each row has `N-1440l.jpg`, `N-1440d.jpg`, `N-360l.jpg` and `N-360d.jpg`. All 236 images decoded at 1440 × 900 or 360 × 780. The suffix records the system preference. The UI generally retains its light palette. Rows 26–33 also have `N-native.jpg` at the supported 330 px width. Additional stems are 1approved, 7fixed, 7again, 11fixed, 12new, 46fixed, 46devices and 46nia. Keep the files local.

| N | Register key | Customer |
| --- | --- | --- |
| 1 | 4174/watch | P08 |
| 2 | 4174/embed | P08 |
| 3 | local · #history | P08 |
| 4 | local · #share | P08 |
| 5 | local · #comparison | P08 |
| 6 | local · #review | P08 |
| 7 | local · #capture | P08 |
| 8 | Viewer · script | P08 |
| 9 | Link type · share-approved | P08 |
| 10 | Link type · share-review | P08 |
| 11 | Review details · show-run | P08 |
| 12 | Review details · show-inbox | P08 |
| 13 | 4174/your-ai | P08 |
| 14 | 4174/site-connections | P08 |
| 15 | 4174/recording-storage | P08 |
| 16 | 4174/recorder-privacy | P08 |
| 17 | site · #guide | P08 |
| 18 | 4175/ · resend | P07 |
| 19 | Applications · Environments | P05 |
| 20 | Applications · Settings | P05 |
| 21 | Scenarios · Runs | P09 |
| 22 | edit · Runs | P09 |
| 23 | tab · picking | P03 |
| 24 | tab · Recording video | P03 |
| 25 | tab · Playing in your tab | P03 |
| 26 | popup.html · waiting | P03 |
| 27 | popup.html · recording | P03 |
| 28 | popup.html · paused | P03 |
| 29 | popup.html · picking | P03 |
| 30 | popup.html · ready | P03 |
| 31 | popup.html · running | P03 |
| 32 | popup.html · review | P03 |
| 33 | extension/popup.html | P03 |
| 34 | review.html · Recording the linked tab | P03 |
| 35 | review.html · Capture off | P03 |
| 36 | desk-handoff · Review proposed scenario | P03, P09 |
| 37 | desk-setup · Finish in the terminal | P06 |
| 38 | desk-setup · Workspace storage is full | P10 |
| 39 | desk-setup · Open scenario | P03, P09 |
| 40 | desk · Edit environment | P05 |
| 41 | desk · Sign in privately | P03, P09 |
| 42 | desk · Recording setup needed | P03, P09 |
| 43 | scenario-editor · Open live browser? | P09 |
| 44 | scenario-editor · Add scene | P09 |
| 45 | scenario-editor · Add step | P09 |
| 46 | tab-authoring · Connect the browser extension | P09 |
| 47 | tools · #swap | P08 |
| 48 | tools · #swap-screen | P08 |
| 49 | tools · #saved-cuts | P08 |
| 50 | tools · #cut-playback | P08 |
| 51 | tools · #chapter-selection | P08 |
| 52 | tools · #chapter-reuse | P08 |
| 53 | tools · #cut-importing | P08 |
| 54 | Assembly controls · cam-tab | P08 |
| 55 | Preview version · playback-saved | P08 |
| 56 | Preview version · playback-current | P08 |
| 57 | checkpoint · Stop at the permissions screen | P06 |
| 58 | checkpoint · Sign in privately | P06 |
| 59 | checkpoint · ItsaDemo stopped the return | P06 |
