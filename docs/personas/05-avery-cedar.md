# P05 — Avery Chen · Cedar Planning

**Status:** done locally\
**Run:** 2026-12-20 · 97f4eff with local changes\
**Path:** Phone request · paired desktop browser

## Account

| Field | Value |
| --- | --- |
| Local email | `p05.avery@itsademo.test` |
| Password | Generate privately per [rulebook](CLAUDE.md) |
| Account and workspace IDs | SiJ3wirR8e3BpfYPdpigAVvQo80oyq3M · 5516fc55-2bd3-4938-b5d2-73fe055d5c99 (owner) |
| Project and local route without secrets | 79a421af-7987-4637-a900-5c6355b8ece9 · 4187/workspace → Devices |
| Profile, build, device and timezone | Isolated Chromium 0.5.6 local extension build, 360 px emulated controller · Windows · PST · 97f4eff plus local fixes |

## The person and the business

Avery, 29, they/them, coordinates 11 remote workshops each month. They use two devices confidently but have paired the wrong laptop before. Their phone can request work while only the office browser has the needed tab.

**Why today?** “I need to send this lesson to my office browser, approve it there and see the result on my phone.”

**Onboarding choices.** Create a website scenario, pair one clean desktop browser to this local workspace and use a separate narrow session as the controller. Record whether the second session is a physical device or emulation. Never expose the loopback service to the network.

## Data

Use these exact inputs in the controlled test environment. Name the browser **Cedar · Oak desk**, scenario **Cedar · Find a saved project** and target http://127.0.0.1:4174/forma.html. Hold the gallery for 8 seconds. Use **Cedar Annex** as a second workspace.

## Deliverable inventory

- [x] A private gallery tour and a matching scenario version identified from both sessions.
- [x] One successful upload after cancellation and expiry, with a trace of the approving device.
- [x] Keep the source, confirm the intended audience and play the downloaded MP4 outside Workspace. Record the file location and duration.

## Acts

### Act 1 — Identify my laptop

I pair the desktop and look for it from the phone layout. I verify the name and workspace before choosing it.

**Done when** the intended browser appears once and only in the right workspace.

