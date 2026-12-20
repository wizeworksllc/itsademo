# P04 — Priya Raman · Meridian Enablement

**Status:** done locally\
**Run:** 2026-12-20 · 97f4eff with local changes\
**Path:** Cloud · protected start

## Account

| Field | Value |
| --- | --- |
| Local email | `p04.priya@itsademo.test` |
| Password | Generate privately per [rulebook](CLAUDE.md) |
| Account and workspace IDs | wAmxuy2mpikMg9rVwteTWy6KgKE6WO2k · 894c0b77-3bbd-45ae-9024-8211964d338e (owner) |
| Project and local route without secrets | ab1fb0f4-fce0-4e00-a659-dc292514f9b1 · 4186/workspace → Recordings |
| Profile, build, device and timezone | Isolated Chrome · Windows · PST · 97f4eff plus local fixes |

## The person and the business

Priya, 46, she/her, runs compliance training for 85 associates. She knows reporting tools but cannot install browser add-ons. Her biggest concern is a reviewer seeing a password or another account’s data.

**Why today?** “Show the authenticated catalog, and prove the login is off camera.”

**Onboarding choices.** Import a scenario in the local live public browser configuration. Use [the protected store walkthrough](../../platform/examples/live-store.json) with the public training login. No extension or local pairing.

## Data

Use these exact inputs in the controlled test environment. Use **Meridian · Catalog audit** with https://www.saucedemo.com/inventory.html. Expect **Products**, **Sauce Labs Onesie**, then **Sauce Labs Bike Light**. Keep all credentials out of the file. Use the default private audience.

## Deliverable inventory

- [x] An account-based scenario that starts on the authenticated inventory page.
- [x] A private walkthrough with correct 1st product after sorting, readable detail and no sign-in or expired session frames.
- [x] Keep the source, confirm the intended audience and play the downloaded MP4 outside Workspace. Record the file location and duration.

## Acts

### Act 1 — Review the incoming file

I open the file for review and inspect the starting URL. I save a named copy and check the available methods.

**Done when** the protected URL is unchanged and no login starts during import.

