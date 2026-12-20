# ItsaDemo! screen ratings

**Scored so far: 73 of 132 screens.** The [rulebook](CLAUDE.md) defines the evidence required. A dash means nobody has verified that screen yet.

## Scoring

| Axis | Evidence |
| --- | --- |
| Design | Hierarchy, contrast, visible selection and focus, layout and consistent navigation. Inspect empty, waiting, error and successful states. |
| Ease | Can this person find the right tool, tell what will happen, recover from a mistake and finish unaided by keyboard and touch? |

Score both axes from 1–10 after checking desktop and 360 px under light and dark system preferences. Document fixed palettes or unavailable device widths. Leave incomplete rows unscored. Use 1–2 for abandonment, 3–4 for persistence, 5–6 for a second attempt, 7–8 for named friction and 9–10 for a near-complete or exceptional experience. Give a reason for a 10. Use the lower number if summarizing.

Enter a specific gap, issue number where relevant and persona ID. Preserve changes as `5 → 8`. Keep earlier observations in the run log. Shared controls and destructive confirmations are checked within the screen they affect. Use the key to disambiguate repeated labels. A dot separates a route or component from a UI state. These keys do not imply every pane has a dedicated URL.

## Scope and regeneration

[The generator](inventory.mjs) reads the web and platform route tables, account modes, sidebar, library and editor tabs, named workflow prompts, dialog markup, tool groups, extension pages and CLI checkpoints. It counts a shared tool once and keeps distinct local and hosted players. The shell covers navigation, the individual pages cover their own content. Record the actual entry path for surfaces outside the sidebar, particularly review, device or proposal links and the editor. Flag a real orphan if a user cannot reach an advertised tool.

Three target fixtures are outside the product count — `web/public/forma.html`, `examples/studio.html` and `examples/popup-test.html`. Opening them as the site being recorded is expected. Landing there in place of a product screen is a major issue. Redirects, internal test harnesses, concept boards, emails, native browser prompts and third-party sites have no standalone ratings. Log their effects in the parent journey.

Run `node docs/personas/inventory.mjs` from the repository root to check for drift. To update, review source changes, run with `--write` and inspect the diff. Existing scores stay keyed to the same surface. Archive evidence before removing a retired row. New UI patterns need a matching extractor. Never infer a score from code.

<!-- inventory -->

### Local library · 17

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Watch • ItsaDemo! | 4174/watch | — | — | — | — |
| Watch • ItsaDemo! | 4174/embed | — | — | — | — |
| Workspace • ItsaDemo! | 4174/workspace | 7 | 6 | Local sample opens ready to edit. Account boundary takes explanation. | P01, P02, P03, P04, P05, P06, P07, P08, P09, P10 |
| Projects | local · #projects | 8 | 6 → 9 | Authored actions now match. Backup separate. #017 | P08 |
| Back up project | local · #backup | 8 | 9 | Counts and unencrypted notice clear. New file type. | P08 |
| Project history | local · #history | — | — | — | — |
| Share a recording | local · #share | — | — | — | — |
| Compare versions | local · #comparison | — | — | — | — |
| Record your demo | local · #handoff | 8 | 8 | Clear ZIP commands, manual extraction. | P08 |
| Recording review | local · #review | — | — | — | — |
| Depends on the open recording | local · #capture | — | — | — | — |
| Sample | Viewer · preview | 7 | 7 | Example film distinct from draft, small mobile viewer. | P08 |
| Script | Viewer · script | — | — | — | — |
| Approved video | Link type · share-approved | — | — | — | — |
| Private review | Link type · share-review | — | — | — | — |
| Run details | Review details · show-run | — | — | — | — |
| Feedback | Review details · show-inbox | — | — | — | — |

### Website · 7

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| ItsaDemo! • Your app. On cue. | 4174/ | 9 | 8 | Strong CTA. Development destination needs the documented bridge. | P01, P02, P03, P04, P05, P06, P07, P08, P09, P10 |
| Use your own AI • ItsaDemo! | 4174/your-ai | — | — | — | — |
| Missing data or images? A guide to site connections · ItsaDemo! | 4174/site-connections | — | — | — | — |
| Storage and trash · ItsaDemo! | 4174/recording-storage | — | — | — | — |
| Scenario Recorder help · ItsaDemo! | 4174/recorder | 9 | 8 | Clear steps versus video distinction. Desktop body text needs zoom on a phone-sized player. | P01 |
| Recorder privacy policy · ItsaDemo! | 4174/recorder-privacy | — | — | — | — |
| Record with the CLI | site · #guide | — | — | — | — |

