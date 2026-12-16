# Capture modes and privacy

## Choose the right mode

| Goal | Method | What it records |
| --- | --- | --- |
| Validate or rehearse offline | `validate` or the bundled local HTML fixtures | Validation does not launch a browser. The local example creates no remote data. |
| Page-only tour | `record` | Fresh browser by default. The scripted popup replaces the parent until `return`. |
| Show the real site address | `record --window` on Windows | A visible browser window including its address bar. A scripted popup is composed over the opener and may lack its own browser chrome. |
| Reuse a signed-in workspace | `login`, close Chrome, then `record --profile` | The dedicated profile for the first URL’s HTTPS origin. Capture waits for scripted readiness if supplied. |
| Show the initial provider screen | `previewSignIn` | A short terminal still. Avoid credentials and do not infer consent. |
| Capture a permission screen without completing a configured callback | `privateSignIn` with `--headed` or `--window` | A separate ItsaDemo confirmation tab, exact origin and readiness checks, and a short approved live or still clip. |
| Show a real login, approval and return | `supervise` in standard Chrome on Windows | Manual recording of the dedicated Chrome process. The operator controls real account changes. |

The Google sign-in flow rejected the automated browser during this pilot. Use standard Chrome for authentication. Never ask the operator to paste credentials, codes, callback URLs, tokens or profile files into chat.

## Standard Chrome procedure

1. Close only the previous **dedicated** Chrome instance once its work has been saved. `src/profile.js` derives a separate profile per HTTPS origin under the current user’s `.itsademo/profiles` directory. Keep normal personal Chrome sessions untouched.
2. Run `node bin/itsademo.js supervise https://app.rocketease.com/` for a fresh operator-controlled pass. The [review launchers](../review/supervised.mjs) can open WizeLens Accounts directly when their local draft URL seeds exist. They start paused and never select a provider.
3. Keep only the intended demo open in that browser. Confirm English UI and safe visible data. Focus the dedicated window and click **Record** on the separate lower-left panel. Check the running timer. Pause for private inputs and resume on a safe screen before a warning or permission decision.
4. Keep the entire relevant permission list, decision and return visible. Hold the picker and result for several seconds. The operator alone approves access. If the provider returns immediately, document that outcome. Avoid forcing another grant by revoking a connection.
5. Click **Save** before switching back to chat. A prompt protects recordings shorter than four seconds. Save writes a silent 1920 × 1080, 30 fps file. The browser can remain open afterward. Close the dedicated browser before an automated follow-up. If Chrome closes first, use the remaining panel to save or discard the available frames.

The recorder has no ability to recognize passwords in this mode. It covers fixed portions of the top bar before encoding. The body can still contain identifiers, unrelated accounts, notifications and sensitive data. Inspect the whole take before sharing.

## Automatic pauses and recovery

A window is eligible when it belongs to the launched Chrome process, is a visible, non-minimized Chrome window and measures 320 × 220 through 8192 × 8192. The controller picks, in order: the focused eligible window, so a consent popup is followed; the current target, so a tooltip never moves it; the most recent earlier target that still exists, so a closed popup returns to the main window; then the largest eligible window. A large account chooser or popup can still be recorded. `test/window-choice.test.js` runs this rule in the compiled controller. The same file drives the panel's pause rules (`Supervised.exe --session`) through focus loss, a tiny or minimized window, a closed window, the 10-minute limit and Chrome closing. It proves that only **Record** starts capture: no pause ever resumes by itself.

Each take writes a `.run.json` file next to the MP4, also when it is discarded or fails. It lists when recording started and paused, why it paused, and each window change. See [run evidence](SCENARIOS.md#run-evidence).

| What happened | What to do |
| --- | --- |
| No panel or immediate exit | Check for another open dedicated Chrome process. Save existing work and close only the dedicated window. Launch one pass. |
| Panel turns amber | Read the hint and stderr timer. Return to a safe Chrome window, restore its size if necessary, and press **Record** explicitly. There is no automatic resume. |
| Focus moved to chat | Check the timer before continuing. Keep communication outside an active take whenever possible. |
| Ten recorded minutes elapsed | Save and start a separate take. |
| Provider already completed | Check the app’s real connection state before another attempt. A failed video does not reverse the connection. |

## Private checkpoint procedure

The scripted checkpoint serves a different purpose from supervised approval. See [the Facebook consent example](../examples/rocketease-facebook-consent.yaml) before changing the logic.

- Capture stops before the provider opens. The operator starts the private flow in the ItsaDemo control tab. On a genuine permission screen, leave it open, switch to the control tab and choose **Record permissions**.
- Use an exact HTTPS origin, narrow `readyWhen` locator, and the correct app `callbackPath` for the flow. The recorder checks for common sign-in fields. A matching screen alone does not authorize recording. A fixed `maskRegion` must fit the viewport.
- `capture: still` holds a confirmed frame when the page is transient. Both terminal actions support 500–10000 ms, default 3500 ms. The checkpoint wait is ten minutes.
- When the configured return is blocked before a confirmed capture, the operator can save only the app portion during the two-minute decision window. An output such as `take-app-only.mp4` yields exit code 2. The app-only file excludes the provider segment. Never open a stopped return URL elsewhere.

## Redaction before delivery

Use the [mask example](../examples/rocketease-facebook-review.masks.yaml) as a schema reference only. Measure the exact take with ffprobe. Use its SHA-256, dimensions and frame count. CLI `first` and `last` are zero-based **inclusive**. Each box needs integer `x`, `y`, `width` and `height` within the frame. Optional color is quoted `#RRGGBB`.

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath .\recordings\take.mp4
ffprobe -v error -select_streams v:0 -show_entries stream=width,height,nb_frames -of json recordings/take.mp4
node bin/itsademo.js redact recordings/take.mp4 --masks take-masks.yaml -o recordings/take-safe.mp4
```

These are example filenames. The export contains video only, without original audio, subtitle streams, chapters or copied metadata. Check the beginning and end of every mask, animated scrolls and transient screens. In contrast, the custom review assembler uses **exclusive** end frames. Keep raw captures, extracted frames, workspace identifiers and operational files local. Only the reviewed deliverables belong in a package.
