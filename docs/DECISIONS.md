# Decision history and engineering backlog

## Decisions already made

| Decision | Why it matters |
| --- | --- |
| CLI first, with branding established early | The user wants a working recorder and consistent identity before expanding into a hosted UI. Use the supplied assets. |
| Live recording of public sites is required for hosted launch | Authors must be able to record both anonymous and authenticated workflows without installing the CLI. Public describes network reachability. A login requirement does not make an app internal. See the [launch requirements](PLATFORM.md#cloud-recording-launch-requirements). |
| Plain scripts with strict fields | Reviewable YAML and JSON make actions repeatable. Validation catches misspellings before a browser opens. A valid scenario can still perform irreversible actions. |
| Five independent presentation switches | Different audiences need different footage. A review may need a full browser and real URL while a tour may use voice and embedded camera moves. |
| Show dropdown selection | A sudden value change looked unnatural. Use Chromium’s in-page picker when available and keep direct selection available for privacy or compatibility. |
| Separate standard Chrome from automation | Google authentication failed in an automation-controlled window. The operator uses a dedicated standard Chrome profile for real decisions. Automated recordings can reuse the session later. |
| Keep private checkpoints and real authorization separate | A callback stopped by the scripted guard is an intentional partial flow. A real grant and return must be supervised. |
| Treat completed production actions as evidence | A video can fail after publication. Verify external state and reuse footage. Never create a second public action merely to reconstruct a missing file. |
| Review profiles are checklists, not policy | Each built-in profile cites official pages and the date they were read. Machine checks cover only what the script proves. Screen details stay with the operator. |
| Batches validate everything first and need `--live` for real sites | A batch can repeat irreversible actions. Stop on the first failure by default. |
| Reload waits are bounded | `reload` reloads only inside one step's timeout and reports how many tries it made. A missing result still fails the take. |
| Pick duplicate names by value | Channel order in RocketEase Analytics changed between December 14 and 15. `value` uses the option's channel ID and still checks the label. |
| Outcomes lock before acting | The lock is written before the click, so a crash mid-click still blocks a repeat. This replaces the hand-written `.lock` files in the review scripts. |
| `join` keeps evidence links | A joined file lists each clip's hash and its own evidence, so a reviewer can trace every chapter to a recorded run. Clips with a caption track are refused, not silently dropped. |
| Defer broadcast work | The user wants to preserve the idea. Discovery can follow a reliable recording workflow. See [the roadmap](../ROADMAP.md). |

## Suggested next engineering work

These are proposals, not existing commands or committed product requirements.

1. **Exercise native controller transitions.** Shipped December 15, 2026: the window choice and the pause rules are pure code inside the controller, tested through `Supervised.exe --choose` and `--session`. A smoke run on example.com recorded, paused when Chrome closed and wrote the events. Still open: an automated on-screen run, which would take focus from the person using this shared machine.
2. **Select channels by stable identity.** Shipped December 15, 2026: `select` accepts `value`. The RocketEase review scenarios use channel IDs.
3. **Extend run evidence to external outcomes.** Shipped December 15, 2026: `outcome` and `confirms`, with locks, `confirmed`/`unknown`/`not-run` states and a batch stop on `unknown`. `receipt: link` keeps a public link in full and an app link only as origin and SHA-256.
4. **Separate reusable capture from pilot edits.** The offline review script currently knows filenames, mask rectangles and checklist indices. Stable chapter identifiers, a validated edit plan and a preflight for missing sources would reduce manual errors. Keep immutable original footage.
5. **Make repeatable recordings easier to review.** Consider locally generated contact sheets with masks, accessible captions and a report of changed scenes. Keep unreviewed previews private. Evaluate batch recording first on read-only local fixtures.

## Findings that belong to RocketEase

Treat these as observations or hypotheses to verify in the sibling application. No fix to RocketEase is implied by a change here.

- Shared first comments were unreliable. The local [composer field](../../rocketease/apps/platform/components/composer/primary-content.tsx) writes a shared override, while [draft serialization](../../rocketease/apps/platform/components/composer/use-composer.ts) reads channel overrides. Reopen a safe draft to compare persistence. The production UI has differed from this checkout, including its title field selector.
- A Published receipt proves post delivery. Check the comment separately. [Meta](../../rocketease/packages/providers/src/meta/publish.ts) and [LinkedIn](../../rocketease/packages/providers/src/linkedin/publish.ts) handle comment failures separately. The [YouTube adapter](../../rocketease/packages/providers/src/youtube/client.ts) disables the first-comment capability. The completed YouTube test used the channel’s public watch page.
- A small LinkedIn upload was rejected after submission. Check per-channel media constraints before a multi-destination publish. The [YouTube publisher](../../rocketease/packages/providers/src/youtube/publish.ts) defaults immediate uploads to public when no visibility setting is supplied. Never infer private visibility from the absence of a selector.
- Meta’s [webhook worker](../../rocketease/apps/platform/worker/handlers/webhook-process.ts), [scheduled polls](../../rocketease/apps/platform/lib/engagement/schedule.ts) and open client view are separate concerns. Trace each before attributing a stale Inbox to webhook failure. The [quiet-channel polling cadence](../../rocketease/apps/platform/lib/engagement/cadence.ts) can explain a delay without proving its cause.
- YouTube showed Healthy while historical metrics were absent. Channel authentication, report ingestion and date filters need separate checks. The observed report initially excluded the upload date.

## Update discipline

When a proposal ships, record the behavior and verification in the appropriate guide. Keep provider observations dated and distinguish a missing screen from an explicit rejection. Do not promote these local findings to claims about current provider policy.
