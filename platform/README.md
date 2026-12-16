# ItsaDemo! recording platform

Studio will run in a browser. Someone using the managed service on a phone should be able to create a walkthrough, start a recording, leave and come back to the result with no desktop setup. A paired CLI will let the same browser send work to a particular computer when the application or sign-in is only available there. Independent CLI use stays available.

## Try the local preview

Use the repository's recording dependencies and Node 24. Install the separate platform dependencies with `npm ci --prefix platform --ignore-scripts`. From the repository root run `node platform/dev.mjs`. Open [the platform preview](http://127.0.0.1:4175/). The [existing Studio](http://127.0.0.1:4174/studio) runs separately and keeps its own browser library.

1. Select **Create account**. Use a test email and a unique password of at least 12 characters. By default, open the latest `verify-*.txt` for your address in `platform/.local/mail/`. Paste its link into your browser, choose **Verify email**, then sign in. In your personal workspace, choose **Edit project** to change the walkthrough title and the name entered in Forma. Choose **Cloud runner** and start the recording.
2. Close the tab once the job appears. Leave the server running. Sign in with the same account in another browser on this computer. Select the same workspace and project if needed.
3. Choose **Review** when the job is ready. Play the MP4, then download the video and report.
4. Select **Studio PC** to run the same revision on the paired device simulation. Try cancelling during recording. A new attempt requires a new **Start recording** action.

The plus beside **Workspace** creates another workspace with its own starter project. The selectors remember your choices in the current tab. Opening a new browser starts with your first workspace. Existing recordings retain the revision used when submitted.

### Edit a workspace project

Choose **Open Studio** for the selected project, or **New project** → **Blank Studio project** to start from scratch. The scene timeline, actions, narration, presentation switches and script export use the [same editor](../web/public/editor.mjs) as local Studio. The workspace editor saves drafts, including unfinished scenes, to the signed-in workspace. Wait for **Saved in workspace** before closing the tab. **Done** returns to the dashboard. A bookmark to an open project works in another signed-in browser with access to that workspace.

Each save checks the version you opened. If another tab saved first, choose **Save as new project** to keep both drafts or **Reload saved version** to discard your changes. If a save fails, leave the tab open, reconnect and select **Save now**. **Save project file** downloads an independent copy. Unsaved edits live in memory and can be lost on close or sign-out. Keep secrets out of scene text, action inputs and URLs. These fields are project content.

To bring in an existing unbranded project, choose **Save project file** in local Studio. In the platform choose **New project** → **Import a Studio project file** and select that JSON. This creates a new copy. Drafts are limited to 2 MB. Brand artwork, backups, take history, assembly and sharing stay in local Studio. No browser library is uploaded automatically.

Only a project matching the Forma template can use preview runners. Use **Edit project** on the dashboard to change its title and example together. Other edits can turn the project into a custom draft. **Export script** keeps CLI recording available for those drafts. The platform never sends a custom draft to a preview worker.

**Development use only.** This is a loopback service on `127.0.0.1`. Keep it private. Each runner uses a separate local process, a fresh browser and FFmpeg. Both workers service authenticated workspaces for this preview. The device simulation never opens a saved Chrome profile. The only permitted scenario is the three-scene Forma template with two editable text fields.

### Accounts and data

