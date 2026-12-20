# ItsaDemo! discovery · 2026-12-20

## Customer and promise

“I want to show someone how my website works and update the video when the site changes.” A support lead risks exposing a login, a marketer risks sending an obsolete clip, and an engineer risks replaying a consequential action. The person requesting the recording may have only a phone. The browser doing the work may be elsewhere.

The [homepage](../../web/public/index.html) promises repeatable demos. The [internal launch goal](../LAUNCH-READINESS.md) is a first private, edited, playable download within five minutes of registration. Record elapsed time including verification, setup, queueing, transfer and export. Also record landing-to-download time, first help needed and whether the customer can rerun tomorrow.

## Branches in the product

| Decision | Values and code |
| --- | --- |
| Where to start | Website, capture actions, upload, import, blank and example in [Home](../../platform/desk.mjs). The welcome screen depends on owner, a single untouched sample, no sites or runs and browser-local dismissal. |
| Who runs it | Same-tab extension or paired browser in [devices](../../platform/desk-devices.mjs), paired CLI or cloud in [setup](../../platform/desk-setup.mjs), local tab sharing or file in [website](../../platform/desk-website.mjs). Availability depends on capability and scenario, including the one-page hold. |
| Sign-in | Verified email, optional Google when configured. A target site's login is separate. Compare the extension sign-in step with cloud private preview. Production, Staging and Local development are catalog labels. Network reachability depends on the actual origin. |
| Authoring | [Editor](../../platform/scenario-editor.mjs), captured actions and Script share a definition. An imported draft differs from a raw CLI file. A proposed scenario can also arrive via a review link. |
| Persistence | Device only, uploaded original, assembled export and masked copy. Local library, CLI files and account data have different lifetimes. A public watch link is unlisted. Revocation cannot retract downloaded copies or emailed stills. |
| Identity | Only owner membership is creatable in [the schema](../../platform/migrations/002_platform.sql). Use two separate local owners, a second workspace, and a signed-out viewer. No purchasable tiers or invite roles found in signup. |
| Volume | [Videos](../../platform/catalog.mjs) returns 12 per page. Test 13. Storage usage, trash, expiry and failed jobs have different consequences. |

## First visit

1. Visit the website and use Create a demo. The [deployed redirect](../../deploy/site/nginx.conf) leads to hosted Workspace. The 4174 development site sends that button to the separate local library. Record this difference. On a local hosted run, continue at http://127.0.0.1:4175/workspace and log the manual bridge. No claim about production routing follows from this.
2. Create account, open local verification mail, verify and sign in. [Access](../../platform/access.mjs) maps six modes onto the account form.
3. [First resolution](../../platform/workspaces.mjs) creates Personal workspace, owner membership and Create a project with Brand refresh inside one transaction. Check two tabs yield one result. Background processing comes later.
4. Choose a start, confirm the intended recording method and privacy, then review, edit, export, download and independently play the file. See [launch criteria](../LAUNCH-READINESS.md).

## Inventory

The setup scan found 132 screens, panes and distinct interaction states across the two servers, the extension and CLI checkpoints. [The register](rating.md) is authoritative for current counts. Only seven keys are primary sidebar routes. Auth links, shared players, proposed scenarios, device requests, recording review, video editing and nested tabs need their own entry points. Check actual reachability during runs. No orphan was confirmed from source alone. The old Studio and tools URLs redirect. Exclude the three standalone targets listed in the register, developer harnesses and internal resources.

## Local operation

Reuse existing local services first. Brandon authorized starting missing local services for future runs. No services started during setup. Node 24.16.0 was present. See [operating instructions](CLAUDE.md) for commands.

| Component | Address or port | Start from repository root |
| --- | --- | --- |
| Marketing and browser-local library | 127.0.0.1:4174 | `node web/server.mjs` |
| Account Workspace, API and local workers | 127.0.0.1:4175 | `npm run dev --prefix platform` |
| Public cloud test alternative | 4175 instead of regular dev | Once recording image exists use `npm run dev:live --prefix platform` |
| PostgreSQL and Azurite | 55432 (override ITSADEMO_LOCAL_PG_PORT) and 10000 | `npm run infra:up --prefix platform` |
| Optional Redis | 56379 | `npm run cache:up --prefix platform` only for shared state tests |
| Optional MCP endpoint | 127.0.0.1:4180/mcp | `node mcp/server.mjs` |
| Browser recorder and CLI | Extension UI and local process | Dedicated test profile and `node bin/itsademo.js device run` after pairing |

Use a separate profile and a unique password kept outside the repo per fictional local address. On December 20 the real [mail transport](../../platform/mail.mjs) wrote and returned matching verification and reset links in both text and HTML with a temporary folder, synthetic recipient and no delivery provider. Existing local mail also had verification and welcome file pairs. Live signup, token redemption and inbox placement were not measured. Verify actual delivery in P01. Confirm writes with a read-only PostgreSQL transaction, reopened screens, local mail and independent MP4 playback.

## Not found or unverified

No dedicated read-only database login, billing route, role picker or independent light/dark toggle found. No local end-to-end proof yet of email redemption, an external cloud target, a physical phone recording or the production redirect. Browser control was disconnected during the preceding review. Check availability before the first run. Treat unsupported capabilities as conditional and log the actual screen.
