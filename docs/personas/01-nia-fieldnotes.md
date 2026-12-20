# P01 — Nia O’Connor · Fieldnotes Training

**Status:** done
**Run:** 2026-12-20 · local 97f4eff
**Path:** First visit · no paired devices

## Account

| Field | Value |
| --- | --- |
| Local email | `p01.nia@itsademo.test` |
| Password | Generate privately per [rulebook](CLAUDE.md) |
| Account and workspace IDs | 4FDxWZsszMQ2It2lHV5JIAAxZXa9PI6w · 63372787-d725-4a6d-a3ee-986860b07671 |
| Project and local route without secrets | b4ed33cc-8940-4d02-a785-253f1c0e99f1 · http://127.0.0.1:4175/workspace → Recordings |
| Profile, build, device and timezone | Fresh, unpaired Chrome 159.0.8154.108 · Windows · 97f4eff plus local fixes · PST (UTC−8) |

## The person and the business

Nia, 39, she/her, trains 18 new support hires a month. She uses Chrome and slide decks, has no installation rights and has five minutes before an intake call. She worries an entire desktop might appear in the video.

**Why today?** “Can I show where to find the recording guide, keep the take private and send the file to my trainer?”

**Onboarding choices.** Fresh desktop Chrome with tab sharing, no recorder extension, no pairing and standard local preview. Choose Record my website. Keep the Personal workspace and private default.

## Data

Use these exact inputs in the controlled test environment. Use http://127.0.0.1:4174/recorder as a safe real help page. Name the demo **Fieldnotes · Find the recorder guide**. Request 10 seconds. Caption **Open the recorder guide before your first shift.** Keep the tab still for the first second, then scroll to a helpful section.

## Deliverable inventory

- [x] One saved website scenario plus an untouched example. One silent private source that shows only the guide.
- [x] A clean edited orientation clip with a readable instruction and the opening idle second removed. A trainer can find the next action without narration.
- [x] Keep the source, confirm the intended audience and play the downloaded MP4 outside Workspace. Record the file location and duration.

## Acts

### Act 1 — Arrive cold

I follow Create a demo from the homepage and note where I land. I register from the account entry and time each wait without coaching.

**Done when** the first destination, any local bridge, registration time and first confusing label are recorded.

**Outcome** Create a demo opened the separate local sample library. Used the documented 4175 bridge for account signup. Timer started on submit.

### Act 2 — Verify and return

I read the address-specific verification email, verify, sign in and open the workspace in a second tab. I look for the welcome message.

**Done when** one verified user owns one Personal workspace with one Create a project sample. Both tabs agree, and mail evidence is recorded separately.

**Outcome** Verification link matched in both mail files at 02:58:41. Signed in at 02:58:44. Welcome mail in both formats. Two tabs and a read-only check confirmed one verified owner, one workspace and just Create a project v1.

### Act 3 — Choose my own site

I enter my guide URL, name and duration. I check what will be recorded before choosing a tab.

**Done when** one scenario is saved, the private audience is clear and no capture or upload has begun.

**Outcome** 61 seconds was refused. With 10 seconds the same dialog showed “Scenario saved · Private video” and offered tab recording or upload. No automatic recording.

### Act 4 — Share the wrong thing

I cancel the first chooser. I preview the harmless Forma tab by mistake, back out before recording, and choose the guide instead.

**Done when** I recover in the same scenario and recognize only the intended guide in the preview.

**Outcome** Simulated chooser cancellation produced a retry. Actual Chrome tab capture previewed Forma. After #001, Change tab ended the first track and previewed the guide without another scenario.

### Act 5 — Record and review

I record the scroll, watch the local preview, then approve one private upload. I leave the queue and return from the scenario.

**Done when** one original plays under Videos with no desktop, extra tab or false step markers. Note real notification delivery if promised.

**Outcome** Private upload approved once at 03:00:32. Queue completed at 03:00:38. Videos showed one private original with no invented steps. Recording notification files present. Download decoded at 03:01:05 (+145 s).

### Act 6 — Make a useful cut

I trim the first second, add the caption and export. I download and play the edited result outside the browser.

