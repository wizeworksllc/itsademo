# ItsaDemo! MCP

Use the assistant that already understands the feature. It can get a machine-readable authoring guide or compile an editable Workspace scenario. The author reviews the result and chooses a recording device. No embedded assistant, model keys or model calls are involved.

## Connect an assistant to Workspace

The private endpoint runs in the Workspace API at `https://studio.itsademo.app/mcp`. A local preview uses its own origin. The anonymous service stays separate and receives no workspace key. There are two ways to connect. Both create a connection in Settings with the same permissions, limit and revocation.

1. **OAuth sign-in.** Use this for Claude, ChatGPT and other clients that add a remote MCP server by URL. Add the server URL as a custom connector. The client discovers sign-in, registers itself and opens Workspace. Sign in, choose the workspace, permissions and expiry, then choose **Connect**. **Cancel** tells the client that access was denied. Only connect if you started the sign-in in your assistant just now.
2. **Access key.** Use this for clients that accept a bearer token, such as Claude Code. Open **Settings → AI assistant connections → Manage connections → New connection**. Give each client its own name and expiry. Put the one-time key in the client's protected bearer token field, for example `claude mcp add --transport http itsademo https://studio.itsademo.app/mcp --header "Authorization: Bearer <key>"`. Never include the key in a prompt, file committed to Git, query parameter or project.
3. Reading scenarios includes saved URLs, inputs and narration. Grant **Create and edit**, **Request recordings**, or **View and download videos** only as needed. Edits take effect immediately. Video access covers all completed videos in the workspace, including private ones.
4. Ask your assistant to list scenarios and confirm the workspace, then create or edit a scenario. Review the steps and choose a paired device. Explicitly approve the actions on that device. For an extension take, choose private upload and keep the original Workspace tab open. Local-only files are never retrieved.
5. Revoke a connection in the same panel. Revocation blocks subsequent calls and clears pending browser invitations. Already approved work can finish. Use the queue to cancel an existing computer job. Revoke immediately if you lose a key. A password reset revokes every key and OAuth connection of that account.

### OAuth details

