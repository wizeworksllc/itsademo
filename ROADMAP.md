# ItsaDemo! roadmap

## Now — scripted recording

The CLI records YAML or JSON scenarios as MP4s. The [RocketEase tour](examples/rocketease-narrated.yaml) uses a dedicated Chrome profile, local speech, synchronized captions, cursor movement and highlights. Page capture follows scripted popups. On Windows, single-window capture includes the real address bar.

The [cinematic example](examples/rocketease-cinematic.yaml) adds optional title and closing cards, target-based close-ups, scene transitions and a dedicated caption area.

Windows capture shows [scripted popups](examples/popup-test.yaml) over the opener and follows the return. A terminal [sign-in preview](examples/rocketease-facebook-preview.yaml) handles a redirect or popup and can mask a fixed region before the provider frame reaches the encoder.

[Private sign-in](examples/rocketease-facebook-consent.yaml) pauses before the provider opens. The operator confirms the permission screen in a separate tab before the recorder can capture it. If the provider skips permissions, the recorder blocks the configured return and offers to [save the app footage separately](README.md#when-the-provider-skips-permissions).

[Brand profiles](README.md#reuse-a-brand-across-tours) let the same scenario use different logos, colors, typography, narration voices and closing cards. The CLI includes ItsaDemo! and RocketEase profiles.

[Video masking](README.md#mask-an-existing-recording) exports a silent copy with opaque boxes over selected frame ranges. The [RocketEase example](examples/rocketease-facebook-review.masks.yaml) covers account identifiers in the workspace and Facebook screens.

## Hosted launch requirement — live custom websites

An author must be able to record a live public website or web app from a phone, tablet or desktop with no CLI installation or paired computer. Both signed-out and signed-in workflows must pass the [cloud recording acceptance tests](docs/PLATFORM.md#cloud-recording-launch-requirements). Forma and offline copies are test aids.

The local [live recording pilot](platform/README.md#live-public-recording) supports signed-out public pages, backend requests and private same-origin sign-in in the same managed browser session. An optional [Microsoft preview](platform/README.md#microsoft-work-or-school-preview) handles private redirects and popups. The [public store walkthrough](platform/README.md#live-sign-in-example) exercises a real site login in local Docker. Verify Microsoft separately with a test tenant. Google requires a trusted browser. Both paths need cloud verification for launch. Keep the CLI available for public sites, internal networks, localhost and trusted desktop sessions.

## App review workflows

The [RocketEase pilot](review/README.md) exercised Chrome window capture, duplicate channel names, local media uploads, scope captions and delivery receipts on LinkedIn, TikTok, Facebook, Instagram and YouTube. The Google draft includes YouTube consent, upload and replies. Business Profile and GA4 still have setup previews. See the [handoff](docs/HANDOFF.md) before continuing.

- Use a dedicated demo workspace and check which account names, posts and metrics are safe to share in submission recordings.
- Test authorization and return with a dedicated test account and explicit permission to connect it. Verify whether each review requires the child window's own address bar.
- Run evidence, batch recording and submission profiles for Google, Meta, TikTok and LinkedIn shipped on December 14, 2026. See [review profiles](docs/SCENARIOS.md#review-profiles). December 15 added `reload` waits, `select` by value, the `join` command, evidence for supervised takes, a tested window-choice rule and review blocks on every RocketEase scenario. Outcome locks and states followed. Receipt links and tested panel pause rules followed. Next: move the live review scripts onto these features.

## Later — live broadcasting

**Status** — Parked for discovery. No live destinations or publishing in the CLI milestone.

**Use case** — A presenter runs a rehearsed product tour for a launch, webinar, or training session. The presenter needs to see the next scene, pause automation, and take control when a step fails.

**What to reuse** — Scenario files, scene order, browser actions, and assertions. A live run needs a separate broadcast output and presenter controls. A failed recording can be discarded. A live failure needs to cut to a safe holding screen immediately.

**First experiment** — Rehearse a three-scene run locally with preview and program views, a hold control, and manual recovery from a missing target. Test this without sending anything off the machine. Only then evaluate microphone mixing, streaming destinations, and audience analytics.

[Control room concept](images/sample%20mockups/ItsaDemo%21%20Broadcast%20Control%20Room-4.png)
