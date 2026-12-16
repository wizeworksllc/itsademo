# ItsaDemo! recording platform

Studio will run in a browser. Someone using the managed service on a phone should be able to create a walkthrough, start a recording, leave and come back to the result with no desktop setup. A paired CLI will let the same browser send work to a particular computer when the application or sign-in is only available there. Independent CLI use stays available.

## Try the local preview

Use the repository's recording dependencies and Node 24. Install the separate platform dependencies with `npm ci --prefix platform --ignore-scripts`. From the repository root run `node platform/dev.mjs`. Open [the platform preview](http://127.0.0.1:4175/). The [existing Studio](http://127.0.0.1:4174/studio) runs separately and keeps its own browser library.

1. Select **Create account**. Use a test email and a unique password of at least 12 characters. In your personal workspace, choose **Edit project** to change the walkthrough title and the name entered in Forma. Choose **Cloud runner** and start the recording.
2. Close the tab once the job appears. Leave the server running. Sign in with the same account in another browser on this computer. Select the same workspace and project if needed.
3. Choose **Review** when the job is ready. Play the MP4, then download the video and report.
4. Select **Studio PC** to run the same revision on the paired device simulation. Try cancelling during recording. A new attempt requires a new **Start recording** action.

Use **New project** to create independent Forma walkthroughs. The plus beside **Workspace** creates another workspace with its own starter project. The selectors remember your choices in the current tab. Opening a new browser starts with your first workspace. Existing recordings retain the revision used when submitted.

**Development use only.** This is a loopback service on `127.0.0.1`. Keep it private. Each runner uses a separate local process, a fresh browser and FFmpeg. Both workers service authenticated workspaces for this preview. The device simulation never opens a saved Chrome profile. The only permitted scenario is the three-scene Forma template with two editable text fields.

### Accounts and data

[Better Auth](https://better-auth.com/docs/basic-usage) handles local email and password registration, sign-in, session cookies and sign-out. [The auth module](auth.mjs) runs migrations at startup and stores accounts and sessions in `platform/.local/accounts.sqlite`. The signing secret comes from `BETTER_AUTH_SECRET` or a randomly generated `platform/.local/auth.key`. Keep the key private. Store it consistently across restarts. This local configuration sends no mail and offers no password recovery, email verification or external login providers.

[Workspaces](workspaces.mjs) stores membership and versioned projects in `preview.sqlite` alongside the queue. Keep both databases together for a consistent installation. The first authenticated visit provisions a personal workspace. Only owners exist in this version. Anonymous recordings from older previews remain unassigned in the original database and are inaccessible through user accounts. Studio backups on port 4174 do not include platform accounts or jobs.

## Implemented boundaries

| Component | Responsibility |
| --- | --- |
| [Browser](app.mjs) | Load workspace state, select a destination, submit or cancel work, watch progress and retrieve completed results |
| [Loopback API](dev.mjs) | Verify sessions and workspace membership, validate revisions with the CLI, separate author and runner requests, start the two agents |
| [Queue](jobs.mjs) | Store immutable revisions, deduplicate submissions, grant exclusive leases and atomically accept verified results |
| [Runner](runner.mjs) | Poll outbound over HTTP, check the exact permitted draft and hash, report progress, stop on cancellation and submit the result |
| [Recording adapter](../web/local-takes.mjs) | Run the existing recording worker in temporary storage. Keep preview jobs out of the Studio library |

The API owns the job lifecycle. The browser can disappear at any time after submission. The API and agents must stay available to finish an active job. Preview state lives in `platform/.local/preview.sqlite`. The last 40 jobs are displayed. Results stay on disk until the developer removes that preview database with the server stopped. The 16 MiB movie limit and 256 KiB report limit keep this fixture small enough for a single atomic SQLite write.

### Protocol version 1

The preview uses POST and JSON except for binary media. Better Auth handles `/api/auth/sign-up/email`, `/api/auth/sign-in/email` and `/api/auth/sign-out`. Browser API calls use the session cookie and `X-Itsademo: preview`. The first `/v1/workspace` request can omit the workspace and project. Subsequent scoped calls send `X-Workspace` and `X-Project`. The server checks the user's membership and the selected project's owner workspace on each request. Each child receives an independent runner credential through process IPC. Its active workspace comes from the claimed job. Runner credentials and leases never appear in browser responses.

| API path | Meaning |
| --- | --- |
| `/v1/workspace` | Account, workspaces, projects, current revision, runner availability and recent project jobs |
| `/v1/workspaces/create` | Create an owner workspace and starter project |
| `/v1/projects/create` or `update` | Save `name` and `example`. Updates also require the current `version`. Stale writes return 409 |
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

Run `npm test --prefix platform` for account isolation, session revocation, workspace and project access, request replay, competing claims, restart, heartbeat expiry, cancellation and invalid uploads. Run `node platform/check.mjs` to create temporary accounts, edit and record the sample through both runners, reopen browser sessions at phone, desktop and tablet sizes, cancel a live job and verify private downloads. The browser test uses headless Chrome. Its screenshots and temporary data stay under `platform/.local/`.

See the [hosted platform plan](../docs/PLATFORM.md) for migration, identity, device pairing and managed execution.