**Done when** the caption is legible, the source stays intact and the elapsed time is compared with 300 seconds.

**Outcome** Removed 30 frames. Added the specified five-second caption. Export clicked at 03:01:53, downloaded at 03:02:17 (+217 s) and decoded a second later. 269 silent video frames. Videos said 0:08 while review said 9.0 s (#002).

### Act 7 — Come back tomorrow

I sign out, try the private link and sign back in. After timing, I check the job and owner counts and the separate Orchard account.

**Done when** access is refused while signed out, my video is recoverable and the counts match actual work.

**Outcome** Private review survived reload, fresh session and a browser clock moved one day forward. Signed out saw only login and sign-in returned to the edit review. Orchard search and private link exposed nothing. Two completed private jobs plus the untouched sample confirmed.

## What only this persona proves

Verified first private download via tab sharing.

## Standing checks

Work these into the acts. Record what actually happened alongside each check. Use only controlled local accounts for isolation.

| Check | Try this | Outcome |
| --- | --- | --- |
| Wrong moves | Enter 61 seconds, cancel the picker, preview Forma and back out. | 61 rejected, corrected to 10. Simulated browser cancellation recovered. Actual wrong-tab preview replaced without a new draft (#001). |
| Reload and link | Reload the Fieldnotes review, reopen its address and test signed out. | Reload and a separate browser session returned to review. Signed out required authentication and preserved destination. |
| Time boundary | Compare the verification timestamp with the first sign-in and return the following local day. | Local verification mail at 02:58:41, signed in at 02:58:44. Next-day browser clock on Dec 21 retained access. Server clock unchanged. |
| Hand calculation | A complete 10 s source minus 1 s gives 9 s. For early stop use the measured source and compare at frame precision. | 299 frames minus 30 = 269 at 30 fps, 8.967 s. The moving source was one frame shy of 10 s. |
| Recipient | Trainer Mae opens the downloaded file offline. The private review stays closed to a signed-out viewer. | Acted as Mae. Offline local file played to 8.967 s in Chrome. Caption and headings readable at 360 px. Body text benefits from landscape. Signed-out review showed only authentication. |
| Keyboard and touch | Find Fieldnotes in Recordings and download by keyboard. Check the same controls at 360 px. | Keyboard from Home to Recordings, Search, then Download MP4. Visible blue focus ring at each target. Keyboard and emulated 360 px touch files identical to the edited download. |
| Isolation | Search for Orchard night shift and try its controlled private review address. | Independent Liv Carter account created a private Orchard night shift recording. Nia saw no matches. Opening its exact private review returned “This recording is unavailable in this workspace.” No other-owner player appeared. |

## Verification

| Measure | Result |
| --- | --- |
| Completed, interrupted and blocked acts | 7 of 7 completed locally. Known 4174 to 4175 bridge. One automation retry on the first choice and selector corrections during edit and download are included in elapsed time. |
| Issues filed, fixed, rechecked or blocked | 4 filed. All confirmed locally. See [001](issues/001-change-tab.md), [002](issues/002-duration.md), [003](issues/003-static-take.md), [004](issues/004-time-units.md). No open blockers. |
| Screens scored and evidence for each width and preference | 25 of 132. Chrome desktop 1440×900 and 360×780 emulation, light and dark OS preferences. Fixed light palette. Four captures per rated surface. See [ratings](rating.md). |
| Registration to private download and edited file, including waits | Registration to private original 145 s, to edited MP4 217 s, full independent decode 218 s. First homepage to edited download 256 s. Five-minute local target met. Automated timing includes the first repair, screenshots and retries. No real-user speed claim. |
| First hesitation, assistance and elapsed time at real volume | Create a demo initially opened the local library. The account preview needed a manual bridge. Wrong-tab recovery required a fix. Two videos only, no volume benchmark. |
| Jobs requested, completed and duplicated | Nia had 1 upload and 1 export, both completed and private, zero duplicates. Untouched Create a project v1. Orchard was a separate owner. Both completion mail previews had inline stills and private review links. |
| Source and export duration, size and visibility | Guide-original.mp4 · 9.967 s · 790,850 bytes. Fieldnotes-guide.mp4 · 8.967 s · 843,993 bytes. Both H.264 1728×1080, 30 fps, silent, private. Inspected first and last frames, scroll, caption interval and watermark. |
| Not checked and why | Production redirect, real inbox, physical phone, manual Chrome picker, overnight server session and a human trainer. Browser used automatic tab selection and a simulated rejection. Only the browser date advanced. No actual sharing or external sends. |

## Evidence

Private files are in the ignored recordings/personas/P01 directory. The retained deliverable is Fieldnotes-guide.mp4. It predates the static-page adjustment. No duplicate Nia recording was uploaded to prove that adjustment. The clock was measured on this run, including review and tooling delays.

## Run log

Write each observation during the act. Include the first choice, exact UI wording, recovery, outcome and sanitized evidence path.

| Time | Act | Observation and decision | Evidence or issue |
| --- | --- | --- | --- |
| 02:56 PST | Setup | Existing local PostgreSQL on 25432. No browser pairing or production sessions. | 97f4eff |
| 02:58:40 | 1 | Create a demo opened the separate local sample library. Used the documented 4175 bridge for account signup. Timer started on submit. | recordings/personas/P01 |
| 02:58:44 | 2 | Verification link matched in both mail files at 02:58:41. Signed in at 02:58:44. Welcome mail in both formats. Two tabs and a read-only check confirmed one verified owner, one workspace and just Create a project v1. | recordings/personas/P01 |
| 02:59:20 | 3 | 61 seconds was refused. With 10 seconds the same dialog showed “Scenario saved · Private video” and offered tab recording or upload. No automatic recording. | recordings/personas/P01 |
| 03:00:21 | 4 | Simulated chooser cancellation produced a retry. Actual Chrome tab capture previewed Forma. After #001, Change tab ended the first track and previewed the guide without another scenario. | recordings/personas/P01 |
| 03:01:05 | 5 | Private upload approved once at 03:00:32. Queue completed at 03:00:38. Videos showed one private original with no invented steps. Recording notification files present. Download decoded at 03:01:05 (+145 s). | recordings/personas/P01 |
| 03:02:18 | 6 | Removed 30 frames. Added the specified five-second caption. Export clicked at 03:01:53, downloaded at 03:02:17 (+217 s) and decoded a second later. 269 silent video frames. Videos said 0:08 while review said 9.0 s (#002). | recordings/personas/P01 |
| 03:07:04 | 7 | Private review survived reload, fresh session and a browser clock moved one day forward. Signed out saw only login and sign-in returned to the edit review. Orchard search and private link exposed nothing. Two completed private jobs plus the untouched sample confirmed. | recordings/personas/P01 |
| 03:08 PST | Regression | Replayed the stationary guide for 10.010 s after the frame-rate change. No upload. | fixedpreview |
| 03:09 PST | Regression | 61 rejected, 10 accepted, reopened step in seconds. Onboarding, Workspace and recovery checks passed. | range, secondlabel |

## December 20 follow-up on the 8/8 screens

The [screen retest](eight-by-eight.md) revisited these tasks in local browser checks. The original journey, elapsed times and delivery evidence above remain unchanged.

- [Missing website content](issues/045-missing-content.md)
- [Sign-in and password reset](issues/046-account-entry.md)
- [Capture status, review and upload](issues/050-capture-review.md)

### December 20, 2026 · [Shared screen retests](remaining-eights.md)

- [Finding instructions at the moment of need](issues/062-guide-navigation.md)
- [Getting to the right field or control](issues/063-workspace-entry.md)
- [Recovering the correct recording](issues/068-storage-recovery.md)
- [Checking timing and edits before applying them](issues/069-timeline-inspection.md)

### December 20, 2026 · [9/9 follow-up](nine-by-nine.md)

- [Choosing a workspace, starting and replaying](issues/076-workspace-entry-points.md)
- [Following account emails](issues/077-account-link-focus.md)
- [Finding a recent take from Home or a scenario](issues/078-home-and-overview.md)
- [Checking the URL and selected tab](issues/083-choose-tab.md)
- [Checking an import, comparing versions and downloading](issues/086-editing-progress.md)
