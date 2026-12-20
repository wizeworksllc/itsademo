# P10 — Elise Müller · Nordlicht Archive

**Status:** done locally\
**Run:** 2026-12-20 · 97f4eff with local changes\
**Path:** Returning owner · volume and recovery

## Account

| Field | Value |
| --- | --- |
| Local email | `p10.elise@itsademo.test` |
| Password | Generate privately per [rulebook](CLAUDE.md) |
| Account and workspace IDs | cDUacrZo1UsedzK8eBwLcpbZwZIBQjdT · 3b4c03d9-9713-4699-957f-a079604fdc53 (owner) |
| Project and local route without secrets | 4ba1e301-6eb9-429d-89dd-92e1cb573f94 · 4175/workspace → Scenarios → Videos |
| Profile, build, device and timezone | Isolated Chrome with touch emulation · Windows · PST · 97f4eff plus local fixes |

## The person and the business

Elise, 57, she/her, manages monthly orientation cuts for 13 branches. She is comfortable with spreadsheets and nervous about sending a retired cut to a new employee. She needs to reset her password between two review sessions.

**Why today?** “Find last year’s cut, restore the right one and make sure the old viewing link stays closed.”

**Onboarding choices.** Create a fresh local account, then build history across two sessions. Use an owned short MP4, add takes to the same scenario and keep every file private until the explicit local link check. Never use a real external recipient.

## Data

Use these exact inputs in the controlled test environment. Use **Nordlicht · Winter opening**. Prepare 13 short private cuts of the local gallery, each with a different legible month card from December 2025 to December 2026, named by month. Try **Nordlicht’s winter opening schedule for the thirteen northern branches** before the short name. Use the fictional contact **Elise Müller · +1 202-555-0146** and **42 Birch Lane, Northport, ME 04849** on an internal training card only. Use an address-free gallery clip for the local unlisted link.

## Deliverable inventory

- [x] A library with 13 distinguishable completed videos in one scenario, the oldest recoverable beyond the first 12.
- [x] A restored and independently playable private December 2026 download. The revoked unlisted URL no longer plays in a fresh session.
- [x] Keep the source, confirm the intended audience and play the downloaded MP4 outside Workspace. Record the file location and duration.

## Acts

### Act 1 — Build a year of history

I try the long title, then the shorter one. I add the monthly cuts using the existing scenario and log each completed item.

**Done when** the same scenario contains 13 distinct playable videos or an actual limit is recorded with its recovery path.

**Outcome** 04:36:55–04:39:14. Welcome → Upload a recording. #021 preserved the oversized title. Used the shorter one, then added 12 more to the same project across two sessions. See long, events.txt and months.jpg.

### Act 2 — Find last December

I open Videos, find the first December through pagination and compare it with the latest. I return after a reload.

**Done when** both December cards can be identified by their visible content and no entry repeats at the page boundary.

**Outcome** Twelve initially. Enter on Load older videos → thirteenth row → Enter. #022 fixed focus loss and reload. Sampled all 13 players. December 2025 remained selected across refresh. See old and restored-month.

### Act 3 — Preview like a recipient

I explicitly create a public link to a non-sensitive gallery take on this local instance. I open it signed out and then make it private.

**Done when** only the intended video was accessible and the old URL fails in a new clean viewer after revocation.

**Outcome** Checked the old download for contact details first. At 04:43:35 an anonymous viewer retrieved exactly the December 2025 bytes. Make private cut off fresh playback and the media address returned 404. See ada and revoked.

### Act 4 — Undo a mistake

I move a disposable monthly take to trash and inspect retention and usage. I restore it before expiry.

**Done when** the right video returns once, the storage totals reconcile and the revoked link remains closed.

**Outcome** Storage & trash had nine unique descriptions. #023 made all 13 distinct. Previewed the four-second December 2026 video, moved it to trash and restored it by touch. The old URL stayed closed. See storage, confirmtrash, trash, restore and bytes.json.

### Act 5 — Recover my account

I request a password reset while another test session is open. I use the fresh local email and check the older session.

**Done when** the password change and session behavior match the on-screen promise and all 13 items remain.

**Outcome** 04:45:04–04:45:06. Requested a reset while signed in elsewhere. Matched the local text and HTML messages, saved the new password and confirmed the earlier session required sign-in on reload. Reopened the old private review as owner. See forgot, reset and expired-session.

### Act 6 — Deliver the final edit

I download December 2026, then check the application from a signed-out window. I inspect available capacity without filling a shared disk.

**Done when** the correct month plays independently, my account stays private and any untested limit has been recorded.

**Outcome** 13 active after recovery. At 04:45:43 keyboard download saved the December 2026 cut. Full independent replay finished at 04:45:48. Signed-out review required sign-in. P01 search, review and download checks passed. Revoked link still closed. See review, outside, isolated and final.jpg.

## What only this persona proves

13 takes, trash, unlisted revocation and account recovery.

## Standing checks

Work these into the acts. Record what actually happened alongside each check. Use only controlled local accounts for isolation.

