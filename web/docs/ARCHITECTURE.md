# Web architecture and CLI contract

## Local release

The website and Workspace share a loopback Node server. The local recorder recompiles Workspace drafts and runs the CLI engine in an isolated child process. Script export remains available for terminal workflows. Keep the public MCP service separate from this local server.

```text
 Browser
   /            ── sample player ── showcase.mp4
   /workspace   ── editable drafts ── localStorage
                        │
                     toScenario()
                        │
                   Start recording or download demo.json
                        │
 Terminal               ▼
   CLI validate ── CLI record ── fresh or dedicated browser ── app
                        │
   CLI supervise ───────┤  operator controls standard Chrome on Windows
                        └── MP4 + run evidence on disk
```

| Boundary | Owner and behavior |
| --- | --- |
| [Static delivery](../server.mjs) | Node binds to IPv4 loopback. Static GET and HEAD routes serve only named assets and support video ranges. |
| [Local takes](../local-takes.mjs) | Same-origin POST requests accept a Workspace project and a random take ID. A dedicated [worker](../record-worker.mjs) uses the existing CLI loader and recorder. |
| [Recording modes](../public/profiles.mjs) | Fresh browser is the default for every new take. Saved profile and Supervised reuse the CLI’s per-origin Chrome directory. The selected mode lives outside the project and MCP schemas. |
| [Homepage](../public/index.html) | The first frame and controls use a real MP4. The red surround and initial pointer are page decoration. The recording contains actual CLI cursor movements. |
| [Workspace](../public/local-workspace.mjs) | The browser stores multiple editable projects under `itsademo.studio.v1` per origin. An external change blocks an overwrite and shows an unsaved status. There is no cross-device sync. |
| [Brand library](../public/brand-kit.mjs) | The browser stores immutable profiles and PNGs in IndexedDB under `itsademo.brands`. Library entries, drafts and history reference the SHA-256 of each normalized snapshot. |
| [Scenario generation](../public/model.mjs) | A pure conversion builds an executable subset of CLI JSON. A starting URL is parsed locally. Validation errors keep the export dialog closed. |
| [Recorder](../../src/scenario.js) | The CLI loader remains authoritative. Recording uses the existing browser, timeline, encoder and evidence path. See [CLI architecture](../../docs/ARCHITECTURE.md) and [scenario reference](../../docs/SCENARIOS.md). |

## Local project backups

[Projects](../public/backup.mjs) offers a separate `.itsademo` archive for moving editable work. The [backup plan](../public/backup-plan.mjs) walks references from the draft, versions, history, current timeline and saved cuts. It preserves unfinished edits while keeping the ordinary script and render validators strict. Live links, pending jobs and active approval state never transfer. Each distinct take or audio ID appears once. The archive substitutes random IDs and restore assigns new ones to all typed references. Brand snapshots retain their content hashes.

[Local backup service](../local-backup.mjs) uses the recorder's same-origin POST checks. Version one starts with ASCII `ITSADEMO1` and LF, a four-byte big-endian index length, the 64 lowercase hexadecimal digits of the index SHA-256 and a UTF-8 JSON index. The index contains the sanitized project, history, referenced brand kits and ordered asset records. Raw MP4 and PCM segments follow in that order. Failed reports have zero media bytes. Each payload must match its report. The index binds the restore request to the file inspected in the browser. Checksums detect accidental changes without authenticating the author.

The server streams media to new randomly named take directories and accepts no file paths. An invalid restore removes its new directories. The browser saves the copy in one guarded library write and commits or discards the server copies using a single-use receipt valid for two minutes. The receipt expires without deleting files. An interrupted browser after upload can leave unreferenced files. Content-addressed artwork can also remain cached. This is a private, unencrypted backup mechanism.

Run `node web/qa/backup.mjs` for a two-origin round trip with independent browser storage, byte comparisons, an exported assembly, named cuts, brand artwork, caption and audio checks, corruption, storage conflicts, incomplete drafts and cross-origin rejection.

## File contract

Treat a draft, a script revision, a recording attempt and a published video as distinct objects. Two attempts can use the same script and show different product states. Editing scene text with both narration switches off may leave the generated script unchanged.