### Workspace entry · 4

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Workspace · ItsaDemo! | 4175/workspace | 8 | 8 | Drawer restores space on mobile. Account context sits inside it. | P01, P02, P03, P04, P05, P06, P07, P08, P09, P10 |
| Shared recording · ItsaDemo! | 4175/watch | 9 | 9 | Unlisted playback is direct. Revocation explains how to request a current link. | P10 |
| New demo | Home · New demo | 9 | 9 | Clear return path. Practice option comes after the start choices on mobile. | P01 |
| Welcome to ItsaDemo! | Home · Welcome to ItsaDemo! | 9 | 9 | Correct first choice and useful descriptions. Privacy guidance requires scrolling on mobile. | P01, P02, P03, P04, P05, P06, P07, P08, P09, P10 |

### Account · 6

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Welcome back | 4175/ · login | 8 | 8 | Create account takes less visual space than the returning-user action. | P01, P02, P03, P04, P05, P06, P07, P08, P09, P10 |
| Create your account | 4175/ · signup | 9 | 8 | Password rule is visible. Local mail instructions require a separate window. | P01, P02, P03, P04, P05, P06, P07, P08, P09, P10 |
| Forgot password? | 4175/ · forgot | 8 | 8 | Clear single field. Neutral response and a long local preview mail hint. | P10 |
| Choose a password | 4175/ · reset | 9 | 9 | Clear session warning. Requires a fresh sign-in after saving. | P10 |
| Confirm your email | 4175/ · verify | 9 | 9 | Single clear action. Would benefit from displaying the intended account. | P01, P02, P03, P04, P05, P06, P07, P08, P09, P10 |
| Verify your email | 4175/ · resend | — | — | — | — |

### Sidebar · 7

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Home | /workspace · Home | 8 → 6 → 9 | 7 → 8 → 3 → 9 | Uploads resume in Edit video with the full frame. Thumbnails remain small. #002 #005 #006 | P01, P02, P05 |
| Applications | /workspace · Applications | 8 | 8 | Origins clear once added. Phone overview needs scrolling. | P06, P09 |
| Scenarios | /workspace · Scenarios | 7 → 8 | 4 → 8 | Video only rows no longer offer batch recording. The detail pane sits below the list on mobile. #005 | P02, P08, P09, P10 |
| Recordings | /workspace · Recordings | 8 → 9 | 8 | Full frame thumbnails. Distinguishing similar takes still depends on time and type. #006 | P01, P02, P06, P07, P09 |
| Production queue | /workspace · Queue | 8 | 6 → 9 → 5 → 8 → 4 → 8 → 5 → 9 | Queue returns on reload. Minute precision requires names to distinguish simultaneous jobs. #002 #010 #014 #019 | P01, P02, P04, P06, P09 |
| Recording devices | /workspace · Devices | 8 | 8 → 4 → 8 → 5 → 9 | Revoke explains both destinations. Computer pairing below browser setup. #012 #015 | P02, P05, P06 |
| Settings | /workspace · Settings | 9 | 8 | Account and workspace controls are distinct. Sign out requires scrolling at 360 px. | P01, P02, P05 |

### Library panes · 6

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Overview | Applications · Overview | 8 | 8 | Local development visible. Creation below the summary. | P06 |
| Environments | Applications · Environments | — | — | — | — |
| Settings | Applications · Settings | — | — | — | — |
| Overview | Scenarios · Overview | 7 → 9 | 3 → 9 | Edit video replaces the placeholder step. Access to all versions still requires Videos. #005 | P02, P10 |
| Runs | Scenarios · Runs | — | — | — | — |
| Versions | Scenarios · Versions | 8 | 8 | Restored as draft before Save. Need to open to compare. | P09 |

### Scenario editor · 5

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Editor | edit · Editor | 8 | 7 → 8 | Recognizable hold in seconds. Precision field retains milliseconds. #004 | P01, P02, P03, P04, P05, P06, P08, P09 |
| Style | edit · Style | 8 | 8 | Clear effects, separate library. Sample action copy fixed in confirmation #016. | P07 |
| Script | edit · Script | 7 | 7 | Parse error has line number but no line ruler on mobile. | P01, P03, P06, P07, P08, P09 |
| Runs | edit · Runs | — | — | — | — |
| Videos | edit · Videos | 9 → 5 → 9 | 6 → 9 → 5 → 8 → 5 → 9 → 3 → 9 | Older selection survives refresh. Keyboard focus and visibility follow the chosen take. Phone scrolling remains. #002 #006 #022 #024 | P01, P02, P03, P05, P10 |