Sign-in uses Better Auth with `@better-auth/oauth-provider` and `@better-auth/cimd`, the same setup as WizeLens. `platform/oauth.mjs` holds the options and the consent rules. The flow follows the [MCP authorization specification](https://modelcontextprotocol.io/specification/2025-06-18/basic/authorization). A call without a valid token gets `401` with `resource_metadata` pointing at `/.well-known/oauth-protected-resource/mcp`. The issuer is `<origin>/api/auth`. Its metadata is at `/.well-known/oauth-authorization-server/api/auth`.

| Item | Behavior |
| --- | --- |
| Registration | A client names itself with an HTTPS metadata address (CIMD) or registers at `/api/auth/oauth2/register` (RFC 7591). Clients that nobody connects are removed after a day. |
| Sign-in | `/api/auth/oauth2/authorize`, authorization code with PKCE `S256`. The consent page is in Workspace and receives a signed query in the URL fragment. |
| Connection | The owner's choice of workspace, permissions and expiry is saved as one connection. Every token refers to it. Each MCP call checks the token, the connection and the workspace ownership again. |
| Scopes | `itsademo:workspace` and `offline_access`. Tool permissions belong to the connection, not to the scope. |
| Tokens | `/api/auth/oauth2/token`. Opaque and stored hashed. Access tokens last one hour. Refresh tokens rotate. A repeated refresh within 30 seconds gets the same answer. That answer is kept encrypted until the next cleanup. Later reuse looks like theft and ends all of the account's tokens for that client, on every computer. The assistant then signs in again. The connection expiry (7, 30 or 90 days) ends both. |
| Revocation | `/api/auth/oauth2/revoke` (RFC 7009) ends a token. Settings ends the connection with its tokens and consent. |

Only a workspace owner with a verified email can approve. An account holds one OAuth connection per client and workspace. A new sign-in replaces the older one after you approve it. Some clients share one identity on every computer, so this can disconnect another computer. Each connection counts toward the limit of ten per account and workspace.

Example request for your assistant

> Find the product tour in this workspace. Read the latest version, propose a shorter closing scene and wait for my approval before saving it. Show me my online browsers. Once I choose one, request one private recording and give me the review link when it finishes.

| Permission | Tools | Behavior |
| --- | --- | --- |
| Read | `list_scenarios`, `get_scenario` | Custom scenarios in this workspace. Use the exact scenario ID. Lists accept an offset and return the next offset. |
| Edit | `create_scenario`, `update_scenario` | Supply the complete editable project. Updates require the current version, retain the saved brand and create a version checkpoint. Re-read on conflict. |
| Record | `list_devices`, `request_recording`, `get_recording_status` | Choose an online browser or CLI paired by this account. Pass scenarioId, version, deviceId, deviceType and a fresh UUID requestId. Reuse that UUID only for retries of the same take. |
| Videos | `list_recordings`, `get_recording` | List by scenarioId and retrieve by recordingId. Only completed videos can be downloaded. |

For [private browser preapproval](../docs/BROWSER-EXTENSION.md#preapprove-one-private-recording), only the selected connection sees `preapproved` on the linked browser. Check `list_devices` before **each** recording. An online device alone does not grant access. `busy` excludes ordinary invitations. All scopes return `expires` in Unix milliseconds.

| Scope | Match required | After a private upload |
| --- | --- | --- |
| `once` or omitted | Exact `scenarioId` and `version` | Ask for another approval. |
| `scenario` | Exact `scenarioId` and `version` | Wait for the same browser to report readiness again. |
| `device` | The saved starting URL has exactly the linked `origin` (scheme, host, port) | Wait for readiness before selecting another eligible saved scenario. |

Send `unattended: true` with the exact IDs, current version and a new request ID for each requested video. Reuse the same ID when retrying a network request. Poll through dispatch, startup, recording, upload and completion. Missing, stale or mismatched approvals fail without sending a manual invitation. MCP cannot enable, extend or restore trust. Repeat modes require recorder 0.7.0 or later. Never use unattended mode for consequential actions.

With recorder 0.6.1 or later, `get_recording_status` can include `startupStage` during startup or after failure. Recorder 0.6.2 reports `review`, `watermark`, `output`, `access`, `stream`, `frame` and `encoder`. Version 0.6.1 requests access before output preparation and has no separate watermark stage. On failure, `startupFailure` distinguishes `timeout`, `failed` and `disconnected`. Show the user the returned `instructions`. A starting step number alone does not prove that capture began. A failed take stops automatic rearming. Check the site before resuming saved trust or granting a fresh single-use approval. Use a new request ID for a new recording.

A browser invitation lasts ten minutes. While awaiting approval, `deviceOnline` reports recent presence and `checkedInSinceRequest` reports a check-in after dispatch. Neither proves the user saw the request. `opened` means the device opened the request. Watch `linking`, `confirming`, `starting`, `recording`, `private_sign_in`, `finalizing` and `reviewing` for the next action. The extension can skip review with approved automatic private upload. Check `step`, `totalSteps`, `lastUpdate` (Unix milliseconds) and `instructions`. A `stalled` flag signals a long gap in updates. Check the browser before retrying. Page contents and sign-in details stay out of progress reports.

Recorder 0.5.8 and later also report `local_only` and bind the exact job at upload start. With older versions, `reviewing` can include local processing or transfer until submission. Follow `uploading`, `queued` and `rendering` through `completed`. Only `completed` confirms a finished video. For `failed`, `declined`, `cancelled`, `disconnected` or `no_upload` (two hours), check the instructions and local review tab. If Workspace was closed, check `list_recordings` and verify the specific ID before downloading. Avoid polling more often than every few seconds. Never retry a failed take automatically. CLI requests use a fresh profile, require confirmation in the terminal and save privately to Workspace. A private sign-in step needs a browser.

Give the person the signed-in `reviewUrl`. For programmatic transfers, call `get_recording`, then use MCP `resources/read` on `resourceTemplate` with zero-based part numbers through `parts - 1`. Decode each blob from base64 and concatenate in order. Verify the byte count and SHA-256 checksum. A client can also stream the MP4 from `downloadUrl` using the same bearer header at the configured Workspace origin. Range requests are supported. Keep the key out of URLs, logs and redirects. No public link is created.

### Local verification

Install the root, platform and MCP packages, start local PostgreSQL, and run `npm run test:mcp --prefix platform`. This uses disposable accounts, a test database and a real CLI recording. Run `npm run test:devices --prefix platform` for extension approval, private upload, exact take tracking and playback. The OAuth check signs in through a real browser with the SDK client. Production deployment requires migrations through 027 and the platform image with MCP dependencies. The public service can be deployed independently.

## Work from a checkout

Run `node mcp/guide.mjs` from the repository root. The JSON output includes a complete starter project and local commands. A coding assistant with workspace access can read the guide directly. There is no need to send the conversation to a second assistant.

Two separate file types cross the handoff.

| File | Use |
| --- | --- |
| `demo.itsademo.json` | Save the `project` object here, then open it with **Scenarios → Import**. A new editable draft opens for review. |
| `demo.json` | Save the `script` object here to validate with `node bin/itsademo.js validate demo.json`. Check actions and targets before recording. |

Use only test values. Leave voice off for model-free recording. The CLI has an optional local speech model. When using full CLI scenarios with advanced actions, review rules or supervised capture, follow [the CLI guide](../docs/SCENARIOS.md) directly.

For [private sign-in in the extension](../docs/BROWSER-EXTENSION.md), put `{"action":"signIn"}` before any login interaction. Add a visibility check after the checkpoint. The author signs in privately and resumes in their application tab. For these projects, `compile_demo` returns `script: null`. Validate the project with `node bin/itsademo.js validate demo.itsademo.json`, import it and use **Record video** in the linked tab.

## Public Streamable HTTP service

The hosted endpoint is `https://mcp.itsademo.app/mcp`. Use tool discovery to check which features are available on the connected release.

| Tool | Input | Result |
| --- | --- | --- |
| `demo_guide` | Empty object | Guide, supported actions and locators, example project and commands |
| `compile_demo` | Object containing a `project` as described in the guide | Normalized project, CLI script, counts and destination for review |
| `prepare_browser_recording` | A public example `project` | A Workspace link for the user to review, save and route to a recording device |

The review link contains the entire draft in its URL fragment. Anyone who sees the link can decode it. It can appear in browser history, chat transcripts and logs. Never include private data. Start addresses with query strings or fragments are rejected. Payloads over 8,000 encoded characters require a project file. Use **Scenarios → Import** for local files. The recording browser always requires confirmation.

The HTTP process uses the [MCP SDK](https://modelcontextprotocol.io/docs/sdk). Each request gets a new transport. The three public tools are deterministic, stateless and read-only. They do not open target URLs, execute commands, access profiles, save files, retrieve private workspace state or take a full chat transcript as input. The compiler checks the supported Workspace subset. Use the actual CLI for final validation.

A remote tool receives the arguments the client sends. Keep secrets, customer data and private addresses out of those arguments. The service holds input in memory for processing and returns a response. Infrastructure and client logging need separate review.

## Verify locally

Use Node 22 or newer. From the repository root, install the root dependencies if needed for CLI tests, then run the following.

```powershell
npm ci --prefix mcp --ignore-scripts
node mcp/check.mjs
node mcp/server.mjs
```

The check starts a temporary loopback endpoint and runs an SDK client through discovery, compilation, error handling and CLI parsing. The standalone server defaults to `http://127.0.0.1:4180/mcp` for development. A cloud client needs a reachable HTTPS deployment.

## Deploy the public service separately

```powershell
docker build -f mcp/Dockerfile -t itsademo-mcp:preview .
docker run --rm --read-only -p 127.0.0.1:4180:4180 -e MCP_ORIGIN=https://mcp.itsademo.app itsademo-mcp:preview
```

The container uses a non-root user, the dedicated lockfile and a small allowlist of files. It contains no recorder or customer footage. The example binds the host port on loopback for a reverse proxy on the same machine. Supply `MCP_ORIGIN` as the exact external HTTPS origin without a path. `PORT` defaults to 4180. External binding requires an HTTPS origin. TLS terminates at the proxy.

- Forward `POST /mcp` and preserve the public Host, content type, Accept and MCP headers. Use `GET /healthz` for readiness. The stateless service does not provide a persistent event stream. GET and DELETE at the MCP endpoint return 405.
- Requests are limited to 64 KiB of JSON. An Origin header, when present, must match the configured public origin. Keep proxy body logging off. Set a rate limit, concurrency limit and timeouts at the gateway. Permit no outbound connections from this service.
- Keep this public host anonymous. The separate Workspace endpoint authenticates each request, uses hashed keys with workspace permissions and never accepts browser cookies as MCP authorization. Recheck the public endpoint through actual assistant clients before advertising it.
- Publish privacy and support information, prepare a test workflow, review the [OpenAI plugin guidelines](https://developers.openai.com/plugins/plugin-guidelines) and [Claude directory submission process](https://claude.com/changelog/claude-directory-submission-portal), then submit separately. A working MCP endpoint alone does not confer a listing.
