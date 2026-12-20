# P06 — Dóra Varga · Forge Instruments

**Status:** done locally\
**Run:** 2026-12-20 · 97f4eff with local changes\
**Path:** CLI device · internal application

## Account

| Field | Value |
| --- | --- |
| Local email | `p06.dora@itsademo.test` |
| Password | Generate privately per [rulebook](CLAUDE.md) |
| Account and workspace IDs | TbeSn7zXyJFJ4xcP7HlT1FGs7AbplVt5 · 4035f27e-eaf0-455c-9d9e-3b9821281f6a (owner) |
| Project and local route without secrets | a3fc72ef-0b94-4f7a-9b77-b8b7c7a7d85b · 4187/workspace and guest loopback 4175 |
| Profile, build, device and timezone | Isolated Chrome, emulated mobile and disposable Linux user with isolated Secret Service · Windows · PST · 97f4eff plus local fixes |

## The person and the business

Dóra, 38, she/her, maintains an internal training site on two lab computers. She can use a terminal and reason about network access. Her employer permits status updates but forbids private training footage leaving the machine.

**Why today?** “My site is on this computer. I need the video and report here, with no cloud copy.”

**Onboarding choices.** Add an application under Local development and create a blank scenario. Use a separate OS test account for CLI pairing. Verify no preexisting device credential before pairing. Set ITSADEMO_PREVIEW_ORIGIN to http://127.0.0.1:4175 for every device command.

## Data

Use these exact inputs in the controlled test environment. Use **Forge · Lab west**, http://127.0.0.1:4174/forma.html, and **Forge · Calibration handoff**. Show Projects for 3 s, open New project and hold 2 s. Stop before creating anything. Use the documented [pairing instructions](../../platform/README.md) with a fresh browser.

## Deliverable inventory

- [x] A machine-local MP4 and its matching run report. Check the status-only entry in Workspace.
- [x] A reusable internal-site scenario with an explicit end before submission, paired access retired.
- [x] Keep the source, confirm the intended audience and play the downloaded MP4 outside Workspace. Record the file location and duration.

## Acts

### Act 1 — Set up my site

I label the loopback site Local development. I build the two holds around New project and inspect the available methods.

**Done when** the local target stays intact and I can identify a computer capable of reaching it.

**Outcome** Applications → Add application → Local development. Created the blank scenario, set the first wait, used Script to set /forma.html, click New project and wait 2 seconds. Reload retained all three steps. Choose computer said “No computer online” and offered Open devices.

### Act 2 — Pair deliberately

I run the CLI pairing command for Forge · Lab west. I decline the first code and confirm a new code only after matching both ends.

**Done when** the correct local account and machine agree on a single pairing.

**Outcome** 04:09:02 declined the first pairing by keyboard. The CLI confirmed refusal. 04:09:08 verified Forge · Lab west and Personal workspace short ID on both sides, left browser dispatch off and typed yes for the second pairing.

### Act 3 — Decline a take

I run the listener and request a recording on the computer. I decline the first terminal prompt.

**Done when** there is a clear refusal state with no footage or surprise retry.

**Outcome** Declined the prompt with Enter. CLI said “No browser opened.” Queue said Declined. Fixed the approval language in #013.

### Act 4 — Keep it here

I request the same scenario with computer-only storage. I confirm the target and approve it once in the terminal.

**Done when** the local browser reaches the form and stops before saving a project.

