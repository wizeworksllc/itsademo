# P09 — Malik Ali · Relay Developer Education

**Status:** done locally\
**Run:** 2026-12-20 · 97f4eff with local changes\
**Path:** Blank · public cloud and batch

## Account

| Field | Value |
| --- | --- |
| Local email | `p09.malik@itsademo.test` |
| Password | Generate privately per [rulebook](CLAUDE.md) |
| Account and workspace IDs | p86miUlTmCIvtvDzmaYmTSzUbXcIQ2BT · 8be7d640-04c6-47d9-904d-cafd24d76b42 (owner) |
| Project and local route without secrets | 1a27333a-a594-479e-8c45-4c83c330bf8c · 4186/workspace → HTTPBin Production |
| Profile, build, device and timezone | Isolated Chrome · Windows · PST · 97f4eff plus local fixes |

## The person and the business

Malik, 31, he/him, teaches 45 developers per week and writes browser automation. His release checklist has two related lessons. He fears a stale version or an unreviewed action will run twice.

**Why today?** “Record two public lessons while I work elsewhere, and let me repair the second without repeating the first.”

**Onboarding choices.** Start with a blank scenario, using the live public browser configuration. Register HTTPBin as Production in Applications. Use the read-only UUID exercise only. No personal credentials or external writes.

## Data

Use these exact inputs in the controlled test environment. Use https://httpbin.org/ and the visible **Dynamic data**, **/uuid**, **Try it out**, **Execute** controls. Name the scenarios **Relay · Locate UUID** and **Relay · Read the response**. Compare with [the reference](../../platform/examples/live-uuid.json) after the unaided attempt. The GET returns a different identifier on each run.

## Deliverable inventory

- [x] Two private clips, one for endpoint discovery and one for the generated response, with matching job history.
- [x] An editable corrected version and an ordered combined lesson if the UI permits cross-scenario assembly. Otherwise deliver the two individually titled files and document the boundary.
- [x] Keep the source, confirm the intended audience and play the downloaded MP4 outside Workspace. Record the file location and duration.

## Acts

### Act 1 — Map the site

I add the application and investigate the starting point for a blank lesson. I inspect allowed connections before opening the live browser.

**Done when** only the intended public origin is targeted and opening the editor did not run the scenario.

**Outcome** HTTPBin Production. Checked Manage site connections. No additional domains. Empty draft started no job.

### Act 2 — Author the short lesson

I choose Dynamic data and /uuid visually. I test one action and then the remainder.

**Done when** the live browser and log show the chosen range without a recorded video.

**Outcome** Selected Dynamic data and /uuid in the cloud canvas. Reset, tested the second step alone then Run from here on the third. Both passed at 04:32:01 and 04:32:03. Closed preview. Compared with reference and added holds.

### Act 3 — Break the long lesson

I author the second path through Execute. I deliberately select the wrong visible target, save a version and open an earlier one as a draft.

**Done when** I can compare prior steps, correct the missing target and see the new saved version.

**Outcome** Saved working response v2, changed Execute to Execute missing in v3. Open as draft v2 → Save became v4 with the working button. Never submitted the broken action.

### Act 4 — Review before running

I select both scenarios in the library. I read the review including scope and cost, then cancel.

**Done when** nothing has been queued and both drafts remain available.

**Outcome** Keyboard selection of two, reviewed 2 and 4 clicks or inputs on the same origin. Escape left no active job.

### Act 5 — Record both

I select only the two reviewed lessons and explicitly confirm the read-only batch. I visit Queue and return by scenario.

**Done when** each job can be traced to the correct scenario and version. Any failure can be isolated without repeating the successful job.

