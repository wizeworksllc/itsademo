# Studio workspace design

## The workspace belongs to the author

Keep the main destinations visible. People can start with an application, import or edit a scenario, examine a failed run, download a video or switch workspaces. A new demo is one possible action on Home. Avoid forcing someone to choose a sequence of setup steps before opening existing work.

The four supplied references establish the visual direction. Use the brand mark already in the repository. The names, target selectors, accounts and recordings in design examples are illustrative.

| Destination | Primary task | Other ways in |
| --- | --- | --- |
| Home | Resume work | Inspect the production queue, search scenarios or download a recent MP4 |
| Applications | Manage site addresses and environments | Choose an application to inspect its scenarios or start another |
| Scenarios | Find, inspect, edit and run saved demonstrations | Compare versions and review past executions |
| Scenario editor | Work on one definition using Visual, Script or Record | Validate, inspect, test a step, review runs or open the existing Studio tools |
| Recordings | Play or save a completed video | Open the existing review player for visibility, masks and assembly |

## Visual rules

- Use the supplied horizontal logo, light neutral surfaces and Inter for the workspace. Keep headings compact with strong weight. Use the brand red for the page action, active destination, focus on a target and selected tools. Use a pale red selection background.
- At desktop width use a 228 px collapsible navigation rail, a 62 px toolbar and 16–22 px gutters. Keep workspace selection, worker availability and user identity at the bottom of the rail. Collapse navigation into a labeled menu on phones.
- Prefer dense, readable lists with actual counts and timestamps. Put details in the adjacent panel. Separate row inspection from checkboxes for batch work. Filter changes must never preserve invisible batch selections.
- Put the relevant action near the selected object. Show pending, successful and failed states with text as well as color. Reserve status colors for meaning.
- Keep three resizable editor areas for ordered steps, browser and log, and the selected step. Support keyboard movement and resizing. Stack the panes on narrow screens.
- Accept invalid work in progress where safe. Preserve invalid script text for correction. Parsing must succeed before replacing the visual draft. An older version opens as a draft and becomes current only on explicit save.

## Recording boundaries

Sign-in to the product being demonstrated is separate from Studio sign-in. Private login fields and approval screens must stay outside action capture. Element targeting overlays, logs and playback controls belong to Studio. The worker takes the validated script as input.

External clicks, selections and text can change real accounts. Require an explicit review before a live run and before a batch. Show the destination, scenario and input count. Repeating an action may repeat its effects. Cancel must leave the queue unchanged. A future live Record mode should preserve the first take for workflows that cannot safely repeat.

## Current implementation

The signed-in **Workspace** link opens `/workspace`. The existing recorder and assembly editor remain accessible. The new surface uses the same project records and the same portable Studio JSON. Applications group origins by name. Switching environments changes the starting address and still requires the existing site permissions. The catalog covers the most recent 500 non-trashed jobs. The editor stores prior explicit checkpoints within a 20-project-version window. Older autosaves are not backfilled.

Visual editing, script editing, scenario saves, full eligible cloud runs, batch requests, queue inspection, review and downloads use workspace data. Runs here default to private, signed-out cloud browsers. Use **Recording options** for site sign-in, a paired device, storage and visibility choices. Batch admission is per scenario, subject to the existing capacity limits. Previously admitted jobs can continue if a later request fails.

The built-in sample uses simplified controls. Eligible public HTTPS applications open an isolated, temporary browser in the editor. Visual, Record and Script share one draft. Picking a target never activates it. In Visual, **Run once** tests an action without editing the draft. In Record, **Run & add** applies an action and inserts a step only after the browser acknowledges success. Pausing returns to Visual on the same page. Both actions can change the site. Private mode sends input through the private sign-in channel without adding steps.

Keep confirmation beside the website so the selected control stays in view. **Esc** dismisses a pending action. The editor draws target outlines locally from control positions in the encrypted preview. Hovering over the preview does not move the remote pointer. Use the Hover action to trigger a site's own hover behavior. When a person picks a native dropdown, the worker can send a bounded list of enabled option labels over that channel. Only the chosen label belongs in a step. No browser controls or target outlines enter the recording.

Single steps and ranges use the current page. Preview all reloads the starting URL in the same browser. Linking the [browser extension](BROWSER-EXTENSION.md) changes the primary action to **Run in tab**. Each rehearsal shows the exact steps for approval, uses the linked session and creates no video. **Record video** uses the linked tab and opens a local download after review. **Sign in privately** stops capture until the author explicitly resumes there. Disconnect to restore cloud recording for compatible projects. A cloud video run opens a fresh browser and repeats the scenario. Avoid rehearsing actions that cannot safely repeat. Submission tracking remains planned.

The extension's review tab offers **Upload and render** for saved scenarios. It requires separate approval and publishes only the finished private recording. The local download remains available. This path never reruns the website.

## Local verification

To measure interaction latency, run `node platform/editor-live-check.mjs --latency` after rebuilding the local recorder. Add `--local-cache` with the optional Redis service running to exercise the shared relay. The check times eight field picks and eight visibility checks on the public HTTPBin form. Timing starts at the browser event and ends when the review controls or execution result appear in the page. This excludes browser startup, user decision time and video production. A local measurement cannot predict network delay to a hosted browser.

After building the recorder, `npm run test:editor --prefix platform` checks private input and targeting on a simulated page, then uses the real HTTPBin form in a disposable workspace. It changes a name field and pizza size, leaves the form unsubmitted and checks the resulting MP4.

The offline review is built by `node design/workspace/build.mjs` and checked by `node design/workspace/check.mjs`. Open [Workspace.html](../platform/.local/workspace/Workspace.html) locally. It uses fictional fixtures, sample stills and in-memory state, and makes no external requests. It is separate from the authenticated application.

For the signed-in checks, start the platform's Compose services and run `node platform/desk-check.mjs` from the repository root. The check creates a disposable database. If Windows reserves port 55432, set `ITSADEMO_LOCAL_PG_PORT` to the same free loopback port for Compose, migration, tests and local development. Apply migration 019 before using the new workspace against a persistent database.
