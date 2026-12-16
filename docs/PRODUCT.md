# Product and brand

## Product intent

ItsaDemo! records repeatable browser walkthroughs from a script. It is useful for teams demonstrating a product, documenting a workflow or showing a reviewer how an integration works. The initial product is the CLI. A scenario should be readable, the cursor should explain what happened and a viewer should be able to see the outcome of an action.

Hosted Studio must record live, internet-accessible websites and apps with or without sign-in. An author using a phone or tablet can complete the whole workflow with their computer off. The CLI also supports these sites and is the local option for internal networks, localhost and sessions tied to a trusted desktop. See the [cloud recording launch requirements](PLATFORM.md#cloud-recording-launch-requirements).

The two main use cases have different visual requirements.

| Use | What the viewer needs | Starting point |
| --- | --- | --- |
| Product tour | Branded intro and outro, camera focus, visible selections and optional voice | [Cinematic example](../examples/rocketease-cinematic.yaml) |
| Provider review | Real Chrome domain, actual interactions, readable permission captions, no incidental account data | [Review scenarios](../review/scenarios/) and [supervised capture](CAPTURE.md) |

Keep framing, camera zoom, voice, captions and highlights independent. The user specifically wanted natural dropdown opening and selection, provider popups in the video and a way to disable each presentation effect. The standard recording path has no microphone or system sound recording.

## Identity

- **ItsaDemo!** is the display name. The executable is `itsademo`. The CLI uses “Your app. On cue.” The domain is `itsademo.app`.
- The symbol direction combines a click cursor with a play shape and should work alone as a favicon or product mark. Use [the supplied symbol](../images/logo-mark.png), [full logo](../images/logo-full.png), [domain lockup](../images/logo-full-with-domain.png), [wordmark](../images/wordmark.png) and [favicon](../images/favicon.ico).
- [The brand board](../images/ItsaDemo%21%20Brand%20and%20UI%20System%20Board.png) and [mockups](../images/sample%20mockups/) are design references. The [older symbol explorations](../branding/logos/click-to-play/README.md) and [concepts](../branding/concepts/index.html) explain the design process. Use the supplied assets for shipping work.
- [The built-in profile](../brands/itsademo.yaml) uses Montserrat, ink `#202124`, accent `#d92d32`, background `#f7f7f7` and voice `af_heart`. [RocketEase](../brands/rocketease.yaml) uses its own assets, Inter, blue highlights and `af_bella`.

## Product boundaries

The repository contains a CLI, native Windows capture helpers, Studio, review tooling and an offline player. The [local platform preview](../platform/README.md) includes accounts, workspace storage and recording and rendering queues. Forma is a test fixture. The sandboxed runner supports [live public sites](../platform/README.md#live-public-recording) locally, including private sign-in on the same origin. An opt-in [Microsoft work or school preview](../platform/README.md#microsoft-work-or-school-preview) handles redirects and one popup. Live tenant and hosted verification remain open.

The word broadcast emerged from the visual concepts. The user asked to preserve the idea for later. [The broadcast board](../images/ItsaDemo%20Broadcast%20Brand%20Board.png) and [roadmap](../ROADMAP.md) describe it. A later prototype could reuse scene planning with a presenter preview, safe holding screen and manual recovery. Start locally before considering actual streaming.
