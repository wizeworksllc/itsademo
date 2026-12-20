# P03 — Tomás Ibarra · Bici Norte

**Status:** done locally\
**Run:** 2026-12-20 · 97f4eff with local changes\
**Path:** Extension · capture and replay

## Account

| Field | Value |
| --- | --- |
| Local email | `p03.tomas@itsademo.test` |
| Password | Generate privately per [rulebook](CLAUDE.md) |
| Account and workspace IDs | xNd58n2arfcrzgF220fO6fjWQ3bLSAHX · 8bee82ac-6787-4bf7-a676-26e9e1b6f79f (owner) |
| Project and local route without secrets | 3eb7702e-5626-4cb3-8bbe-8db075131a72 · 4175/workspace → Recordings |
| Profile, build, device and timezone | Isolated Chromium with recorder 0.5.6 plus local fix · Windows · PST · 97f4eff plus local fixes |

## The person and the business

Tomás, 44, he/him, manages six bike shops and updates 14 catalog lessons quarterly. He is an experienced browser user who has never written a selector. He worries that recording steps will film his password.

**Why today?** “I want to teach new hires to sort by price and open the light without adding it to the cart.”

**Onboarding choices.** Capture my actions in a disposable Chrome profile with the current recorder. Use the public SauceDemo training site and its public sample login privately. Do not use a personal account.

## Data

Use these exact inputs in the controlled test environment. Start https://www.saucedemo.com/ with **Bici · Light under $10**. Use **Products**, **Price (low to high)**, **Sauce Labs Bike Light**, **$9.99** and **Back to products**. [Private sign-in example](../../platform/examples/browser-sign-in.itsademo.json) is a reference for diagnosis after an attempt.

## Deliverable inventory

- [x] Reusable steps including a private login boundary, visible dropdown choice and product detail.
- [x] One private extension video with correct scene timing and no sign-in frames. The cart stays unchanged.
- [x] Keep the source, confirm the intended audience and play the downloaded MP4 outside Workspace. Record the file location and duration.

## Acts

### Act 1 — Connect only my tab

I open the training page and link it for capturing actions. I check the mode before I navigate.

**Done when** the chosen tab and purpose are explicit and no MP4 exists yet.

**Outcome** Canceled linking once, then chose Capture actions in the recorder for www.saucedemo.com. Workspace showed “Capturing actions in your tab” and Videos 0. No login performed while linked in capture mode.

### Act 2 — Leave a private gap

I add a private sign-in boundary and follow the capture-off instructions before login. I resume only on Products.

**Done when** the action list, saved script and evidence omit the login values.

**Outcome** Used Pause before public training login. Resumed on Products. Replaced the starter wait with Sign in privately. Script after reload contained only the boundary, the option and the item click.

### Act 3 — Teach the path

I sort, open the light and review what was captured. I drop an accidental extra navigation before saving.

**Done when** the choice and product click survive reopening as editable steps.

**Outcome** Programmatic selection was ignored. Native keyboard selection recorded the intermediate sort and Price (low to high). Removed the intermediate choice and Back to products. Saved and reopened both steps.

### Act 4 — Rehearse a correction

I choose the wrong sort, correct it, run just that step, then run from the selected step with the catalog open.

**Done when** each rehearsal starts where expected and no recording job or cart change occurs.

**Outcome** Replaced a high-to-low label with Price (low to high). Confirm and run changed the catalog to low first with one step. Run from here completed 2 of 2 on the $9.99 light. No purchase or video.

### Act 5 — Make a separate video

I run the full scenario for video, handling the private boundary again. I approve private upload only after review.

**Done when** one take returns to Videos and the menu opening and choice are visible.