| Draft input | CLI output |
| --- | --- |
| Project name and start URL | Name, 1440 × 810 viewport, one leading HTTP(S) navigate step in the first scene |
| Ordered scenes | Nonempty scene names and ordered steps. Reordering keeps navigation first. |
| Button, link, heading | Target by role and accessible name |
| Label, text, test ID, CSS | Target by the corresponding locator field |
| Click, hover, assert | Direct CLI actions. Choose assertions that demonstrate the desired result. |
| Type or select | Typed text with a delay or an option label with menu display enabled |
| Focus, wide, highlight, pause | Camera move, return to full view, timed callout or millisecond pause |
| Embedded, zoom, highlights | Independent booleans. Zoom changes require Focus or Wide steps. |
| Voice, captions and scene line | Send a narration cue for voice, or a timed caption for captions alone. With both enabled, use narration and burned captions. Omit blank lines and silent, uncaptioned cues. |

Do not add web-specific keys to the scenario root. The CLI rejects unexpected fields. Keep editor metadata in a separate versioned draft. Exported JSON omits unused editor state. If adding arbitrary YAML or JSON import, first demonstrate round trips for brand paths, review profiles, outcome checks, private sign-in and unsupported actions. Never silently flatten these into ordinary clicks.

## Safety and failure handling

### Brand and recording identity

The profile digest becomes part of the relative CLI brand path. An updated palette or logo therefore changes the generated script hash even when every action stays the same. The ZIP contains the actual CLI profile and images in the referenced directory. The run report hashes the scenario file. It cannot detect manual edits to the extracted profile or its PNGs. Keep exported bundles intact for reproducible runs.

Deleting a library entry removes its reference from the shelf. Stored snapshots remain available to projects and history until browser storage is cleared. An editable branded project wraps the ordinary Workspace draft and its artwork in `itsademo.project.v2`. The browser unwraps and validates this file locally. The public MCP draft format stays independent of local brand assets.

### Recording checks

- Editing or importing a project does not start a browser. The author reviews the destination and actions before starting a recording. Schema validation cannot establish that an operation is safe or that a selector resolves.
- For scripted clicks, typing and selections outside the exact local sample URL, the UI requires a separate acknowledgment. The server computes the same predicate from the validated project and checks the request header. This is an operator safeguard for the Workspace UI. It does not authenticate a client or establish what the destination does.
- The sample changes only its in-memory gallery. Reload resets it. For external apps use demo data, ask the operator to inspect actions, and handle private sign-in or consent through the existing [capture workflow](../../docs/CAPTURE.md).
- The local recorder only serves a movie and report for a specific take ID. It never lists files or accepts output paths, shell commands, raw CLI scenarios, profile paths or user-provided browser flags. The static server has no route into the local output folder.
- Script completion and saving a supervised movie are separate outcomes. A provider may skip an expected screen. Review footage against required outcomes, mask identifying details, and keep incomplete takes distinct from approved ones.
- Smoke tests cover all supported actions and switch combinations at the schema boundary. The browser tests exercise two screen widths. The separate recording test uses real Chrome and FFmpeg for the edited sample. It does not exercise live providers, speech generation or every possible action combination.

### Local take lifecycle

The [record panel](../public/record.mjs) saves a version and a pending ID before submitting the draft. The server checks the loopback Host, matching Origin, content type, Workspace header and body limit. These browser controls are not authentication for a public network. Keep the service local. The randomly generated 256-bit ID selects an exclusive directory. Duplicate starts cannot reuse that directory. Each server accepts one running job at a time.

The server reserves the recording slot during sign-in. A profile check returns capabilities and availability. The dedicated sign-in process launches at the HTTPS origin using [the CLI helper](../../src/profile.js). Workspace tracks its lifetime and checks for a profile directory. The user checks the actual account and session. Windows opened by another server or the CLI must be closed separately.

For scripted modes the worker reads the generated scenario and optional local brand files. An explicit start route chooses fresh or saved Chrome and optional Windows address bar capture. Profile navigation stays on the original site. Scene notifications come from the CLI callback, and the rendering stage uses the existing recorder log. Stop targets that worker's process tree. Browser reconnection polls status without resubmission. A hard server or machine crash can interrupt cleanup. Check the take directory and target app before restarting work.