**Outcome** Confirmed both at 04:33:27. Queued together, Locate first. Both finished. Reload lost queue (#019) then preserved both rows after repair.

### Act 6 — Check the response

I review and download each file, then look for a way to combine them. I check readability at normal speed.

**Done when** a developer can find the endpoint and read the returned UUID. The output never promises a fixed value.

**Outcome** Both private reviews downloaded. Only one source per scenario in Combine videos (#020). Joined the ordered lesson locally. HTTP 200 and changing UUID visible in response.

## What only this persona proves

Manual scenario, live public browser, batch and restore.

## Standing checks

Work these into the acts. Record what actually happened alongside each check. Use only controlled local accounts for isolation.

| Check | Try this | Outcome |
| --- | --- | --- |
| Wrong moves | Use a nonexistent target, restore an older draft and cancel the batch confirmation. | Saved missing button, restored previous draft, canceled batch. |
| Reload and link | Reload Queue and reopen the completed response review, including while signed out. | Reload retains queue. Reviews reopened, signed out protected. |
| Time boundary | Compare job ordering when two requests start in the same displayed minute. | Both show 04:33 PST. Locate first, response second. |
| Hand calculation | Two selected lessons plus one canceled review yield two requested jobs after confirmation. Compare recorded cloud starts. | 3 starts including the interactive preview. Two captures, no batch duplicates. |
| Recipient | Learner Vic can perform the GET in a fresh session from the videos alone. | Steps reach the UUID body. Read-only GET demonstrated with a real changing value. |
| Keyboard and touch | Select both rows and reach the batch confirmation with the keyboard. Check the queue on touch. | Space on both checkboxes, Enter on batch. Checked queue in touch-enabled session. |
| Isolation | Search Atlas and follow P08’s private editor link. | No Atlas search results or foreign editor data in the 4175 control. |

## Verification

| Measure | Result |
| --- | --- |
| Completed, interrupted and blocked acts | Six completed. |
| Issues filed, fixed, rechecked or blocked | [019](issues/019-queue-refresh.md), [020](issues/020-combine-scope.md) fixed and repeated. |
| Screens scored and evidence for each width and preference | app, connections, capture, visual, versions, batch, final-queue, fixed-combine. |
| Registration to private download and edited file, including waits | 04:30:13 to 04:34:14 first download. Joined playback finished 04:35:58. |
| First hesitation, assistance and elapsed time at real volume | Used visible controls first then reference for response. Joined locally. |
| Jobs requested, completed and duplicated | 1 canceled preview, 2 complete, zero duplicates. |
| Source and export duration, size and visibility | Locate.mp4 8.5 s 224,178 B and Response.mp4 12.333 s 399,761 B private. Relay.mp4 20.83 s 644,236 B local. |
| Not checked and why | No hosted combined edit across projects. No independent human learner. |

## Run log

Evidence is local in recordings/personas/P09/. Screenshot sets use 1440 × 900 and 360 × 780 with light and dark preferences. Both use the light palette. Times are PST. Registration used the development bridge from 4174 to the account preview unless otherwise noted.

| Time | Act | Observation and decision | Evidence or issue |
| --- | --- | --- | --- |
| 2026-12-20 PST | Setup | Fresh local profile. Reuse running services. | recordings/personas/P09 |
| 04:36:29 | 1 | HTTPBin Production. Checked Manage site connections. No additional domains. Empty draft started no job. | local evidence |
| 04:36:29 | 2 | Selected Dynamic data and /uuid in the cloud canvas. Reset, tested the second step alone then Run from here on the third. Both passed at 04:32:01 and 04:32:03. Closed preview. Compared with reference and added holds. | local evidence |
| 04:36:29 | 3 | Saved working response v2, changed Execute to Execute missing in v3. Open as draft v2 → Save became v4 with the working button. Never submitted the broken action. | local evidence |
| 04:36:29 | 4 | Keyboard selection of two, reviewed 2 and 4 clicks or inputs on the same origin. Escape left no active job. | local evidence |
| 04:36:29 | 5 | Confirmed both at 04:33:27. Queued together, Locate first. Both finished. Reload lost queue (#019) then preserved both rows after repair. | local evidence |
| 04:36:29 | 6 | Both private reviews downloaded. Only one source per scenario in Combine videos (#020). Joined the ordered lesson locally. HTTP 200 and changing UUID visible in response. | local evidence |

## December 20 follow-up on the 8/8 screens

The [screen retest](eight-by-eight.md) revisited these tasks in local browser checks. The original journey, elapsed times and delivery evidence above remain unchanged.

- [Missing website content](issues/045-missing-content.md)
- [Scenario timing, effects and step creation](issues/047-scenario-input.md)
- [Choosing a recording method](issues/052-recording-route.md)
- [Private field visibility after resizing](issues/053-private-focus.md)

### December 20, 2026 · [Shared screen retests](remaining-eights.md)

- [Getting to the right field or control](issues/063-workspace-entry.md)
- [Reviewing a proposal or choosing an existing recording](issues/065-recording-review.md)
- [Knowing where a recording goes and how to return](issues/066-recording-recovery.md)
- [Deciding whether to open a cloud or extension session](issues/067-recording-decisions.md)

### December 20, 2026 · [9/9 follow-up](nine-by-nine.md)

- [Finding a recent take from Home or a scenario](issues/078-home-and-overview.md)
- [Reviewing changes and finding a scene](issues/079-long-comparisons.md)
- [Choosing the right setup command](issues/082-terminal-pairing.md)
- [Starting a private batch, assembling footage and adding a scene](issues/084-scenario-choices.md)
- [Checking a connection and returning to a field](issues/085-preview-controls.md)
