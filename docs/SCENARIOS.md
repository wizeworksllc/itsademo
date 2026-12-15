# CLI and scenario authoring

Use `node bin/itsademo.js` or `.\itsademo.cmd` from the root. `--help` prints the actual command surface. Only run scripts you trust. A browser action can change a real account.

| Command | Purpose |
| --- | --- |
| `init [directory]` | Copy a local studio example, script and default branding into a new project. Default directory is `itsademo-example`. |
| `validate <file>` | Parse YAML or JSON, resolve brand settings and print the effective scene and step counts. No navigation. |
| `record <file> [-o new.mp4]` | Run a scenario. Default output is a new timestamped file in `recordings/`. |
| `login <https://site>` | Open dedicated Chrome for private sign-in. Close it before recording with `--profile`. |
| `supervise <https://site> [-o new.mp4]` | Open standard Chrome and the paused Windows recording controller. |
| `redact <movie.mp4> --masks plan.yaml [-o new.mp4]` | Export a separate silent masked copy. |

Exit code 0 is normal completion, 1 reports an error and 2 indicates an app-only partial take from a scripted checkpoint. A supervised discard can end normally without a movie. Check the saved file and final message.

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
| `navigate`, `waitFor`, `assert` | First navigation can follow a same-origin `startLink` before waiting for `startWhen`. Use `startTimeout` for that wait. Assert visible or hidden states. |
| `click`, `hover`, `press`, `scroll` | Use `popup: true` on a click and `return` after the child closes. Scope menus when a name appears twice. |
| `type`, `fill`, `upload` | Both text actions replace existing input. Type sends consecutive keystrokes with default 72 ms delay. Upload may immediately send the selected file to the site. |
| `select` | Choose a label on a real HTML select. The in-page picker opens and the cursor moves over the option when supported. `occurrence` starts at 1. `showMenu: false` selects directly. Script custom dropdowns with clicks. |
| `highlight`, `focus`, `wide` | Outline a target or move the camera. Zoom ranges from 1 to 3. Camera moves default to 700 ms. Reframe after a scroll or navigation. |
| `narrate`, `caption`, `pause` | Use short cue text up to 180 characters. `say` controls pronunciation. `wait: false` overlaps actions. A timed pause remains in the video. |
| `manual`, `previewSignIn`, `privateSignIn` | Use [the capture guide](CAPTURE.md) to choose an appropriate boundary. Both sign-in actions must be the final main-page step. |

See [the complete examples](../examples/) and [operator reference](../README.md#write-a-walkthrough). Start with [onboarding](../examples/onboarding.yaml) or [local popup](../examples/popup-test.yaml). The RocketEase examples target a real service. The [narrated](../examples/rocketease-narrated.yaml) and [cinematic](../examples/rocketease-cinematic.yaml) tours show timing and presentation. Validate them offline before any live run.