The supervised worker receives only the starting URL and calls [supervise](../../src/supervise.js). The native panel controls the camera. Workspace reads status from controller messages. Save and discard stay in the native panel even if Workspace reloads. A discarded take keeps only a status record. A saved movie has a digest and session events. The local take ID and origin tie it to its originating draft, without asserting any scripted actions ran. Imported supervised reports remain standalone in Review.

After a normal run the server retains the MP4 if produced, a report without the script file path, and status. It clears the per-take working folder. Browser history stores a reference to the result. Project deletion does not erase files from disk.

## Current handoff and future interfaces

**Version history.** The [history panel](../public/history.mjs) stores a label alongside each snapshot. Comparison aligns scenes by name and steps by their displayed action and arguments. A rerun holds a reference to the selected snapshot and saves the pending ID on that version. The most recent local take is chosen by finish time across versions.

**Local review.** [Evidence checks](../public/evidence.mjs) compare `scenario.sha256` with bytes reconstructed from each saved version, including the final newline. Imported reports use the newest match. Local takes retain the original version even when multiple drafts compile to identical bytes. The action order, scene names and step indices must also agree. Navigation and narration are inserted by the compiler, so recovery computes the offset into the editable steps for each scene. A changed draft opens the saved version as a copy.

**Local approval.** After a complete local take passes video verification, an explicit reviewer action stores the take ID, approval time and video digest on the project entry. Prior takes retain their last approval time. Opening a saved take checks its report time, status and any verified digest. A verified video is checked again before download. Clearing or replacing the approval leaves the files intact. These records live in browser storage and carry no hosting or publication rights.

The [review screen](../public/review.mjs) uses a browser object URL for the selected MP4 and revokes it on replacement or close. It compares SHA-256 with `output.sha256` for movies up to 256 MiB. The browser scales action durations to the actual video length to estimate positions. Seeking from report steps requires a matching video. A report cannot prove the business outcome. Personal notes are transient and export separately. Manually selected movies and reports stay in the browser. Workspace-created movies and reports come directly from the loopback server.

**Privacy masks.** [The editor](../public/masks.mjs) uses the verified original’s object URL. It stores the plan on the local run and exports it separately from the project. The `mask-info` endpoint checks completion, source identity and video timing. The `mask` endpoint accepts a local take ID and a [validated plan](../public/mask-plan.mjs) with up to 64 frame ranges. Each range has one opaque rectangle in source pixels. Both boundaries are inclusive. The editor seeks to the midpoint of each 30 fps frame.

The [renderer](../local-masks.mjs) uses the same exclusive job slot, cancellation and reload recovery as recording. It runs the CLI redactor in a new take directory and verifies timing, frame count and absence of audio. A `masked` report records the original digest and completion time, plan and output digest. Review ties the copy to the source run on that version. Approval, feedback and links are separate for each take. No script runs and no profile opens during this operation.

**MP4 import.** A same-origin `video/mp4` POST streams at most 256 MiB into the worker directory using a fixed filename. The [import worker](../local-import.mjs) restricts demuxing to local MP4 media, applies rotation, converts to 30 fps H.264 with optional 48 kHz AAC, and checks the result. The server removes scratch files and cancels active conversion on disconnect. The browser checks both SHA-256 digests against the selected file and the editing copy before adding a local `imported` take. The take carries no script attribution. The user’s original path and filename stay out of the request and report.

**Assembly.** The [editor](../public/assembly.mjs) stores one active sequence per project. Each chapter is a card or a completed scripted, supervised, imported or masked local take. The [cut plan](../public/cut-plan.mjs) checks names, frame ranges, brand consistency and identities. The first recording anchors the result to a version and determines the frame size. A separate pending plan survives reloads and identifies the expected result even if the author changes the draft during a render.

[Saved cuts](../public/saved-cuts.mjs) keeps named snapshots in the project entry’s `savedCuts` array. Snapshots reference local assets and preserve the chapter plan, mix, captions, feedback source, caption selection and playhead. Comparison ignores the playhead and selection. Follow edits remains a project preference. Restore writes the recovery copy and replacement draft together using Workspace’s existing local storage check. A failed write rolls back the in-memory project fields before changing the editor or undo stack. A successful restore reuses the undo path to reload the source, brand and review context.

Run `node web/qa/saved-cuts.mjs` to check naming, chapter and track comparisons, mobile layout, failed storage writes, recovery, undo, reload and deletion.

