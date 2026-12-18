# ItsaDemo! MCP

Use the assistant that already understands the feature. It can get a machine-readable authoring guide or compile an editable Workspace scenario. The author reviews the result and chooses a recording device. No embedded assistant, model keys or model calls are involved.

## Work from a checkout

Run `node mcp/guide.mjs` from the repository root. The JSON output includes a complete starter project and local commands. A coding assistant with workspace access can read the guide directly. There is no need to send the conversation to a second assistant.

Two separate file types cross the handoff.

| File | Use |
| --- | --- |
| `demo.itsademo.json` | Save the `project` object here, then open it with **Scenarios → Import**. A new editable draft opens for review. |
| `demo.json` | Save the `script` object here to validate with `node bin/itsademo.js validate demo.json`. Check actions and targets before recording. |

Use only test values. Leave voice off for model-free recording. The CLI has an optional local speech model. When using full CLI scenarios with advanced actions, review rules or supervised capture, follow [the CLI guide](../docs/SCENARIOS.md) directly.

For [private sign-in in the extension](../docs/BROWSER-EXTENSION.md), put `{"action":"signIn"}` before any login interaction. Add a visibility check after the checkpoint. The author signs in privately and resumes in their application tab. For these projects, `compile_demo` returns `script: null`. Validate the project with `node bin/itsademo.js validate demo.itsademo.json`, import it and use **Record video** in the linked tab.

## Streamable HTTP service

The hosted endpoint is `https://mcp.itsademo.app/mcp`. Use tool discovery to check which features are available on the connected release.

| Tool | Input | Result |
| --- | --- | --- |
| `demo_guide` | Empty object | Guide, supported actions and locators, example project and commands |
| `compile_demo` | Object containing a `project` as described in the guide | Normalized project, CLI script, counts and destination for review |
| `prepare_browser_recording` | A public example `project` | A Workspace link for the user to review, save and route to a recording device |

The review link contains the entire draft in its URL fragment. Anyone who sees the link can decode it. It can appear in browser history, chat transcripts and logs. Never include private data. Start addresses with query strings or fragments are rejected. Payloads over 8,000 encoded characters require a project file. Use **Scenarios → Import** for local files. The recording browser always requires confirmation.

The HTTP process uses the [MCP SDK](https://modelcontextprotocol.io/docs/sdk). Each request gets a new transport. The tools are deterministic, stateless and read-only. They do not open target URLs, execute commands, access profiles, save files, retrieve private workspace state or take a full chat transcript as input. The compiler checks the supported Workspace subset. Use the actual CLI for final validation.

A remote tool receives the arguments the client sends. Keep secrets, customer data and private addresses out of those arguments. The service holds input in memory for processing and returns a response. Infrastructure and client logging need separate review.

## Verify locally

Use Node 22 or newer. From the repository root, install the root dependencies if needed for CLI tests, then run the following.

```powershell
npm ci --prefix mcp --ignore-scripts
node mcp/check.mjs
node mcp/server.mjs
```

The check starts a temporary loopback endpoint and runs an SDK client through discovery, compilation, error handling and CLI parsing. The standalone server defaults to `http://127.0.0.1:4180/mcp` for development. A cloud client needs a reachable HTTPS deployment.

## Deploy separately from the recorder

```powershell
docker build -f mcp/Dockerfile -t itsademo-mcp:preview .
docker run --rm --read-only -p 127.0.0.1:4180:4180 -e MCP_ORIGIN=https://mcp.itsademo.app itsademo-mcp:preview
```

The container uses a non-root user, the dedicated lockfile and a small allowlist of files. It contains no recorder or customer footage. The example binds the host port on loopback for a reverse proxy on the same machine. Supply `MCP_ORIGIN` as the exact external HTTPS origin without a path. `PORT` defaults to 4180. External binding requires an HTTPS origin. TLS terminates at the proxy.

- Forward `POST /mcp` and preserve the public Host, content type, Accept and MCP headers. Use `GET /healthz` for readiness. The stateless service does not provide a persistent event stream. GET and DELETE at the MCP endpoint return 405.
- Requests are limited to 64 KiB of JSON. An Origin header, when present, must match the configured public origin. Keep proxy body logging off. Set a rate limit, concurrency limit and timeouts at the gateway. Permit no outbound connections from this service.
- The current tools are anonymous utilities. They have no authenticated project storage. Avoid adding account access or remote execution without a separate authorization design. Recheck the public endpoint through actual assistant clients before advertising it.
- Publish privacy and support information, prepare a test workflow, review the [OpenAI plugin guidelines](https://developers.openai.com/plugins/plugin-guidelines) and [Claude directory submission process](https://claude.com/changelog/claude-directory-submission-portal), then submit separately. A working MCP endpoint alone does not confer a listing.