### Linked tab in editor · 9

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Choose a tab | tab · waiting | 8 | 7 | Clear site choice, toolbar requires switching tabs. | P03, P05 |
| Paused | tab · paused | 8 | 8 | Pause is visible. Manual checkpoint is separate. | P03 |
| Capturing actions in your tab | tab · recording | 8 | 8 | Count and mode are clear but the site is in another tab. | P03 |
| Pick an element | tab · picking | — | — | — | — |
| Review captured steps | tab · review | 7 | 6 → 3 → 8 | Saving preserves the link. Technical selectors still hide the item name. #025 | P03 |
| Capture off · Private sign-in | tab · Capture off · Private sign-in | 9 | 8 | Capture state clear. Continue is in the toolbar. | P03 |
| Recording video | tab · Recording video | — | — | — | — |
| Playing in your tab | tab · Playing in your tab | — | — | — | — |
| Tab linked | tab · Tab linked | 8 | 8 | Progress is precise. Long selectors fill narrow rows. | P03 |

### Browser recorder · 12

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Ready | popup.html · waiting | — | — | — | — |
| Recording | popup.html · recording | — | — | — | — |
| Paused | popup.html · paused | — | — | — | — |
| Pick element | popup.html · picking | — | — | — | — |
| Linked | popup.html · ready | — | — | — | — |
| Playing | popup.html · running | — | — | — | — |
| Review | popup.html · review | — | — | — | — |
| ItsaDemo! Scenario Recorder | extension/popup.html | — | — | — | — |
| Review recording · ItsaDemo! | extension/review.html | 8 | 2 → 8 | Static end restored. Scroll to approve. #008 | P03 |
| Recording the linked tab | review.html · Recording the linked tab | — | — | — | — |
| Review your recording | review.html · Review your recording | 8 | 2 → 8 | Full hold visible in marked and rendered output. Long form. #008 | P03 |
| Capture off | review.html · Capture off | — | — | — | — |

### Workspace dialogs · 34

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Pair this browser | desk-devices · Pair this browser | 8 | 3 → 9 | Invalid names remain editable. Middle dot accepted. Hint first appears on submit. #011 | P05 |
| Record video | desk-devices · Record video | 8 | 9 | Clear recommendation. Some alternatives need scrolling. | P04, P05 |
| Review proposed scenario | desk-handoff · Review proposed scenario | — | — | — | — |
| Review your recording | desk-screen · Review your recording | 8 | 5 → 8 | Static holds recovered. Browser support affects exact duration. #003 | P01 |
| Upload screen recording | desk-screen · Upload screen recording | 8 | 8 → 6 → 9 | Paste retains the full title with a corrective hint. Approval still moves below the fold. #021 | P02, P10 |
| Pair a computer | desk-setup · Pair a computer | 8 | 8 | Code instructions clear. Local origin long on phone. | P06 |
| Finish in the terminal | desk-setup · Finish in the terminal | — | — | — | — |
| New workspace | desk-setup · New workspace | 8 | 9 | Single field and clear confirmation. The primary label wraps at 360 px. | P02, P05 |
| No computer online | desk-setup · No computer online | 8 | 9 | Direct route to Devices. Terminal is separate. | P06 |
| Record on a computer | desk-setup · Record on a computer | 8 | 6 → 9 | Storage scope is explicit. Approval requires switching windows. #013 | P06 |
| Workspace storage is full | desk-setup · Workspace storage is full | — | — | — | — |
| Open scenario | desk-setup · Open scenario | — | — | — | — |
| Recording options | desk-setup · Recording options | 8 | 8 | Manage site connections nested. | P09 |
| Record in the cloud | desk-setup · Record in the cloud | 8 | 5 → 9 | Count matches editor. Approval is separate. #009 | P04 |
| Record on this device | desk-website · Record on this device | 7 → 9 | 4 → 9 | Change tab recovers wrong selections. Preview remains small on narrow screens. #001 #003 | P01 |
| Edit environment | desk · Edit environment | — | — | — | — |
| Add application | desk · Add application | 8 | 8 | Origin and full URL require separate steps. | P06, P09 |
| Capture my actions | desk · Capture my actions | 8 | 8 | Explains review clearly. Separate linking step follows. | P03 |
| Record my website | desk · Record my website | 9 | 8 → 9 | Range visible before input. Optional name still follows the technical URL. #004 | P01, P05 |
| New scenario | desk · New scenario | 8 | 8 | Name is straightforward. Starting page set separately. | P06, P09 |
| Import scenario | desk · Import scenario | 8 | 8 → 5 → 9 | ZIP recovery stays open. No step preview. #018 | P04, P08 |
| Sign in privately | desk · Sign in privately | — | — | — | — |
| Recording setup needed | desk · Recording setup needed | — | — | — | — |
| Combine videos | desk · Combine videos | 8 | 5 → 8 | Scenario limit and CLI handoff now explicit. #020 | P09 |
| Capture actions in the cloud? | scenario-editor · Capture actions in the cloud? | 8 | 9 | Clear cost and duration, another confirmation for each click. | P09 |
| Open live browser? | scenario-editor · Open live browser? | — | — | — | — |
| Add scene | scenario-editor · Add scene | — | — | — | — |
| Add step | scenario-editor · Add step | — | — | — | — |
| Connect the browser extension | tab-authoring · Connect the browser extension | — | — | — | — |
| Storage & trash | desk · #storage-panel | 8 | 8 → 5 → 9 | Retention and storage breakdown stay visible. Confirmation repeats seconds, duration and size. #023 | P01, P10 |
| Site connections | desk · #resource-panel | 8 | 8 | Extra connections separate, requires knowing domains. | P09 |
| Private sign-in | desk · #private-panel | 8 | 8 | Focus is visible. The text inside the preview is small at phone width. | P04 |
| Videos | Show files · stored-videos | 8 | 8 → 5 → 9 | Thirteen distinguishable rows. Preview confirms the month. #002 #023 | P01, P10 |
| Trash | Show files · trashed-videos | 8 | 9 | Local deadline and restore are clear. Permanent action sits beside restore. | P10 |

