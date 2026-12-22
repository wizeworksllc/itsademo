# AI stores

How ItsaDemo! gets into the Claude, ChatGPT and other AI stores. It follows the WizeLens plan (`docs/AI-STORES-PLAN.md` in `wizeworksllc/wizelens`), which holds the store rules and their sources.

There are two parts. The server is in this repository. The packages and the words for each store form are in `wizeworksllc/itsademo-plugins`. Edit `itsademo.json` there, then run `npm run build` and `npm run check`.

## State on December 21, 2026

| Part | State |
| --- | --- |
| Sign-in at `https://mcp.itsademo.app` (OAuth, CIMD and registration) | Live |
| Tool titles and hints, server name and icon, store codes, `/privacy`, `/terms`, install links | Built. Not released |
| Packages for Claude, ChatGPT and Codex, Cursor, Antigravity, Gemini CLI, Kiro, Cline and the MCP Registry | Built. Not published |
| Reviewer account | To do |
| Store submissions | To do |

## Order of work

1. A person reads [the privacy policy](../web/public/privacy.html) and [the terms](../web/public/terms.html).
2. Release this repository. The public check opens the new pages.
3. Create the public repository `wizeworksllc/itsademo-plugins`. Set its `MCP_REGISTRY_KEY` secret from `.local/mcp-registry-key.hex`, then delete that file. Its public half is [mcp-registry-auth.txt](../deploy/site/mcp-registry-auth.txt).
4. Create `reviewer@itsademo.app` with a password and a verified address. Add a scenario named **Product tour** with one finished video. The password goes only into the review field of each store.
5. Tag `v1.0.0` in the plugins repository. This checks the live pages, publishes `app.itsademo/mcp` to the MCP Registry and attaches the ChatGPT ZIP to the release.
6. Submit to each store with the text in `listings/`. An account owner must do this.

## Store codes

A store can ask for a file on the MCP host to prove that we own it. Put the code in `ITSADEMO_STORE_PROOFS` in [app.yaml](../deploy/k8s/app.yaml) and release. The code is public. Accepted names are `openai-apps-challenge`, `google-connected-apps` and `glama.json`. The API does not start with any other name.

```yaml
- { name: ITSADEMO_STORE_PROOFS, value: '{"openai-apps-challenge":"<code>"}' }
```

## Recording in a review

`request_recording` replays real clicks on a website, so its hints say that it can change things. ChatGPT and Claude can then ask before each use. The review test cases do not need a paired device. They read, create and update scenarios, and open a finished video.