Direct export validates the saved plan and checks for unmasked originals in that plan. It shares source verification with chapter reuse, loads the referenced brand snapshot and submits the saved mix and captions through the ordinary assembly renderer. Cancelling verification aborts its reads. The editor keeps its draft and undo history while the result panel is open.

The recorder persists `pendingCutName` beside the pending assembly plan and copies it to `run.cutName` in local History. The label stays out of the render request and report. A reload reconnects by take ID. The result panel uses a filename-safe version of the label for the MP4 and matching subtitle files. Subtitle downloads use `captionWindow` on the take’s local caption track, limited to the frame count in its matched report.

Run `node web/qa/saved-export.mjs` to check direct export, cancellation, missing media, storage conflicts, privacy prompts, recovery after reload, named downloads and subtitle boundaries.

[Cut playback](../public/cut-playback.mjs) prepares each version on demand through the shared [preview helper](../public/cut-preview.mjs). Each player holds its own temporary video and optional WebVTT URL. Switching pauses the previous player and transfers its volume, mute state and playback rate. Closing aborts pending work and releases both players. Brand artwork comes from the snapshot referenced by the cut. A take with a mask plan requires explicit confirmation to preview its original.

The [cut plan](../public/cut-plan.mjs) maps elapsed frames through the source range, playback speed and freeze offsets. Matching requires a unique destination frame with the same take ID and video hash. Cards match by type, title and elapsed frame. An ambiguous or absent match falls back to the original timestamp, clamped to the final frame.

Run `node web/qa/cut-playback.mjs` for frame matching, branded playback, track selection, preview reuse, retry, cancellation, mobile layout, privacy warnings and draft isolation.

[Chapter reuse](../public/chapter-reuse.mjs) builds one proposal from the detached saved and current plans. The incoming chapters keep their saved order and adopt the destination transition and brand. Insertions discard review indices. Only one-to-one replacements of the same source recording retain the target’s review index. Equal-size selections map timing by chapter pair. Unequal counts map the entire replaced interval to the new duration. Copying captions intersects each cue with the selected half-open frame ranges, joining fragments of the same source cue across skipped chapters. It preserves destination fragments outside the edit and shifts later lines by the duration change.

The comparison player opens at the start of the proposed selection. Applying verifies each distinct recording and brand once, checks every requested trim and retains only the first chapter’s video for editing. Cancellation or a failed check leaves the draft and history untouched. A replacement and its recovery copy share one local storage write. Run `node web/qa/chapter-reuse.mjs` to check skipped chapters, caption boundaries, brand handling, preview, failed verification, cancellation, private footage, undo, reload and the exported MP4 report.

[Chapter selection](../public/chapter-selection.mjs) plans group edits by original chapter index so repeated uses of a recording stay distinct. Moves and removals pass the surviving order to `follow-edits.mjs` as an `arrange` edit. Duplicates use insertion timing and drop review indices. The picker and caption range helpers are shared with chapter reuse. Saving a subset creates a separate cut through `saved-cuts.mjs` while leaving the working timeline alone. Optional added tracks start at frame zero and play continuously.

Run `node web/qa/chapter-selection.mjs` to check group timing, duplicates, recovery, undo, a conflicting save, mobile controls, reload and export of a nonconsecutive selection.

The [timeline](../public/sequence.mjs) maps pixels to frames per chapter so short clips retain usable trim handles. It samples in-range thumbnails from verified local movies and paints cards with the project artwork. Thumbnail canvases and the preview URL live only in the editor. A changed sequence or closed editor releases the preview.

**Playback timing.** The [cut plan](../public/cut-plan.mjs) keeps source frame numbers for trims, freezes, annotations and camera keys. For each recording, the edited length is the source frame count divided by speed, rounded up, plus the freeze durations. `offsetAt` maps a source frame to its first timeline tick and `sourceAt` maps a tick back to the picture on screen. At fast speeds some source frames have zero duration. A freeze can still give one of those frames a visible interval. A split is allowed at a new moving frame so each side retains the same sampling pattern.

