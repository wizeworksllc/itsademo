# ItsaDemo! launch readiness

**Goal** — A new customer can make a private walkthrough of their own site, edit it and download a playable MP4 without help. Target the first download within five minutes of registration. Measure verification and processing time too.

Check a box only after the stated test passes. Add the build, date, environment, result and a link to sanitized evidence below. Record failures and owners beside open items. A local pass cannot close a live or physical-device check. Reopen affected checks when behavior changes.

## 1. First visit and first video

Use [the persona roster](personas/README.md) for repeatable customer journeys. Start with [Nia’s timed first download](personas/01-nia-fieldnotes.md). Attach the observed result before marking any item complete.

- [x] A new account sees five starting points on Home. The practice scenario is clearly labeled. Dismissal, returning visits, workspace switching and direct links preserve the user's choice in the same browser.
- [ ] Start at a website URL, capture actions, upload an existing recording, import a scenario and try the example. Exercise each path, including cancellation and invalid inputs. Opening a path never starts recording, uploads footage or executes site actions without approval.
- [ ] Show available recording methods with the reason for the recommendation. Check an installed extension, a missing extension, a paired computer, a cloud browser and a phone with no paired device.
- [ ] Time a first-time user from registration and verification through a private MP4 download on a real site. Log elapsed time and every point where help was needed. Repeat on mobile.

## 2. Customer journey and recovery

- [ ] Test registration, verification resend, expired links, password reset, session expiry, sign-out and sign-in from another browser. Confirm access to the correct workspace throughout.
- [ ] Create, capture, edit visually and in Script, save, undo and restore a scenario. Close the tab mid-edit and recover the draft. Test simultaneous edits without silent overwrites.
- [ ] Record twice. Find both takes from the scenario and open the intended one from its completion email. Confirm scene timing, private still, playback and download.
- [ ] Edit the selected take with voiceover, captions, an image and a mask. Export and download. Check timing, audio, full watermark, masks and the unchanged original. Reopen the saved edit.
- [ ] Disconnect the extension, interrupt an upload and fail a render. Each case shows the affected take and a safe recovery action. Retry without duplicate jobs or repeating consequential site actions.

## 3. Recording availability

- [ ] Verify the published extension installs from the advertised link, pairs, reloads and uploads privately. Test a real signed-in tab and an unpaired browser. Exercise a paired CLI computer separately.
- [ ] Complete both [cloud recording acceptance tests](PLATFORM.md#cloud-recording-launch-requirements) on a physical phone or tablet with the desktop off. Reconnect after closing the author tab and verify downloads against the submitted revision.
- [ ] Repeat the [AKS checks](AKS-RECORDING.md#readiness-checks) for cold starts, cancellation, lost workers, duplicate scheduling, isolation and scale to zero. Confirm approved capacity and workspace access before opening cloud recording generally.
- [ ] Verify a private sign-in timeout leaves no footage or session behind. Confirm the user can identify and allow required site connections and recover from a blocked dependency.

## 4. Accounts and privacy

- [ ] Verify access boundaries for owners, other members, revoked users and unrelated workspaces across originals, drafts, uploaded assets, exports, downloads, API routes and email links.
- [ ] Confirm private by default, explicit unlisted sharing, immediate link revocation and no gallery listing. Check what is visible while signed out.
- [ ] Verify account and workspace removal, trash, restoration and permanent deletion against documented retention. Explain how to request help and what remains in backups.
- [ ] Review privacy and terms across the website, Workspace and recorder. Verify support routing and inspect sanitized logs, email previews, reports and error messages for unintended disclosure.

## 5. Operations and release safety

- [ ] Run automated checks on proposed releases and a private smoke test after deployment. Include editor, recording, rendering and download. Document rollback and rehearse it on a nonproduction release.
- [ ] Verify alerts for queue age, offline workers, render failures, failed notifications and unexpected costs. Trigger a test alert and follow the response instructions.
- [ ] Restore PostgreSQL and media together in isolation. Verify access, scenarios, timelines, media checksums and downloads. Record recovery time and data loss window.
- [ ] Confirm effective limits for storage, cloud starts and concurrency. Hit each limit in a test workspace. Show current usage and recovery options without losing work.
- [ ] Give support staff the minimum access needed to diagnose a job by ID. Verify audit history and prevent accidental access to private footage.

## 6. Plans and billing

- [ ] Decide whether launch is free, invite-only or paid. Publish clear limits, watermarks and sharing rules. Verify server-side enforcement for each available plan.
- [ ] Before taking payment, test checkout, duplicate payment events, renewals, failures, cancellation and downgrade. Preserve private videos and make access changes clear.

## 7. Website and help

- [ ] Verify every advertised platform, store link, installation guide, example and sign-up link against the release. Identify previews and unavailable features accurately.
- [ ] Follow the guides for first recording, sign-in, site connections, CLI, external assistants, editing, sharing and troubleshooting from a clean browser. Check keyboard navigation and small screens.

## 8. Release decision

- [ ] Repeat the complete journey on the release candidate with a fresh customer and a returning customer. Record open issues, explicit deferrals, owner, rollback decision and approval before expanding access.

## Evidence and deferrals

- 2026-12-18 · Local Chrome on Windows · `codex/workspace-onboarding` · [Website recording without an extension](../platform/README.md#record-a-website-without-installing-anything) passed with a real test tab. Verified cancellation, a three-second silent recording, approval before upload, private render and MP4 download. Cloud readiness, queue capacity, usage limits, full storage, unsupported sharing on a narrow screen, and rejection of screen and window streams used simulated inputs. The live cloud and physical mobile checks remain open.
- 2026-12-18 · Local Chrome on Windows · `codex/workspace-onboarding` · [Onboarding check](../platform/onboarding-check.mjs) passed. Verified sign-up with an in-memory inbox, a new and returning workspace, dismissal, direct editor links and entry into all five paths. Verified a private screen recording through render, download and FFmpeg decoding. Layout checks cover widths of 320, 390, 1024 and 1440 pixels. These checks do not measure customer time or cover physical mobile devices.
- [Existing hosted checks](AKS-RECORDING.md#live-studio-verification) cover desktop trials. Physical mobile acceptance and broader availability remain open.
- Edge and Safari distribution, public galleries and broadcasting can wait. [Assistant store listings](AI-STORES.md) are in progress. Mobile web recording remains in scope. Preserve private defaults and unlisted links across any future pricing changes.
