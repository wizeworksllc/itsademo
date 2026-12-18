# ItsaDemo! recording platform

Workspace runs in a browser. The managed service is designed for recording from a phone without a desktop. Hosted Workspace and the local preview can send Forma and approved Workspace projects to a paired CLI. Independent CLI use stays available.

**Cloud recording is still in development.** The local Cloud runner can [record live public sites](#live-public-recording) in a fresh browser, with private same-site sign-in and an optional [Microsoft preview](#microsoft-work-or-school-preview). Use the paired CLI for internal sites or flows that need a trusted desktop. Hosted launch requires [live signed-in and signed-out recording](../docs/PLATFORM.md#cloud-recording-launch-requirements) directly from Workspace.

## Try the local preview

Sign-in opens [Workspace](../docs/DESIGN.md) directly. Start from Home, Applications, Scenarios, Recordings, Production queue or Devices in the sidebar. **Settings** contains your account, storage and workspace controls. The same navigation stays available while you review, mask or edit a video, manage brands or export scenario files. On a phone, use the menu in the top bar. Existing Studio and tools bookmarks redirect into Workspace.

**Devices** shows [recorder status and update instructions](../docs/BROWSER-EXTENSION.md#check-for-an-update) for the current browser. The uncached `/recorder-version.json` response comes from the manifest packaged with the hosted ZIP. When releasing a new extension, update `version` in the manifest and `recorderBuild` in both `worker.js` and `studio.js`. Chrome can run previously loaded scripts after the manifest changes. The package build checks that all three versions agree. Run `npm run test:recorder-status --prefix platform` with local test services to exercise the update, reload and reconnect messages.

Starting with 0.5.5, the extension accepts a real click on **Reload recorder** in Workspace. The worker rejects restarts while any browser tab is linked or a recorder review is open. The unpacked build still requires extracting the ZIP. Browser-managed builds use the browser update service on demand. The test suite simulates store responses. Run `npm run test:recorder-status --prefix platform -- --chrome-upgrade` with desktop Chrome to replace a disposable build’s files, restart it from Workspace and verify the new version.

### Review and download

Choose **Play** in Workspace to watch, jump between recorded moments, download an MP4 or report, and manage link access. The player keeps the originating list or scenario open behind it. **Edit video** opens the selected recording in the same tab. The sidebar remains available. Existing Studio review links still work.

Migration 021 adds an optional permission for a paired CLI to list browser and saved scenario names and request a recording. Older pairings keep their previous permissions. See [requesting a recording](../docs/BROWSER-EXTENSION.md#send-a-request-from-the-cli). On Windows, if Credential Manager returns error 8 when saving a device token, the CLI uses Windows data protection scoped to the current user under `%LOCALAPPDATA%\ItsaDemo\devices`. Unpairing removes that file. The fallback only applies to device tokens.

Install the dependencies for the platform, root and MCP packages, then run `npm run test:dispatch --prefix platform` to exercise the review link, workspace pairing and request approval flow against disposable local services. `node platform/device-check.mjs` also tests the operating system credential store and removes its temporary pairing.

New video renders, including private videos, carry the ItsaDemo mark in the lower-right corner. The shared artwork is in [watermark.js](../src/watermark.js). Rendering applies it after camera moves and composition. Paired devices and independently deployed recording workers need the updated recorder to stamp their output.

Extension 0.4.2 stamps local MP4 and WebM downloads with the 1920 × 1080 renderer's badge packaged as `extension/watermark.png`. For a saved scenario, the extension also prepares a separate temporary MP4 for Workspace when the browser supports both encoders. The author can inspect the covered corner before approving the upload. Both encoders pause for private sign-in. Older files stay unchanged.

### Try a website in the scenario editor

Extension 0.5.0 adds **Devices** and opt-in private upload. Apply migration 020 before serving Workspace. The unpacked build is packaged at `/recorder.zip` in the hosted API image. Its background check uses `/v1/browser-pulse` without login cookies. A hashed, per-workspace key can report presence and check for pending requests. Only a signed-in owner can issue, read or remove requests. Opening a request also requires the paired browser key. Presence expires after 95 seconds. A request pins one project version for ten minutes and can open once. No command runs remotely without local approval.

Use `npm run test:devices --prefix platform` for a phone-sized request, a paired desktop capture, automatic upload, a portrait MOV import and revocation. Native screen uploads reuse the private transfer and render service, with no invented browser timing data.

Select **Browser extension** in **Build and test** to [capture steps, rehearse or record a local video](../docs/BROWSER-EXTENSION.md). The **Sign in privately** step releases tab capture until the author resumes. **Scenarios → Import** accepts Workspace project JSON from MCP or your own assistant. After **Disconnect**, select **Cloud browser** to switch to a cloud session. **Open live browser** is the cloud option described below.

Extension 0.4.0 can send a reviewed MP4 to the render worker. The Workspace document uses the signed-in workspace session for `/v1/tab-video/begin`, `part`, `finish` and `cancel`. The API checks ownership and project version, reserves private storage and accepts ordered 512 KiB blocks. A render claim verifies the source checksum before processing. Only the rendered video becomes a library recording. The temporary input is removed by normal cleanup after a terminal state. The user can retain their original locally. Roll out matching API and render workers before distributing the updated extension.

For local development, start the database and storage services and run the migrations below. Run `npm run build:record --prefix platform` and start the server with `npm run dev:live --prefix platform`.

1. In **Applications**, add the website address, then choose **Create scenario**. Set a specific starting page under **Scenario settings**. Save a valid scenario with voice off. You can keep the initial wait while building your steps.
2. Choose **Open live browser**. Each preview uses one cloud start, lasts up to three minutes and follows the same public website and approved connection settings as recording. Point to a control to highlight it. Scroll with the wheel, swipe or use the arrow buttons. **Zoom** lets you pan around small controls. Choose **Fit** to scroll the website again.
3. For same-site sign-in, choose **Private**. Choose a field, type in the masked box and press Enter to send the text privately. Use **Tab** to move to the next field. Confirm the sign-in click, then choose **Exit private**. Never put credentials in steps. A visible password or verification field blocks step capture and replay. For other sign-in options use **Recording options**.
4. Choose **Capture actions** and select a control. Review the action above the page. Type test text or choose a menu option when prompted. Large menus may ask for an exact option label. **Run & add** applies the action and inserts it after the selected step if successful. **Esc** cancels it. Choose **Pause capture** to try actions with **Run once** without adding steps. These actions still affect the website. To change a target without clicking it, use **Pick element** in the inspector.
5. **Run step** and **Run from here** use the current page. **Run scenario** reloads the starting page with the same session. A failed step stops replay. Use waits up to ten seconds in preview. Focus and highlight are target checks here. Review camera movement in the finished video.
6. **Save** keeps the steps. **Close browser** ends the preview job, which appears as cancelled. **Record video → Cloud browser** can record the steps again in a fresh signed-out browser. Use **Recording options** for a private sign-in before recording. Changes made on the website during preview are real and closing the browser will not undo them.

The editor targets controls in the main page. Embedded frames, file uploads and separate login windows are unavailable for action capture.

### Live preview responsiveness

The editor sends one encrypted input immediately, independently of the pending screen request. It waits for the worker's encrypted acknowledgement before accepting the next action. A lost reply never triggers an automatic repeat of a click or form submission. The author and worker can each leave one short request open for the other. These waits are bounded at 800 ms and 250 ms respectively. API replicas with separate processes check the shared slot every 35 ms while waiting. Idle frames reuse the last encrypted screen when the image and metadata are unchanged. Site traffic continues during these waits. The three-minute session and 96 MiB transfer limits still apply.

If Windows reserves the default PostgreSQL port, set `$env:ITSADEMO_LOCAL_PG_PORT='25432'` in PowerShell before starting Compose. Use the same setting in shells that run migrations, tests and the local server.

Install the repository's recording dependencies and use Node 24 with Docker Desktop running Linux containers. From the repository root run the following commands.

```sh
npm ci --prefix platform --ignore-scripts
npm run infra:up --prefix platform
npm run migrate --prefix platform
npm run dev --prefix platform
```

Open [the platform preview](http://127.0.0.1:4175/). The [local Workspace](http://127.0.0.1:4174/workspace) runs separately and keeps its own browser library.

1. Select **Create account**. Use a test email and a unique password of at least 12 characters. By default, open the latest `verify-*.txt` for your address in `platform/.local/mail/`. Paste its link into your browser, choose **Verify email**, then sign in. Choose **Open example** to inspect the Forma sample, then **Record video → Confirm and record**.
2. Close the tab once the job appears. Leave the server running. Sign in with the same account in another browser on this computer. Select the same workspace and project if needed.
3. Choose **Recordings → Play** when the job is ready. Play the MP4, then download the video and report.
4. [Pair a computer](#pair-a-computer) to record the same sample with a CLI you start separately. Try cancelling during recording. A new attempt requires a new **Start recording** action.

**Settings → New workspace** creates a separate workspace with a starter scenario. Switch workspaces in the sidebar. Recordings retain the version used when they started.

### Start a demo

Home offers starting points when the only project is the untouched Forma sample. **Skip for now** remembers your choice for that account and workspace in this browser. **New demo** on Home or Recordings brings back these choices. The sidebar remains available throughout.

- **Record my website** saves a one-page scenario with an editable hold time of 1–60 seconds, initially ten seconds. Review the recording settings or cancel to keep editing the saved scenario.
- **Capture my actions** saves the starting page. In the editor, choose the browser, then **Capture actions**. Review the steps and replace omitted text before adding them. Choose **Record video** separately.
- **Upload a recording** creates a named demo when you approve a private upload. To add a take to an existing scenario, use **Recordings → Upload screen recording** instead.
- **Import a scenario** opens an ItsaDemo JSON file for review. **Start with a blank scenario** opens the manual editor.
- **Try an example** lets you inspect or record the Forma walkthrough.

### Record a website without installing anything

For a single timed page with no narration, Workspace checks which recorders can run the scenario. If there is no browser extension or online paired recorder, it skips the device picker. Reopening the scenario and choosing **Record video** repeats the check.

1. When a live cloud browser is available, choose whether to sign in first and who can watch. The default is private. **Start recording** uses one cloud start. **Open private browser** keeps capture paused until you approve the starting screen.
2. To use your own signed-in tab, choose **Record on this device instead**. This option opens directly when the cloud cannot record the page. **Check again** rechecks availability without making another scenario.
3. Follow **Open website**, sign in and hide sensitive content. Return to Workspace, choose **Choose website tab** and share just that tab. Confirm the live preview shows the correct page. Workspace cannot verify the URL of a manually shared tab. Any navigation in that tab during capture can appear in the video.
4. Start the timed recording or cancel the preview. Use **Stop recording** to finish early. The silent clip stays in the current page until you approve **Upload privately**. Discarding or closing the page loses the local take. The uploaded video is watermarked and has no automatic step timings.

Tab capture requires a browser that supports sharing a single tab and encoding H.264 MP4. Workspace rejects windows, entire screens and unidentified surfaces. If sharing is unavailable, use your device’s screen recorder, review and trim the result, then choose **Upload a recording**. A full workspace needs free space before either path can save a video.

Run `npm run test:onboarding --prefix platform` with local PostgreSQL, Chrome and FFmpeg. The check uses a disposable database and an in-memory verification inbox. It simulates cloud availability, limits and a small screen without tab sharing. An isolated Chrome profile shares a uniquely titled local fixture tab. The check records, reviews, uploads, renders and downloads a private MP4 without visiting a customer site.

### Pair a computer

Use the CLI on the computer that can reach your site. Sign in to [Workspace](https://studio.itsademo.app) on any device. Keep the computer awake during a paired take. The CLI connects out to Workspace. You don't need to open an inbound port.

1. From the repository root, run `node bin/itsademo.js device pair "Workspace laptop"`. On Windows you can also use `.\itsademo.cmd device pair "Workspace laptop"`.
2. In Workspace select the intended workspace, open **Devices** and enter the code from your own terminal within five minutes. Choose **Review**. Check the computer name, workspace and capabilities before choosing **Approve pairing**. Use **Decline** to invalidate an unexpected request.
3. Compare the workspace name and short ID in the terminal with the Devices panel. Type `yes` only if both match. The grant allows automatic Forma recordings in a fresh browser. Custom requests require a separate decision in the terminal for every take.
4. Run `node bin/itsademo.js device run`. Select the computer when it appears online, then start a recording. Keep the CLI running. Ctrl+C stops the listener and may interrupt active work.
5. Check the saved pairing with `node bin/itsademo.js device status`. Use **Devices** → **Revoke** to stop a device from the browser. Active jobs become interrupted and queued jobs are cancelled. Completed videos stay available. Run `node bin/itsademo.js device unpair` to revoke and clear the local credential, including after browser revocation.

Each OS user can pair one workspace per Workspace address. Hosted pairing defaults to `https://studio.itsademo.app`. For local development set `ITSADEMO_PREVIEW_ORIGIN` to the exact `http://127.0.0.1:PORT` before each device command. Existing local pairings keep their original keys. The CLI uses an ItsaDemoDevice entry in the operating system credential store. PostgreSQL holds digests of the pairing code, polling secret and device token. Pairing attempts are limited across API instances.

### Who can watch a recording?

**Private** is the default. Signed-in workspace members can watch. Signing in to the site being recorded is a separate step. Successful cloud recordings and exports email the author. A private success email includes one still from the finished video as an inline attachment without a public image URL. Anyone who receives a forwarded copy can see that still. The review link requires workspace access.

**Public** means anyone with the link can watch without signing in. Videos are unlisted. The watch link grants access to the finished video only. Your script, report and workspace stay private. Anyone who can watch can also save a copy.

Choose the audience before starting a cloud recording, or open **Recordings → Play** afterward. **Create public link** makes the video available and **Copy link** copies its address. **Make private** revokes that link. Moving a recording to Trash also revokes it. Restoring the video keeps it private. Publishing again creates a different link. Already downloaded copies remain with viewers.

Paired recordings uploaded to Workspace and new exports start private. Share them from Review. A recording kept only on the computer has no workspace watch link.

### Edit a workspace project

Choose **Scenarios → New scenario** or select a scenario and choose **Edit scenario**. Use **Add step** to extend the current scene, **Add scene** to create another, and **Scenario settings** for the URL and video options. Applied edits save automatically. Wait for **Saved** before closing the tab. Restoring a version opens a draft for review. Choose **Save** to keep it. Bookmark the open scenario to resume it on another signed-in device.

In **Editor**, select a step to edit it in the center. **Script** edits the same scenario and **Runs** shows its history. Choose the browser under **Build and test**.

- **Capture actions** builds steps as you browse. Review them before adding them to your scenario. With the extension, also choose **Capture actions** in the website tab. In the cloud browser, choose **Pause capture** when you finish.
- **Run scenario** tests the current steps from the starting page. The test creates no video. Changes to the real site still take effect.
- **Record video** creates a walkthrough. Select a recording device or approve recording in your linked tab. If a browser is already linked, disconnect it to choose another device.

- **Use browser extension** links a tab in your browser. Watch the site in that tab. Workspace shows captured actions and step progress. **Go to tab** brings you back to the website.
- **Open live browser** puts the interactive cloud browser in the center. The test buttons in the Cloud browser section also request a cloud session. **Close browser** returns to editing.
- **Choose computer** sends a recording request to a paired CLI after you confirm. Choose private workspace storage for editing here. If you save only on the computer, use **Upload video** when you’re ready.

When you record from a scenario, you can keep working there. The area above the scenario follows the take you started. With the extension, choose **Continue in Workspace** after uploading. Once processing finishes, choose **Play**, download the **MP4**, or open **Edit video** as a workspace owner. Closing the status leaves the recording in **Videos**. **Production queue** shows all runs, including batches. If you request another browser from your phone, approve on that browser and use **Scenario videos** on the phone to see completed uploads.

Each save checks the version you opened. If someone else saved first, choose **Keep a copy** or **Reload saved version**. If the connection drops, keep the tab open and reconnect, then choose **Save**. You can also **Download draft**. A branded backup needs access to its artwork. Unsaved edits live in this tab and can be lost on close or sign-out. Keep passwords and private links out of all fields.

To bring in an existing project, choose **Save project file** in local Workspace. In the platform choose **Scenarios → Import** and select that JSON. This creates a new copy including the attached brand. The draft limit is 2 MB and the import limit including artwork is 11 MB. Recordings and timelines stay in the original library.

### Use workspace brands

1. Open **Settings → Manage brands** to work on your library or **Style → Choose brand** in a scenario to apply a brand. Start from the template, select **New brand** or import a Workspace brand JSON. Choose a PNG logo and optional mark, up to 3 MiB and 16 megapixels each. Preview the opening, frame and closing layouts.
2. **Save brand** adds or updates the workspace library entry. **Apply to scenario** also attaches this version to the draft and sets the embedded frame, zoom, highlight and caption switches. Voice stays as set. You can change any effect in **Style**. Wait for the save indicator before leaving Workspace.
3. A project keeps its chosen version until you apply another or select **Use default brand**. Removing a library entry leaves saved snapshots available to existing projects and exports. To use an updated kit on existing cards and transitions, apply it to the project and choose **Use current project brand** in the video editor. Footage already rendered keeps its original branding.
4. In **Script**, choose **Save project file** for an editable copy or **Download CLI script** for an unbranded CLI script. Scenarios with private sign-in support the editable copy only. **Download CLI bundle** downloads a ZIP for a branded project. Extract it with the brand folder beside `demo.json`. **Save project file** includes the artwork for Workspace import. Both files can contain private project details and logos.

The library belongs to one workspace. Each change checks a version to prevent competing edits from overwriting each other. If another browser saved first, export your unsaved brand, reopen Brands and import your copy. PostgreSQL holds the library, snapshot hashes and metadata. The verified kit JSON including PNGs lives in the private media store. Workspace keeps artwork in memory while editing. An imported project keeps its own snapshot until you explicitly save the brand to the library.

### Review and edit scenario videos

1. Open a scenario and choose **Videos**. Select a take to play it, jump to a scene, download the MP4 or manage sharing. **Load older videos** shows more takes. The **Runs** tab includes failed and pending attempts. A matching scene in the editor also offers a shortcut into the latest timed recording.
2. Owners can choose **Edit video** on an original recording. Each take has its own autosaved timeline. Select **Add clip** to include other recordings of this scenario. **Recordings → Combine videos** opens the shared scenario timeline. Use the video type filter to separate original recordings from edited videos. **Open current edit** on a new export opens the latest saved timeline that produced it. That timeline can have changed since export.
3. Drag clips or trim their ends, split, freeze, adjust speed, add title cards or change the camera. Use **Timeline** to add a caption, image, overlay, voiceover or music. The inspector edits the selected item. Drag an audio waveform to change its start, set the volume and fades, or loop music. Drag images on the preview to position them. Use the ends of captions and overlays to adjust their timing. Images and shapes belong to the source clip. **Follow edits** can link captions and audio starts to changes in the footage. Existing captions baked into a recording stay part of its pixels.
4. **Play all** renders a combined preview. Enable **Burn captions into MP4** to include captions in the video. Wait for **Saved in workspace** before leaving. A save conflict offers a retry or a reload that discards unsaved edits after confirmation.
5. **Export video** queues a new private video. It appears beside the original when ready. Play the result, inspect its chapters and download the MP4. Cancel a pending export in the production queue.

The editor supports up to 24 clips including cards, one hour of video and a 1 GiB output. Each recording clip accepts up to eight timed overlays. Upload PNG, JPEG or WebP images of up to 12 MiB. The browser converts each to PNG up to 1920 pixels per side and 4 MiB. Add one voiceover and one music file in WAV, MP3 or M4A. Each track is limited to 32 MiB before and after decoding, about 2 min 54 s at 48 kHz stereo. Replace or remove a track in **Audio mix**.

Migration 022 separates edit drafts and adds a reference table for uploaded media. Apply it before starting the updated API. Update the renderer and worker together. Audio and images use the configured private media store. PostgreSQL stores sizes, hashes and references. A scenario can hold 128 MiB of edit assets, with up to 16 distinct files in a single edit. A later upload can reclaim files older than 24 hours if no saved plan or active export needs them. Removing a timeline item does not immediately erase the uploaded file. Device-only recordings still need to be uploaded before editing here.

### Download a masked copy

From **Review & share**, choose **Mask details** on a recording or an assembled export. Drag over a private detail, then adjust its first and last frames. Both endpoints are included. The editor keeps these settings in the current tab only. Choose **Create masked copy**, watch the result, then **Save masked MP4**. The new file has opaque masks and no audio. Watch for details that move during zooms or appear in burned-in captions.

The original video, report and assembly stay unchanged. **Save original** still downloads the unmasked file. A mask does not follow a source into an assembly. Apply masks to the final export before sharing it. The platform never saves a second workspace video for this operation.

The workspace owner sends a video ID and checksum to `/v1/assembly/mask-info`, then includes the validated plan in `/v1/assembly/mask`. Both require the active workspace and project. The worker checks the original hash, frame count, dimensions and orientation. It processes the first video stream with the CLI redactor, drops audio and chapters, checks the output and streams the result through the authenticated API. Keep this tab open until review and download are complete. Large files may exceed mobile memory or the five-minute worker deadline.

Rebuild the Docker render image with `npm run build:render --prefix platform`. Run `node platform/check.mjs --azurite --docker-render` to check the silent output frame by frame and verify the original and workspace boundaries. Run `node web/qa/masks.mjs` for standalone Workspace.

### Render workers

By default the preview starts two separate render workers and replaces a worker that exits. Each handles one export, preview or metadata inspection at a time. Workspace shows **Waiting for renderer** until a worker picks up an export. A queued export survives an API restart and uses the timeline and brand saved at submission. If a worker stops during an export, the lease expires after 15 seconds. The job becomes **Interrupted**. Reopen the saved edit and choose **Export video** for a new attempt. The saved timeline and original recordings remain available.

The [assembly service](assembly-service.mjs) verifies the project and pins the plan. The [broker](render-broker.mjs) streams only the selected sources over authenticated HTTP. The [worker](render-worker.mjs) checks each file's hash, stages it in its own temporary directory and runs the shared renderer in a child process. Allow temporary disk space for the source files and output. Previews and metadata requests expire with the browser request. They wait up to 30 seconds for a worker. Exports publish through the same verified block upload path as recordings.

To test an independently started renderer, set `ITSADEMO_RENDER_TOKEN` to the same freshly generated 32-byte lowercase hex secret in the API and one worker environment. This switches the API to a single external worker slot. Keep the token out of command arguments and source control. Start the API normally and run `npm run render-worker --prefix platform` from the checkout in the worker environment. The worker uses `http://127.0.0.1:4175` by default. For another loopback port set `ITSADEMO_RENDER_ORIGIN`. Give the worker its own writable temporary directory and access to FFmpeg, FFprobe and the repository dependencies. It needs no database, mail, account or Blob Storage credentials. The worker token can claim jobs across workspaces, so keep it private and rotate it by restarting both processes with a new value.

### Disposable Docker renders

With Docker Desktop in Linux container mode and the [local infrastructure](#try-the-local-preview) running, use these commands from the repository root. Stop the existing port 4175 preview first if it is already running.

```sh
npm run build:docker --prefix platform
npm run dev:docker --prefix platform
```

For an independently started worker, start the API with the external worker token as described above. Use `npm run render-worker --prefix platform -- --docker-render` in the worker environment. For either mode the worker needs access to the local Docker engine. Rebuild the [image](Render.Dockerfile) and restart the worker after changing rendering code. The worker resolves `itsademo-render:preview` to a local image ID at startup. A missing image or failed container stops that operation. The normal `npm run dev --prefix platform` command keeps the original host renderer.

Each probe, preview and assembly export gets a fresh [container](docker-render.mjs). The host worker handles authorization, downloads and uploads. It [streams](render-io.mjs) the selected inputs through standard input and checks the result length and SHA-256 before using the returned video. Docker receives no job token, database or storage credentials, host directory mount or Docker socket inside the container. The application server stays on the host. The same limits apply to [managed Forma recordings](#offline-forma-recordings).

| Per-container setting | Local value |
| --- | --- |
| CPU and memory | 2 CPUs, 3 GiB including temporary files, no additional swap |
| Scratch space | 2 GiB in `/tmp` shared by staged originals, artwork, intermediate files and the output |
| Process limit | 256 |
| Runtime | UID and GID 1000, read-only root, all capabilities dropped, no new privileges |
| Connectivity | No network, no published ports, Docker logging disabled |

Leave space on the host for its private staging directory as well. The worker downloads full originals even for short trims. Large inputs can exhaust scratch space before reaching the 1 GiB output limit. Docker removes containers when they exit. The worker explicitly removes its own container on cancellation. If the host shuts down abruptly, check for abandoned staging directories and inspect `docker ps -a --filter label=app.itsademo.role=render` before cleanup.

The API and supervising workers share a trusted development machine. The external worker currently accepts loopback HTTP only. Azure hosting still needs independent identities, authenticated service networking and cleanup after host loss.

### Live public recording

From the repository root, start the [local infrastructure](#try-the-local-preview) and stop any previous preview on port 4175. The commands below enable public HTTPS projects on the loopback development server. The recorder runs on the Docker host, independently of the author's tab. No paired device or preloaded page copy is required.

```sh
npm run build:docker --prefix platform
node platform/dev.mjs --docker-render --docker-record --live-public
```

1. Open **New scenario** and create a Workspace walkthrough using the final public HTTPS URL. To try a read-only example, choose **Scenarios → Import** and select [live-uuid.json](examples/live-uuid.json). It opens HTTPBin's interactive API docs and requests a fresh UUID.
2. Review the actions in Workspace, then choose **Save**. Keep credentials and private links out of drafts. Live clicks and form submissions can change real data.
3. Choose **Record video → Cloud browser**. Review the site and additional destinations. Choose **Record signed out** and check the audience before selecting **Confirm and run**. Once the recording starts you can close the tab. Return to **Recordings** to play the finished video and download its report.

The pilot supports up to 10 scenes and 100 compiled steps with voice off. Each job starts with a clean browser and has two minutes for recording and rendering. During capture, popups, downloads and leaving the starting origin stop the job. Background requests to other origins are denied unless configured below. A page may render incompletely when a dependency is blocked.

#### Project site connections

The public [site connections guide](../web/public/site-connections.html) is available at [the local website](http://127.0.0.1:4174/site-connections) and [the workspace](http://127.0.0.1:4175/site-connections). Serve `/site-connections`, `/site-connections.css` and `/site-connections.mjs` on both hosts with the shared fonts, logo, favicon and `base.css`.

For the local preview, apply migrations through [013](migrations/013_recording_trash.sql) and rebuild the recorder. The preview runs migrations on startup. Enable the same options on the API and managed supervisor. Microsoft sign-in is independent and optional.

```sh
npm run build:record --prefix platform
node platform/dev.mjs --docker-render --docker-record --live-public --project-resources --live-microsoft
```

Project connections default to off. With `--project-resources` and `--live-public`, a workspace owner can open **Manage site connections** on an eligible custom project. **Check site** starts a private session with capture off. **Stop and review blocked sites** cancels the take and presents up to 15 distinct eligible addresses with request types. Suggestions are unchecked. Only origins and request categories travel in the encrypted preview. No request paths, parameters or headers are included in the suggestions. A check uses a real cloud browser and can change the target app.

The workspace reports `manageResources` and `live.origins`. Owners save the complete list of up to 15 additional public HTTPS origins via `POST /v1/projects/resources` with `{site, version, origins}` and the current project and workspace headers. Saving increments the project version. The list stays with that project across page changes on the same origin. Changing the starting origin clears it. Drafts, copies and imports carry no approvals.

The supervisor reads the list via `POST /v1/runner/{id}/resources` using the active preparing lease and checks the policy hash before starting a browser. An outdated queued request fails closed. An active browser retains its original policy. Approval covers requests to an entire origin, including writes, but does not authorize navigating there. Operator settings for the starting site take precedence, even with an empty list. Disabling the flag ignores saved permissions without deleting them.

During a take, the recorder starts a fresh list of blocked resources after private approval. For signed-out takes the list includes initial page loads. **Recent recordings** offers **Review blocked sites** on completed or failed takes when eligible requests were blocked. Saving only changes future permissions. No steps are replayed. See the [user guide](http://127.0.0.1:4174/site-connections#after).

The managed supervisor submits at most one list over `POST /v1/runner/{id}/suggestions` using the active lease. By default the API holds up to 256 lists in process memory for up to 30 minutes each. It returns only a count in the workspace response. The author must still be an owner of the same workspace with the same project, revision and policy to read the addresses via `POST /v1/jobs/{id}/suggestions`. No list goes into PostgreSQL, object storage or the report. Project edits, permission changes, expiry, eviction and API restarts can clear suggestions. Do not log request bodies. Use the [shared session cache](#shared-session-cache) for multi-instance reviews. No new migration or flag is required beyond the setup above. Rebuild the recorder image when updating the supervisor.

Run `npm run test:connections --prefix platform` with the local infrastructure running. It uses HTTPBin and the Google Fonts stylesheet in a disposable project. The phone-sized test covers a reopened take, private preview isolation, stale approvals, playback, download, manual entry, removal and a deliberately failed assertion. The local unit suite separately tests API and image requests with independent permissions.

#### Private sign-in

1. Set the project URL to the exact protected page where the video should begin. Start the first scene with an `assert` step for something unique to that screen, such as the catalog heading. Use a trusted site and a disposable demo account. Review the script and the allowed destinations before starting.
2. Select **Sign in before recording** and **Open private browser**. Keep this tab active and sign in within three minutes. If the protected address returns an error or has no login link, choose **Open site home**. This opens the same site's home page and keeps the project URL unchanged.
   - Tap a field in the preview or choose **Next field**. Check the purple outline and field label before typing. **Previous field** moves back. These controls follow the site's tab order, which may include buttons or links. **Zoom in** centers the selected field.
   - Type in the masked box below the preview and choose **Send text**. Send or clear your entry before moving to another field. If the website changes your selection, select the field again. Workspace does not forward pending text to a different field.
   - After sending the last field, tap the website's sign-in button or use the on-screen **Enter** button. Pressing Enter while typing in the masked box sends only that field's text.
3. Choose **Check start page**. If the URL already matches and the first step is `assert`, the recorder checks that target in place. Otherwise it loads the starting URL in the same browser. An error response, a different URL, a missing assertion target or a detected sign-in field keeps capture off. Inspect the preview for sensitive data. Choose **Back** to keep working or **Cancel** to discard the session.
4. Choose **Start recording** only when the page is safe to share. The recorder rechecks the document before capture. Once recording starts you may close the tab. The workspace receives the video and report. The `live.privateStart` flag records an approved handoff. It does not prove authentication or redact anything displayed during recording.

The default sign-in method keeps navigation on the original site. Every take starts with a fresh profile. Closing or reloading the tab loses the session key. A 20-second gap in polling during the preview stops the handoff. Sign-in cannot be resumed from another tab.

The [tab](private-panel.mjs) and [recorder](private-start.mjs) use per-take [Web Crypto keys](private-channel.mjs). The API persists the tab’s public key and relays encrypted screen and input packets. The recorder handles the plaintext in its disposable browser. The API, served code, browser and worker remain trusted. Require HTTPS outside loopback and disable request body logging. By default both sides must reach the same API process. Use the [shared session cache](#shared-session-cache) when author requests can reach different instances.

Run `npm run test:private --prefix platform` with Chrome and FFmpeg for intercepted same-site, client-side route, redirect and popup logins using an ephemeral password and an HttpOnly cookie. It checks the recorded frames, logs and output files. Run `npm run test:live:private --prefix platform` for a phone-sized preview, approval, playback, download, cancellation and redirect checks against HTTPBin in Docker. That test sends no credentials to HTTPBin.

#### Shared session cache

Single-instance development works without Redis. For a local multi-instance check, install the platform dependencies, start PostgreSQL and Azurite and build the recorder image. Run these commands from the repository root.

```sh
npm run cache:up --prefix platform
npm run test:cache --prefix platform
npm run test:live:shared --prefix platform
node platform/dev.mjs --docker-render --docker-record --live-public --project-resources --local-cache
```

The optional Compose profile runs Redis on loopback port 56379 with persistence disabled, a 128 MiB memory cap and no eviction. The bootstrap creates a private seed under `platform/.local/` and a hashed Redis ACL. Stop it with `npm run cache:stop --prefix platform`. Tests use the local cache only. The live test starts a second API after a recording, signs into the same workspace there, retrieves the first API’s list and alternates encrypted preview requests between the servers. It uses HTTPBin and its public stylesheet.

For hosted deployment, omit `--local-cache`. Configure both secrets on every API instance. Leave both unset for process memory.

- `ITSADEMO_CACHE_URL` must be a TLS Redis URL such as `rediss://USER:PASSWORD@HOST:PORT`. Percent-encode credentials. Use a dedicated private endpoint with certificate verification, no persistence or payload logging and enough memory for peak previews. Use a single endpoint that routes keys server-side. The client does not follow Redis Cluster redirects.
- `ITSADEMO_CACHE_KEY` must be a separate random 32-byte secret encoded as 64 hexadecimal characters. Share it only among API replicas of the same environment. Rotation makes existing entries inaccessible. Keep Better Auth’s signing secret, the public origin, database, private media store and recording policy consistent across instances.

The cache needs the commands in [the local ACL](local-keys.mjs), including single-key Lua scripts and batched reads. The [preview relay](shared-control.mjs) holds a public key, counters, the latest encrypted frame and up to four encrypted input packets. Each update consumes pending inputs once. The slot expires after at most 190 seconds. A 20-second author polling gap stops the handoff. Approval and cancellation request immediate deletion. A lost cache stops private sign-in. Do not automatically retry recorded actions.

Blocked-site lists use authenticated encryption bound to the job ID, a 30-minute expiry and the current project version. Saving the project or changing permissions invalidates older entries across replicas. A cache outage hides optional lists without blocking the workspace. A configured but unavailable cache stops startup. Never fall back to process memory on one replica.

Only the preview and site lists are shared. The managed supervisor still calls its own API with that process’s runner credential. A cache cannot transfer a live browser between hosts or restore a closed tab. Test hosted routing, capacity, authentication and container isolation in staging. The cache itself needs no extra SQL migration.

#### Live sign-in example

Import [Find a product by price](examples/live-store.json) as a Workspace project. Choose **Cloud runner**, **Sign in before recording**, then **Open private browser**. Use the standard sample account displayed on the [Sauce Labs training store](https://www.saucedemo.com/) in the private preview. Once Products appears, check the start page and approve the first screen. The walkthrough sorts by price, opens the bike light and returns to the catalog. It leaves the cart alone.

`npm run test:live:store --prefix platform` exercises this project using a phone-sized touch viewport, local Docker and the public store. It reads the sample values from the training page at runtime. The test closes the author tab after capture starts, checks playback and the downloaded checksum, compares each frame against the empty login form and abandons a second private session. The visual comparison catches a matching login screen. It cannot detect arbitrary personal data. Review the video before sharing it.

#### Microsoft work or school preview

Start `node platform/dev.mjs --docker-render --docker-record --live-public --live-microsoft` after building the recorder. The Microsoft flag is separate from public recording and defaults to off.

1. Choose **Sign in before recording** and **Microsoft work or school**. Open the private browser and choose Microsoft in the target app. It can redirect in the same tab or open one sign-in window.
2. Verify the current address above the preview. Text entry in this mode is limited to `https://login.microsoftonline.com`. Enter one field at a time. Pending text is discarded when the displayed document changes.
3. Complete sign-in yourself. Wait for the app to return. If a popup stays open after the app confirms success, choose **Close sign-in window**. Check the starting page and review it before recording.

The [policy](live-sites.mjs) pins the app and temporary Microsoft hosts to a separate policy ID. Only the sign-in host can open as an external page. The four CDN hosts only serve resources. If an app already lists any of these hosts in its permanent policy, the Microsoft option is unavailable. The [supervisor](live-network.mjs) closes temporary connections and denies new ones before capture. Apps needing further Microsoft access during recording, federated domains, personal Microsoft accounts and detached popups may fail. Use a test tenant. A real tenant sign-in still needs verification.

`npm run test:microsoft --prefix platform` fetches [public discovery metadata](https://learn.microsoft.com/en-us/entra/identity-platform/v2-protocols-oidc) and verifies the cutoff. It never signs in. The interactive tests use a synthetic provider and check that sign-in pages stay out of the video.

For Google, use a [paired computer and dedicated Chrome profile](#record-a-custom-workspace-project). [Google’s OAuth policy](https://developers.google.com/identity/protocols/oauth2/policies) restricts authorization in developer-controlled embedded browsers. This limitation concerns sign-in to a recorded app. ItsaDemo account authentication is separate.

#### Runner configuration for deployment

The API and trusted recorder supervisor must use the same destination policy. Live access defaults to off. Use `--docker-record` and a freshly built image. Apply migrations through [013](migrations/013_recording_trash.sql) and rebuild `itsademo-record:sandbox-v3` before switching workers. Avoid mixed versions. A live job pins its exact script revision and origin policy and fails if either no longer matches.

`ITSADEMO_LIVE_SITES` is a JSON map of exact starting origins to their required asset and API origins. Without `--live-public`, only the listed starting origins are eligible. With that flag, other eligible sites can contact their own starting origin plus any enabled [project site connections](#project-site-connections). A configured offline copy takes precedence for its matching revision. Example for PowerShell with an explicit allowlist only

```powershell
$env:ITSADEMO_LIVE_SITES = '{"https://httpbin.org":[],"https://app.example":["https://api.example","https://cdn.example"]}'
npm run dev:docker --prefix platform
```

The Chromium container keeps `--network=none` and uses a [loopback proxy](live-proxy.mjs). The [host relay](live-network.mjs) accepts an index into the approved list and connects to port 443 only. It checks every returned IPv4 address against the special-range exclusions, then pins one address for that origin for the take. Chromium handles TLS, site cookies and certificate verification. The relay limits each take to 32 concurrent connections, 256 total and 96 MiB of framed traffic per direction. The supervisor retains workspace tokens, job leases and storage access.

Keep this preview behind local development access. Before enabling public traffic in a hosted environment, use a separate egress boundary that denies private, infrastructure and deployment-specific addresses, configure [account limits](#account-cloud-starts) alongside the [workspace queue limits](#cloud-recording-capacity) and verify tenant isolation. The supervisor needs a supported isolated container runtime. Never mount the engine socket in a recording container. The [network tests](live.test.mjs) use synthetic addresses. `npm run test:live --prefix platform` is an explicit external test using HTTPBin's public demo API, including closed-tab recovery, cancellation and redirect denial.

### Offline Forma recordings

`npm run dev:docker --prefix platform` enables both `--docker-record` and `--docker-render`. To isolate just the browser, run `npm run build:record --prefix platform` followed by `npm run dev --prefix platform -- --docker-record`. Rebuild the [recorder image](Record.Dockerfile) and restart the preview when the sample or recorder changes. The API resolves `itsademo-record:sandbox-v3` to an image ID at startup. If Docker recording fails, the job stops without opening a host browser.

Choose **Cloud runner** on the Forma sample. The host validates the claim and sends only the original port, title, example, presentation options, revision hash and any verified kit to a fresh [recorder](record.mjs). It reconstructs the script and checks the revision before launching Chromium. The page and two Inter fonts load from the container's own loopback interface. Matching the port keeps the script hash identical across the editor, browser and final report. The recording has a two-minute limit. Cancellation removes the container. Inspect leftovers after a crash with `docker ps -a --filter label=app.itsademo.role=record`.

Chromium starts with its sandbox enabled. The first build downloads the [Moby default profile](https://github.com/moby/profiles/blob/seccomp/v0.3.0/seccomp/default.json) and checks its SHA-256. The [profile builder](browser-sandbox.mjs) adds the namespace operations used by Chromium and permits its sandbox to chroot inside a new user namespace. The recorder keeps all outer capabilities dropped. See [Playwright’s container guidance](https://playwright.dev/docs/docker). The supervisor checks both local profile files before use. A missing or changed profile stops recording. Rebuild after restoring a clean cache. The Docker test checks the running renderer's nested process namespace and additional seccomp filter on Docker Desktop for Linux containers on Windows x64.

### Approved public page copies

The opt-in pilot records a single offline page from a custom Workspace project. Use it for public pages whose interactions work entirely in the browser. Each recording uses a fresh profile and saves its MP4 and report to the workspace. The report includes the copy checksum and capture date. A paired device remains available for live sessions.

1. In Workspace, save a project with a public HTTPS starting URL, up to 10 scenes and 100 compiled steps. Turn voice off. Use clicks, assertions, highlights, hovers, pauses and camera moves. Typing and selection require the paired CLI.
2. On the development host, run `node platform/snapshot.mjs --list` from the repository root. Match the workspace and full revision to the project you reviewed. Confirm the site and each file are public and approved for copying. Only the operator runs this command. No web API can trigger acquisition.
3. Run the following PowerShell example with your own identifiers and exact canonical URLs. Put the HTML page first. List every required same-origin stylesheet, script, image and WOFF font individually. The operator command makes one HTTPS GET per URL. Omit credentials, query strings and fragments. The importer checks all resolved IPv4 addresses, rejects special ranges, pins one address, verifies TLS and rejects redirects, cookies and compressed responses. The limit is 40 files and 6 MiB combined.

```powershell
node platform/snapshot.mjs '<workspace-id>' '<revision-hash>' https://demo.example/ https://demo.example/app.js
```

4. Stop the existing preview when idle. Point the preview at the file printed by the importer. Use an absolute path. One copy can be active per preview.

```powershell
$env:ITSADEMO_SITE_COPY = 'G:\path\to\site-<hash>.json'
npm run dev:docker --prefix platform
```

5. In the matching project, select **Cloud runner** and review the date beside **Offline copy**. Choose **Request recording**. The browser plays only the approved bytes with Docker networking off. Missing files, extra documents, popups, WebSockets and requests outside the copy can stop the job. A failed take publishes no movie. Use a paired device if the page needs a backend or sign-in.

The approval is bound to the workspace, script revision and exact copy. Changing the script hides the cloud option for that revision. To revoke the copy, stop the preview, run `Remove-Item Env:ITSADEMO_SITE_COPY` in that terminal and restart. Remove the corresponding ignored `platform/.local/site-*.json` file when no longer needed. Queued work without its matching copy fails closed. Prior completed recordings stay in the workspace.

Run `node platform/site-check.mjs` after building the recorder to check mobile submission, playback, stale approvals and missing assets with a synthetic page and disposable PostgreSQL database.

### Record a custom Workspace project

1. [Pair a computer](#pair-a-computer) and start `itsademo device run` in an interactive terminal. In Workspace enter a complete HTTPS URL or an HTTP loopback URL. Use the final page address after redirects. Choose **Recording options → Paired CLI computer**.
2. Select the paired computer. Review the site and steps, then choose a fresh browser or a dedicated Chrome profile for that exact HTTPS origin. For a dedicated profile, sign in separately on the device using `itsademo login https://your-app.example` and close the dedicated window first. A missing profile declines the request. The workspace cannot specify a profile directory.
3. Choose where to save the take. **On the paired computer only** is the default. The CLI saves `movie.mp4` and `movie.run.json` under `~/.itsademo/recordings/` in a folder beginning with the job ID prefix and prints the path locally. Job status goes to the workspace. The draft already lives there. **In this workspace** uploads the video and report for authorized playback and download.
4. Choose **Request recording**. Compare the job prefix, workspace ID, revision, site, action sequence, profile and destination with the terminal. Check all input values in Workspace before approval. When the revision differs or you do not recognize the request, decline. Enter the displayed `record` phrase within two minutes to proceed. Press Enter to decline or cancel from the production queue. Approval is valid for one take.
5. Watch the dashboard for **Saved on device** or **Ready**. If the recording stops after interacting with a site, check for side effects before starting another take.

Only approve trusted projects and websites. Typed values, selectors and full links stay out of terminal output. Anything visible in the browser may appear in the video. Keep passwords and private links out of drafts. This flow uses the portable Workspace action set. Use the independent CLI for multi-site workflows, manual sign-in checkpoints and advanced scripts.

Document navigation is limited to the approved origin. Redirects, popups and cross-origin frames can stop a take. Device capture blocks service workers following the [Playwright routing guidance](https://playwright.dev/docs/api/class-browsercontext#browser-context-route). Sites can still load external assets and make API calls. This restriction does not isolate network traffic.

**Development use only.** The preview binds to `127.0.0.1`. The local managed runner supports Forma, optional offline copies and opt-in live HTTPS recording. Each paired device serves one workspace.

## Development database

[Compose](compose.yaml) runs PostgreSQL 18 on `127.0.0.1:55432` and Azurite Blob on `127.0.0.1:10000`. Named volumes preserve both services across restarts. Use `npm run infra:stop --prefix platform` to pause them after stopping the API. Use `infra:up` again to restart. The standalone CLI and browser library on port 4174 work independently of Docker.

On first setup, `infra:up` writes separate random database passwords under `platform/.local/`. Docker mounts them as secrets. The [local bootstrap](init-local.sql) gives the application role ownership of its own database. Keep the two key files private and with their original volume. Regenerating files does not rotate passwords in an initialized cluster. The platform API uses the application role. Integration tests use the local administrator to create and drop unique temporary databases and ignore deployment URLs.

The [migration runner](database.mjs) applies [ordered SQL files](migrations/) inside a transaction protected by a PostgreSQL advisory lock. The preview also runs this check at startup. Checksums catch edits to previously applied files. Add a new numbered migration for each change, including Better Auth upgrades. An existing SQLite preview is left on disk. The new platform starts with an empty PostgreSQL database and does not import old SQLite data automatically.

For a future Azure Database for PostgreSQL Flexible Server installation, use PostgreSQL 18 and supply `ITSADEMO_DATABASE_URL` through the API's secret configuration. Use `postgresql://USER:PASSWORD@HOST:5432/DATABASE` with percent-encoded credentials and no query string. This path requires certificate-verified TLS. The preview still runs on loopback. Test deployment networking, role grants, backups and restoration in staging.

### Accounts and data

[Better Auth](https://better-auth.com/docs/basic-usage) handles registration, verification, recovery, sign-in, session cookies and sign-out. [The auth module](auth.mjs) stores accounts, rate limits and sessions in PostgreSQL. The signing secret comes from `BETTER_AUTH_SECRET` or a randomly generated `platform/.local/auth.key`. Keep it private and consistent across restarts.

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

[Workspaces](workspaces.mjs) stores membership and versioned projects in PostgreSQL alongside the queue. The first authenticated visit provisions a personal workspace. Only owners exist in this version. Workspace backups on port 4174 do not include platform accounts or jobs.

## Private recording storage

The [storage adapter](media.mjs) saves each completed MP4 and JSON report as a private pair. The API checks the signed-in workspace and project before serving either file. Only the API talks to storage. The runner sends bytes to the API under its job lease. Browser and runner responses exclude storage URLs and credentials.

| `ITSADEMO_MEDIA_BACKEND` | Location |
| --- | --- |
| `local` | Files under `platform/.local/media/`, outside the HTTP asset list |
| `azurite` (preview default) | Local [Azurite emulator](https://learn.microsoft.com/en-us/azure/storage/common/storage-use-azurite) on loopback port 10000. The adapter creates the test container if missing. |
| `azure` | Existing private container in Azure Blob Storage. A missing container, denied access or a public container stops startup. |

### Azure deployment settings

For the future hosted API, create a dedicated storage account for the environment, [disable anonymous access](https://learn.microsoft.com/en-us/azure/storage/blobs/anonymous-read-access-prevent) at the account level, require HTTPS and provision a private container. Assign the API's managed identity [Storage Blob Data Contributor](https://learn.microsoft.com/en-us/azure/storage/blobs/assign-azure-role-data-access) at the container scope. Keep runner compute separate from the API identity. The local forked runners only simulate that separation.

Set `ITSADEMO_MEDIA_BACKEND=azure` and `AZURE_STORAGE_ACCOUNT` to the account name. `ITSADEMO_MEDIA_CONTAINER` defaults to `itsademo-private`. For a user-assigned managed identity, set `AZURE_CLIENT_ID` to its client ID. Otherwise the API uses its system-assigned identity. Azure mode uses the public Azure service endpoint over HTTPS and accepts no account keys or connection strings. The preview server still binds to loopback. This setting alone does not deploy Workspace.

### Integrity and retention

The API assigns one upload ID per job and keeps the object names private. The runner sends up to 1 GiB of MP4 video in 2 MiB blocks and a JSON report of up to 256 KiB. PostgreSQL tracks the accepted block hashes and the next position. On a temporary network or storage error, the runner asks for the position again and retries up to four times while its lease is valid. A stopped runner or an expired lease ends the attempt. The platform never repeats the recorded actions automatically.

The API assembles the accepted blocks, reads them back, verifies the complete movie and report against their SHA-256 hashes and checks the lease before publishing both files together. Startup and minute-by-minute cleanup retry removal of unpublished files after the lease ends. Completed videos support authenticated [HTTP byte ranges](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Range_requests). Seeking verifies only the blocks that overlap the request. Older videos without a block index keep their original whole-file verification.

Back up the media directory or container together with the PostgreSQL database. Removing the database alone leaves files behind. Changing backends does not move existing files. Restore the original storage settings to access recordings from that backend. Never point a shared development setup at production media.

### Storage and trash

Apply [migration 013](migrations/013_recording_trash.sql) before switching all API instances to this version. The preview applies it on startup. Workspace owners open **Storage & trash** beside **Recent recordings**. The [author guide](../web/public/recording-storage.html) is served at `/recording-storage` by both sites.

- Videos stay available until an owner moves them to Trash. The video and report leave the dashboard and assembly library together. New playback and report requests fail immediately. Earlier downloads or already buffered data cannot be recalled.
- The default recovery window is 30 days. Owners can choose 7, 30 or 90 days for future removals. Deadlines belong to individual items. The API checks the deadline again on restore. **Delete forever** ends recovery early.
- Original recordings are protected by saved cuts, waiting and running exports, completed exports and exports in Trash. The final save, export submission and trash operations lock the same project. Unsaved browser edits do not protect recordings.
- The API detaches expired files on startup and every minute. Permanent deletion attempts removal immediately. Unavailable storage or partial failure leaves a cleanup record for another attempt. Job history, request IDs, cloud start accounting and saved drafts remain. Review the storage provider’s separate backup, version and deletion settings before promising a physical erasure date.

Set `ITSADEMO_WORKSPACE_MEDIA_BYTES` consistently across the API tier to a positive whole number of bytes to cap video and report storage per workspace. Leave it unset to disable this cap. New workspace uploads reserve both file sizes in PostgreSQL before sending any blocks. Concurrent uploads cannot spend the same remaining space. Trash, in-progress uploads and files awaiting cleanup still count. Brand kits, device-only saves, temporary processing files and provider backups are outside this figure.

When storage is full the API rejects new workspace recordings and exports. The final size is known only after recording. An oversized result fails without publication and shows a storage warning. Check external actions before making another take. Existing downloads, recovery and file removal still work.

All `/v1/storage/` actions use authenticated POSTs with the current workspace and project headers. `list` accepts `trash` and a `before` cursor, returns up to 20 workspace items, totals, the recovery period and a `next` cursor. `trash`, `restore` and `delete` require the item's `project`, `id` and `version`. Moving to Trash also requires the current `days`. `policy` takes `previous` and `days`. Reload on a conflict. The API never accepts an object path.

Run `node platform/check.mjs --azurite` to check preview, source protection, restore, permanent deletion and removal of both objects in a disposable container. The platform tests cover expired restores, partial cleanup failures and simultaneous upload reservations.

### Test with Azurite

With the Compose services running, use `npm run test:azurite --prefix platform`. The browser test exercises both runners, checks two real recordings and verifies anonymous access is denied. It uses a unique test database and container, then removes them. A staging smoke test must verify managed identity, role scope and network policy in Azure.

## Implemented boundaries

| Component | Responsibility |
| --- | --- |
| [Browser](app.mjs) | Load workspace state, select a destination, submit or cancel work, watch progress and retrieve completed results |
| [Loopback API](dev.mjs) | Verify sessions and workspace membership, validate revisions with the CLI, separate author and runner requests, start the managed simulation and authenticate CLI connections |
| [Queue](jobs.mjs) | Store immutable revisions, deduplicate submissions, grant exclusive leases and atomically accept verified results |
| [Workspace](workspace-cuts.mjs) | Review project videos, open the shared timeline and save edits independently of the script |
| [Brand library](brands.mjs) | Check artwork, store immutable private kits and manage versioned workspace library entries |
| [Assembly service](assembly-service.mjs) | Resolve private sources, check plan versions and queue immutable exports |
| [Render broker](render-broker.mjs) and [worker](render-worker.mjs) | Lease exports separately from browser recordings, inspect video, stream previews and submit verified results |
| [Runner](runner.mjs) | Poll outbound over HTTP, check the exact permitted draft and hash, report progress, stop on cancellation and submit the result |
| [Offline recorder](record.mjs) | Verify the sample and run Chromium in a temporary container with bundled assets |
| [Recording adapter](../web/local-takes.mjs) | Run local and paired takes in temporary storage. Keep preview jobs out of the Workspace library |

The API owns the job lifecycle. The browser can disappear at any time after submission. The API and agents must stay available to finish an active job. Preview state lives in PostgreSQL. The last 40 jobs are displayed.

### Runner protocol version 2

Better Auth handles sign-up, sign-in, verification, recovery and sign-out under `/api/auth/`. The only GET callback is `/api/auth/callback/google` when configured. Browser calls to `/v1/` other than media playback and downloads use POST, the session cookie and `X-Itsademo: preview`. The first `/v1/workspace` request can omit the workspace and project. Subsequent scoped calls send `X-Workspace` and `X-Project`. The server checks the user's membership and the selected project's owner workspace on each request. Local workers receive a runner credential through process IPC. External recording workers use a separate environment credential. Each worker gets its workspace from the claimed job. A CLI uses its own device token and checks the workspace and device ID on every claim. Runner credentials and leases never appear in browser responses.

| API path | Meaning |
| --- | --- |
| `/v1/workspace` | Account, workspaces, projects, current revision, runner availability and recent project jobs |
| `/v1/workspaces/create` | Create an owner workspace and starter project |
| `/v1/projects/open` or `version` | Read the editable draft and version or check its version alone |
| `/v1/projects/create` or `update` | Save a Workspace `draft` or the Forma fields `name` and `example`. Updates require the current `version`. Stale writes return 409 |
| `/v1/brands/library` or `open` | Read listed brands and the library version or load a specific snapshot by `id` |
| `/v1/brands/save` or `remove` | Submit `version` and `previous` (the selected ID or null for a new entry). Save also requires `kit`. Removal unlists the entry |
| `/v1/assembly/library` or `info` | Read the project timeline, eligible recordings and finished exports, or verify a recording by `take` and `checksum` |
| `/v1/assembly/save` | Save a `plan` against its current `version`. Use zero on first save. Stale writes return 409 |
| `/v1/assembly/preview` or `create` | Preview a plan as an MP4, or start an export with the saved `version` and a unique `request` UUID |
| `/v1/render/claim` | Use the render worker credential to claim an export, preview or probe. Other render calls also require `X-Job-Lease` |
| `/v1/render/{id}/source` or `progress` | Fetch an assigned original by `take` or renew the lease and check for cancellation |
| `/v1/render/{id}/details` or `preview` | Return metadata or stream a temporary MP4 to the waiting author |
| `/v1/render/{id}/begin`, `part` or `finish` | Upload an export using the recording block protocol. The report must match the pinned chapters, captions and mix |
| `/v1/jobs` | Submit `revision`, a client-generated `request` UUID, `target` of `managed` or `device` and the selected `device` ID for device jobs. Managed custom projects must supply the current `live` policy ID or offline `snapshot` digest from `/v1/workspace` |
| `/v1/jobs/{id}/status` or `cancel` | Read a job or request cancellation |
| `/v1/jobs/{id}/control` | The submitting author polls for a sealed preview and supplies encrypted inputs. Include the tab’s public key as `controller` on the initial live job request |
| `/v1/runner/{id}/control` | The leased managed worker exchanges sealed screens for pending commands during preparation |
| `/v1/jobs/{id}/movie` or `report` | Retrieve a completed MP4 or JSON report in the current workspace |
| `/v1/media/{workspace}/{project}/{id}/movie` or `download` | Session-authenticated GET or HEAD. GET accepts one byte range and returns 206 for a valid range or 416 for an invalid one. The download variant sets an attachment filename. |
| `/v1/devices/review`, `decide` or `revoke` | Workspace owner looks up a code, approves or declines a request, or removes a device |
| `/v1/pair/start`, `poll` or `activate` | CLI starts a request, checks for approval and binds a token digest with the one-time polling secret |
| `/v1/pair/status` or `unpair` | CLI checks or revokes its own grant with the device token |
| `GET /v1/runner/backlog` | Authorized external scheduler only. Returns ${"backlog":0}` when no live workspace can start |
| `/v1/runner/claim` | Atomically acquire one matching queued job or receive JSON null |
| `/v1/runner/{id}/progress` | Renew the lease with a state and optional zero-based scene number |
| `/v1/runner/{id}/begin` | Send `{report}` to start or resume. Returns the upload `id`, `blockSize` and zero-based `next` block index |
| `/v1/runner/{id}/part` | Send one binary block with `X-Upload-Id`, `X-Block-Index` and `X-Block-SHA256`. An exact duplicate returns the current position |
| `/v1/runner/{id}/finish` | Send `{id,report}` with the upload ID and original report for verification and publication |

An accepted claim includes `protocol`, `kind`, job `id`, `workspace`, `project`, `revision`, `draft`, `target`, `device`, `lease` and `leaseMs`. Branded claims include `kit`. The selected runner receives the artwork and verifies its hash against `draft.brand.id` before capture. Progress and all three transfer requests also require the lease in `X-Job-Lease`. The revision is the SHA-256 of the precise CLI script bytes, including indentation and final newline. The runner independently reconstructs the sample or compiles the Workspace editor fields before opening a browser. Custom jobs require `target=device`, a boolean `profile` and `storage` of `local` or `workspace`. Changing either choice requires a new request.

```text
queued → preparing → recording → rendering → uploading → completed
queued → rendering → uploading → completed (assembly export)
queued → awaiting → declined
queued → awaiting → preparing → recording → rendering → saved (device only)
queued → awaiting → preparing → recording → rendering → uploading → completed
queued → cancelled
active → cancelling → cancelled
active → failed
active or cancelling → interrupted on recording worker exit or lease expiry
```

A fast job can skip progress notifications. State and scene numbers never move backward. A cancellation during upload prevents publication of either file. If a cancellation is never acknowledged, the result becomes interrupted. The 15-second lease expires on the next queue operation. A missing heartbeat cannot trigger another recording. Inspect any side effects before deliberately starting a new take.

The author, workspace and request UUID identify a single submission. Retrying those values returns the same job. Reusing the request for a different destination or revision fails. Claiming a job pins an exact runner until completion or interruption. New requests require an online device. Already queued jobs wait if that device goes offline. Neither runner class falls back to the other.

The API checks report shape, expected script and step identities, successful steps, MP4 signature, file size, duration metadata and SHA-256. It checks the lease again at commit. These checks detect mismatched files. They do not establish that an untrusted runner recorded a genuine business outcome.

### External recording workers

The [AKS orchestrator trial](../docs/AKS-RECORDING.md) uses its own workspace-scoped demand and claim routes. Run `npm run test:aks --prefix platform` with local PostgreSQL and OpenSSL available. The trial template is excluded from the hosted release. The Docker host instructions below remain available for local testing.

In hosted mode `serve.mjs` starts no browsers. With `ITSADEMO_RUNNER_TOKEN` configured, the API accepts external live recordings of public HTTPS projects with project connections and optional same-site private sign-in. Use a separate random 32-byte credential encoded as 64 lowercase hex digits. Keep it out of the application being recorded, Workspace, scripts and logs. The hosted entry point leaves Microsoft provider sign-in disabled. Forma and site copies stay on the local preview.

The scheduler calls `GET /v1/runner/backlog` with `Authorization: Bearer <runner token>`. Only the count is returned. It counts distinct idle workspaces with eligible queued live work, excluding stale private previews, exports and paired devices. One workspace gets one active browser. Two database slots bound total external concurrency. Workspace shows **On demand** after a successful poll and pauses new starts after 90 seconds without one. Existing work keeps its lease. Multiple API replicas need the [shared session cache](#shared-session-cache) to share that signal and private previews.

On a dedicated, trusted Docker host, install the repository and platform dependencies and run `npm run build:record --prefix platform`. Supply `ITSADEMO_API_ORIGIN` (canonical HTTPS origin without a path) and `ITSADEMO_RUNNER_TOKEN` to `node platform/record-worker.mjs`. The only HTTP exception is a local test API at `127.0.0.1` with an explicit port. Each process checks the image and sandbox profile, claims once and exits if no job is available. Each subsequent request needs both the credential and that job’s unexpired lease. The worker has no database or Blob credentials. The browser runs without a network interface to the outside and uses the supervisor’s restricted HTTPS relay. See the [deployment checklist](../deploy/README.md#external-recording-rollout) for the remaining Azure work.

For a dedicated Docker host without an external scheduler, use `node platform/record-worker.mjs --watch` with the same settings. It checks for work every three seconds and runs up to two isolated browsers. Use only one scheduling method per pool. The host stays running when idle. Allow capacity for both containers (each limited to two CPUs and 3 GiB) plus the supervisor. Run it under a service manager that restarts on failure. A failed demand check ends polling and lets current jobs finish before exit. Stopping the process directly can interrupt active takes.

With the local test services, Chrome and recorder image ready, run these checks from the repository root. They call public training sites and use disposable accounts.

```sh
npm run test:external --prefix platform
node platform/live-check.mjs --external --capacity
node platform/live-check.mjs --external --watch --capacity
# Also requires the local cache and Azurite
node platform/live-check.mjs --external --shared --azurite
```

### Cloud recording capacity

The local preview defaults to one browser. Set `ITSADEMO_RECORD_WORKERS=2` in the platform environment before starting with `--docker-record` to let two workspaces record in parallel. Valid values are 1 through 4. Only Docker mode supports multiple browsers. Allow enough CPU, RAM and temporary storage for all slots and any separate render workers on one host.

Use the same count, site policies, images and storage on every API host sharing PostgreSQL. Each starts a supervisor per slot. Identical slot names share one database lease, so adding API replicas does not multiply the configured browser limit. For private starts across hosts configure the [shared session cache](#shared-session-cache). Restart all instances on this version before enabling extra slots.

The [queue](jobs.mjs) picks the oldest eligible take. A workspace can have one active cloud recording and up to five total active and waiting takes across projects. Private previews, uploads and takes still stopping count as active. Device recordings and assembly exports have separate queues. A full workspace returns HTTP 429 for a new request. Retrying an accepted request with the same details and request ID returns its original job. `/v1/workspace` returns `recordingQueue` with `running`, `waiting` and `limit` for the selected workspace. `nextProject` links to the project with the oldest waiting take and is null if none is waiting.

While a private preview waits, the author’s tab polls once per second. PostgreSQL saves a check-in at most every five seconds. After 30 seconds without a saved check-in, the next queue operation cancels the waiting preview. The three-minute sign-in timer starts on the worker. Signed-out requests and recordings already underway can continue after the tab closes.

Run `npm run test:live:capacity --prefix platform` with local PostgreSQL and the recorder image. The test uses HTTPBin, two temporary accounts and three phone-sized previews. It checks concurrent browsers, workspace isolation, full-queue messaging, cancellation and the next waiting preview. Verify sustained load, host cleanup, storage budgets and signup abuse controls separately before public launch.

### Account cloud starts

Set `ITSADEMO_CLOUD_STARTS_24H` on every API instance to limit how often one signed-in person can start a cloud browser across all their workspaces. For example, use `ITSADEMO_CLOUD_STARTS_24H=20` for a staging test. This is a rolling 24-hour window. The setting accepts whole numbers from 1 through 999999. Leave it unset for unrestricted development. The separate workspace queue and worker limits still apply.

Start tracking uses [migration 012](migrations/012_cloud_starts.sql). The preview applies it automatically. Use the same setting and version on every server and keep their clocks synchronized. PostgreSQL records the start time at worker claim even when the limit is off. Older takes with no recorded start time are excluded. Lowering a limit leaves accepted work in place and can delay the next available start.

- A waiting request reserves one start. Cancelling before a worker claims it returns that reservation. An abandoned private request releases it when it expires.
- Once a worker claims a take, it counts for 24 hours, including setup failures, private previews, site checks, interruptions and cancellations. Continuing from sign-in into recording uses the same start. A repeated submission with the original request ID and details returns the original job.
- Paired devices and assembly exports never use cloud starts. Storage size, rendering time, multiple signups and request rates need separate controls.

`/v1/workspace` returns `cloudUsage` for the signed-in account only. It is null when disabled. Otherwise it contains `limit`, `started`, `reserved`, `available` and `availableAt`. The last field gives the next opening in Unix milliseconds when exhausted, or null if a start is already available or all places are reserved. While full, `waiting` can link to the author's oldest waiting project in a workspace they still belong to. A new submission over the limit returns HTTP 429. Refresh the workspace before starting another take.

Run `npm run test:live:capacity --prefix platform` to verify the mobile shortcut from an empty workspace to a waiting project. Run `node platform/check.mjs` to check a one-start limit through sign-out, playback, paired recording and export. The [public site guide](../web/public/site-connections.html) explains starts in plain language.

### Recording worker recovery

If the local recording process exits, its [supervisor](recording-supervisor.mjs) retires the credential, interrupts only the matching workspace, job, worker and lease, and clears its private preview and temporary connection list. In Docker mode each process gets a fresh scratch directory and a unique `app.itsademo.worker` label. The supervisor attempts cleanup for that process only. Replacement starts after one second, with exponential backoff up to 30 seconds for repeated short-lived failures. An intentional shutdown stops replacement.

The next worker can run queued work. It never reopens an interrupted take or restores a private session. The dashboard shows the last reported scene if known. Only the matching script revision supplies a scene name. The author can inspect the current draft in Workspace before deciding whether to record again. Check for real actions that may have completed, even if the last scene was never reported.

If the entire API or host goes down, another queue operation marks the take interrupted after the 15-second lease expires. The local supervisor cannot clean up an unavailable host. Inspect orphaned containers and scratch storage there, and configure host-level cleanup before deploying.

Run `npm run test:live:recovery --prefix platform` with the recording image and local PostgreSQL ready. The phone-sized HTTPBin test stops its own disposable worker in private preview and again during capture. It verifies credential rotation, container and scratch cleanup, no partial downloads, the Workspace link, and playback and checksum of a new explicitly requested take. With the optional Redis service running, use `node platform/live-check.mjs --recovery --local-cache` to verify deletion of the shared preview on interruption.

## Checks

Run `npm run test:docker --prefix platform` with the Compose services running to build both images, inspect the applied limits and exercise independently started and API-managed workers. The suite cancels a browser during its second scene and stops a separate export in progress. The checks use disposable test databases and Azurite containers. They verify branded and multi-recording exports, previews, browser closure, retry and cancellation.

Run `npm test` from the root for CLI tests only. Run `npm run test:platform` with the Compose services running for platform integration tests. These also exercise concurrent project edits, simultaneous first visits, deduplicated submissions and independent queue consumers.

Run `node platform/custom-check.mjs` for a disposable custom project, cancel and decline paths, a device-only save, private workspace playback and a blocked redirect. It also checks that the device-only recording stays out of the mobile assembly library and previews an opening card with the uploaded recording. It uses a local test site and simulated approval decisions.

The browser checks exercise the CLI with a temporary in-memory credential store. Run `node platform/device-check.mjs` for the optional OS integration check. It creates a disposable credential for a random loopback origin, launches separate CLI processes, revokes during capture and removes the test credential.

Run `node platform/recovery-check.mjs` for workspace autosave, mobile access, competing edits, offline retry, project transfer, CLI export, bookmarks and cross-tab sign-out.

Run `npm run test:brands --prefix platform` with PostgreSQL and Azurite running to check desktop and mobile branding, competing saves, private storage, branded Forma recording, assembly, ZIP export and project import. The test stops an independent render worker, submits an export, closes the browser session and restarts the worker. It checks the logo in the encoded MP4. Run `node platform/custom-check.mjs --brand` for branded device-only and uploaded takes.

Run `npm test --prefix platform` for verification, recovery, Google redirect and cancellation, account isolation, session revocation, workspace and project access, request replay, competing claims, restart, heartbeat expiry, cancellation, invalid uploads, a lost block acknowledgment and a seek across a block boundary. Run `node platform/check.mjs` to verify temporary accounts through local mail, edit and record the sample through both runners, reopen browser sessions at phone, desktop and tablet sizes, cancel a live job, verify private downloads and recover an account. The browser test also trims two recordings, restores the saved assembly, previews it, verifies the export's chapters, frame count and checksum and cancels a second export. It uses headless Chrome. Its screenshots and temporary data stay under `platform/.local/`. Both checks run without live provider credentials.

See the [hosted platform plan](../docs/PLATFORM.md) for migration, identity, device pairing and managed execution.
