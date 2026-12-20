# ItsaDemo! persona tests

Start with [Nia’s first private walkthrough](01-nia-fieldnotes.md). Can a trainer with no extension, no paired computer and five minutes to spare get a useful video without asking for help?

All ten fictional customers completed their local journeys on December 20, 2026. Each has a separate account, a run log and a playable video. The first pass uncovered 24 issues. Release testing caught [one more](issues/025-linked-tab.md). The [remaining 59 screens](remaining-screens.md) led to two additional fixes merged in PR 33. The [lowest-rated screens](lowest-rated.md) pass covers 13 existing screens and one new expanded viewer. The [screen register](rating.md) now covers 134 surfaces including Add environment. The [above 9 follow-up](lowest-rated.md#above-9-for-both-design-and-ease) documents the checks behind the new target.

The [55-screen retest](eight-by-eight.md) covers every screen previously at 8/8. It links each result to its original observation and local evidence.

The [next 42 screens](remaining-eights.md) each had an 8 on at least one measure. After individual local retests, 18 more cleared the target, bringing the total to 55.

The [40-screen retest](nine-by-nine.md) covers every screen then at 9/9. All 134 screens are at least 9 on both measures. The number at 10/10 rose to 74.

## Run order

Read [the rulebook](CLAUDE.md) and [environment notes](discovery.md) before opening a customer file. Follow the customer’s first choice. Log where they hesitate, what they try next and whether they finish. A run should leave a usable MP4, an updated customer log, evidence in the [screen register](rating.md) and a file in [issues](issues/) for each defect. Fix defects as they are found and repeat the original step.

| Run | Customer | Organization | Primary path | Status |
| --- | --- | --- | --- | --- |
| P01 | [Nia O’Connor](01-nia-fieldnotes.md) | Fieldnotes Training | First visit · no paired devices | done locally |
| P02 | [Júlia Mendes](02-julia-luz.md) | Luz Café | Phone · existing portrait footage | done locally |
| P03 | [Tomás Ibarra](03-tomas-bici.md) | Bici Norte | Extension · capture and replay | done locally |
| P04 | [Priya Raman](04-priya-meridian.md) | Meridian Enablement | Cloud · protected start | done locally |
| P05 | [Avery Chen](05-avery-cedar.md) | Cedar Planning | Phone request · paired desktop browser | done locally |
| P06 | [Dóra Varga](06-dora-forge.md) | Forge Instruments | CLI device · internal application | done locally |
| P07 | [Marcus Bell](07-marcus-harbour.md) | Harbour School | Example · branded video editing | done locally |
| P08 | [Léa Nguyen](08-lea-bureau.md) | Bureau Atlas | Local project · import and script | done locally |
| P09 | [Malik Ali](09-malik-relay.md) | Relay Developer Education | Blank · public cloud and batch | done locally |
| P10 | [Elise Müller](10-elise-archive.md) | Nordlicht Archive | Returning owner · volume and recovery | done locally |

## Local videos

The final files below passed a full decode. Keep them under the ignored `recordings/personas/` folder. The adjacent browser profiles and test mail must stay private.

- `P01/Fieldnotes-guide.mp4` · 8.967 s
- `P02/Luz · Retirada sem fila.mp4` · 10 s
- `P03/Bici.mp4` · 11.3 s
- `P04/Meridian.mp4` · 25.633 s
- `P05/Cedar.mp4` · 9.533 s
- `P06/Forge.mp4` · 6.9 s
- `P07/Harbour.mp4` · 15.367 s
- `P08/long/Atlas.mp4` · 29.7 s
- `P09/Relay.mp4` · 20.833 s
- `P10/Nordlicht.mp4` · 4.033 s

## Why these ten

The first decision is often where the footage comes from. Pairing, private sign-in, action capture, saved edits and access can change both the experience and the result. Each row owns a different question.

| Run | Unique evidence |
| --- | --- |
| P01 | Verified first private download via tab sharing |
| P02 | Portrait footage without a scenario recording |
| P03 | Capture editable actions, replay ranges and pause for sign-in |
| P04 | Private cloud start and session recovery |
| P05 | Phone request and browser approval, expiry and cancellation |
| P06 | Local-only origin and CLI delivery boundary |
| P07 | Brand versions, mixed tracks and masked copy |
| P08 | Browser library to account handoff, missing media, repeatable script |
| P09 | Manual scenario, live public browser, batch and restore |
| P10 | 13 takes, trash, unlisted revocation and account recovery |

P01 establishes the full signup and delivery baseline. P02 deliberately skips recording altogether. P03–P06 vary which browser acts and who approves it. P07–P09 test the life of a project across versions, tools and runs. P10 needs history and a returning owner. Later runs should spend most of their time on their own work. Repeated signup problems warrant rechecking the baseline.

## Evidence and limits

The [generated register](rating.md) starts with 132 screens, panes and distinct interaction states. Check it with `node docs/personas/inventory.mjs`. Unvisited or incompletely observed screens keep a dash. The [launch checklist](../LAUNCH-READINESS.md) is separate. A local pass cannot certify production.

- The first-download target is five minutes. Include verification and all waits. Record physical devices and emulated layouts separately.
- The local website and account Workspace use different ports. The production redirect, real mail receipt, Google sign-in, live store update and physical phone behavior require separate evidence.
- No replay of customer operations, real publishing, paid infrastructure, production quota exhaustion or permanent deletion. No invitation role or paid tier to select in the current flow. Ten journeys do not establish load capacity.
- The CLI and MCP can supply scenarios. P08 covers project portability. Hosted MCP authorization, external assistant behavior, every checkpoint provider and Safari distribution remain outside these runs.
- Record the presence of the correct screen independently of the video. Check the finished file in a separate player and the intended recipient’s access.