**Outcome** First attempt on 4175 lost “Cedar · Oak desk” (#011). Repeated on the corrected 4187 test instance. An invalid name stayed editable and the original name paired exactly once. Cedar Annex had no paired browser. The 360 px controller recommended Oak desk for v1.

### Act 2 — Change my mind

I send a request and cancel before the laptop accepts. I look at both devices.

**Done when** the request disappears and neither session begins a recording.

**Outcome** Sent at 03:53:49. Reload returned to Home without Cancel request (#012). After the fix, reopened Devices, reloaded and canceled by touch at 03:54:40. Both sides cleared. Repeated Send request at 03:54:41. Reload kept Cancel request and the expiry time.

### Act 3 — Miss the deadline

I send another request, wait beyond ten minutes and look for recovery controls.

**Done when** the stale request cannot start work and I can issue a fresh request.

**Outcome** The second request was due at 04:04:41 PST. By 04:04:56 neither controller nor desktop offered the old request, including after reload. Home showed Draft, no recordings and an available browser.

### Act 4 — Approve at the desk

I send the correct version, review it in the paired browser and link the gallery tab. I choose private upload.

**Done when** the remote request alone never captures anything and I see a local confirmation before the video starts.

**Outcome** 04:05:09 sent v1 to the paired Chromium test profile. Keyboard Review request → Open website → Link for playback or video → private automatic upload. Confirmed at 04:05:15. One 8 s wait, ready at 04:05:31.

### Act 5 — Check from my phone

I return to the scenario and play the finished gallery tour. I download one copy.

**Done when** both sessions show the same finished take, audience, version and duration.

**Outcome** Both reviews were the same private v1 take at 0:10. Used Videos → Review & share on mobile. Played and downloaded Cedar.mp4, then replayed independently.

### Act 6 — Retire the device

I unpair only the disposable browser and inspect the result again. I check Cedar Annex.

**Done when** new requests cannot use that device and the existing recording remains available to the original workspace.

**Outcome** Unpair removed Oak desk from phone recording options. Annex remained empty. The original private review reopened at 04:06:37.

## What only this persona proves

Phone request and browser approval, expiry and cancellation.

## Standing checks

Work these into the acts. Record what actually happened alongside each check. Use only controlled local accounts for isolation.

| Check | Try this | Outcome |
| --- | --- | --- |
| Wrong moves | Cancel a pending request, try the expired request, inspect a different workspace before approving. | Canceled, let the second expire and inspected Annex. No job before local approval. |
| Reload and link | Reload the phone’s Devices link during a request. Check its signed-out path and reopen the completed review. | Reload retained Devices after #012. Signed out required login. Review reopened. |
| Time boundary | Record the ten-minute expiry on both sessions with local time zones. | 03:54:41 to 04:04:41 PST, checked both at 04:04:56. |
| Hand calculation | Three requests minus one cancellation and one expiry leave one uploaded original. | 3 − 1 − 1 = 1 private upload. |
| Recipient | Facilitator Lian plays the file on a phone and recognizes the gallery. | Full gallery, three distinct images. Played on 360 px controller and independently. |
| Keyboard and touch | Complete request review by keyboard on desktop and cancellation by touch on the controller. | Touch cancellation, desktop keyboard review and confirmation, toolbar activated by browser test harness. |
| Isolation | Search Meridian and open P04’s private review. Confirm Cedar Annex has no Oak desk pairing. | Meridian through control owner on 4186 denied. Annex had no browser. |

## Verification

| Measure | Result |
| --- | --- |
| Completed, interrupted and blocked acts | All six completed. |
| Issues filed, fixed, rechecked or blocked | [011](issues/011-browser-name.md) and [012](issues/012-devices-refresh.md) fixed and repeated. |
| Screens scored and evidence for each width and preference | See rating.md and pair, invalid, sent, received, waiting, approve, videos, review and retired sets. |
| Registration to private download and edited file, including waits | 03:49:24 to 04:06:04 = 16m40 including fixes, isolated restart and expiry. No edit requested. |
| First hesitation, assistance and elapsed time at real volume | First name rejected. Corrected on isolated 4187 with test extension pointed at that origin. |
| Jobs requested, completed and duplicated | Three requests, one private job completed, zero duplicates. |
| Source and export duration, size and visibility | Cedar.mp4 · 9.533 s · 542,521 bytes · silent marked H.264 · workspace only. 8 s plus startup and ending. |
| Not checked and why | Physical phone, Store build and off-network access not checked. |

## Run log

Evidence is local in recordings/personas/P05/. Screenshot sets use 1440 × 900 and 360 × 780 with light and dark preferences. Both use the light palette. Times are PST. Registration used the development bridge from 4174 to the account preview unless otherwise noted.

| Time | Act | Observation and decision | Evidence or issue |
| --- | --- | --- | --- |
| 2026-12-20 PST | Setup | Fresh local profile. Reuse running services. | recordings/personas/P05 |
| 03:56:35 | 1 | First attempt on 4175 lost “Cedar · Oak desk” (#011). Repeated on the corrected 4187 test instance. An invalid name stayed editable and the original name paired exactly once. Cedar Annex had no paired browser. The 360 px controller recommended Oak desk for v1. | local evidence |
| 03:56:35 | 2 | Sent at 03:53:49. Reload returned to Home without Cancel request (#012). After the fix, reopened Devices, reloaded and canceled by touch at 03:54:40. Both sides cleared. Repeated Send request at 03:54:41. Reload kept Cancel request and the expiry time. | local evidence |
| 03:56:35 | Check | P04 review and search denied to an isolated Avery control in Priya’s local preview. Signed-out Devices link asked for sign-in. | local evidence |
| 04:05:05 | 3 | The second request was due at 04:04:41 PST. By 04:04:56 neither controller nor desktop offered the old request, including after reload. Home showed Draft, no recordings and an available browser. | local evidence |
| 04:06:56 | 4 | 04:05:09 sent v1 to the paired Chromium test profile. Keyboard Review request → Open website → Link for playback or video → private automatic upload. Confirmed at 04:05:15. One 8 s wait, ready at 04:05:31. | local evidence |
| 04:06:56 | 5 | Both reviews were the same private v1 take at 0:10. Used Videos → Review & share on mobile. Played and downloaded Cedar.mp4, then replayed independently. | local evidence |
| 04:06:56 | 6 | Unpair removed Oak desk from phone recording options. Annex remained empty. The original private review reopened at 04:06:37. | local evidence |

### December 20, 2026 · [Shared screen retests](remaining-eights.md)

- [Reviewing a proposal or choosing an existing recording](issues/065-recording-review.md)

### December 20, 2026 · [9/9 follow-up](nine-by-nine.md)

- [Finding a recent take from Home or a scenario](issues/078-home-and-overview.md)
- [Linking the intended site and completing a capture](issues/080-captured-inputs.md)
- [Checking the URL and selected tab](issues/083-choose-tab.md)
