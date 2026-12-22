# ItsaDemo! documentation

**Start with [the handoff](HANDOFF.md).** This folder is the guide for a developer or coding agent taking over the workspace. It describes the state on December 14, 2026. Commands assume PowerShell at the ItsaDemo project root.

| What you need | Read |
| --- | --- |
| Customer journey, release checks and open launch decisions | [Launch readiness](LAUNCH-READINESS.md) |
| Test ItsaDemo as a customer, from first visit to a playable download | [Persona tests](personas/README.md) and [screen ratings](personas/rating.md) |
| First session, verified baseline, immediate priorities and open decisions | [Handoff](HANDOFF.md) |
| Hosted Studio, mobile recording, managed workers and paired CLI devices | [Platform](PLATFORM.md) and [local runner preview](../platform/README.md) |
| Product intent, identity, design assets and deferred broadcasting idea | [Product and brand](PRODUCT.md) |
| Workspace navigation, scenario editing, interaction rules and local verification | [Studio design](DESIGN.md) |
| List the assistant connection in Claude, ChatGPT and other AI stores | [AI stores](AI-STORES.md) |
| Author scenarios in a signed-in Chrome or Edge tab | [Browser extension](BROWSER-EXTENSION.md) |
| Local setup, smoke tests, troubleshooting and release checks | [Development](DEVELOPMENT.md) |
| How a script becomes an MP4 and which code owns each step | [Architecture](ARCHITECTURE.md) |
| Scenario format, switches, review profiles, run evidence and batches | [CLI and scenarios](SCENARIOS.md) |
| Chrome profiles, sign-in choices, popup behavior, masking and incident recovery | [Capture and privacy](CAPTURE.md) |
| What happened on the five social networks, four deliverables and outstanding evidence | [RocketEase pilot](ROCKETEASE.md) |
| Local files, edit decisions, rebuilding and checking the package | [Editing and delivery](EDITING.md) |
| Why decisions were made and suggested engineering work | [Decisions and backlog](DECISIONS.md) |

## Two ways to begin

**Work on the product.** Open [the CLI entry point](../bin/itsademo.js), read [the local example](../examples/onboarding.yaml) and run `npm test`. For the original operator guide and detailed flags see [the root README](../README.md).

**Continue the pilot.** Start with the [local review player](../recordings/review/index.html) and [status by provider](ROCKETEASE.md). The player is generated. Make changes in [review/player.mjs](../review/player.mjs) and [review/assemble.mjs](../review/assemble.mjs). Publishing, signing in and recording are separate from offline assembly.

## Portability

Paths beginning with `recordings/` point to local, ignored files. They may be absent on another computer. The full source directory, its assets and the lockfile are required to develop the CLI. The review ZIP suffices to watch the four drafts. Re-editing requires the original takes and the source fingerprint file. Never move a signed-in Chrome profile into the project.

Keep this index stable. Update the handoff and pilot ledger when work changes, and reconcile the [review guide](../review/README.md), [roadmap](../ROADMAP.md) and player when a new cut ships.
