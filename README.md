# ItsaDemo!

Start with the [project documentation](docs/README.md) for development, architecture, recording safety and the current handoff.

Record a scripted browser walkthrough as an H.264 MP4. The CLI runs locally in a fresh browser by default. Sites with sign-in can use a dedicated Chrome profile.

The [RocketEase review guide](review/README.md) covers the four network drafts, repeatable read-only scenarios and the supervised shots still needed.

## First recording

Use Node 22 or newer, npm, Chrome or Edge, and FFmpeg with libx264 on PATH. Set `ITSADEMO_FFMPEG` to the executable path if needed. If neither browser is installed, run `npx playwright install chromium` after installing dependencies.

From the project folder in PowerShell, run:

```powershell
npm ci
npm run demo
```

The [sample script](examples/onboarding.yaml) opens a bundled local example, creates a project, selects a template, and checks the preview. It writes a timestamped movie under `recordings/`. The sample studio is an in-memory fixture. Reloading resets it.

```powershell
.\itsademo.cmd init my-tour
.\itsademo.cmd validate my-tour\examples\onboarding.yaml
.\itsademo.cmd record my-tour\examples\onboarding.yaml -o recordings\my-tour.mp4
```

The Windows launcher also works from other directories by absolute path. On other platforms use `node bin/itsademo.js` in place of `.\itsademo.cmd`. Select a browser with `--browser chrome`, `msedge`, or `chromium`. Add `--headed` to watch the run. The default is headless.

## Record RocketEase

For a signed-out walkthrough of the network comparison and LinkedIn restrictions:

```powershell
.\itsademo.cmd record examples\rocketease-capabilities.yaml
```

For an authenticated workspace, run the login command once. In the standard Chrome window, sign in to RocketEase, choose the workspace and close the window. Leave Chrome sync off. Then run the recording command.

```powershell
.\itsademo.cmd login https://app.rocketease.com/
.\itsademo.cmd record examples\rocketease-workspace.yaml --profile
```

The [workspace script](examples/rocketease-workspace.yaml) follows the default workspace's Connected accounts link off camera. Recording starts when the search box appears. The script filters accounts for LinkedIn, opens **workspace-wide** Analytics, selects the last 90 days and scrolls to Top posts. Review the local file before sharing because it includes account names and real metrics. No connections, posts or reports are created.

The [narrated tour](examples/rocketease-narrated.yaml) adds six voice cues, captions and on-screen highlights. It finishes by ranking Top posts by reach. Use the first command for page content alone or the second to include the actual address bar on Windows.

```powershell
.\itsademo.cmd record examples\rocketease-narrated.yaml --profile
.\itsademo.cmd record examples\rocketease-narrated.yaml --profile --window
```

For a [branded cut](examples/rocketease-cinematic.yaml) with close-ups, chapter transitions and a closing logo, run the following command.

```powershell
.\itsademo.cmd record examples\rocketease-cinematic.yaml --profile --window
```

The signed-in tours start after authentication. Any review that requires proof of sign-in or consent needs separate footage. Use the narrated script when the URL must remain visible throughout the recording. A camera close-up can crop the address bar.