### Video and brand tools · 20

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Video assembly / Edit video | tools · #assembly | 8 → 5 → 8 → 3 → 9 | 7 → 5 → 7 → 4 → 8 | Portrait and Play all now show one readable image. Precise cuts require frame conversion. #006 #007 | P01, P02, P07 |
| Replace footage | tools · #swap | — | — | — | — |
| Preview cut | tools · #swap-screen | — | — | — | — |
| Saved cuts | tools · #saved-cuts | — | — | — | — |
| Preview cut | tools · #cut-playback | — | — | — | — |
| Edit chapters | tools · #chapter-selection | — | — | — | — |
| Use chapter | tools · #chapter-reuse | — | — | — | — |
| Importing MP4 | tools · #cut-importing | — | — | — | — |
| Privacy masks | tools · #masks | 8 | 7 | Frame fields precise. Moving details require multiple boxes. | P07 |
| Brands / Workspace brands | tools · #brands | 8 | 7 | The template is identifiable. Mobile users scroll past a long form to reach identity settings. | P02, P07, P08 |
| Chapters | Assembly controls · mix-chapters | 8 | 7 | Chapter naming is clear. Controls are far below the preview at 360 px. | P01, P02, P07 |
| Camera | Assembly controls · cam-tab | — | — | — | — |
| Overlays | Assembly controls · ann-tab | 8 | 7 | Movable endpoints, small touch handles. | P07 |
| Captions | Assembly controls · cap-tab | 8 | 8 | Burn option and timing are explicit. Requires scrolling back to preview at 360 px. | P01, P02, P07 |
| Audio mix | Assembly controls · mix-tab | 8 | 8 | Independent starts and level, scroll required. | P07 |
| Saved cut | Preview version · playback-saved | — | — | — | — |
| Current edit | Preview version · playback-current | — | — | — | — |
| Intro | Preview card · intro | 8 | 8 | Artwork and contrast preview. Small phone canvas. | P07 |
| Frame | Preview card · frame | 8 | 8 | Artwork and contrast preview. Small phone canvas. | P07 |
| Outro | Preview card · outro | 8 | 8 | Artwork and contrast preview. Small phone canvas. | P07 |

### Playback · 2

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Depends on the open recording | review · #review-title | 8 → 4 → 9 | 7 → 9 → 5 → 9 | Portrait uses available space. Access settings and download can require scrolling past chapters. #002 #006 | P01, P02, P03, P04, P05, P07, P09, P10 |
| Masked copy | review · #masked-title | 8 | 8 | Silent copy warning clear. Download only. | P07 |

### CLI checkpoints · 3

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Stop at the permissions screen | checkpoint · Stop at the permissions screen | — | — | — | — |
| Sign in privately | checkpoint · Sign in privately | — | — | — | — |
| ItsaDemo stopped the return | checkpoint · ItsaDemo stopped the return | — | — | — | — |
