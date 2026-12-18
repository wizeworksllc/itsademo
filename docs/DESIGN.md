# Workspace design

## The workspace belongs to the author

Keep the main destinations visible. People can start with an application, import or edit a scenario, examine a failed run, download a video or switch workspaces. A new demo is one possible action on Home. Avoid forcing someone to choose a sequence of setup steps before opening existing work.

The four supplied references establish the visual direction. Use the brand mark already in the repository. The names, target selectors, accounts and recordings in design examples are illustrative.

| Destination | Primary task | Other ways in |
| --- | --- | --- |
| Home | Resume work | Inspect the production queue, search scenarios or download a recent MP4 |
| Applications | Manage site addresses and environments | Choose an application to inspect its scenarios or start another |
| Scenarios | Find, inspect, edit and run saved demonstrations | Compare versions and review past executions |
| Scenario editor | Edit steps or capture actions in Editor, edit the same definition in Script and review history in Runs | Set the brand and effects in Style, download files in Script or open a take in Videos |
| Recordings | Play or save a completed video | Use Videos on a scenario or Recordings across the workspace. Open the timeline directly with Edit video |

## Visual rules

- Use the supplied horizontal logo, light neutral surfaces and Inter for the workspace. Keep headings compact with strong weight. Use the brand red for the page action, active destination, focus on a target and selected tools. Use a pale red selection background.
- At desktop width use a 228 px collapsible navigation rail, a 62 px toolbar and 16–22 px gutters. Keep workspace selection, worker availability and user identity at the bottom of the rail. Collapse navigation into a labeled menu on phones.
- Prefer dense, readable lists with actual counts and timestamps. Put details in the adjacent panel. Separate row inspection from checkboxes for batch work. Filter changes must never preserve invisible batch selections.
- Put the relevant action near the selected object. Show pending, successful and failed states with text as well as color. Reserve status colors for meaning.
- Keep three resizable editor areas. In Editor, show the ordered steps, selected step settings and recording choices. During a session, move step settings to the right and put the active session in the center. Support keyboard movement and resizing. Stack the panes on narrow screens.
- Reserve browser controls and the interactive page for a live cloud session. With the extension, show captured actions, playback progress and a way back to the linked tab. For the CLI, identify the paired computer and where the video will be saved. Label the Forma simulation as a sample rehearsal.
- Keep the scenario open when a single recording starts there. Track the specific take above the steps, even after a refresh. Offer playback, download and editing once it finishes, and let the author decide when to switch views. Keep other takes available in Videos. Show an upload option for recordings saved only on a paired computer.
- When the user chooses Record video and links a tab, open approval once. Linking alone never starts a recording. After an upload, Continue in Workspace returns to the original linked scenario. A request sent to a different device opens that scenario’s video list on the requesting device through the Scenario videos shortcut.
- Accept invalid work in progress where safe. Preserve invalid script text for correction. Parsing must succeed before replacing the visual draft. An older version opens as a draft and becomes current only on explicit save.

## Recording boundaries

Sign-in to the product being demonstrated is separate from Workspace sign-in. Private login fields and approval screens must stay outside action capture. Element targeting overlays, logs and playback controls belong to Workspace. The worker takes the validated script as input.

External clicks, selections and text can change real accounts. Require an explicit review before a live run and before a batch. Show the destination, scenario and input count. Repeating an action may repeat its effects. Cancel must leave the queue unchanged. A future live Record mode should preserve the first take for workflows that cannot safely repeat.

## Current implementation

Sign-in opens `/workspace` directly. The root page handles account access only. `/studio` and `/workspace/tools` redirect to Workspace and preserve old scenario, assembly, review and brand bookmarks. The separate loopback website also uses `/workspace`, with its own local library. Existing project JSON, API contracts, browser storage keys and the hosted origin are unchanged.

The Workspace layout owns the sidebar, workspace switcher and mobile menu. Use `frame()` in `platform/desk.mjs` for regular pages and `present(panel)` for tools that temporarily replace the content while preserving the page underneath. Route navigation through `leaveTools()` so pending saves finish before switching views and failures keep the editor open. Reserve modal dialogs for focused forms, confirmations and private sessions.

The first edit in a session or after an explicit save preserves the previous version. Subsequent autosaves update the draft without retaining every intermediate edit. History covers a 20-version window. A conflicting edit can be kept as a copy. Script text stays in the editor until applied and restored versions require an explicit save. The catalog covers the latest 500 non-trashed jobs.

Visual editing, script editing, scenario saves, batch requests, queue inspection, review and downloads use workspace data. For a single website scenario, **Record video** offers the current browser extension first when available, other available paired browsers, the cloud browser, a local screen recording and computers running the CLI. Cloud runs default to private and signed out. Batch admission is per scenario, subject to the existing capacity limits. Previously admitted jobs can continue if a later request fails.

### Workspace controls