The login command opens regular Chrome without Playwright or capture. [Google may decline sign-in in an automated browser](https://support.google.com/accounts/answer/7675428?hl=en). The recorder later opens the [dedicated Chrome profile](https://playwright.dev/docs/api/class-browsertype#browser-type-launch-persistent-context) for the first URL's HTTPS origin. Explicit cross-origin navigations are disallowed in profile mode. Use only trusted scripts. Chrome stores the sign-in locally under `~/.itsademo/profiles/`, outside this project. Treat that directory as private. Close the dedicated window before recording. When the session expires, rerun login. To sign out, use the same login command and sign out in the window it opens.

## Record sign-in windows

To show where to find Meta in RocketEase without starting a connection, use the [menu walkthrough](examples/rocketease-connect-menu.yaml). It opens **Connect account**, hovers over **Meta (Facebook & Instagram)**, and ends with the menu still open. The clip includes real workspace details. Use `--no-captions` to hide the two explanatory captions.

```powershell
.\itsademo.cmd record examples\rocketease-connect-menu.yaml --profile
```

Try [the local popup example](examples/popup-test.yaml) first. It opens a separate Chrome window, clicks Cancel and returns to the workspace. It needs no account or credentials.

```powershell
.\itsademo.cmd record examples\popup-test.yaml --window
```

For regular scripted popups, add `popup: true` to the opening click. Subsequent steps target the child page. Use `action: return` after the popup closes. In Windows window capture, the recorder centers the child's page content over a dimmed, frozen frame of the opener. Page-only capture switches to the child page. Neither mode captures the popup's OS title bar or URL. Regular popup recording is continuous, so avoid entering private information while it runs.

### Record a supervised connection in standard Chrome

For a real connection or renewal on Windows, run the following command after closing other Chrome windows that use this site's dedicated ItsaDemo profile.

```powershell
.\itsademo.cmd supervise https://app.rocketease.com/
```

The command starts standard Chrome and a small separate controller at the lower left. It opens the site's dedicated profile with capture paused. It leaves the browser open when recording ends. You handle navigation, sign-in, permission decisions and account selection. Approving access can complete a live connection. The private sign-in checkpoint below retains its callback block.

1. Keep just the demo open in the dedicated profile. Sign in privately. Check for private details before pressing **Record**. If the provider skips consent, show only what actually happened.
2. Check for **RECORDING** before proceeding. The controller prefers the focused eligible window of the dedicated Chrome process, retains the previous eligible window during small popups, and otherwise looks for an eligible window in that process. An amber panel indicates an interruption. Return to a safe screen and press **Record** to resume. Other tabs and windows in the dedicated browser can appear. The recorder does not inspect pages for passwords. **Pause before entering any private information**, even if you expect a focus change to pause the capture.
3. Use **Pause** and **Record** for more segments. The panel displays elapsed recording time even while paused. **Save** writes a silent 1920×1080 MP4 at 30 fps. If the take is under four seconds, choose **No** in the short-take prompt to keep your footage and record more. **Discard** drops the entire take. If Chrome closes first, use the controller to save any recorded footage. The timer pauses at ten recorded minutes.
4. Inspect the file locally before sharing. The controller masks fixed portions of the tab strip and address bar at standard scale. Popup layouts, page content or long domains can require additional [masking](#mask-an-existing-recording). Specify a new path with `--out` if needed.

### Sign in privately and record permissions

The [RocketEase consent example](examples/rocketease-facebook-consent.yaml) starts a live Meta connection attempt and creates an audit entry. Use a dedicated test account. The CLI never grants access. It stops on the permissions screen.

```powershell
.\itsademo.cmd validate examples\rocketease-facebook-consent.yaml
.\itsademo.cmd record examples\rocketease-facebook-consent.yaml --profile --headed
```

1. Chrome opens **ItsaDemo! · Paused** first. Leave that tab open and select **Start sign-in** when ready. Until then the CLI waits before visiting the app. To find the controls again on Windows, use **Ctrl+Shift+A** in the dedicated Chrome window and search for **ItsaDemo**.
2. The CLI records the workspace and pauses before opening the provider. Sign in directly in Chrome, including any verification prompts. Keep credentials and one-time codes out of scripts and the terminal. Stop before granting permission.
3. Leave the provider's permissions screen open without clicking **Continue** or **Allow**. Check for names, identifiers, login codes and other private details. The controls tab changes from **ItsaDemo! · Paused** to **ItsaDemo! · Review permissions** when it detects a possible match. Switch back to ItsaDemo and select **Record permissions** only when the page is safe to include. Use **Discard recording** to cancel. The ten-minute countdown restarts when the provider opens.
4. Leave the provider untouched. The RocketEase example uses `capture: still`. After confirmation, ItsaDemo checks the page before and after taking one frame, closes the provider, then holds that frame in the video for six seconds. Review the local MP4 for account names and other personal details before sharing.

For a moving permissions screen, use `capture: live` (the default). Keep the provider on the same screen throughout the clip. Both modes require manual confirmation. The controls show **Checking screen…** as soon as the recording request arrives. A provider can offer to reuse previous settings even after a connection is removed. Only record the screen you actually see.

An early click leaves capture paused. The recorder checks the exact provider origin, the `readyWhen` target and common sign-in fields before and during capture. The example matches English permissions text. If the provider layout or language changes, check that the script still identifies a consent screen. These checks cannot recognize every sensitive detail. Closing the controls before confirmation, waiting ten minutes or leaving the approved page during the clip discards the take.

#### When the provider skips permissions

If the provider tries to reach the configured callback before you confirm a screen, the controls show **ItsaDemo stopped the return**. This can happen immediately, even before a popup loads. Capture stays paused.

While paused, the recorder checks the provider origin, common sign-in fields and the `readyWhen` marker. On an early return, the controls and terminal report whether a recording request was received and how long consecutive checks matched. This is an estimate. A brief screen or different wording can go undetected. A match never starts recording. The operator must confirm and the page must still pass the checks.

You have two minutes to choose once the return is blocked.

- **Save app footage** keeps the walkthrough up to the moment before the provider opened. For a requested `take.mp4`, the partial recording is `take-app-only.mp4`. If that exists, the CLI tries `take-app-only-2.mp4` and so on. The clip excludes provider screens and the closing card. Review the workspace footage before sharing.
- **Close and discard** deletes the take. Closing the controls or letting the timer run out also discards it.

The CLI prints the saved path and exits with code `2` for a partial recording. This leaves the requested output path unused so scripts can distinguish a partial take from a complete one (exit `0`). A discard or error exits with code `1`.

Never share or reopen the return URL in another browser. It can contain a one-time authorization code, and a normal browser can deliver that code to the app. Use the app's Connected accounts page to check the result.

`privateSignIn` must be the final step on the main page. It accepts the same target, origin, mask and callback settings as `previewSignIn` plus a required `readyWhen` target. Both same-tab redirects and provider popups are supported. The provider clip always excludes the browser address bar and control tab. Use `--headed` or `--window`. Authentication can persist in a dedicated Chrome profile after the run.

### Preview a provider sign-in page

The [RocketEase Meta example](examples/rocketease-facebook-preview.yaml) uses the signed-in RocketEase profile. **Recording this example starts a real connection attempt and creates an audit entry.** It stops on the first Facebook screen. It never types, submits, or clicks consent on the provider page.

```powershell
.\itsademo.cmd validate examples\rocketease-facebook-preview.yaml
.\itsademo.cmd record examples\rocketease-facebook-preview.yaml --profile
```

Use `previewSignIn` as the final step. The recorder pauses before clicking the target, waits for the specified HTTPS origin in the same tab or a popup, then holds a still of the provider page. Redirects, the provider address bar and subsequent changes stay off camera. In profile mode the provider origin is allowed during this handoff only. Set `callbackPath` to the app's callback route to block navigation to that path on the app origin, including redirects in new popups. Only `privateSignIn` offers the choice to save app footage on an early return.

The example masks the QR and login codes using `maskRegion` in pixels at 1600 × 900. Keep the example in page-only mode. A different capture size will fail the mask check. Provider layouts can change at the same resolution. **Review the entire recording for codes, account details and other private information before sharing.** This preview cannot demonstrate a completed authorization or consent flow.

## Mask an existing recording

Use `redact` to cover names, handles or photos in a finished MP4 without opening a browser. The command writes a **silent copy** using the first video stream. It omits audio, separate subtitle tracks and chapters. Burned captions remain visible unless covered by a mask. The original stays on disk.

```powershell
.\itsademo.cmd redact recordings\RocketEase-Facebook-Review.mp4 --masks examples\rocketease-facebook-review.masks.yaml
```

The [example masks](examples/rocketease-facebook-review.masks.yaml) match one specific 306-frame take. The CLI checks the source SHA-256 when supplied, along with the frame count, orientation and dimensions. For another take, inspect the video and create a new file. Get the frame count and optional fingerprint with these commands.

```powershell
ffprobe -v error -select_streams v:0 -show_entries stream=width,height,nb_frames recordings\tour.mp4
Get-FileHash recordings\tour.mp4 -Algorithm SHA256
```

Frame numbers start at zero. Both `first` and `last` are included. Each box uses pixel coordinates measured from the top left of the finished video. A new range can move the boxes at a cut.

```yaml
width: 1280
height: 720
frames: 90
ranges:
  - first: 0
    last: 89
    boxes:
      - { x: 20, y: 40, width: 220, height: 36, color: "#CBD3DE" }
```

Run `.\itsademo.cmd redact recordings\tour.mp4 --masks tour.masks.yaml` to write `tour-masked.mp4` beside the original. Use `-o` to choose a different new filename. Install FFmpeg and ffprobe on PATH or set `ITSADEMO_FFMPEG` and `ITSADEMO_FFPROBE`.

**Review the full copy before sharing.** Boxes stay fixed during each range. Check for movement during scrolling, transitions and zooms. Frames outside the specified ranges are unchanged. A new recording can have different timing even at the same resolution.

## Join clips into one video

Use `join` when a review needs a main take and a short proof clip in one file.

```powershell
.\itsademo.cmd join recordings\main.mp4 recordings\proof.mp4 -o recordings\review.mp4
```

Clips play in the order given, scaled to the first clip's size. Each clip becomes a chapter. The command also writes `review.run.json`, which links every clip to its own run evidence. See [join clips](docs/SCENARIOS.md#join-clips).

New CLI recordings, supervised captures, masked copies and joined videos include an ItsaDemo watermark in the lower-right corner. The [browser extension](docs/BROWSER-EXTENSION.md) also marks local downloads starting with version 0.4.2. Existing files are unchanged.

## Reuse a brand across tours

The [cinematic script](examples/rocketease-cinematic.yaml) uses the [ItsaDemo! profile](brands/itsademo.yaml). To apply the [RocketEase profile](brands/rocketease.yaml) for one recording, run these commands from the project folder.

```powershell
.\itsademo.cmd validate examples\rocketease-cinematic.yaml --brand brands\rocketease.yaml
.\itsademo.cmd record examples\rocketease-cinematic.yaml --profile --window --brand brands\rocketease.yaml
```

`--brand` selects visual and voice settings. The separate `--profile` flag reuses a local Chrome sign-in. Validation prints the selected brand, voice and feature switches without visiting the site.

To save a default, put `brand: ../brands/rocketease.yaml` next to the scenario name. That path is relative to the scenario. A command-line `--brand` path is relative to your working directory and replaces the saved profile for that run. Within a profile, artwork paths are relative to the profile itself.

Start with the editable `brands/itsademo.yaml` included by `init`. A profile can be a YAML or JSON file. For example, save the following alongside a folder named `art` containing your PNGs.

```yaml
name: Example
logo: art/wordmark.png
mark: art/symbol.png
font: Inter
ink: '#101828'
accent: '#174EA6'
background: '#FFFFFF'
highlight: '#175CD3'
voice: af_heart
presentation:
  title: Example
  subtitle: Your first project
  outro: example.com
  transition: fade
```

- Only `name` and `logo` are required. Supply a horizontal logo and an optional square mark as local PNGs. The logo doubles as the mark when omitted. If the title matches the brand name, the opening card uses the wordmark in place of typeset text.
- Choose `Inter` or `Montserrat` for the rendered headings and captions. Use quoted six-digit hex colors. The embedded frame uses `background` and the title cards use white. Choose artwork that reads on both. The click rings and callouts use `highlight`, which defaults to `accent`.
- The profile supplies voice and presentation defaults. An explicit voice name or individual presentation field in the scenario takes priority. The recording switches below override both for the current run. Keep brand-specific details such as the closing URL in the profile so they change along with the logo.

## Switch recording features on or off

Set these values at the top of a YAML script, alongside `name`. This example fills the video with the browser, keeps the camera moves and captions, and turns off speech and visual highlights.

```yaml
embedded: false
zoom: true
voice: false
captions: true
highlights: false
```

| Feature | Enable | Disable | Effect |
| --- | --- | --- | --- |
| Embedded frame | `--embedded` | `--no-embedded` | Toggle the surrounding frame, logo and chapter header. Title cards and transitions remain as scripted. |
| Camera zoom | `--zoom` | `--no-zoom` | Use the scripted close-ups or keep the whole browser in view. |
| Voice | `--voice` | `--no-voice` | Generate local speech or skip speech generation and the audio track. |
| Captions | `--captions` | `--no-captions` | Show or hide both narration captions and standalone captions. |
| Highlights | `--highlights` | `--no-highlights` | Toggle outlines, labels and click rings. The pointer and dropdown selections remain visible. |

Flags override the script for one run. Use `validate` to check the resulting settings without opening a browser. Use `record` with the same flags to export.

```powershell
.\itsademo.cmd validate examples\rocketease-cinematic.yaml --no-embedded --no-voice --captions --no-highlights
.\itsademo.cmd record examples\rocketease-cinematic.yaml --profile --window --no-embedded --no-voice --captions --no-highlights
```

By default a `presentation` block or an explicit brand profile enables the frame. Other switches default to enabled and use the cues in the script. Turning on voice or zoom requires corresponding `narrate` or `focus` steps to have an effect. Disabling a highlight or camera move keeps its duration as a pause. With voice off, narration uses an estimated reading time of 16 characters per second with a 1.5-second minimum. Set `duration` in milliseconds on a `narrate` step to override this silent timing. Hiding captions preserves cue timing.

## Write a walkthrough

Save a YAML or JSON file with a name and either a list of scenes or a single list of steps. The first step must navigate. A local path resolves against the script file. For a web application, use a complete URL. Replace the example URL and targets below with your own.

```yaml
name: Open the integrations list
viewport: { width: 1920, height: 1080 }
timeout: 20000
steps:
  - action: navigate
    url: https://your-app.example/settings
  - action: manual
    message: Sign in and return to Settings.
  - action: click
    target: { role: link, name: Integrations }
  - action: assert
    target: { role: heading, name: Integrations }
  - action: pause
    duration: 1500
```

A target identifies a single element. Prefer accessible names and labels. Examples include `{ role: button, name: Save }`, `{ label: Project name }`, `{ text: Saved }`, `{ testId: submit }`, and `{ css: "#submit" }`. Text, label and accessible name matches are exact. Durations and delays are milliseconds. The default viewport is 1280 × 720, and the default action timeout is 15000 ms.

When the same label appears in several places, use `within` to search inside a specific container. It accepts one target without a nested `within`. The recorder still requires a unique match inside the container.

```yaml
target:
  within: { role: menu, name: Connect account }
  text: Meta (Facebook & Instagram)
```

| Action | Behavior |
| --- | --- |
| `navigate` | Load `url`. On the first step, optionally follow a same-origin `startLink` target and wait for a `startWhen` target before the first frame. `startTimeout` overrides the wait in ms. |
| `scroll` | Smoothly scroll the target into view. |
| `select` | Open a native dropdown and choose a `label`. Use `occurrence: 2` for its second identical match, or `showMenu: false` for direct selection. |
| `upload` | Set a file input to one local `file` relative to the scenario. The site may upload it immediately. |
| `click`, `hover` | Glide to a target and interact with it. Add `popup: true` on a click to follow the newly opened browser page. |
| `return` | Wait for the popup to close and switch capture back to its opener. |
| `previewSignIn` | Click a `target` and end with a still from an exact HTTPS `origin`. Optional fields include `duration` (500–10000 ms), `callbackPath` and `maskRegion` with x, y, width and height. |
| `privateSignIn` | Pause before opening the provider. After manual confirmation and a visible `readyWhen` target, record a short permissions clip. Use `capture: live` for motion or `capture: still` to hold one checked frame. |
| `type`, `fill` | Replace a field with `text`. Type sends keys with an optional `delay` (72 ms by default). Fill replaces the value immediately. |
| `press` | Send a Playwright `key` such as Enter to the focused element. |
| `waitFor`, `assert` | Require a target to reach `state: visible` (default) or `state: hidden` within the timeout. Use assertions to check the outcome. |
| `pause` | Hold for `duration` while recording. |
| `highlight` | Outline a visible target for `duration` (250–60000 ms). Optionally add a short `label`. |
| `focus` | Move the presentation camera to a target. Optional `zoom` sets the maximum magnification from 1 to 3 (default 2). |
| `wide` | Return the presentation camera to the whole captured frame. |
| `narrate` | Speak `text` locally and display it as a caption. Override pronunciation with `say`. Set `wait: false` to keep interacting while the voice plays. |
| `caption` | Show `text` without speech for `duration` (250–60000 ms). Also accepts `wait: false`. |
| `manual` | Pause capture and print `message`. Requires an interactive terminal and `--headed`. Press Enter in the terminal when the page is ready to show again. |

### Record a dropdown

For an HTML `<select>`, the recorder opens the actual menu, pauses so viewers can read the choices, then hovers over the requested option before clicking it. Both page and window recordings use this behavior by default. The recorder temporarily uses Chromium's in-page picker so the menu appears in the MP4. The styling can differ from an operating system menu. The original styles return after the step.

Showing the choices adds roughly a second and may reveal other account names. Use the following form when the choices are private or the recording needs a faster change.

```yaml
- action: select
  target: { label: Date range }
  label: Last 90 days
  showMenu: false
```

Browsers without in-page picker support, multi-selects and list boxes use direct selection. For a custom menu made from buttons or other elements, script separate `click` actions for the trigger and the option.

When labels repeat, `occurrence` counts exact matches in document order starting at 1. Assert the loaded account or network before proceeding, since the order can change. The [LinkedIn scenario](review/scenarios/linkedin.yaml) demonstrates this check.

### Attach local media

Use a unique file input, including a hidden one behind a media picker. Only run trusted scenarios and verify the destination first. The upload triggers the site's normal file change handler. Add an assertion for its success state before continuing.

```yaml
- action: upload
  target: { css: '[role="dialog"] input[type="file"]' }
  file: media/playback-check.mp4
- action: assert
  target: { role: button, name: Use 1 item }
```

### Add a branded presentation

Add this block next to the top-level `name` to enable a framed browser view, chapter names and ItsaDemo! branding. Omit the block to keep the original full-frame capture.

```yaml
presentation:
  title: RocketEase
  subtitle: From connected accounts to top posts
  outro: itsademo.app
  transition: wipe
```

The title opens a 2.4-second card. The optional subtitle needs a title. The outro adds a 2-second closing card. Omit either card independently. A transition can be `cut` (default), `wipe` or `fade`. Wipes and fades take 600 ms between scenes. Each scene begins wide after the preceding voice or caption cue finishes.

Place camera moves inside a scene. Here the dropdown remains in close-up until the camera pulls back.

```yaml
- action: focus
  target: { label: Date range }
  zoom: 2.1
  duration: 750
- action: select
  target: { label: Date range }
  label: Last 90 days
- action: pause
  duration: 1000
- action: wide
```

Camera moves take 700 ms by default (100–5000 ms allowed). The renderer fits the target with padding and limits the crop to the captured frame. The position is measured once per move. Use a new move after scrolling or switching pages. Digital zoom can soften small text. For best results, capture at 1080p or higher.

The CLI renders the presentation locally after capture. It uses the bundled logo files and Montserrat font. Burned captions sit below the embedded browser or overlay the bottom of full-screen footage. Selectable captions use the player's own positioning. Audio and subtitle timings include the opening card.

### Time a voice cue to an action

Insert these steps when the date filter is visible. The narration starts just before the cursor moves to the dropdown.

```yaml
- action: narrate
  text: Choose the last 90 days to see the longer trend.
  wait: false
- action: select
  target: { label: Date range }
  label: Last 90 days
- action: highlight
  target: { label: Date range }
  duration: 1600
```

By default, the next action waits for the cue to finish. With `wait: false`, the next cue, manual checkpoint or end of the recording still waits for the current cue. Speech duration comes from the generated audio. Limit each `text` or `say` in a cue to 180 characters.

Set `voice` at the top level to choose a Kokoro voice. The default is `af_heart`. The first narrated run downloads the quantized Kokoro-82M model from Hugging Face. Speech is generated on the CPU before the browser opens. The recorder captures no microphone or system audio.

Set `captions` at the top level to `burn` or `true` (default, uses FFmpeg's libass subtitles filter outside presentation mode), `track` (selectable MP4 subtitles), or `off` or `false` to hide all captions.

### Recording boundaries

- Default capture records page content at 30 fps with a visible pointer. A scripted popup replaces the parent in the video until `return`. Scripts without narration produce silent video.
- On Windows, `--window` opens a visible browser and captures its main window, including tabs and the URL. The requested dimensions apply to the whole window. Keep it open at its initial size and avoid interacting with it. The recorder uses the Windows .NET Framework 4.x compiler to build a temporary capture helper. It never falls back to recording the desktop. [Popup capture](#record-sign-in-windows) uses the child page content.
- Use trusted scripts and demo data. Browser actions have real effects. Validation checks file structure without visiting any page. A failed assertion stops recording but cannot undo app changes.
- Keep credentials out of scripts. Use a manual checkpoint before typing sensitive information. Everything visible upon resuming can appear in the MP4.
- An existing output is never overwritten. Use a fresh filename or omit `--out`. A failed run reports its scene and step and removes its temporary recording.

Run `npm test` for validation, output protection, failure cleanup, audio and caption timing, and browser recording tests. The tests also use ffprobe.