The worker paints marks and camera motion before changing video timestamps, resamples to 30 fps and applies transitions afterward. FFmpeg’s `atempo` changes recording tempo in stages of at most 2×. The worker inserts silence for each freeze at the corresponding 48 kHz sample boundary. Voiceover and music mix against the resulting sequence clock. A retimed trim preview uses just the selected recording with its original sound settings. Full preview and export include the complete mix. Both use the same timing rules for chapter offsets and frame counts.

**Scene timing.** The recorder’s optional `onSceneTime` callback supplies capture milliseconds at each scene boundary, using the camera transition midpoint when present. The [Workspace worker](../record-worker.mjs) stores `sceneTiming.starts` and an exclusive `end` on the 30 fps movie clock, excluding the opening and closing cards. This adds no script text to the report. For older takes Workspace derives estimates from step durations, excluding the initial navigation and accounting for saved brand transitions and cards.

**Caption suggestions.** Assemble checks each original report against the saved version, timestamp and video digest. Only that version’s scene lines supply text. Inactive lines live in the saved draft and are outside the CLI script hash. Workspace skips masked or flagged originals, supervised recordings, imports and burned captions. The editor projects scene ranges through clip trims, speeds and freezes, joins contiguous splits and omits ranges that overlap existing cues. Accepting suggestions creates ordinary editable captions in a single history entry.

**Assembly captions.** The [caption plan](../public/caption-plan.mjs) uses inclusive starts and exclusive ends on the edited 30 fps clock. The [editor](../public/captions.mjs) maps timeline gestures through each chapter’s actual pixel scale. Imports and downloads convert between frame numbers and integer milliseconds. The local draft, undo list and History keep the full track. The server validates the track and clips it to the output range, omitting disabled captions. The worker paints transparent PNG strips with the shared canvas layout. A generated manifest lists only local image names and durations. FFmpeg overlays the stream after concatenation, so text stays fixed on screen during camera motion and can change during a freeze. The report carries the rendered track and Review checks it against the saved plan.

**Camera.** The [camera plan](../public/camera-plan.mjs) checks ordered, unique source frames, zoom and normalized crop centers. The worker also checks the last keyframe against the verified recording length. Trims retain the whole path and splits copy it independently so a cut preserves the phase of an in-progress move. The [editor](../public/camera.mjs) and join stills interpolate crop edges with the CLI’s smoothstep curve. The worker generates equivalent expressions for FFmpeg’s perspective filter, using fractional coordinates and cubic sampling. It transforms the recording and annotations together before padding, transitions and concatenation. The camera follows the source frame clock and leaves sound and chapter offsets unchanged.

**Annotations.** The [annotation plan](../public/annotation-plan.mjs) validates up to eight marks per recording clip. Positions are fractions of the visible source image, excluding letterboxing. Timing uses inclusive source frames. Trimming intersects each range with the retained frames. Splitting applies that operation to two independent copies. The [editor](../public/annotations.mjs), join stills and worker share one canvas painter. The worker rasterizes each mark into a transparent PNG and overlays it on the trimmed clip before transitions. Only frame numbers and stream indices enter the overlay expression. Text stays in the canvas and the report. The editor draws selection handles separately. No model or remote service is involved.

**Assembly audio.** The local `audio-import` action streams at most 128 MiB into the existing worker. The [audio module](../local-audio.mjs) decodes the first audio stream to 48 kHz stereo signed 16-bit PCM, limits duration to one hour, hashes the result and computes waveform peaks. The raw upload is temporary. Each decoded track stays in a separate local take directory and has no standalone movie or viewer. The [mix plan](../public/mix-plan.mjs) records levels, sequence-relative starts and fades on the 30 fps clock. Preview and export verify audible files, apply fades across the effective range, limit combined peaks and pad or trim to 1,600 samples per output frame. The report includes digests and settings. Local IDs and waveform data stay out of the portable report. History retains the pending mix separately from later draft edits.

Split uses the timeline chapter and offset even when the sequence preview has advanced beyond the selected source. Two inclusive ranges meet immediately before the chosen frame. Undo and redo store detached draft arrays and playhead locations in memory for up to 100 edits per open editor. A continuous title edit forms one step. Restoring an edit saves the draft and reloads the associated source or brand when needed. Recordings, approvals, links and version history stay outside the undo list.

