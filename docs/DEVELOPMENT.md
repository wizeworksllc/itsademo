# Development and verification

## Setup

Run the commands below from the ItsaDemo root. This is a private ESM package (`itsademo` version 0.1.0). The CLI runs directly from JavaScript. There is no application build or development server required for the local fixture.

| Dependency | Purpose |
| --- | --- |
| Node 22 or later and npm | Run scripts and the built-in test runner. Handoff machine used Node 24.16.0 and npm 11.17.0. |
| Chrome, Edge or Playwright Chromium | Automated runs. Chrome is required for dedicated profiles, login and standard supervised capture. |
| FFmpeg with libx264 and ffprobe | Encoding, probing and QA. Use a build with libass for ordinary burned captions. The workspace used FFmpeg 8.1.2. |
| Windows interactive desktop and Framework64 .NET 4.x compiler | Native window recording and the WinForms controller. Helpers compile in temporary directories. |
| First narrated run | Kokoro downloads a quantized model. Speech is subsequently generated locally on CPU. Use `--no-voice` for work without a model download. |

```powershell
node --version
npm --version
ffmpeg -version
ffprobe -version
node bin/itsademo.js --help
```

On a clean copy install with `npm ci`. It recreates `node_modules` from [the lockfile](../package-lock.json). The current workspace already has dependencies. If no system browser is available for the basic fixture, run `npx playwright install chromium`. The bundled browser does not replace standard Chrome for the supervised flow.

Optional overrides include `ITSADEMO_CHROME` for the Chrome binary, `ITSADEMO_FFMPEG` for encoding and `ITSADEMO_FFPROBE` for CLI redaction. Keep ffprobe on PATH for tests and review assembly. No API keys, database or cloud account are required for the local demo.

## First run

```powershell
node bin/itsademo.js validate examples/onboarding.yaml
npm run demo
npm test
```

The sample should open a local project library, create a tour, select a template and reach its preview. The MP4 goes under `recordings/`. The fixture resets on reload. Run `node bin/itsademo.js record examples/popup-test.yaml --window` for a visible Windows test. Production access is unnecessary for these checks.

## Test map

| Command | Coverage |
| --- | --- |
| `node --test test/cli.test.js` | CLI, scenarios, brands, feature switches, recording behavior, rendering and cleanup |
| `node --test test/checkpoint.test.js` | Local sign-in simulations, matching, redirects, rejection and interrupted checkpoints |
| `node --test test/redact.test.js` | Source verification, frame ranges, silent output and file protection |
| `node --test test/supervise.test.js` | Framed stream parsing, explicit save, invalid origins and outputs |

Baseline on December 14, 2026 was **41 passed, 0 failed, 0 skipped** via `npm test`. These tests do not establish the correctness of a live OAuth provider, submission eligibility or every native window transition. Keep utilities outside the Node test naming patterns. The video generator accidentally matched `*-test.mjs` once.

For a quick structural check of shipped scenarios, run this from the root. A mask file uses a separate schema.

```powershell
Get-ChildItem examples,review/scenarios -Filter *.yaml -File |
  Where-Object { $_.Name -notlike '*.masks.yaml' } |
  ForEach-Object {
    node bin/itsademo.js validate $_.FullName
    if ($LASTEXITCODE -ne 0) { throw "Invalid scenario $($_.Name)" }
  }
```

## Failure triage

| Symptom | Where to look |
| --- | --- |
| Browser fails to launch | Install the browser or select `--browser chromium` for a plain recording. Check whether another process owns a dedicated profile. |
| No output after a browser action | Read the scene, step and action in stderr. Review external state before retrying. The recording may have failed after the action succeeded. |
| Output already exists | Let the CLI generate a timestamp or supply a new `-o`. Existing media is intentionally protected. |
| Timeout or multiple matches | Scope the selector, inspect accessible names and add an assertion for the page transition. Check workspace and locale. |
| No voice or missing subtitles | Verify actual `narrate` cues, the resolved switches, model availability and FFmpeg subtitle support. Selectable tracks require player support. |
| Chrome controller disappears, freezes or pauses | Follow [the capture guide](CAPTURE.md). Do not delete a profile to clear a busy process. |
| Assembly says a recording changed | Match the original SHA-256. Review the replacement take and create new masks. Never simply overwrite the lock. |

Before handing off changes, run relevant focused tests, the full suite, a fixture recording when the capture path changed, and the [review QA checks](EDITING.md) when editing a deliverable. Keep changes to the sibling RocketEase application separately scoped.