| Check | Try this | Outcome |
| --- | --- | --- |
| Wrong moves | Enter the oversized title, trash the wrong disposable month then restore, reuse the revoked watch address. | Long input recovered intact. Canceled once, trashed and restored the internal December 2026 take. Revoked URL denied. |
| Reload and link | Refresh page two, open the old private review in a fresh window, then attempt it signed out. | Enter reached and retained row 13 after reload. Owner reopened the old review. Signed-out viewer needed authentication. |
| Time boundary | Compare December 31 with January 1 on the cards. Record actual trash expiration, local zone and reset time separately. | 31 DEC 2025 and 01 JAN 2026 cards differ. PST trash deadline Jan 19, 2027, 04:44:33. Reset Dec 20, 2026 at 04:45:05. |
| Hand calculation | 12 + 1 = 13. Trash gives 12 active and 1 trashed. Stored movie plus report bytes should remain allocated until deletion. | 13 → 12 + 1 → 13. 917,087 active + 89,147 trashed = 1,006,234 bytes throughout. UI rounds each subtotal up independently (896 + 88 versus 983 KB total). |
| Recipient | Viewer Ada can watch only the explicitly shared gallery take before revocation and cannot fetch it afterward. | Exact 77,122-byte December 2025 movie matched in a separate signed-out session. Old media returned 404 after revocation, restore and reset. |
| Keyboard and touch | Reach the oldest cut and download by keyboard. Try restore by touch. | Loaded older items and selected by Enter. Tab and Enter downloaded December 2026. Restored with touch at 360 px. |
| Isolation | Search Fieldnotes and try P01’s private download from this account after password recovery. | Fieldnotes search empty, Nia’s review unavailable, private download returned 404. |

## Verification

| Measure | Result |
| --- | --- |
| Completed, interrupted and blocked acts | All six completed after repairs. |
| Issues filed, fixed, rechecked or blocked | [021](issues/021-screen-title.md), [022](issues/022-video-return.md), [023](issues/023-storage-time.md), [024](issues/024-video-visibility.md) fixed and repeated. |
| Screens scored and evidence for each width and preference | 18 register entries. See long, old, overview, oldreview, ada, revoked, storage, trash, forgot, reset and review in P10. |
| Registration to private download and edited file, including waits | 04:36:55 to first private download 04:43:07 (6:12 including 13 uploads and repairs). Final restored download 04:45:43 (8:48). No edit requested. |
| First hesitation, assistance and elapsed time at real volume | First hesitation was a truncated title. Prepared month cards locally. All 13 completed in 2:19 from signup. |
| Jobs requested, completed and duplicated | 13 uploads, 13 completed, zero duplicates, zero active links. |
| Source and export duration, size and visibility | December 2026.mp4 60,503 bytes → Nordlicht.mp4 88,690 bytes, both 4.033 s. Private silent 1280 × 720. Full external replay finished at 04:45:48. |
| Not checked and why | No configured storage limit. Did not exhaust disk, wait 30 days, permanently delete files, use a physical phone or deliver external email. |

## Run log

Evidence is local in recordings/personas/P10/. Screenshot sets use 1440 × 900 and 360 × 780 with light and dark preferences. Both use the light palette. Times are PST. Registration used the development bridge from 4174 to the account preview unless otherwise noted.

| Time | Act | Observation and decision | Evidence or issue |
| --- | --- | --- | --- |
| 2026-12-20 PST | Setup | Fresh local profile. Reuse running services. | recordings/personas/P10 |
| 04:45:16 | 1 | 04:36:55–04:39:14. Welcome → Upload a recording. #021 preserved the oversized title. Used the shorter one, then added 12 more to the same project across two sessions. See long, events.txt and months.jpg. | local evidence |
| 04:45:16 | 2 | Twelve initially. Enter on Load older videos → thirteenth row → Enter. #022 fixed focus loss and reload. Sampled all 13 players. December 2025 remained selected across refresh. See old and restored-month. | local evidence |
| 04:45:16 | 3 | Checked the old download for contact details first. At 04:43:35 an anonymous viewer retrieved exactly the December 2025 bytes. Make private cut off fresh playback and the media address returned 404. See ada and revoked. | local evidence |
| 04:45:16 | 4 | Storage & trash had nine unique descriptions. #023 made all 13 distinct. Previewed the four-second December 2026 video, moved it to trash and restored it by touch. The old URL stayed closed. See storage, confirmtrash, trash, restore and bytes.json. | local evidence |
| 04:46:38 | 5 | 04:45:04–04:45:06. Requested a reset while signed in elsewhere. Matched the local text and HTML messages, saved the new password and confirmed the earlier session required sign-in on reload. Reopened the old private review as owner. See forgot, reset and expired-session. | local evidence |
| 04:46:38 | 6 | 13 active after recovery. At 04:45:43 keyboard download saved the December 2026 cut. Full independent replay finished at 04:45:48. Signed-out review required sign-in. P01 search, review and download checks passed. Revoked link still closed. See review, outside, isolated and final.jpg. | local evidence |
| 04:48:57 | Check | 04:47–04:48. Rechecked the unlisted label after closing Review. #024 fixed the stale Private label on older rows. The approved address-free clip alone read Public until revocation. All 13 verified private again. | local evidence |

### December 20, 2026 · [Shared screen retests](remaining-eights.md)

- [Reviewing a proposal or choosing an existing recording](issues/065-recording-review.md)
- [Knowing where a recording goes and how to return](issues/066-recording-recovery.md)
- [Recovering the correct recording](issues/068-storage-recovery.md)

### December 20, 2026 · [9/9 follow-up](nine-by-nine.md)

- [Choosing a workspace, starting and replaying](issues/076-workspace-entry-points.md)
- [Following account emails](issues/077-account-link-focus.md)
- [Finding a recent take from Home or a scenario](issues/078-home-and-overview.md)
- [Reviewing changes and finding a scene](issues/079-long-comparisons.md)
- [Checking an import, comparing versions and downloading](issues/086-editing-progress.md)