**Play all** posts the same plan to the local `preview` action. It shares the recording worker slot and export validation, with a maximum 960 × 540 frame and faster encoding. The server uses a disposable directory outside the take ID namespace, streams up to 256 MiB with caching disabled and removes the directory afterward. Disconnecting requests cancellation. No History entry, approval or share grant is created.

**Cards and joins.** A card stores a layout, text, duration in frames and an immutable brand digest. Non-cut transitions also reference that digest. Workspace loads the snapshot from IndexedDB, and the server checks its digest and PNG bounds before passing artwork to the isolated worker. The browser and worker share a [canvas layout](../public/title-card.mjs). The worker renders still cards and applies FFmpeg fades or opaque wipes over existing frames. The [join preview](../public/join-preview.mjs) uses verified boundary stills. Card durations shift subsequent chapters by exactly their frame count. Transitions leave the timeline unchanged. Plain sequences omit the extra fields and retain hard cuts.

The [assembly worker](../local-assembly.mjs) verifies source hashes, probes timing and converts inclusive UI ranges to exclusive FFmpeg trim ends. The single filter graph fits each video to the first source and keeps audio at 1,600 samples per frame at 48 kHz, substituting silence as needed. It checks the rendered frame count, size, audio presence and chapter names and offsets before retaining the new MP4. Evidence includes the source digests, completion times and cuts. Local take IDs stay out of the report. Review matches the reported cuts to the saved plan. The viewer descriptor includes chapter titles and start frames extracted from the assembled MP4.

**Team workspace.** If pilots need shared history, give each workspace members and projects. Save immutable script revisions, record each run against a revision and CLI version, attach artifacts to runs, and promote an approved artifact to a stable publication. Retain the previous approval until the replacement passes review. Roles should separate editing, running and publishing.

**Execution.** Prefer local workers for private targets and supervised capture. A future hosted worker would need an isolated browser per job, restricted network destinations, short-lived file access and a cancellation path. Validate each revision with the pinned CLI before enqueueing. Carry a run identifier through queued, running, awaiting operator, completed, failed and cancelled states. Preserve partial results as private artifacts. Do not automatically repeat external writes on timeout.

**External assistants.** The [MCP service](../../mcp/README.md) and Workspace share `readDraft` and `toScenario`. The assistant owns the conversation. Its client can request a guide or submit a test draft for deterministic compilation. The server cannot browse, run the CLI or read a user's local project store. Imported projects open as new drafts for review. Workspace never calls an assistant.

### Replacing footage

The [replacement dialog](../public/replacement.mjs) shares the assembly source verifier. The verifier checks the version, report, finish time, digest, media metadata and movie bytes. Switching candidates aborts pending reads. Completed MP4 imports retain their History entry. The candidate stays separate from the working cut until the author applies it.

The [cut plan](../public/cut-plan.mjs) maps source frames between inclusive trim endpoints. Annotation bounds, freeze positions and camera keys scale to the replacement range. Camera poses crossing the file boundary are sampled at the edge. Key or hold collisions block the operation until the author changes range or opts out of carrying those edits. The new clip drops its original review index and keeps chapter settings. The assembly worker verifies the replacement again at render time.

[Replacement timing](../public/replacement-timing.mjs) recomputes proposed tracks from the original draft on each adjustment. The clock maps 30 fps boundaries between chapter edges and retained freezes, then shifts subsequent times by the duration delta. The caption mapper reserves one frame per enclosed cue, rejecting impossible ranges. Audio changes affect only the selected start offsets. The temporary preview uses the normal assembly renderer and a local WebVTT track for separate subtitles. Applying the chapter and selected timing updates creates one history entry.

Run `node web/qa/replacement.mjs` to exercise a real Forma take, fixed ranges, named scenes, effect timing, import, mobile layout, cancellation, undo, reload and the exported MP4 and report.

Run `node web/qa/replacement-timing.mjs` to test compressed captions, freezes, per-track selection, preview failure and retry, subtitle playback, undo, reload and audio onset measurements in both preview and export.

[Follow edits](../public/follow-edits.mjs) compares the last saved assembly with the working chapters before saving an edit. Chapter indices distinguish repeated takes. Retained time ranges carry caption fragments and audio starts through inserts, trims, removals and moves. Speed and card changes use the replacement clock. A freeze resizes only the held picture and its extra frames. A split preserves the clock. Replacement applies its own proposed tracks once. The project’s `follow` preferences stay local and outside undo history. Only the resulting track times go to the renderer.