**Outcome** Imported a named copy of live-store.json. No sign-in or recording began. The editor lists 14 steps. Choose settings says 19 (#009). Private was selected.

### Act 2 — Check the wrong start

I open private preview and check the start page before signing in. I read what I need to fix.

**Done when** the incorrect login page cannot pass as the requested inventory and the camera remains off.

**Outcome** Keyboard Check start page rejected the redirect to login. “The starting page redirected or still shows a sign-in field.” Capture off stayed visible.

### Act 3 — Let the session expire

I leave the preview idle beyond its stated limit. I reopen the scenario.

**Done when** the expired attempt has no footage and the new browser has no previous session.

**Outcome** At 0:17 remaining the camera was off. The timer ran out, Videos stayed at 0 and the editor blamed changes in the application (#010). Opened and canceled a fresh login, then started a third private browser.

### Act 4 — Sign in privately

I use the training login with keyboard navigation. I check focus visibility, verify Products, then authorize the private recording.

**Done when** the camera begins only after confirmation on the correct site and page.

**Outcome** The corrected dialog matched all 14 authored steps and still required approval for three inputs. Used Next field at 360 px, keyboard and the highlighted fields. Verified Products before accepting. Left the queue for Home during scene 1.

### Act 5 — Return to the result

I leave the queue and return from the completion message. I compare the first frame and the emailed still.

**Done when** the still and actual take exclude the sign-in page and the private review requires authentication.

**Outcome** Returned from the local recording email. The embedded still and the first scene show Products. Signed out and reloaded in an isolated browser, which showed only sign-in.

### Act 6 — Deliver the audit

I download and view the MP4 from the start. I verify the product order against the script.

**Done when** the reviewer sees a complete catalog lesson and the failed attempt was never merged in.

**Outcome** Downloaded Meridian.mp4, watched to completion outside Workspace. Products → Onesie first → $9.99 Bike Light → catalog. No login or stale-session content.

## What only this persona proves

Private cloud start and session recovery.

## Standing checks

Work these into the acts. Record what actually happened alongside each check. Use only controlled local accounts for isolation.

| Check | Try this | Outcome |
| --- | --- | --- |
| Wrong moves | Check the start too early, let preview expire, cancel one new preview before signing in. | Rejected early check, timed out, canceled the next preview, opened a fresh one. |
| Reload and link | Reopen the private review from mail and reload it signed out. Never log the secret link. | Local completion link reopened. Reload in signed-out context required authentication. |
| Time boundary | Observe the timer just before and just after the three-minute preview boundary. | Capture off through 0:17 remaining. No media after three minutes. |
| Hand calculation | Expired preview + canceled preview + successful recording = one playable source. Count charged starts separately. | Three charged starts on the main run, one playable source. A fourth preview expired at 03:51:42 with no video and the corrected sign-in guidance. |
| Recipient | Reviewer Gia sees only the downloaded catalog. Verify a separate signed-out session cannot use the mail link. | Gia saw the same Products page as the inline still. |
| Keyboard and touch | Complete the start-page check with keyboard only. Try the field navigation controls at 360 px. | Keyboard field selection and start confirmation. Narrow layout showed the selected username field. |
| Isolation | Search Bici and try P03’s review from this account. | Separate local Priya control on 4175 could not search Bici or access the real P03 review. Dedicated 4186 service has an independent test database. |

## Verification

| Measure | Result |
| --- | --- |
| Completed, interrupted and blocked acts | 6 locally complete. |
| Issues filed, fixed, rechecked or blocked | [009](issues/009-cloud-step-count.md) fixed. [010](issues/010-expired-preview.md) checked against expired job in Production queue. |
| Screens scored and evidence for each width and preference | front, bridge, signup, login, verify, welcome, import, editor, methods, options, early, ready, queue, requeue, review. |
| Registration to private download and edited file, including waits | 03:42:16 to 03:47:43 (5:27) including intentional expiry, canceled start, fixes and verification. No edit requested. |
| First hesitation, assistance and elapsed time at real volume | Confirmed one training catalog with 14 authored steps. Keyboard focus worked. Separate local recording preview on 4186 using Docker and an isolated test database. |
| Jobs requested, completed and duplicated | Main test had one failed preview, one cancel and one completed job. No duplicate recording. |
| Source and export duration, size and visibility | Meridian.mp4 1,748,643 bytes, 25.633 s, silent private 1440 × 810. Full replay finished 03:48:09. |
| Not checked and why | Physical phone, live hosted service, real inbox and multi-workspace switch not checked. |

## Run log

Evidence is local in recordings/personas/P04/. Screenshot sets use 1440 × 900 and 360 × 780 with light and dark preferences. Both use the light palette. Times are PST. Registration used the development bridge from 4174 to the account preview unless otherwise noted.

| Time | Act | Observation and decision | Evidence or issue |
| --- | --- | --- | --- |
| 2026-12-20 PST | Setup | Fresh local profile. Reuse running services. | recordings/personas/P04 |
| 03:43:11 | 1 | Imported a named copy of live-store.json. No sign-in or recording began. The editor lists 14 steps. Choose settings says 19 (#009). Private was selected. | local evidence |
| 03:43:11 | 2 | Keyboard Check start page rejected the redirect to login. “The starting page redirected or still shows a sign-in field.” Capture off stayed visible. | local evidence |
| 03:47:42 | 3 | At 0:17 remaining the camera was off. The timer ran out, Videos stayed at 0 and the editor blamed changes in the application (#010). Opened and canceled a fresh login, then started a third private browser. | local evidence |
| 03:47:42 | 4 | The corrected dialog matched all 14 authored steps and still required approval for three inputs. Used Next field at 360 px, keyboard and the highlighted fields. Verified Products before accepting. Left the queue for Home during scene 1. | local evidence |
| 03:48:34 | 5 | Returned from the local recording email. The embedded still and the first scene show Products. Signed out and reloaded in an isolated browser, which showed only sign-in. | local evidence |
| 03:48:34 | 6 | Downloaded Meridian.mp4, watched to completion outside Workspace. Products → Onesie first → $9.99 Bike Light → catalog. No login or stale-session content. | local evidence |

### December 20, 2026 · [Shared screen retests](remaining-eights.md)

- [Reviewing a proposal or choosing an existing recording](issues/065-recording-review.md)
- [Deciding whether to open a cloud or extension session](issues/067-recording-decisions.md)

### December 20, 2026 · [9/9 follow-up](nine-by-nine.md)

- [Checking a connection and returning to a field](issues/085-preview-controls.md)