[Better Auth](https://better-auth.com/docs/basic-usage) handles registration, verification, recovery, sign-in, session cookies and sign-out. [The auth module](auth.mjs) runs migrations at startup and stores accounts, rate limits and sessions in `platform/.local/accounts.sqlite`. The signing secret comes from `BETTER_AUTH_SECRET` or a randomly generated `platform/.local/auth.key`. Keep it private and consistent across restarts.

[Better Auth hashes passwords with scrypt](https://better-auth.com/docs/authentication/email-password#configuration) and a fresh random salt at registration and reset. The credential row stores the salt and hash. The [password storage test](accounts.test.mjs) verifies the hash independently and checks for plaintext in preview files, mail, logs and responses. Review the test parameters when upgrading Better Auth. The preview runs over loopback HTTP. Use HTTPS before accepting sign-ins over a network.

Unverified users, including accounts from the earlier preview, must confirm their address. Signing in with the correct password lets them request a fresh link. Verification links expire in an hour. Choose **Forgot password?** to request a single-use link valid for 15 minutes. Saving a new password ends existing sessions. Sign in again to return to the same projects.

### Provider settings for local development

The [mail adapter](mail.mjs) writes one file per address and message type under `platform/.local/mail/` by default. Anyone with access to those files can use the links. Use test identities only, keep the directory private, and never serve it over HTTP. Local mail simulates delivery. Start with a fresh database and signing key for a hosted installation.

Configure these optional pairs in the server process environment and restart `node platform/dev.mjs`. Partial pairs stop startup. Keep secrets out of source control.

| Feature | Variables | Setup |
| --- | --- | --- |
| [Google sign-in](https://better-auth.com/docs/authentication/google) | `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` | Register a Web application with the exact redirect URI `http://127.0.0.1:4175/api/auth/callback/google`. The button appears when configured. |
| [Resend](https://resend.com/docs/api-reference/emails/send-email) | `RESEND_API_KEY` and `ITSADEMO_MAIL_FROM` | Use an authorized sender. This switches verification and reset messages to real delivery. Disable link tracking so fragments survive. Open preview links on the computer running the server. |

The Google flow requests sign-in only. The server chooses the callback and discards provider tokens when storing the account. Email links carry their token in the fragment. The browser clears it from the address bar and submits it on confirmation. Clients receive only the two availability flags at `/auth-settings`. Runner processes do not inherit these provider settings or the signing secret.

[Workspaces](workspaces.mjs) stores membership and versioned projects in `preview.sqlite` alongside the queue. Keep both databases together for a consistent installation. The first authenticated visit provisions a personal workspace. Only owners exist in this version. Anonymous recordings from older previews remain unassigned in the original database and are inaccessible through user accounts. Studio backups on port 4174 do not include platform accounts or jobs.

## Private recording storage

The [storage adapter](media.mjs) saves each completed MP4 and JSON report as a private pair. The API checks the signed-in workspace and project before serving either file. Only the API talks to storage. The runner sends bytes to the API under its job lease. Browser and runner responses exclude storage URLs and credentials.

| `ITSADEMO_MEDIA_BACKEND` | Location |
| --- | --- |
| `local` (default) | Files under `platform/.local/media/`, outside the HTTP asset list |
| `azurite` | Local [Azurite emulator](https://learn.microsoft.com/en-us/azure/storage/common/storage-use-azurite) on loopback port 10000. The adapter creates the test container if missing. |
| `azure` | Existing private container in Azure Blob Storage. A missing container, denied access or a public container stops startup. |

### Azure deployment settings

For the future hosted API, create a dedicated storage account for the environment, [disable anonymous access](https://learn.microsoft.com/en-us/azure/storage/blobs/anonymous-read-access-prevent) at the account level, require HTTPS and provision a private container. Assign the API's managed identity [Storage Blob Data Contributor](https://learn.microsoft.com/en-us/azure/storage/blobs/assign-azure-role-data-access) at the container scope. Keep runner compute separate from the API identity. The local forked runners only simulate that separation.

Set `ITSADEMO_MEDIA_BACKEND=azure` and `AZURE_STORAGE_ACCOUNT` to the account name. `ITSADEMO_MEDIA_CONTAINER` defaults to `itsademo-private`. For a user-assigned managed identity, set `AZURE_CLIENT_ID` to its client ID. Otherwise the API uses its system-assigned identity. Azure mode uses the public Azure service endpoint over HTTPS and accepts no account keys or connection strings. The preview server still binds to loopback. This setting alone does not deploy Studio.

### Integrity and retention

Object names use the workspace ID, job ID and a new random upload ID. Each write requires a new object. SQLite stores sizes, SHA-256 checksums and the storage location. One conditional update publishes the pair only after both writes finish with a valid lease. Interrupted or superseded writes are cleaned up immediately when possible and retried on startup and every minute after the job releases its lease. Reads check both size and checksum before returning bytes.

Completed recordings remain until separately removed. Back up the media directory or container together with the databases. Deleting SQLite alone leaves files behind. Legacy recordings stored inside SQLite remain readable in place. Changing backends does not move existing files. Restore the original storage settings to access recordings from that backend. Never point a shared development setup at production media.

### Test with Azurite

From the repository root, run the following in a separate terminal. The test emulator is temporary and loses its data when stopped. The version check flag lets the installed SDK exercise supported Blob operations against this emulator.

```sh
npm install --prefix platform/.local/azurite --ignore-scripts --no-fund azurite@3.38.0
node platform/.local/azurite/node_modules/azurite/dist/src/blob/main.js --blobHost 127.0.0.1 --blobPort 10000 --disableTelemetry --inMemoryPersistence --silent --skipApiVersionCheck
```

Run `npm run test:azurite --prefix platform` in another terminal. The test uses a unique container, checks two real recordings and denies anonymous access. Stop the emulator after testing. This verifies local Blob operations only. A staging smoke test must verify managed identity, role scope and network policy in Azure.

## Implemented boundaries

| Component | Responsibility |
| --- | --- |
| [Browser](app.mjs) | Load workspace state, select a destination, submit or cancel work, watch progress and retrieve completed results |
| [Loopback API](dev.mjs) | Verify sessions and workspace membership, validate revisions with the CLI, separate author and runner requests, start the two agents |
| [Queue](jobs.mjs) | Store immutable revisions, deduplicate submissions, grant exclusive leases and atomically accept verified results |
| [Runner](runner.mjs) | Poll outbound over HTTP, check the exact permitted draft and hash, report progress, stop on cancellation and submit the result |
| [Recording adapter](../web/local-takes.mjs) | Run the existing recording worker in temporary storage. Keep preview jobs out of the Studio library |

The API owns the job lifecycle. The browser can disappear at any time after submission. The API and agents must stay available to finish an active job. Preview state lives in `platform/.local/preview.sqlite`. The last 40 jobs are displayed. The API currently buffers each transfer, limiting movies to 16 MiB and reports to 256 KiB. Large recordings still need resumable block uploads and range playback.

### Protocol version 1

Better Auth handles sign-up, sign-in, verification, recovery and sign-out under `/api/auth/`. The only GET callback is `/api/auth/callback/google` when configured. Browser calls to `/v1/` use POST, the session cookie and `X-Itsademo: preview`. The first `/v1/workspace` request can omit the workspace and project. Subsequent scoped calls send `X-Workspace` and `X-Project`. The server checks the user's membership and the selected project's owner workspace on each request. Each child receives an independent runner credential through process IPC. Its active workspace comes from the claimed job. Runner credentials and leases never appear in browser responses.

| API path | Meaning |
| --- | --- |
| `/v1/workspace` | Account, workspaces, projects, current revision, runner availability and recent project jobs |
| `/v1/workspaces/create` | Create an owner workspace and starter project |
| `/v1/projects/open` or `version` | Read the editable draft and version or check its version alone |
| `/v1/projects/create` or `update` | Save a Studio `draft` or the Forma fields `name` and `example`. Updates require the current `version`. Stale writes return 409 |
| `/v1/jobs` | Submit `revision`, a client-generated `request` UUID, `target` of `managed` or `device` and the selected `device` ID for device jobs |
| `/v1/jobs/{id}/status` or `cancel` | Read a job or request cancellation |
| `/v1/jobs/{id}/movie` or `report` | Retrieve a completed MP4 or JSON report in the current workspace |
| `/v1/runner/claim` | Atomically acquire one matching queued job or receive JSON null |
| `/v1/runner/{id}/progress` | Renew the lease with a state and optional zero-based scene number |
| `/v1/runner/{id}/finish` | Send a four-byte big-endian JSON byte count, the report bytes and MP4 bytes together |

An accepted claim includes `protocol`, `kind`, job `id`, `workspace`, `project`, `revision`, `draft`, `target`, `device`, `lease` and `leaseMs`. Progress and finish also require the lease in `X-Job-Lease`. The revision is the SHA-256 of the precise CLI script bytes, including indentation and final newline. For this fixed sample, the runner also reconstructs the draft independently and compares it before opening a browser.

```text
queued → preparing → recording → rendering → uploading → completed
queued → cancelled
active → cancelling → cancelled
active → failed
active or cancelling → interrupted on lease expiry
```

A fast job can skip progress notifications. State and scene numbers never move backward. A cancellation during upload prevents publication of either file. If a cancellation is never acknowledged, the result becomes interrupted. The 15-second lease expires on the next queue operation. A missing heartbeat cannot trigger another recording. Inspect any side effects before deliberately starting a new take.

The author, workspace and request UUID identify a single submission. Retrying those values returns the same job. Reusing the request for a different destination or revision fails. Claiming a job pins an exact runner until completion or interruption. Device jobs stay queued while the chosen device is unavailable. Neither runner class falls back to the other.

The API checks report shape, expected script and step identities, successful steps, MP4 signature, file size, duration metadata and SHA-256. It checks the lease again at commit. These checks detect mismatched files. They do not establish that an untrusted runner recorded a genuine business outcome.

## Checks

Run `node platform/studio-check.mjs` for workspace autosave, mobile access, competing edits, offline retry, project transfer, CLI export, bookmarks and cross-tab sign-out.

Run `npm test --prefix platform` for verification, recovery, Google redirect and cancellation, account isolation, session revocation, workspace and project access, request replay, competing claims, restart, heartbeat expiry, cancellation and invalid uploads. Run `node platform/check.mjs` to verify temporary accounts through local mail, edit and record the sample through both runners, reopen browser sessions at phone, desktop and tablet sizes, cancel a live job, verify private downloads and recover an account. The browser test uses headless Chrome. Its screenshots and temporary data stay under `platform/.local/`. Both checks run without live provider credentials.

See the [hosted platform plan](../docs/PLATFORM.md) for migration, identity, device pairing and managed execution.