Run `node web/qa/follow-edits.mjs` for timeline edits, selection, replacement overrides, editor limits, mobile layout, undo, reload and exported caption and audio timing.

### Local viewing links

The [Share dialog](../public/share.mjs) keeps separate management keys for a fixed review link and an approved link. It saves a random 256-bit key to local project history before creating a link. Management calls use the Workspace POST checks. The [sharing service](../local-shares.mjs) derives a separate viewer token and stores the access record under a hash of that token in `web/.local/shares/`. A viewer token grants read access to the linked media. Other users with access to the same Workspace browser profile or local files are outside this separation.

The viewer opens `/watch#token` or `/embed#token`. The player requests a minimal descriptor with the chosen title, link kind, expiration and an opaque revision. No script, project name, paths, take ID, approval key or report is returned. Only the embed page permits framing by local HTTP pages. The player checks access on play, on tab visibility changes and periodically. A revision change reloads the approved movie. Range requests include the revision so seeking cannot splice two takes. The server checks the current link, report, size and MP4 hash and rechecks the link before streaming. This favors integrity over throughput for local videos up to 256 MiB.

The server serializes link changes and replaces each access record atomically. A promotion names the previously approved take. When browser storage rejects the new approval after the server responds, Workspace attempts to restore the prior linked take. A crash or connection loss can interrupt coordination between the browser and server. Reopen Share to check the actual linked take before continuing. Expiration blocks access. Revocation replaces the record with a tombstone and leaves the original take on disk. A viewer can retain already transferred bytes.

**Shared text.** Authors opt in per link at creation or through `link-captions`. Workspace previews only the saved assembly cues in the video range. The server verifies the take, validates and bounds the cues, and checks burned lines against the assembly report. For clean video the author supplies the sidecar text from browser History. It is outside the MP4 digest. The access record stores the cues with a random text revision. Only this revision appears in the viewing descriptor. The player fetches `/view/<token>/<text revision>.json` on a change, renders searchable plain text and supplies a native WebVTT track for clean playback. Updating text requires matching take, video and text revisions. Removing it invalidates its URL without changing the review revision. Replacement drops the old track, including when a failed approval save forces the previous video to be restored.

### Feedback on local takes

**Edit here.** Review offers this action after verifying a local assembly with saved clips. The project keeps the reviewed take ID and digest in `assemblyReview`. A draft-only `reviewIndex` identifies the original chapter for each clip. Split pieces inherit that index. Added and duplicated clips have none. The normal cut validator removes this field before preview, rendering and evidence generation. Note text stays in memory and refreshes through the original take’s feedback endpoint.

The [cut plan](../public/cut-plan.mjs) maps each millisecond timestamp to its reviewed chapter, source frame and offset within a repeated frame. The editor then maps that frame through the revised clip’s trim, speed and holds. If the frame is absent it keeps the note accessible without a jump target. Cards use the local frame within the card. Reopening the same revision preserves the draft. Restoring a different assembly follows the usual replacement confirmation.

The viewer keeps unsent notes in memory. Only an explicit send posts feedback to `/view/<token>/feedback`. The loopback server checks the origin, header, link type, expiration and recording revision. It accepts bounded batches and returns an acknowledgment. Approved links and embeds cannot submit, and viewer tokens grant no access to the inbox. Names are self-reported.

The [feedback store](../local-feedback.mjs) keeps notes, the movie digest and review revisions beside the recording. The share queue serializes submission, revocation, import and resolution changes on a single server. A stable note ID makes a retry safe. Conflicting copies with the same ID are rejected. The [inbox](../public/feedback.mjs) uses the Workspace POST checks and original take ID. Import requires a recorded review revision or the matching MP4 digest. Revocation stops new submissions while saved notes and original takes remain available locally.

No feedback, playback analytics or recordings are sent to another service. For hosted distribution, add authenticated ownership, access and retention controls, isolated private object storage and coordination of approvals and links in one durable transaction.

The [runner preview](../../platform/README.md) tests a persistent queue, workspace-scoped jobs and two separate local workers outside Workspace. The [hosted platform plan](../../docs/PLATFORM.md) describes the intended migration. Production accounts, remote execution and hosted distribution remain future work.