**Outcome** An approved attempt failed on the read-only lab install (#014). Removed the failed computer pairing and replaced the lab with the repo’s verified Chromium isolation profile. Retried v3 on the same read-only install with the temporary directory fix. Local status was Saved.

### Act 5 — Find the file

I find the MP4 and report at the reported destination. I inspect Workspace from another profile signed into the same account.

**Done when** the file plays locally and Workspace exposes status without a hosted download or thumbnail of the take.

**Outcome** Lab folder contained movie.mp4 and movie.run.json with matching SHA-256. Navigation, pause, click, pause all done. A fresh mobile session saw status only. No thumbnail, download or hosted recording.

### Act 6 — End access

I revoke this test computer and clear its local pairing. I replay the local file after revocation.

**Done when** no new request can reach the retired machine and the saved file is usable.

**Outcome** The dialog implied all saved videos were in Workspace (#015). Corrected it and repeated Revoke access.

## What only this persona proves

Local-only origin and CLI delivery boundary.

## Standing checks

Work these into the acts. Record what actually happened alongside each check. Use only controlled local accounts for isolation.

| Check | Try this | Outcome |
| --- | --- | --- |
| Wrong moves | Decline pairing, decline a custom take, try selecting the retired device. | Declined both prompts. Retired computer unavailable. |
| Reload and link | Refresh the Forge queue during the take, reopen the editor in another window and try signed out. | Reload returned Home with active status and View queue. Editor reopened on mobile, signed out required login. |
| Time boundary | Compare the five-minute code lifetime with the two-minute terminal approval window. | Five minutes for pairing vs two for each recording. Both accepted within seconds. Did not wait out codes. |
| Hand calculation | The two intentional holds total 5 s plus measured action time. Expect zero hosted videos. | 5 s intentional holds plus 1.9 s other timing. Zero hosted videos. |
| Recipient | Lab lead Éva plays the local file from an authorized offline viewer. | Independent 6.9 s local playback after revocation. Ends on empty form. |
| Keyboard and touch | Complete pairing and terminal approval with the keyboard. Check the queue by touch. | Keyboard pairing and terminal decision. Queue by touch. |
| Isolation | Search Cedar and try P05’s private review. Check no other device appears in the Forge list. | Cedar hidden and denied. No outside computer in list. |

## Verification

| Measure | Result |
| --- | --- |
| Completed, interrupted and blocked acts | Six completed after lab repair. |
| Issues filed, fixed, rechecked or blocked | [013](issues/013-computer-approval.md), [014](issues/014-cli-local.md), [015](issues/015-revoke-storage.md) fixed and rechecked. |
| Screens scored and evidence for each width and preference | See rating and lab, blank, script, steps, pair, submit, recovered, otherqueue, fixed-revoke. |
| Registration to private download and edited file, including waits | 04:07:15 to saved by 04:13:53 ≤ 6m38. Offline replay ended 04:15:30. |
| First hesitation, assistance and elapsed time at real volume | First blocker was lab startup. Supplied a temporary OS user and local forwarding. |
| Jobs requested, completed and duplicated | One declined, one failed before capture, one saved locally. No duplicates. |
| Source and export duration, size and visibility | Forge.mp4 · 258,812 bytes · 6.900 s. Original and report in lab/. Silent H.264 with watermark. |
| Not checked and why | Windows credential store not used. No hosted copy or edit requested. |

## Run log

Evidence is local in recordings/personas/P06/. Screenshot sets use 1440 × 900 and 360 × 780 with light and dark preferences. Both use the light palette. Times are PST. Registration used the development bridge from 4174 to the account preview unless otherwise noted.

| Time | Act | Observation and decision | Evidence or issue |
| --- | --- | --- | --- |
| 2026-12-20 PST | Setup | Fresh local profile. Reuse running services. | recordings/personas/P06 |
| 04:08:43 | 1 | Applications → Add application → Local development. Created the blank scenario, set the first wait, used Script to set /forma.html, click New project and wait 2 seconds. Reload retained all three steps. Choose computer said “No computer online” and offered Open devices. | local evidence |
| 04:08:43 | Check | 04:07:22 Cedar search and review denied. Fresh Linux test user reported “This computer is not paired.” The machine’s 4175 loopback forwards only pairing and runner calls to the isolated 4187 service with #011, separate from the existing 4175 database. | local evidence |
| 04:09:18 | 2 | 04:09:02 declined the first pairing by keyboard. The CLI confirmed refusal. 04:09:08 verified Forge · Lab west and Personal workspace short ID on both sides, left browser dispatch off and typed yes for the second pairing. | local evidence |
| 04:15:25 | 3 | Declined the prompt with Enter. CLI said “No browser opened.” Queue said Declined. Fixed the approval language in #013. | local evidence |
| 04:15:25 | 4 | An approved attempt failed on the read-only lab install (#014). Removed the failed computer pairing and replaced the lab with the repo’s verified Chromium isolation profile. Retried v3 on the same read-only install with the temporary directory fix. Local status was Saved. | local evidence |
| 04:15:25 | 5 | Lab folder contained movie.mp4 and movie.run.json with matching SHA-256. Navigation, pause, click, pause all done. A fresh mobile session saw status only. No thumbnail, download or hosted recording. | local evidence |
| 04:15:25 | 6 | The dialog implied all saved videos were in Workspace (#015). Corrected it and repeated Revoke access. | local evidence |

## December 20 follow-up on the 8/8 screens

The [screen retest](eight-by-eight.md) revisited these tasks in local browser checks. The original journey, elapsed times and delivery evidence above remain unchanged.

- [Computer pairing and terminal instructions](issues/051-pair-commands.md)
- [Permissions and early return](issues/058-checkpoint-return.md)

### December 20, 2026 · [Shared screen retests](remaining-eights.md)

- [Getting to the right field or control](issues/063-workspace-entry.md)
- [Knowing where a recording goes and how to return](issues/066-recording-recovery.md)
- [Returning to the private sign-in checkpoint](issues/072-private-checkpoint.md)

### December 20, 2026 · [9/9 follow-up](nine-by-nine.md)

- [Choosing the right setup command](issues/082-terminal-pairing.md)
- [Returning to the controls after private sign-in](issues/087-checkpoint-focus.md)
