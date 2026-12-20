# Hosted Studio and recording runners

## Product decisions

The website, Studio and review player belong on the web. A managed recording must be possible from a phone or tablet even when the author's computer is off. A local CLI remains useful for private applications, local development, automation, and sign-ins that need a trusted desktop. Installing Studio is unnecessary in the hosted design.

The assistant stays with the author. The public MCP service guides and compiles drafts. The [Workspace MCP endpoint](../mcp/README.md#connect-an-assistant-to-workspace) accepts revocable, expiring grants for one workspace. Optional permissions cover editing, requesting a recording on a paired device and downloading finished videos. Device approval stays local. Neither endpoint can retrieve browser sessions, publish videos or start a managed cloud browser. The recording platform itself needs no model calls.

The [platform](../platform/README.md) serves [hosted Studio](https://studio.itsademo.app/) with Better Auth, PostgreSQL and private Azure Blob storage. [Live Studio verification](AKS-RECORDING.md#live-studio-verification) passed recording, playback and download with a paired CLI and with an authenticated public site on AKS. The signed-in cloud run completed with the CLI unpaired and the author tab closed. Signed-out HTTPBin recording also passed on AKS. Cloud capture remains gated. Physical phone testing, cold-start cancellation and eviction checks remain open.

A recording starts private unless the author explicitly selects Public. [Unlisted watch links](../platform/README.md#who-can-watch-a-recording) allow video playback without project or report access. A completed managed recording sends a notification even after private sign-in. Private recordings have no public thumbnail.

## Cloud recording launch requirements

**Both workflows passed on hosted Studio in desktop Chrome. Physical mobile acceptance remains open.** A public app is reachable over the internet, even if every useful screen requires authentication. Signing in to ItsaDemo and signing in to the app being recorded are separate steps.

| Target | Managed cloud at launch | CLI |
| --- | --- | --- |
| Public website or app without sign-in | Required | Supported |
| Public app with sign-in | Required, including private sign-in and continuation in the authenticated session | Supported |
| Localhost, internal network or a profile tied to a particular computer | Use a device with access | Supported where the device can reach the app |

Use a real phone or tablet with the author's computer off, no paired device and no preloaded page copy. Run both tests on live custom URLs authored in Studio. For each one, close the tab during unattended recording, reconnect, play and download the private MP4, and verify its report against the submitted revision.

1. **Signed out.** Start from a public URL. Load required assets and use a real backend response to demonstrate a change in the page. Verify fresh data appears in the video.
2. **Signed in.** Start with a fresh managed browser. Give the author private interactive control for sign-in and any required verification. Keep capture paused until the author explicitly resumes. Record a protected screen and a live application interaction in the same session. Verify credentials, login frames and session material are absent from footage, reports and logs. Verify cancellation and timeout dispose of the session.

Enforce outbound policy outside the browser for both paths. Verify permitted dependencies work and private networks, infrastructure endpoints and unapproved destinations stay unreachable across redirects and popups. Test sign-in providers individually. Disclose provider restrictions and offer the CLI explicitly when necessary. A paired run cannot satisfy either cloud test.

Forma tests the pipeline. Offline page copies test isolated replay. Neither exercises live application traffic. Prioritize live networking and private sign-in over further replay features.

## Service layout

The platform uses PostgreSQL 18 for accounts, sessions, workspace membership, Studio drafts, recording jobs and file metadata. [Docker Compose](../platform/README.md#development-database) runs PostgreSQL and Azurite locally. The hosted targets are Azure Database for PostgreSQL Flexible Server and private Azure Blob Storage. The standalone CLI keeps file-based projects and uses the operating system credential store. [Device pairing](../platform/README.md#pair-a-computer) uses the API without direct database access.

Apply numbered SQL migrations in order. A unique submission key handles retries. Each worker briefly locks its runner ID, then claims a queued job with a row lock and skips rows other workers have locked. Rendering and blob transfers happen outside transactions. Only an unexpired lease can publish a completed pair.

```text
Phone, tablet or desktop browser                Author's assistant
                │                                       │
          Hosted Studio                      MCP guide and compiler
                │                                       │
                └───── reviewed project revision ────────┘
                                 │
                     API and workspace access
                       │                  │
               Job scheduler        Private media storage
                 │       │                │
        Managed pool   Paired CLI ────────┤
                 └────────────────────────┘
                                 │
                    Review, approval and delivery
```

Keep the API responsible for identity, authorization, revisions, jobs, artifact metadata and approval. Workers own browser execution and rendering. They obtain temporary access to only the job inputs and outputs they need. The UI reads job state and can reconnect after backgrounding or losing connectivity. The user's phone never needs a session with a local desktop service.

| Entity | Ownership and invariant |
| --- | --- |
| User and membership | An authenticated identity can hold distinct roles in multiple workspaces. Check current membership on every request. |
| Project | Owned by one workspace. An editable draft has an explicit version to detect concurrent saves. |
| Revision | Immutable project, compiled scenario, engine version, brand and media fingerprints. A job always names an exact revision. |
| Device | A revocable identity tied to one workspace with capability and availability information. |
| Job | Author, revision, execution destination, approval record, request key and state. Each intentional rerun has its own ID. |
| Execution lease | Short-lived permission for one runner to execute and upload. A stale lease cannot commit results. |
| Artifact | Private original, report, masked derivative, audio, caption or assembly with owner, checksum, size and retention policy. |
| Publication | Explicitly approved artifact and audience. Existing links change only through an authorized replacement. |

## Identity and workspace access

Use Better Auth for sign-in and sessions. The application maps its stable user ID to workspace memberships. New accounts start with a personal workspace. Before inviting teams, separate viewer, editor, runner, publisher and administrator permissions so creating a draft grants no automatic right to connect a device, execute side effects or publish footage. A workspace selector conveys the requested scope. The API resolves membership and verifies every referenced object belongs to it.

The CLI pairs through a browser confirmation showing device name, workspace and requested capabilities. The CLI holds its device credential in the operating system's credential store, connects outbound and can be revoked. Revocation stops new claims and invalidates outstanding access. Recording from mobile through a paired device requires that agent online. Keep independent CLI recording usable offline.

## Execution and privacy

1. Compile and validate the reviewed revision before it can enter the queue. Bind authorization to the exact revision, destination, profile choice and external actions. Require a new decision after any material change.
2. Show runner capabilities before submission. The managed browser must serve signed-in and signed-out public web workflows. Localhost, private networks, existing desktop profiles and native Windows capture require an eligible paired device. Never silently move the job or its private inputs to another runner.
3. For a managed job, provision a disposable browser instance with restricted networking, temporary storage and a hard lifetime. Enforce destination policy on all network requests, redirects and popups outside the browser process. Keep infrastructure services and private networks inaccessible. Apply time, media and concurrency limits.
4. When a workflow needs sign-in, pause capture before showing a private interactive browser to the authorized operator. Keep user input, session data and authentication frames out of logs, artifacts and MCP. Resume recording only after an explicit operator decision. Time out safely if the user leaves. Test each provider separately. Offer a paired-device workflow when a provider requires a trusted browser.
5. Let the runner report progress while Studio is closed. Expired or disconnected work becomes interrupted. Preserve any private diagnostic evidence. Never repeat a write automatically. For large media use resumable, scoped uploads, verify content and commit metadata only once. Keep incomplete objects out of the library.
6. Review and mask sensitive material before approval. Device recordings need an explicit storage choice before originals leave the machine. A local-only recording can expose status on mobile while keeping playback on the device. Make private storage, original deletion and retention visible to the author.

Recording a web application from a phone means controlling a browser running elsewhere. Capturing a native mobile app or reproducing a specific phone's browser behavior is a separate capability.

The preview supports [one to four cloud browsers](../platform/README.md#cloud-recording-capacity) across workspaces. Each workspace can have one active cloud take and five total active or waiting. A private preview needs an open tab while waiting. Check the public [site connections guide](../web/public/site-connections.html) for the author experience. An optional [account limit](../platform/README.md#account-cloud-starts) tracks cloud starts across workspaces over the last 24 hours. Configure it consistently across API instances, measure host capacity under load and set storage and render budgets before launch.

## Delivery sequence

1. **Job protocol preview, implemented locally.** Exercise both destinations, browser reconnection, cancellation, evidence and failure handling on the built-in sample.
2. **Accounts and projects, implemented locally.** Better Auth requires verified email and supports password recovery and optional Google sign-in. See [provider setup](../platform/README.md#provider-settings-for-local-development) for local mail, Resend and the Google callback. Owner workspaces and versioned Studio drafts persist across restarts. Recording pins the compiled scenario revision and selected device settings. Live provider validation, invitations and team permissions remain open.
3. **Private media and device pairing, in progress.** The preview uses [private object storage](../platform/README.md#private-recording-storage) with Azurite by default and an optional filesystem backend. The runner resumes interrupted block transfers while it owns the job. Video playback verifies the requested blocks and checks workspace access on every request. The CLI pairs with hosted Studio over HTTPS by default. A separate loopback option supports local development. Both paths use a five-minute code, owner approval and terminal confirmation. The Forma sample runs automatically. [Paired custom Studio recordings](../platform/README.md#record-a-custom-studio-project) require a terminal decision for each take, with an explicit site, browser session and storage choice. Device-only recordings stay on that computer. Owners can [manage recording storage and trash](../platform/README.md#storage-and-trash) across projects. The optional workspace byte limit includes pending uploads, trash and files awaiting cleanup. Exercise approved profiles, recovery and object removal in staging. Verify managed identity against Azure before launch.
4. **Managed runner pilot, both public workflows tested in local Docker.** A phone-sized browser recovered a signed-out take showing a fresh HTTPBin API response. A [signed-in store walkthrough](../platform/README.md#live-sign-in-example) uses a public demo account, checks the first assertion without reloading the client-side route, and opens a product after sorting the catalog. Workspace owners can [review blocked sites](../platform/README.md#project-site-connections) in a private preview and approve individual data or media sources for one project. The public guide lives at `/site-connections`. The [optional shared session cache](../platform/README.md#shared-session-cache) supports private preview traffic and temporary blocked-site lists across API instances. The live browser remains on its original worker. [Worker recovery](../platform/README.md#recording-worker-recovery) starts a replacement for queued work and marks the interrupted take for review without replaying its actions. The [network configuration](../platform/README.md#runner-configuration-for-deployment) pins approved origins and enforces outbound connections in the host supervisor. A [private handoff](../platform/README.md#private-sign-in) supports same-origin forms. The [Microsoft preview](../platform/README.md#microsoft-work-or-school-preview) adds one temporary document origin and one sign-in popup. Synthetic login tests check every video frame for same-site, redirect and popup flows. Verify a real tenant before release. Keep Google on the dedicated Chrome path. Verify both paths on cloud infrastructure with a real mobile device. Forma and offline copies remain separate test paths.
5. **Hosted Studio integration, in progress.** [Workspace editing](../platform/README.md#edit-a-workspace-project) supports autosave, branded project imports, conflict copies and CLI export. [Brand kits](../platform/README.md#use-workspace-brands) use immutable private snapshots. PostgreSQL tracks library versions and the media store holds the artwork. Recording scripts include the selected kit hash. [Review and assembly](../platform/README.md#review-and-assemble-workspace-recordings) use private project recordings. Each project keeps a versioned timeline separate from the script. Each export pins a snapshot and publishes its own video and report. [Render workers](../platform/README.md#render-workers) claim queued exports separately from recording jobs. The preview supports [disposable Docker renders](../platform/README.md#disposable-docker-renders) with per-job CPU, memory, process and scratch limits. The host worker handles authenticated transfers over loopback. Video inspection, preview and assembly run offline inside the container. Test a real phone on a separate network, including screen lock, network loss, account switching and a completed download with the desktop off.
6. **Scheduling and distribution.** Add opt-in recurring jobs for eligible workflows after defining approval expiry, quota enforcement, failure notifications and rules for external writes. Keep publication a separate permission.
