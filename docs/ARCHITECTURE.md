# Architecture and source map

The CLI is a Node process that orchestrates browser interaction, local media tools and optional Windows helpers. The RocketEase review package is a separate consumer of those building blocks. No service or database persists application state. Files, the browser profile and the target website each own different state.

## Scripted recording path

```text
itsademo.cmd → bin/itsademo.js → loadScenario + loadBrand
                                    ↓
                  run.record → prepareNarration → launch browser
                                    ↓
                     perform steps + timeline + optional camera
                                    ↓
                   recorder → temporary H.264 take → compose?
                                    ↓
                       render cues → exclusive MP4 copy
```

| Code | Responsibility and details worth preserving |
| --- | --- |
| [CLI](../bin/itsademo.js) and [Windows launcher](../itsademo.cmd) | Parse command-specific flags, choose output, report the effective settings and convert exceptions to exit codes. |
| [Scenario](../src/scenario.js) and [brand](../src/brand.js) | Strict field validation, local paths, brand defaults and CLI overrides. Flatten scenes and retain scene names, zero-based scene indices and one-based step numbers. |
| [Review](../src/review.js) and [profiles](../profiles/) | Load a submission profile, layer its settings under the script and check permission coverage, captions, asserts and consent. Collect every problem before failing. |
| [Evidence](../src/evidence.js) | Write the `.run.json` manifest for each take with exclusive creation. Hash the scenario and movie. Reduce URLs to origins. |
| [Batch](../src/batch.js) | Load and preflight every run, refuse live sites without `--live`, record in order and write the `.batch.json` report. |
| [Run](../src/run.js) | `preflight` checks flags, profile needs and free output names before a browser opens. Prepare speech before capture. Choose fresh or persistent context. Maintain the page stack. Wait for first navigation readiness. Execute steps serially. Settle pending cues before finalization. |
| [Locators](../src/locator.js), [cursor](../src/cursor.js), [select](../src/select.js) | Resolve scoped targets, animate a pointer and highlights, and display an HTML select menu. Temporary picker styles are cleaned up. Never click a second time to compensate for a controlled field rendering slowly. |
| [Recorder](../src/recorder.js) | Turn event-driven page frames, native frames or approved stills into a real-time 30 fps stream. Repeat the latest frame while content is static. Pause capture time on detach and flush pending frames at finish. |
| [Window bridge](../src/window.js) and [C# helper](../src/CaptureWindow.cs) | Size the browser, resolve its process, compile the helper, and capture the browser window. Scripted child pages are composited over a frozen opener. |
| [Sign-in](../src/signin.js) and [control tab](../src/checkpoint.html) | Scripted provider preview, callback handling and private sign-in confirmation. See [the flow matrix](CAPTURE.md). |
| [Supervision](../src/supervise.js), [native panel](../src/Supervised.cs), [profile](../src/profile.js) | Standard Chrome and operator-controlled recording. This path does not drive the Google account chooser with Playwright. |
| [Camera](../src/camera.js) and [presentation](../src/presentation.js) | Record camera moves and scenes against capture time. Use canvas and FFmpeg to compose the framed or full-screen movie, titles, transitions and burned captions. |
| [Narration](../src/narration.js) | Prepare Kokoro PCM at 24 kHz, place cues on the recording clock, and render final speech and subtitles. No microphone or desktop audio input. |
| [Redaction](../src/redact.js) | Validate mask plans, probe dimensions, rotation and frame count, optionally check the input hash and export a separate video-only MP4. |
| [Review tools](../review/) | Generate pilot scenarios, start supervised passes, assemble the specific footage, generate the player and package an offline ZIP. They are independent of the six CLI commands. |

## Runtime contracts

1. `loadScenario(path, overrides)` produces the normalized specification. Use this entry point when writing tooling. Passing unchecked objects straight into the runner skips important validation.
2. `record(spec, output, options)` returns the duration in seconds. It always writes run evidence once preflight passes and reports the file through `options.onEvidence`. A thrown error carries `err.evidence`. The runner creates temporary files near the output and copies only a finished movie with exclusive creation. Browser contexts, encoders and temporary files are cleaned up in the finalization path. A website side effect has its own lifetime.
3. Capture begins after the first navigation has loaded, including optional `startLink` and `startWhen`. `manual` settles earlier cues and stops recording time until the operator resumes. Ordinary `pause` adds time to the video.
4. `wait: false` lets actions continue during a cue. A later cue or finalization waits for the prior cue. Camera timing and title-card offsets must also be reflected in subtitle and speech timing.
5. Headless page capture uses Chromium screencast events. Windows `--window` includes browser chrome. A supervised browser is separate and has its own manual controller. Keep all capture paths confined to the intended browser or page.
6. The controller pipe uses signed little-endian 32-bit lengths. Positive sizes carry JPEG bytes, zero pauses capture, and −1 explicitly saves. A closed stream alone cannot commit a take. The receiver rejects incomplete packets, invalid sizes, data after save and empty takes.

## Changing behavior

For a new action, change the allowlist and constraints in `scenario.js`, execution in `run.js` and any dedicated renderer or interaction module. Add an example, success and failure tests, and operator documentation. For a new feature switch, trace the exported `switches` list through CLI parsing, normalization and rendering. Keep the ordinary unbranded path free of presentation effects unless requested.

For changes to capture timing, check a plain run, a branded run, a popup, a paused segment and both burned and selectable captions. For Windows changes, compile both native paths that changed and exercise real focus transitions with safe fixture data. A successful JavaScript unit test alone cannot validate foreground window selection.
