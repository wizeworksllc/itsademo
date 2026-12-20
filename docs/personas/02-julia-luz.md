# P02 — Júlia Mendes · Luz Café

**Status:** done locally\
**Run:** 2026-12-20 · local Chrome phone emulation\
**Path:** Phone · existing portrait footage

## Account

| Field | Value |
| --- | --- |
| Local email | `p02.julia@itsademo.test` |
| Password | Generate privately per [rulebook](CLAUDE.md) |
| Account and workspace IDs | cOsKR5vEPDFwQHcIBkf95Jr5bz9PnrWK · b9c4c489-2242-45d5-9ba9-1c6287fc3e36 · verified owner |
| Project and local route without secrets | efbe860b-a1de-491b-be5c-3f24e97fc81c · http://127.0.0.1:4175/workspace → Recordings |
| Profile, build, device and timezone | Fresh Chrome 159 on Windows, no extension or paired device. Touch emulation at 360 × 780. 97f4eff with local changes. PST (UTC−8). |

## The person and the business

Júlia, 32, she/her, manages three cafés and trains 27 baristas. She is comfortable on a phone and has never used a timeline. Her only source is a vertical MOV and she worries about losing the order total at the bottom.

**Why today?** “I already filmed it. I just need a short, readable pickup lesson for tomorrow.”

**Onboarding choices.** Upload a recording from a narrow browser. Use a new demo, no pairing and no fresh website capture. Identify physical device versus emulation.

## Data

Use these exact inputs in the controlled test environment. Prepare an owned, silent 1080×1920 MOV of a 12-second training order using the phone screen recorder. Save as **Retirada – São João.mov**. Show **2 × Café com leite at $3.45**, **Pão de queijo $2.35**, **Pickup 07:05** and no personal notifications. Use a private training slide if no register is available. Keep the media source explicit.

## Deliverable inventory

- [x] An upright private original and a phone-readable MP4 called **Luz · Retirada sem fila**.
- [x] A short pickup caption, no cropped price, a clean first frame and no fictitious interaction timings.
- [x] Keep the source, confirm the intended audience and play the downloaded MP4 outside Workspace. Record the file location and duration.

## Acts

### Act 1 — Bring my clip

I register on my phone and look for a way to use a video I already have. I choose the new-demo upload.

**Done when** the form accepts a file and title without asking for a URL or recorder.

**Outcome** “Create a demo” led to the local library on 4174. Crossed to 4175 manually. Local verification mail matched, signed in by 03:16:14. “Upload a recording” accepted the name and file without a site or recorder.

### Act 2 — Catch the wrong file

I choose a menu PDF by mistake and replace it with the MOV. I cancel before approving and return.

**Done when** no upload or duplicate demo is left from the canceled attempt.

**Outcome** “Choose an MP4 or MOV up to 256 MiB.” Replaced the PDF and canceled the MOV preview. Welcome remained empty on return.

### Act 3 — Check the framing

I preview the portrait clip and inspect the total and clock. I confirm private upload once.

**Done when** the saved original plays upright with all four edges visible or an explicit preview limitation is logged.