- **Settings** shows the signed-in account, workspace, available cloud starts and storage controls. Create a workspace there, switch in the sidebar, or sign out. Workspace owners can also open **Recordings → Storage and trash** to preview, restore or permanently delete a video and choose a recovery period for future deletions. Restoring a recording keeps it private.
- **Devices → Pair computer** accepts the temporary code from the CLI. Check the workspace and computer before approving. Permission to list saved scenarios and request recordings on paired browsers is optional. Confirm in your terminal to finish pairing. Revoking access stops active recordings on that computer and cancels queued jobs.
- **Applications → Settings** shows recording options for each website scenario. The same controls are available in the scenario editor. The CLI can use a fresh browser or a dedicated profile on an HTTPS site. For custom scenarios, saving locally returns only job status. Saving in the workspace makes the recording available for private review. Approve the take in the terminal.
- **Cloud browser** offers a fresh session or a private sign-in where supported. Select **Manage site connections** to review permitted services, or **Check site** to inspect the page before recording. A private preview uses a cloud start. Capture stays off until the author approves the starting screen. **Scenarios → Runs** shows available blocked-site suggestions for a selected take.
- **Scenarios → Import** accepts editable JSON projects and branded project files with artwork. Importing saves a draft for review and never starts playback.
- **Settings → Manage brands** opens the workspace library without applying changes to a scenario. In a scenario, **Style** shows the current logo, colors, typeface and effects. Owners can choose a different brand or use the default. Old tools bookmarks open Style.
- **Script** offers a portable project file, a CLI script or a branded bundle next to the editable definition. Downloading reads the current text and leaves the draft untouched. Private sign-in steps stay in the portable file and require the extension.
- **Production queue** is a sidebar destination. Its recent activity and the scenario’s Runs tab share playback, download and editing actions with Home and Recordings. Locally saved runs offer an upload with the scenario already selected. Submissions stays out of navigation until tracking is available.
- **Applications → Recordings** filters by application. **Scenarios → Videos** opens that scenario’s takes. In Recordings, filter by original or edited video and visibility. **Edit video** opens a recording’s timeline. **Open current edit** returns to the saved timeline behind an eligible export. **Combine videos** opens the shared scenario timeline. Saved edits protect their source recordings from deletion.
- The new views share the existing assembly, masks, and brand controls with the standalone editor. Older Studio bookmarks still work. New notification links lead to Workspace and survive sign-in.

The built-in sample uses simplified controls. Eligible public HTTPS applications open an isolated, temporary browser in the editor. Editor and Script share one draft. **Capture actions** adds steps to that draft. Picking a target never activates it. In the live browser, **Run once** tests an action without editing the draft. During capture, **Run & add** applies an action and inserts a step only after the browser acknowledges success. **Pause capture** keeps the same page open. Switching away from Editor ends cloud action capture. Both actions can change the site. Private mode sends input through the private sign-in channel without adding steps.

Keep confirmation beside the website so the selected control stays in view. **Esc** dismisses a pending action. The editor draws target outlines locally from control positions in the encrypted preview. Hovering over the preview does not move the remote pointer. Use the Hover action to trigger a site's own hover behavior. When a person picks a native dropdown, the worker can send a bounded list of enabled option labels over that channel. Only the chosen label belongs in a step. No browser controls or target outlines enter the recording.

Single steps and ranges use the current page. **Run scenario** tests every step from the starting page without producing a video. With the [browser extension](BROWSER-EXTENSION.md), each rehearsal shows the exact steps for approval and uses the linked session. **Record video** uses the linked tab and opens a local download after review. **Sign in privately** stops capture until the author explicitly resumes there. Disconnect to restore cloud recording for compatible projects. A cloud video run opens a fresh browser and repeats the scenario. Avoid rehearsing actions that cannot safely repeat. Submission tracking remains planned.

The extension's review tab offers **Upload and render** for saved scenarios. Authors can instead select **Automatically upload privately** when approving a recording. Paired browsers remember that choice per workspace. The local download remains available. This path never reruns the website.

## Local verification

To measure interaction latency, run `node platform/editor-live-check.mjs --latency` after rebuilding the local recorder. Add `--local-cache` with the optional Redis service running to exercise the shared relay. The check times eight field picks and eight visibility checks on the public HTTPBin form. Timing starts at the browser event and ends when the review controls or execution result appear in the page. This excludes browser startup, user decision time and video production. A local measurement cannot predict network delay to a hosted browser.

After building the recorder, `npm run test:editor --prefix platform` checks private input and targeting on a simulated page, then uses the real HTTPBin form in a disposable workspace. It changes a name field and pizza size, leaves the form unsubmitted and checks the resulting MP4.

The offline review is built by `node design/workspace/build.mjs` and checked by `node design/workspace/check.mjs`. Open [Workspace.html](../platform/.local/workspace/Workspace.html) locally. It uses fictional fixtures, sample stills and in-memory state, and makes no external requests. It is separate from the authenticated application.

For the signed-in checks, start the platform's Compose services and run `node platform/desk-check.mjs` from the repository root. The check uses a disposable database for workspace creation, pairing, recording, storage and recovery. It simulates the public website and private cloud preview without entering credentials or sending live actions. If Windows reserves port 55432, set `ITSADEMO_LOCAL_PG_PORT` to the same free loopback port for Compose, migration, tests and local development. Apply all numbered migrations through 022 before using these controls against a persistent database.
