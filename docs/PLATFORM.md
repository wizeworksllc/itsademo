# Hosted Studio and recording runners

## Product decisions

The website, Studio and review player belong on the web. A managed recording must be possible from a phone or tablet even when the author's computer is off. A local CLI remains useful for private applications, local development, automation, and sign-ins that need a trusted desktop. Installing Studio is unnecessary in the hosted design.

The assistant stays with the author. The hosted MCP service can guide and compile drafts. It has no authority to run a draft, publish a video or retrieve a browser session. A future authenticated integration needs explicit workspace grants and an author-reviewed action plan. The recording platform itself needs no model calls.

The [platform preview](../platform/README.md) implements Better Auth, owner workspaces, persistent Studio drafts and the Forma job protocol locally. Azure Blob Storage is the selected hosted media store. No public endpoint, external login provider, cloud account or pricing plan has been configured.

## Service layout

The platform uses PostgreSQL 18 for accounts, sessions, workspace membership, Studio drafts, recording jobs and file metadata. [Docker Compose](../platform/README.md#development-database) runs PostgreSQL and Azurite locally. The hosted targets are Azure Database for PostgreSQL Flexible Server and private Azure Blob Storage. The standalone CLI keeps file-based projects and uses the operating system credential store. [Local device pairing](../platform/README.md#pair-a-computer) uses the API without direct database access.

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
2. Show runner capabilities before submission. A managed browser can serve public web workflows. Localhost, private networks, existing browser profiles and native Windows capture require an eligible paired device. Never silently move the job or its private inputs to another runner.
3. For a managed job, provision a disposable browser instance with restricted networking, temporary storage and a hard lifetime. Enforce destination policy on all network requests, redirects and popups outside the browser process. Keep infrastructure services and private networks inaccessible. Apply time, media and concurrency limits.
4. When a workflow needs sign-in, pause capture before showing a private interactive browser to the authorized operator. Keep user input, session data and authentication frames out of logs, artifacts and MCP. Resume recording only after an explicit operator decision. Time out safely if the user leaves. Test each provider separately. Offer a paired-device workflow when a provider requires a trusted browser.
5. Let the runner report progress while Studio is closed. Expired or disconnected work becomes interrupted. Preserve any private diagnostic evidence. Never repeat a write automatically. For large media use resumable, scoped uploads, verify content and commit metadata only once. Keep incomplete objects out of the library.
6. Review and mask sensitive material before approval. Device recordings need an explicit storage choice before originals leave the machine. A local-only recording can expose status on mobile while keeping playback on the device. Make private storage, original deletion and retention visible to the author.

Recording a web application from a phone means controlling a browser running elsewhere. Capturing a native mobile app or reproducing a specific phone's browser behavior is a separate capability.

## Delivery sequence

1. **Job protocol preview, implemented locally.** Exercise both destinations, browser reconnection, cancellation, evidence and failure handling on the built-in sample.
2. **Accounts and projects, implemented locally.** Better Auth requires verified email and supports password recovery and optional Google sign-in. See [provider setup](../platform/README.md#provider-settings-for-local-development) for local mail, Resend and the Google callback. Owner workspaces and versioned Studio drafts persist across restarts. Recording pins the compiled scenario revision and selected device settings. Live provider validation, invitations and team permissions remain open.
3. **Private media and device pairing, in progress.** The preview uses [private object storage](../platform/README.md#private-recording-storage) with Azurite by default and an optional filesystem backend. The runner resumes interrupted block transfers while it owns the job. Video playback verifies the requested blocks and checks workspace access on every request. The CLI now pairs over loopback using a five-minute code, owner approval and terminal confirmation. The Forma sample runs automatically. [Live custom Studio recordings](../platform/README.md#record-a-custom-studio-project) require a terminal decision for each take, with an explicit site, browser session and storage choice. Device-only recordings stay on that computer. The cloud destination remains simulated. Add retention controls and exercise approved profiles in staging. Verify managed identity against Azure before launch.
4. **Managed runner pilot, implemented locally for Forma and approved page copies.** The [offline recorder](../platform/README.md#offline-forma-recordings) rebuilds the pinned sample in a disposable Docker container. The host handles leases and private uploads. A phone-sized browser can submit the job and close before playback in another session. Verify the same flow in cloud infrastructure. The [page copy pilot](../platform/README.md#approved-public-page-copies) runs a custom Studio revision in sandboxed Chromium with Docker networking disabled. A separate operator command fetches the approved public assets. The queue and evidence pin the copy digest. Live custom sites still need outbound controls outside the browser, including redirect and subresource checks. Keep supervised authentication separate. Deployment remains a separate decision.
5. **Hosted Studio integration, in progress.** [Workspace editing](../platform/README.md#edit-a-workspace-project) supports autosave, branded project imports, conflict copies and CLI export. [Brand kits](../platform/README.md#use-workspace-brands) use immutable private snapshots. PostgreSQL tracks library versions and the media store holds the artwork. Recording scripts include the selected kit hash. [Review and assembly](../platform/README.md#review-and-assemble-workspace-recordings) use private project recordings. Each project keeps a versioned timeline separate from the script. Each export pins a snapshot and publishes its own video and report. [Render workers](../platform/README.md#render-workers) claim queued exports separately from recording jobs. The preview supports [disposable Docker renders](../platform/README.md#disposable-docker-renders) with per-job CPU, memory, process and scratch limits. The host worker handles authenticated transfers over loopback. Video inspection, preview and assembly run offline inside the container. Test a real phone on a separate network, including screen lock, network loss, account switching and a completed download with the desktop off.
6. **Scheduling and distribution.** Add opt-in recurring jobs for eligible workflows after defining approval expiry, quota enforcement, failure notifications and rules for external writes. Keep publication a separate permission.
