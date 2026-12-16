# CLI and scenario authoring

Use `node bin/itsademo.js` or `.\itsademo.cmd` from the root. `--help` prints the actual command surface. Only run scripts you trust. A browser action can change a real account.

| Command | Purpose |
| --- | --- |
| `init [directory]` | Copy a local studio example, script and default branding into a new project. Default directory is `itsademo-example`. |
| `validate <file>` | Parse YAML or JSON, resolve brand settings and print the effective scene and step counts. A review script also prints its checklist. A batch file checks every run. No navigation. |
| `record <file> [-o new.mp4]` | Run a scenario. Default output is a new timestamped file in `recordings/`. A `.run.json` evidence file is written next to it. |
| `batch <file> [--live]` | Record every scenario in a batch, one after another. See [batches](#batches). |
| `login <https://site>` | Open dedicated Chrome for private sign-in. Close it before recording with `--profile`. |
| `supervise <https://site> [-o new.mp4]` | Open standard Chrome and the paused Windows recording controller. |
| `redact <movie.mp4> --masks plan.yaml [-o new.mp4]` | Export a separate silent masked copy. |

Exit code 0 is normal completion, 1 reports an error and 2 indicates an app-only partial take from a scripted checkpoint. A batch exits 1 unless every run is complete. A supervised discard can end normally without a movie. Check the saved file and final message.

## A local walkthrough

Save as `examples/intro.yaml` if you want to try this example. It uses the existing HTML fixture.

```yaml
name: Project library
viewport: { width: 1440, height: 810 }
voice: false
captions: burn
steps:
  - action: navigate
    url: ./studio.html
    startWhen: { role: heading, name: Projects }
  - action: caption
    text: Start a new product tour.
    duration: 2600
    wait: false
  - action: highlight
    target: { role: button, name: New project }
    duration: 1500
  - action: click
    target: { role: button, name: New project }
  - action: assert
    target: { label: Project name }
  - action: pause
    duration: 1200
```

## Configuration rules

- Supply `name` and exactly one of `steps` or `scenes`. A scene has `name` and nonempty `steps`. The first action is `navigate`. Unknown fields fail validation. YAML aliases are disabled.
- The default viewport is 1280 × 720. Each dimension must be even and between 240 and 3840. Under `--window` it describes the entire window. The default timeout is 15000 ms. All action durations are milliseconds.
- Resolve local page URLs, upload files and the scenario’s `brand` relative to the scenario file. Resolve CLI `--brand` from the current working directory. Brand assets resolve relative to their profile. Use local PNGs, Montserrat or Inter and quoted six-digit hex colors.
- `--browser` accepts `chrome`, `msedge` or `chromium`. A profile uses Chrome. `--headed` shows a scripted run and `--window` includes the browser frame on Windows. A manual terminal checkpoint needs an interactive terminal and headed capture.

## Independent controls

CLI flags override scenario values for the current run. Prefix a switch with `--no-` to disable it.

| Switch | Behavior |
| --- | --- |
| `--embedded` | Frame the browser. An explicit brand or presentation enables this by default. Disabling the frame can still leave title cards or transitions. |
| `--zoom` | Enable scripted `focus` and `wide` camera movement. A disabled move retains its allotted time. |
| `--voice` | Render `narrate` with a local voice. Scenario `voice` may be a name, boolean or `off`. A standalone caption never produces speech. |
| `--captions` | Use `burn`, `track` or `off` in the scenario. The default is burned captions. |
| `--highlights` | Control callouts and click rings. The pointer and selected options remain visible. |

```powershell
node bin/itsademo.js validate examples/rocketease-cinematic.yaml --no-embedded --no-zoom --no-voice --captions --highlights
```

## Interactions

Targets accept one of `role`, `label`, `text`, `testId` or `css`. Only a role can add `name`. An optional `within` target scopes one level. Prefer unique exact accessible labels. An assertion should check the result as well as the existence of a control.

| Actions | Authoring guidance |
| --- | --- |
| `navigate`, `waitFor`, `assert`, `reload` | First navigation can follow a same-origin `startLink` before waiting for `startWhen`. Use `startTimeout` for that wait. Assert visible or hidden states. `timeout` sets one step's wait. `reload: 5000` reloads the page every 5 seconds until the target appears or the step times out. Use it when the app finishes work in the background and does not repaint. `reload` on its own reloads the page once. |
| `click`, `hover`, `press`, `scroll` | Use `popup: true` on a click and `return` after the child closes. Scope menus when a name appears twice. |
| `type`, `fill`, `upload` | Both text actions replace existing input. Type sends consecutive keystrokes with default 72 ms delay. Upload may immediately send the selected file to the site. |
| `select` | Choose a label on a real HTML select. The in-page picker opens and the cursor moves over the option when supported. When several options share a label, prefer `value`: the option's fixed value, such as a channel ID. The label must still match. `occurrence` (the Nth option with that label, from 1) breaks when the order changes. `showMenu: false` selects directly. Script custom dropdowns with clicks. |
| `highlight`, `focus`, `wide` | Outline a target or move the camera. Zoom ranges from 1 to 3. Camera moves default to 700 ms. Reframe after a scroll or navigation. |
| `narrate`, `caption`, `pause` | Use short cue text up to 180 characters. `say` controls pronunciation. `wait: false` overlaps actions. A timed pause remains in the video. |
| `manual`, `previewSignIn`, `privateSignIn` | Use [the capture guide](CAPTURE.md) to choose an appropriate boundary. Both sign-in actions must be the final main-page step. |

See [the complete examples](../examples/) and [operator reference](../README.md#write-a-walkthrough). Start with [onboarding](../examples/onboarding.yaml) or [local popup](../examples/popup-test.yaml). The RocketEase examples target a real service. The [narrated](../examples/rocketease-narrated.yaml) and [cinematic](../examples/rocketease-cinematic.yaml) tours show timing and presentation. Validate them offline before any live run.

## Review profiles

A review profile turns a provider's demo-video rules into checks. Add a `review` block and give each scene the permissions it `shows`. `validate` then prints a checklist before any browser opens.

```yaml
name: Google · YouTube upload
review:
  profile: google                 # built-in name, or a path to your own profile file
  permissions: [youtube.upload, youtube.readonly]
  consent: separate               # or scripted (default): the script has a privateSignIn or manual step
scenes:
  - name: Upload a video
    shows: [youtube.upload]
    steps:
      - action: navigate
        url: https://app.example.com/
      - action: caption
        text: youtube.upload · Publish the clip to the channel.
        duration: 4000
        wait: false
      # … the actions …
      - action: assert
        target: { text: Published }
```

| Check | Rule |
| --- | --- |
| Settings | The profile sets defaults, for example zoom off and captions on. A script or flag that conflicts fails. |
| Address bar | A profile with `record.window` refuses to record without `--window`. |
| Each permission | At least one scene `shows` it, a caption or narration in that scene names it, and that scene has an `assert`. |
| Typos | A scene that shows a name missing from `review.permissions` fails. |
| Consent | `scripted` needs a `privateSignIn` or `manual` step. `separate` adds an operator item: keep the supervised consent take with the video. |
| File size | `record.maxMegabytes` is checked after recording and stored in the evidence. |

Built-in profiles live in [`profiles/`](../profiles/): `google`, `meta`, `tiktok` and `linkedin`. Each one names the official pages it was written from and the date they were read. The printed `•` items are things only a person can confirm on screen, such as the app name on the consent page. A profile is a checklist, not provider policy. Read the linked sources before each submission. The [local example](../examples/review-fixture.yaml) uses [its own profile](../examples/review-profile.yaml).

## Run evidence

Every `record` writes a small JSON file next to the movie. A complete take owns `<name>.run.json`. A failed or partial take writes `<name>.failed-<time>.run.json` or `<name>.partial-<time>.run.json`, so a retry can still use the same name. Nothing is ever overwritten.

The file holds the scenario name, path and SHA-256, the effective settings, each step's status (`done`, `skipped`, `failed`, `partial` or `not-run`) and time, the error, and the movie's size, SHA-256 and length. A review script adds its permission coverage and the open operator checks.

It never stores typed text, captions, targets or cookies. URLs in error messages are cut to their origin.

`supervise` writes evidence too, with `kind: supervised`. It holds the site's origin, the result (`complete`, `discarded` or `failed`) and a list of events with times: `record`, `pause` with its reason, `window` when the captured Chrome window changes, and `waiting`. The controller writes only fixed messages, so no page text reaches the file.

## Outcomes

Some steps change something outside the recording: a post, a reply, a hidden comment. Mark such a step with `outcome`, and prove it with a later `assert` that `confirms` it.

```yaml
- action: click
  target: { role: button, name: Send }
  outcome: reply-sent              # a-z, 0-9 and -
- action: assert
  target: { css: 'li:has-text("Sent by")' }
  reload: 5000
  timeout: 60000
  confirms: reply-sent
```

- Before the click, the recorder writes `<scenario>.reply-sent.lock` next to the scenario. From then on, `record`, `batch` and `validate` refuse that scenario. Never repeat an outside change to get a better take. Delete the lock only after you check that the change did not happen.
- The evidence lists each outcome as `not-run`, `confirmed` or `unknown`. `unknown` means the step started but nothing proved the result. The change may exist. Check the site before any retry.
- A batch stops on an `unknown` outcome, even with `onFailure: continue`. A batch cannot run the same outcome twice.
- Every `outcome` needs a later `confirms`. Allowed on `click`, `press`, `select` and `upload`.
- Add `receipt: link` to the confirming step to keep the link on the confirmed element (the element, its nearest link, or the first link inside it). A link to another site, such as the public post, is kept without its query. A link inside the recorded app can carry account IDs, so the evidence keeps only its origin and SHA-256. No link fails the step, and the outcome stays `unknown`.

## Join clips

`join` puts clips in order in one MP4:

```
itsademo join 01-main.mp4 02-proof.mp4 -o review.mp4
```

Every clip is scaled to the size and frame rate of the first one. If any clip has sound, clips without sound get silence. Each clip becomes one chapter, named after its scenario when its evidence exists. A clip with a separate caption track is refused: record it with burned captions.

The join writes `review.run.json` with `kind: join`. It lists every clip with its SHA-256 and the clip's own evidence: status, scenario, review profile, and `matches: false` if the clip changed after recording. A clip with no evidence is listed too. When all clips share one built-in review profile, its size limit is checked.

## Batches

A batch records several scenarios in order. Paths are relative to the batch file.

```yaml
name: RocketEase review drafts
out: ../recordings/review-batch   # default: recordings/<batch>-<time>/
onFailure: stop                   # or continue
runs:
  - scenario: linkedin.yaml
    out: 01-LinkedIn.mp4          # default: <scenario>.mp4
    window: true                  # also profile, headed, browser
    zoom: false                   # also embedded, voice, captions, highlights, brand
```

- Every run is loaded and preflighted first. One bad run stops the whole batch before any browser opens, and every problem is listed.
- Two runs cannot write the same file. An output must stay inside the batch folder and must not exist yet.
- A batch that opens any site other than a local file, `localhost`, `127.0.0.1`, `[::1]`, `*.localhost` or `*.test` needs `--live`. `validate` lists those sites. Check every scenario first. A valid scenario can still publish, reply or change an account.
- The default `onFailure: stop` marks later runs `not-run`. Each run writes its own evidence. The batch writes `<batch>.batch.json` with every run's status and evidence file.
- Settings belong in the batch file. `batch` takes no recording flags.

Try it with `node bin/itsademo.js validate examples/batch.yaml`, then `node bin/itsademo.js batch examples/batch.yaml`.