**Outcome** The first review check closed too early. A second take proved a missing final hold (#008). Discarded short results. Reviewed the corrected 11.307 s file before approving one private render. Eight steps passed, cart count zero.

### Act 6 — Check what a trainee sees

I jump to the sort and detail moments, download and inspect the frames around sign-in.

**Done when** the jumps land on the corresponding actions and the MP4 has no login, pickers or editor controls.

**Outcome** Reopened Videos and navigated to Select by keyboard and Click by touch. The private render decoded and played independently. No login, picker or editor pixels seen.

## What only this persona proves

Capture editable actions, replay ranges and pause for sign-in.

## Standing checks

Work these into the acts. Record what actually happened alongside each check. Use only controlled local accounts for isolation.

| Check | Try this | Outcome |
| --- | --- | --- |
| Wrong moves | Cancel linking, capture an accidental Back, replace a high-to-low sort. | Canceled, removed Back and corrected the sort. |
| Reload and link | Refresh the saved Bici editor and reopen the review address signed in and out. | Saved script reopened. Review reloaded. Signed-out window required login. |
| Time boundary | Compare the last captured frame before sign-in with the first after an intentional 15 s private wait. | First step private, so no preceding frame. Capture off 03:39:01 through 03:39:17. First frame Products. |
| Hand calculation | Two rehearsals plus one approved video yield one video. A $10 ceiling leaves $0.01. | Two rehearsals, one submitted job, $0.01 below ceiling. |
| Recipient | Trainee Ren finds the light by following the file without being shown a password. | Ren simulation saw menu, choice and detail at normal speed. |
| Keyboard and touch | Navigate to Videos and seek the price step by keyboard, then touch. | Keyboard Select 2.675 s, touch Click 6.294 s. |
| Isolation | Search Luz and open P02’s private original as Tomás. | Luz absent from search. Original link unavailable and media controls absent. |

## Verification

| Measure | Result |
| --- | --- |
| Completed, interrupted and blocked acts | 6 complete after retries. |
| Issues filed, fixed, rechecked or blocked | [008](issues/008-extension-tail.md) fixed and verified in the first affected persona. |
| Screens scored and evidence for each width and preference | See rating.md and front, bridge, login, signup, verify, welcome, new, editor, link, capture, paused, reviewsteps, script, rehearse, off, recorder, videos and review. |
| Registration to private download and edited file, including waits | 03:32:44 to corrected local download 03:39:32 (6:48), private Workspace 03:40:24 (7:40) including repair. No edits requested. |
| First hesitation, assistance and elapsed time at real volume | Native keyboard worked after simulated selection failed. Script split into three named scenes. |
| Jobs requested, completed and duplicated | 1 completed, private. Zero cloud browser starts. |
| Source and export duration, size and visibility | fixed.mp4 539,863 bytes, 11.307 s. Bici.mp4 421,037 bytes, 11.300 s, silent 1440 × 900. |
| Not checked and why | Physical device, production, additional workspace and external mail not checked. Native popup not scored without full width and theme matrix. |

## Run log

Evidence is local in recordings/personas/P03/. Screenshot sets use 1440 × 900 and 360 × 780 with light and dark preferences. Both use the light palette. Times are PST. Registration used the development bridge from 4174 to the account preview unless otherwise noted.

| Time | Act | Observation and decision | Evidence or issue |
| --- | --- | --- | --- |
| 2026-12-20 PST | Setup | Fresh local profile. Reuse running services. | recordings/personas/P03 |
| 03:33:25 | 1 | Canceled linking once, then chose Capture actions in the recorder for www.saucedemo.com. Workspace showed “Capturing actions in your tab” and Videos 0. No login performed while linked in capture mode. | local evidence |
| 03:34:49 | 2 | Used Pause before public training login. Resumed on Products. Replaced the starter wait with Sign in privately. Script after reload contained only the boundary, the option and the item click. | local evidence |
| 03:34:49 | 3 | Programmatic selection was ignored. Native keyboard selection recorded the intermediate sort and Price (low to high). Removed the intermediate choice and Back to products. Saved and reopened both steps. | local evidence |
| 03:35:28 | 4 | Replaced a high-to-low label with Price (low to high). Confirm and run changed the catalog to low first with one step. Run from here completed 2 of 2 on the $9.99 light. No purchase or video. | local evidence |
| 03:41:49 | 5 | The first review check closed too early. A second take proved a missing final hold (#008). Discarded short results. Reviewed the corrected 11.307 s file before approving one private render. Eight steps passed, cart count zero. | local evidence |
| 03:41:49 | 6 | Reopened Videos and navigated to Select by keyboard and Click by touch. The private render decoded and played independently. No login, picker or editor pixels seen. | local evidence |

## December 20 follow-up on the 8/8 screens

The [screen retest](eight-by-eight.md) revisited these tasks in local browser checks. The original journey, elapsed times and delivery evidence above remain unchanged.

- [Linked tab capture and replay](issues/048-linked-steps.md)
- [Toolbar state and next action](issues/049-toolbar-state.md)
- [Capture status, review and upload](issues/050-capture-review.md)

### December 20, 2026 · [Shared screen retests](remaining-eights.md)

- [Getting back to the linked tab without resuming capture](issues/064-linked-tab-return.md)
- [Reviewing a proposal or choosing an existing recording](issues/065-recording-review.md)
- [Deciding whether to open a cloud or extension session](issues/067-recording-decisions.md)

### December 20, 2026 · [9/9 follow-up](nine-by-nine.md)

- [Linking the intended site and completing a capture](issues/080-captured-inputs.md)
- [Returning to a linked tab and keeping capture paused](issues/081-private-tab-controls.md)
- [Starting a private batch, assembling footage and adding a scene](issues/084-scenario-choices.md)
