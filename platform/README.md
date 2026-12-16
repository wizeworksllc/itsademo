# ItsaDemo! recording platform

Studio will run in a browser. Someone using the managed service on a phone should be able to create a walkthrough, start a recording, leave and come back to the result with no desktop setup. A paired CLI will let the same browser send work to a particular computer when the application or sign-in is only available there. Independent CLI use stays available.

## Try the local preview

Use the repository's recording dependencies and Node 24. From the repository root run `node platform/dev.mjs`. Open [the runner preview](http://127.0.0.1:4175/). The [existing Studio](http://127.0.0.1:4174/studio) runs separately. Neither service requires the other to be running.

1. Choose **Cloud runner** and start the three-scene Forma sample.
2. Close the tab once the job appears. Leave the server running. Reopen the preview in another browser on this computer.
3. Choose **Review** when the job is ready. Play the MP4, then download the video and report.
4. Select **Studio PC** to run the same revision on the paired device simulation. Try cancelling during recording. A new attempt requires a new **Start recording** action.

Both choices use real, separate local processes. The managed pool has one worker. The device has a distinct identity and only receives jobs addressed to it. Both use fresh browser sessions, the existing recorder and FFmpeg. Neither has a remote sign-in experience. This preview accepts only the supplied Forma project and never opens the author's saved Chrome profile.

**Development use only.** The server binds to `127.0.0.1`. Any browser on the machine that opens the preview joins the same demonstration workspace. Keep the server private. There is no production login or tenant provisioning. Do not publish, tunnel or expose the preview. The project name and image describe the sample being recorded. Each recording result is an actual new MP4.

## Implemented boundaries

| Component | Responsibility |
| --- | --- |
| [Browser](app.mjs) | Load workspace state, select a destination, submit or cancel work, watch progress and retrieve completed results |
| [Loopback API](dev.mjs) | Validate the bundled revision with the CLI, assign development identities, separate author and runner requests, start the two agents |
| [Queue](jobs.mjs) | Store immutable revisions, deduplicate submissions, grant exclusive leases and atomically accept verified results |
| [Runner](runner.mjs) | Poll outbound over HTTP, check the exact permitted draft and hash, report progress, stop on cancellation and submit the result |
| [Recording adapter](../web/local-takes.mjs) | Run the existing recording worker in temporary storage. Keep preview jobs out of the Studio library |

The API owns the job lifecycle. The browser can disappear at any time after submission. The API and agents must stay available to finish an active job. Preview state lives in `platform/.local/preview.sqlite`. The last 40 jobs are displayed. Results stay on disk until the developer removes that preview database with the server stopped. The 16 MiB movie limit and 256 KiB report limit keep this fixture small enough for a single atomic SQLite write.

### Protocol version 1

The preview uses POST and JSON except for binary media. The browser requests a temporary development credential with `/v1/dev-session`. It supplies the same-origin preview header and bearer token to subsequent API calls. Each child receives an independent runner credential through process IPC. The API derives its workspace, runner ID and class from that credential. Runner credentials and leases never appear in the browser responses.

| API path | Meaning |
| --- | --- |
| `/v1/workspace` | Current sample revision, runner availability and recent jobs |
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

Run `node --test platform/jobs.test.mjs` for request replay, workspace isolation, competing claims, restart, heartbeat expiry, cancellation and invalid uploads. Run `node platform/check.mjs` to record the real sample through both runners in an isolated local database, close and reopen browser sessions at phone, desktop and tablet sizes, cancel a live job, and verify downloads. The browser test uses headless Chrome. Its screenshots and temporary data stay under `platform/.local/`.

See the [hosted platform plan](../docs/PLATFORM.md) for migration, identity, device pairing and managed execution.