**Outcome** Played through preview, tapped “Upload privately” once. Home → Play → Download MP4 decoded by 03:17:03. Full portrait, silent, all edges and totals preserved. Resume and readability failed first pass (#005, #006).

### Act 4 — Shorten the wait

I remove one second at each end. I caption the order with the hand-calculated total.

**Done when** the price stays visible and the trim does not rotate the source.

**Outcome** First tried Last frame 22, removing the total. Undo restored 359. Set First frame 30, Last frame 329. 300 frames, 10 seconds. Used the top position so the amount stays clear.

### Act 5 — Correct the pickup time

I catch a caption saying 07:50. I change it to 07:05 and reopen my saved edit.

**Done when** the corrected text persists and there is only one pickup caption.

**Outcome** Changed “Retirada 07:50 · $9.25” to “Retirada 07:05 · $9.25” for seconds 1–9 and saw Saved in workspace.

### Act 6 — Take it to the counter

I export, download and replay from the device file viewer. I return to the original.

**Done when** a barista can read the total on a portrait phone and the original remains available.

**Outcome** Reopened and verified one corrected caption, exported once, and downloaded the private MP4 at 03:20:07. Independent offline playback ended at 03:20:56. Search and P01 review were isolated at 03:21:30. Found a preview overlap on replay (#007).

## What only this persona proves

Portrait footage without a scenario recording.

## Standing checks

Work these into the acts. Record what actually happened alongside each check. Use only controlled local accounts for isolation.

| Check | Try this | Outcome |
| --- | --- | --- |
| Wrong moves | Choose PDF, cancel the valid preview, undo a trim that cuts the total. | PDF rejected. Cancel returned to Welcome. One Luz demo and one source job. Undo restored frame 359. |
| Reload and link | Reopen Luz review in a new window, refresh and compare signed-out behavior. | Fresh tab and reload both played the 10-second version. Signed out showed login only. Sign-in returned to the same private edit. |
| Time boundary | Check a 23:59 recording imported the following morning against the displayed upload date. | Simulated Dec 19 at 23:59 PST in the MOV metadata, 07:59 UTC on Dec 20. UI correctly showed Dec 20 at 03:16 PST for the import and 03:20 for the edit. |
| Hand calculation | 2 × $3.45 + $2.35 = $9.25. A 12 s take minus 2 s gives 10 s. | $6.90 + $2.35 = $9.25. Inclusive frames 30–329 at 30 fps give exactly 10 s. |
| Recipient | Barista Inês reads $9.25 and 07:05 without pausing or zooming. | Simulated Inês could read both values at normal speed in the offline phone view. Top caption covers part of the café header during seconds 1–9 and leaves the receipt clear. |
| Keyboard and touch | Reopen and play the export via keyboard on desktop and by touch on the phone. | Tab → Play → Enter → video → Space advanced playback. Visible blue focus. Escape returned focus to Play. A tap on the native control advanced the phone player to 3.8 s. |
| Isolation | Search Fieldnotes and try P01’s private review link. | No Fieldnotes matches. P01 private route returned “This recording is unavailable in this workspace.” No foreign title, preview or download. Switched to the local Luz Café · Teste control workspace and back. Correct owner, zero versus two recordings, no paired devices and only the starter brand in each. |

## Verification

| Measure | Result |
| --- | --- |
| Completed, interrupted and blocked acts | 6 of 6 complete locally. Three issues resolved and rechecked. No blocked acts. |
| Issues filed, fixed, rechecked or blocked | [005 Resume](issues/005-upload-resume.md), [006 Portrait](issues/006-portrait-player.md), [007 Sequence](issues/007-portrait-sequence.md). P01 landscape regressions passed. |
| Screens scored and evidence for each width and preference | 23 screens, 6 first ratings. [Register](rating.md) now covers 31 of 132. Fixed light palette in both preferences. See evidence map. |
| Registration to private download and edited file, including waits | 03:16:10 → 03:17:03 (53 s) and 03:20:07 (3 min 57 s). Includes signup, mail, review, corrections, investigation, rendering and transfer. Export to decoded MP4 took 9 s. Offline replay finished at 4 min 46 s. |
| First hesitation, assistance and elapsed time at real volume | Bridged local ports before registration and opened local mail. After the original download, Continue editing opened a wait step. Used Edit video from Recent recordings instead. 1 min 53 s from initial download to verified trim, including diagnosis. Converted seconds to frames manually. Automated timings for one owned file. |
| Jobs requested, completed and duplicated | Read-only verification showed one starter project plus one Luz project in Personal workspace. One original and one export completed. Neither shared, no duplicate or failed jobs. |
| Source and export duration, size and visibility | Retirada – São João.mov 284,153 bytes. Private original.mp4 242,707 bytes, 12 s. Private Luz · Retirada sem fila.mp4 252,801 bytes, 10 s. Both 1080 × 1920, 30 fps, silent H.264. Intact edges and watermark. Original has no step markers. Edit has one named chapter. |
| Not checked and why | No physical phone, native recorder, device Files app, external inbox or real recipient. Used an original animated café training slide encoded as a MOV, local mail and Chrome’s standalone file player with networking disabled. No production services used. |

## Evidence map

Files remain under the ignored `recordings/personas/P02/` directory. Each screen set has suffixes `-360l`, `-360d`, `-1440l` and `-1440d` for 360 × 780 and 1440 × 900 with light and dark system preferences.

| Area | Screenshot sets |
| --- | --- |
| Discovery, account and entry | homepage, local, login, signup, verify, welcome |
| Upload and queue | upload, chosen, saved, done |
| Home, recordings and playback | home, resumeFixed, recordings, review, reviewFinal, uptall |
| Library, overview, scenario and videos | library, finalLibrary, scenario, videos, videosFinal |
| Edit, chapters, captions and playback | edit, editTall, trim, caption, capped, seq |
| Workspace isolation | settings, newspace, primaryDevices, neighborDevices, primaryBrands, neighborBrands |

Source, original and edited frame samples are in source.jpg, orig.jpg and edited.jpg. Offline playback is in offline.jpg. The corrected preview is in seqfixed.jpg. The editable timeline remains in Personal workspace.

## Run log

Write each observation during the act. Include the first choice, exact UI wording, recovery, outcome and sanitized evidence path.

| Time | Act | Observation and decision | Evidence or issue |
| --- | --- | --- | --- |
| 03:12 PST | Setup | Isolated portrait upload on the same local services as P01. | 97f4eff with local fixes |
| 03:16:10 | 1 | “Create a demo” led to the local library on 4174. Crossed to 4175 manually. Local verification mail matched, signed in by 03:16:14. “Upload a recording” accepted the name and file without a site or recorder. | recordings/personas/P02 |
| 03:16:32 | 2 | “Choose an MP4 or MOV up to 256 MiB.” Replaced the PDF and canceled the MOV preview. Welcome remained empty on return. | recordings/personas/P02 |
| 03:16:45 | 3 | Played through preview, tapped “Upload privately” once. Home → Play → Download MP4 decoded by 03:17:03. Full portrait, silent, all edges and totals preserved. Resume and readability failed first pass (#005, #006). | recordings/personas/P02 |
| 03:18:56 | 4 | First tried Last frame 22, removing the total. Undo restored 359. Set First frame 30, Last frame 329. 300 frames, 10 seconds. Used the top position so the amount stays clear. | recordings/personas/P02 |
| 03:19:26 | 5 | Changed “Retirada 07:50 · $9.25” to “Retirada 07:05 · $9.25” for seconds 1–9 and saw Saved in workspace. | recordings/personas/P02 |
| 03:19:58 | 6 | Reopened and verified one corrected caption, exported once, and downloaded the private MP4 at 03:20:07. Independent offline playback ended at 03:20:56. Search and P01 review were isolated at 03:21:30. Found a preview overlap on replay (#007). | recordings/personas/P02 |
| 03:21:08 | 6 | Edit video reopened the right timeline. Touch playback advanced to 3.8 s. Play all revealed two copies during the layout fix. | touch, playall, #007 |
| 03:22 | 6 | Replayed one full-height order after fixing the overlay. | seqfixed |
| 03:22:44 | 6 | Keyboard playback, Escape, reload and signed-out link check passed. | keyboard, signedout |
| 03:24:05 | 6 | Original still had zero interaction markers. Second download matched the first byte for byte. | originalTall |
| 03:26:35 | 6 | Home Open restored the edit. Scenarios excluded the video from batch selection. Switched takes and read the total. | overviewMobile, sourceVideos |
| 03:27:45 | 6 | Checked both owned workspaces. Replayed P01’s landscape timeline and downloaded its original edit unchanged through review and Videos. | primaryresults and neighborresults, P01 regression02c.mp4 |
| Final | 6 | Local onboarding, Workspace, recovery, and screen inventory checks passed. | platform/onboarding-check.mjs |

### December 20, 2026 · [Shared screen retests](remaining-eights.md)

- [Reviewing a proposal or choosing an existing recording](issues/065-recording-review.md)
- [Checking timing and edits before applying them](issues/069-timeline-inspection.md)

### December 20, 2026 · [9/9 follow-up](nine-by-nine.md)

- [Finding a recent take from Home or a scenario](issues/078-home-and-overview.md)
