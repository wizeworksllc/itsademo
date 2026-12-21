# Author a scenario in your browser

ItsaDemo! Scenario Recorder is a desktop extension for Chrome and Edge. Build steps, rehearse, or record a silent walkthrough in the application tab you choose. Keep the watermarked video on your device, review it before uploading, or approve automatic private upload.

The downloadable 0.7.0 recorder reports progress for paired MCP requests, including private sign-in pauses, the current step, local-only output and upload failures. An open Home or Devices page can also confirm availability when the extension’s background connection fails. This requires the original pairing key and a signed-in owner. It keeps the same browser permissions. Workspace checks store installs against the last published version. Update `storeVersion` in `platform/dev.mjs` after confirming the new version is available in the store.

These instructions cover the unpacked extension. See the [store release guide](../browser-stores/README.md) for packaging, testing, reviewer access and browser support.

## Set up once

1. Open `chrome://extensions` or `edge://extensions` and turn on **Developer mode**.
2. Choose **Load unpacked**. Select the [extension folder](../extension) containing `manifest.json`. If you received a ZIP file, extract it first. Keep the folder in place.
3. Pin **ItsaDemo! Scenario Recorder** in the extensions menu. Refresh [local Workspace](http://127.0.0.1:4175/workspace) in the same browser profile after saving any changes. The in-app browser is a separate profile.

## Check for an update

Open **Devices** in the browser you want to record with. The status at the top describes this browser profile. Select **Check again** for a fresh result. Workspace also checks when you return to the tab and periodically while it’s visible.

Finish any recording or upload, save your work, close the recorder review tab and disconnect the linked tab. Your browser stays paired.

1. If Workspace offers **Download**, extract the [recorder ZIP](https://studio.itsademo.app/recorder.zip) into the same folder you selected during setup. Replace the existing files. Downloading alone leaves the old version in place.
2. Choose **Reload recorder** in Workspace. If you're upgrading from 0.5.4 or earlier, open **Manage extensions** in Chrome or Edge and use **Reload** on the ItsaDemo! card this time. Make sure the recorder stays enabled.
3. Choose **Refresh Workspace** when prompted, or refresh the tab yourself. Under **Devices**, check that the new version is ready.

If you see **Update and reload**, your browser manages the installation. Choose that button to check for a browser-approved update, then refresh Workspace when prompted. The browser may offer the update later.

| Workspace message | What to do |
| --- | --- |
| Recorder update available | Follow the update steps above. |
| Check your recorder version | Versions through 0.5.3 can’t report their version. Compare the version on your browser’s Extensions page with the one shown in Workspace. Update if it’s older. |
| Reload the recorder extension | Choose **Reload recorder**. If that button is missing, use **Manage extensions** as described above. |
| Refresh Workspace | The tab lost contact with the extension. Refresh this tab to reconnect. |
| No recorder detected in this tab | Check that the extension is enabled in the same profile. Refresh Workspace after installing or enabling it. |
| Recorder didn’t reconnect | Check that the extension is still enabled. Keep Developer mode on for unpacked installs. Then choose **Refresh Workspace**. |

Workspace never refreshes the tab for you. Dismissing the notice leaves the status available under **Devices**. If you requested a recording on another browser, check the extension there.

This development build recognizes the workspace at `http://127.0.0.1:4175/workspace` and the matching Workspace release at `https://studio.itsademo.app/workspace`. Other local ports and `localhost` for Workspace will not connect. The application you demonstrate may use HTTPS or a loopback development server.

## Preapprove one private recording

Use this for a walkthrough you have checked in your signed-in browser. The website can change while you wait. Clicks can still change real data. Use supervised recording for sign-in, publishing, purchases and other sensitive steps.

1. Pair this browser under **Devices** and create an assistant connection with **Request recordings** in **Settings**.
2. Open the saved scenario in this browser and choose **Record video**. On the website tab, choose **Link for playback or video** in the extension.
3. Review every step. Expand **Preapprove private MCP recordings**, choose the connection, leave **One take** selected and click **Trust this browser for one take**. This choice includes uploading the full video privately, even if you usually review it first. Your usual upload preference stays the same.
4. Keep the computer awake, Workspace open and the linked tab available. The chosen connection can start this version once within 30 minutes. The website comes to the front automatically. Use **Cancel preapproval** to stop waiting.
5. Ask your assistant to use the preapproval and check progress. Reloading the tab, losing contact, revoking the connection, unpairing or saving a new scenario version ends the pending approval. For another take, review the steps again.

## Repeat recordings with a trusted browser

With recorder 0.7.0 or later, use the same dialog to choose how much access to give **one** MCP connection on this paired browser.

- **One take** is the default and expires in 30 minutes or sooner if the connection expires.
- **This saved scenario version** allows repeated runs of exactly the saved walkthrough. Saving changes ends that permission. Choose this for routine retakes.
- **This device** allows existing, edited and future scenarios for the website you link. Another site requires linking its tab first. Anyone who controls the selected connection can start private recordings, including scenarios written by an assistant with editing access. Use a dedicated test profile and test data. Clicks and input can change real data.

Check the repeat authorization box and click the trust button. Leave both tabs open. A successful private upload makes the linked tab available for another request. Each recording includes the entire visible tab and uses the saved presentation settings. Sign-in steps and form submissions require supervision. Never use unattended recording for purchases, publishing or sensitive actions.

**Pause requests** returns to editing. To resume, choose **Record video** and **Resume saved trust**, or link the site again after reopening Workspace. A failed recording pauses repeat requests. Review the site before resuming. **Recording devices → Remove trust** cancels waiting requests and keeps the browser paired. Stop a running take separately using the extension. Only one saved permission is active per paired browser. Remove it before changing connections or scopes. Unpairing, revoking the connection or reaching its expiry ends trust.

## If recording stops before the first step

Recorder 0.6.2 prepares its high-resolution watermark before asking Chrome for the video stream. You can keep the review tab in the background. If watermark loading fails, reload the extension and refresh Workspace. No recording starts without the watermark. Local recordings and rendered exports use a 256 × 78 badge at 1080p.

Recorder 0.6.1 and later show which part of startup stopped. If the review tab failed to open, reload the extension and refresh Workspace. If Chrome couldn’t grant access or open the stream, stop any other tab recordings and link the website again. If the first frame timed out, keep the website visible in a window that isn’t minimized. For an encoder failure, try a smaller window.

A failed single-use preapproval is spent. Check the site first and review the steps again before approving a new request. An older recorder can report a disconnect without identifying the stage.

## Pair a browser and request a recording

1. In the workspace where you want to save videos, open **Devices → Pair this browser**. Give this profile a recognizable name, such as Office laptop. Pair each browser profile separately. The browser can receive requests while Workspace is closed.
2. Open the same workspace on any device. Home shows available browsers. Choose **Record video** on a saved website scenario. The extension in the current browser is selected first when available. Choose another online browser to request a recording there.
3. On that computer, click the numbered extension icon, open the request in Workspace and choose **Review request**. Sign in to the same workspace if prompted. The request expires in ten minutes. A changed scenario needs a new request.
4. Choose **Open website** or switch to its existing tab. Click the extension on the application tab and choose **Link for playback or video**. Workspace opens the recording review automatically. Review the address and every action before selecting **Confirm and record**. Sending the request never authorizes clicks, form submissions or sign-in.

**Automatically upload privately** is off to start. Select it before confirming to upload a successful recording with the saved presentation settings. This sends the full video, including details under the watermark, without waiting for a second review. Leave it off for sensitive workflows. A paired browser remembers the choice for this workspace. Uncheck it on the next recording or choose **Devices → Turn off automatic upload**. Keep the linked Workspace and review tabs open until submission completes.

Use **Unpair** from any device to stop new requests. If an active recording needs to stop, choose **Stop and discard video** in the recording browser.

## Send a request from the CLI

1. Pair the recording browser in **Workspace → Devices** and save a website scenario. Keep the browser running.
2. On the sending computer run `itsademo device pair "My laptop"`. In the same workspace, choose **Devices → Pair computer**, enter the code, and check the box allowing browser requests before you approve. Finish pairing in the terminal. An older pairing stays receive-only. To change it, finish any active CLI recordings, run `itsademo device unpair`, then pair again.
3. Run `itsademo browser list`. Copy the available browser ID and the scenario ID including its `@version` suffix. This command lists names and availability. It doesn’t download the steps or browser credentials.
4. Run `itsademo browser request <browser-id> <scenario-id>@<version>` with those values. You don’t need to run a CLI worker for this. If a browser is busy, offline, or the scenario changed, check the list again.
5. Check the extension badge on the recording computer. Open the request, link the tab and review the actions before recording. You have ten minutes to open it. To withdraw a pending request, choose **Devices → Cancel request**. Revoking CLI access blocks future requests.

## Send a draft from an assistant

For a public demo, ask your assistant to use `prepare_browser_recording` and give you the review link. Check the website, narration, typed values and steps. Choose the workspace and save a new scenario. The next screen lets you choose a device. Opening the link alone never runs a step.

**Anyone with the link can read the draft.** For private or longer scenarios, create the file locally and use **Scenarios → Import**. A paired CLI can request the saved version by ID.

## Record directly on a phone or tablet

Use the system screen recorder to capture the app. Review and trim the file, including any personal notifications and audio. In Workspace, open **Recordings → Upload screen recording**, select a scenario and choose your file. Check the preview, then approve the private upload. Keep the page open until the production queue appears.

MP4 and MOV files can contain H.264 or HEVC video up to 4K, ten minutes and 256 MiB. Workspace receives the original file, including any sound. The finished video is silent, keeps the screen orientation and includes a watermark. A screen recording has no automatic step times. This upload works independently of desktop pairing.

## Capture and review

1. Open a scenario, choose its starting page and select the step where you want to insert new actions. In **Build and test**, select **Browser extension** and choose **Capture actions**.
2. Choose **Open website** or switch to an existing tab on the same site. Begin at the scenario's actual starting page so playback starts in the right place. Sign in first.
3. Click the pinned extension on that tab, check the scenario and website, and choose **Capture actions**. The REC badge indicates step capture. Actions you take on the website happen immediately. Discarding steps cannot undo changes to the website.
4. Click controls, choose options and edit text fields. Leave a field to register its change. The extension records the field target without reading its text. **Pause recording** before sign-in, payment or other private activity. **Resume recording** continues on the same tab. **Pick an element to verify** adds a visibility check and pauses.
5. Choose **Finish in Workspace**. Review each captured action, remove unwanted steps and enter non-sensitive test data where requested. Check dropdown labels and selectors for private details. Choose **Add steps after selection**, then **Save**. Undo removes the batch together. Keep the Workspace tab open until you have saved.
6. The same tab stays linked after review. Use the extension there to **Record more actions** or try the steps from Workspace.

## Run in the linked tab

If you already have the folder installed, save your edits, reload the extension on the extensions page, then refresh Workspace. If you installed from a ZIP, extract the updated files into the same folder first. The new tab capture permission is used for video.

For an existing scenario, choose **Use browser extension**, switch to your application and choose **Link for playback or video** in the extension. Workspace will come back into view. If the editor already says **Tab linked**, you're ready.

| In Workspace | What happens after approval |
| --- | --- |
| **Run step** | Runs the selected step once on the current page. |
| **Run from here** | Starts with the selected step on the current page and continues through the remaining scenes. |
| **Run scenario** | Opens the scenario's starting URL in the linked tab, then runs every step. This keeps the browser session and any existing account changes. |
| **Record video** | Runs the full scenario from its starting URL and opens a local video for review. |

**Dropdowns.** For a standard single-choice dropdown, the extension displays the menu in the tab for about a second. It shows a check beside the current selection and highlights the requested option before changing the real field. The step marker points to the moment the menu opens. The menu uses the site's option labels and may look different from the browser's own menu. Check nearby labels for private information before recording. Large lists show up to eight choices around the target. For a custom menu, use separate clicks to open it and choose an item.

Size the application window before recording. Keep its proportions steady through sign-in and playback so zoom and highlights stay aligned. If the window changes shape, the extension stops the take. Check which actions already ran before starting again.

Review the address, actions and test values. **Confirm and run** uses the current draft, including unsaved edits. Actions can submit forms or change real data. Use test accounts and safe test values. Avoid repeating an action if you aren't sure whether it completed.

The browser switches to your application. Open the extension or return to Workspace for **Stop playback**. Stopping skips remaining steps. It cannot undo an action that already began. Check the execution log in Workspace for the last successful step. On failure, inspect the application and fix the step or page state before retrying.

## Sign in privately

1. Add **Sign in privately** as the first step for a protected starting page, or immediately before you begin a login flow. Include opening any login forms in the manual portion. Put a visibility check for a signed-in page after it. If you are already signed in and need no manual steps, you can leave out the checkpoint.
2. Start a rehearsal or video. Wait for the **OFF** badge or **Capture off** in the extension. Video capture stops completely before this prompt. Complete sign-in yourself, including any verification or provider redirects. During this step you can leave the site and return.
3. Return to the original site in the same tab within ten minutes. Check that private information is hidden. Open the extension there and click **Continue after sign-in**. The scenario picks up on the current page. Sign-in time is excluded from the movie.

For an assistant-authored project, use `{"action":"signIn"}` with no credentials or target. Check the Workspace project with `node bin/itsademo.js validate demo.itsademo.json`. In **Scenarios → Import**, choose the project JSON, then review the draft. With MCP, save only the returned `project`. The compiler leaves `script` empty for a private browser checkpoint. This step requires the extension. The cloud and paired CLI have separate sign-in flows and cannot inherit this browser session.

Try [the store example](../platform/examples/browser-sign-in.itsademo.json) with the site's training account. The author handles sign-in, then the scenario sorts and inspects a product.

## Record and download

Choose **Record video**, review every step and click **Confirm and record**. The **VID** badge marks active video capture. Keep the application, Workspace and review tabs open. Avoid resizing the window or interacting with the site during automated steps. Everything visible inside the application tab may appear in the video. **Stop and discard video** ends the run without keeping the take.

After a successful run, check the video in the separate ItsaDemo review tab. Choose **Download MP4** to keep a copy, or **Discard**. Browsers without H.264 recording support may offer WebM. Closing the review tab loses any unsaved video. There is a 256 MiB limit per take. A failed step or interrupted recording discards the video.

Local MP4 and WebM downloads include the full ItsaDemo! logo with itsademo.app beneath the wordmark in the lower right starting in version 0.5.2. They show the tab without audio, a branded frame or automatic camera moves. A local-only video creates no Workspace library item, link or email. Choose **Disconnect** to return to cloud and paired recording options for compatible scenarios.

## Review before uploading to Workspace

1. **Save** the scenario before recording. Keep that Workspace tab open and linked until the transfer finishes. A take recorded with unsaved edits is download-only.
2. Choose **Record video** and complete any private sign-in steps. Watch the video in the review tab. Expand **Check the area under the watermark** to inspect the corner that Workspace will receive. Check the workspace, scenario and saved version under **Render in Workspace**. Review the footage for anything private.
3. Choose **Branded frame**, **Camera zoom**, **Highlights** and **Scene captions**. Camera moves follow Focus and Wide steps. Captions use each scene's narration text. The hosted renderer produces silent video. Use CLI recording for synthesized voice.
4. Check the approval box and select **Upload and render**. Workspace receives the original MP4, step times and target positions. It reads scene names and captions from the saved version. Cookies, sign-in data and your browser session stay in your browser. Anything visible in the recording itself goes with the video.
5. After upload, select **Continue in Workspace** to return to the linked scenario. The status above your steps follows this take. When you see **Video ready**, choose **Play**, download the **MP4**, or choose **Edit video** to open its timeline. Your local download stays in the recording tab. Save a copy before closing it if you want to keep it.

The same shortcut appears after an approved automatic upload. You decide when to switch tabs. If you’ve already closed or disconnected Workspace, open the scenario’s **Videos** tab to find completed uploads. New uploads are private. The recording-ready email can include a still.

Cloud rendering accepts H.264 MP4s up to 256 MiB, ten minutes and 1,000 recorded steps. WebM is local only. Keep enough workspace storage for the upload and output together. If a transfer is interrupted, retry in the same review tab with the same settings. A changed scenario version requires a fresh recording.

## Jump to a step

In **Workspace → Recordings**, search by scenario name or filter by application and visibility. **Play** opens the video beside its timeline. Close the player to return to the same list. Workspace owners can choose **Edit video** to edit the recording in place.

Workspace uses a separate temporary source and adds the watermark after framing and zooming. This keeps the mark fixed in the corner. If your browser cannot record both copies, download the local video. Watermarking does not change who can watch the recording. Existing videos keep their original appearance.

For new extension videos rendered in Workspace, open **Recordings**, choose **Play**, then select a scene or step to jump to it. The downloaded report includes scene names and the start time of each recorded action in milliseconds from the beginning of the video. Private sign-in steps and the time spent signing in are excluded. The timing data omits field values, selectors and highlight coordinates.

Earlier renders and ordinary MP4 imports still play with the video controls. Record the scenario again to get an accurate timeline for a new take.

## Scope and limits

- One scenario and one application tab at a time. Outside an explicit private sign-in step, leaving the chosen website origin (including a different subdomain or port) or closing that tab ends the connection. Pausing action capture leaves the tab linked.
- Playback expects one visible match per target. It waits briefly for missing controls and stops on ambiguous matches. Use exact labels for standard dropdowns. Some sites require physical pointer or keyboard input. Simulated hover events cannot activate every CSS hover menu. Zoom and highlight steps draw attention to a target. Wide view, narration and other video effects are for the final render.
- Captures ordinary clicks on controls, single-choice dropdown labels, changed text-field targets and visibility checks in the main document. File uploads, embedded frames, shadow roots, new windows, custom keyboard shortcuts and browser navigation are outside this version. Actions during a full page reload may be missed until the next document finishes loading.
- Workspace accepts at most 100 steps per scene. The extension stops at 100 captured actions. Remove unneeded entries or choose a scene with enough room before inserting.
- The extension uses temporary access to a tab you select. It has no cookie or browsing-history permission. Connection details live in browser session storage. Pending steps live in the Workspace tab. No website session is transferred to the renderer. Visible password and verification fields block capture on that screen, but detection cannot identify every sensitive workflow.
- To update this build, reload the extension from the browser's extensions page and reload Workspace. To remove it, choose **Remove** on the same page.

## Development check

Use `node platform/extension-check.mjs --native-window` to check the actual desktop tab dimensions. The test compares the encoded video's proportions with the target tab. The default run uses a fixed viewport.

With the local database running, use `npm run test:extension --prefix platform` from the repository root. The check uses Chromium in a disposable profile and temporary workspace. It exercises the extension toolbar, approval, private sign-in pauses, recording, upload, playback, editing and cancellation on simulated sites. The local renderer processes an uploaded video without using a cloud browser. Use `npm run test:devices --prefix platform` to include pairing, automatic upload and a phone-sized browser. Both checks leave personal browser profiles untouched.

The video checks require FFmpeg and ffprobe. They decode the MP4, check for frames before and after a simulated provider sign-in, reject frames from the private page and verify the private rendered download. Run `node platform/extension-check.mjs --live --azurite --docker-render` after building the render image and starting the local services to include the HTTPBin test form and Azure Blob emulator. This check allows only GET requests to HTTPBin and leaves the form unsubmitted.
