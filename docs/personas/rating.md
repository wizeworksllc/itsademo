# ItsaDemo! screen ratings

**Scored so far: 132 of 132 screens.** The [rulebook](CLAUDE.md) defines the evidence required. A dash means nobody has verified that screen yet.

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
| Watch • ItsaDemo! | 4174/watch | 9 | 9 | Reviewer could play and send a timed note. Notes sit below the player. | P08 |
| Watch • ItsaDemo! | 4174/embed | 9 | 8 | Clean inline playback. Desktop text is small in a phone embed. | P08 |
| Workspace • ItsaDemo! | 4174/workspace | 7 | 6 | Local sample opens ready to edit. Account boundary takes explanation. | P01, P02, P03, P04, P05, P06, P07, P08, P09, P10 |
| Projects | local · #projects | 8 | 6 → 9 | Authored actions now match. Backup separate. #017 | P08 |
| Back up project | local · #backup | 8 | 9 | Counts and unencrypted notice clear. New file type. | P08 |
| Project history | local · #history | 8 | 8 | History distinguishes versions and takes. Older actions require expanding the version. | P08 |
| Share a recording | local · #share | 8 | 8 | Link purpose is explicit. Several optional fields precede creation. | P08 |
| Compare versions | local · #comparison | 8 | 8 | Unchanged draft is clear. Comparing requires returning to History. | P08 |
| Record your demo | local · #handoff | 8 | 8 | Clear ZIP commands, manual extraction. | P08 |
| Recording review | local · #review | 8 | 8 | Large player. Details fall below it on narrow screens. | P08 |
| Depends on the open recording | local · #capture | 8 → 9 | 5 → 9 | Authored steps and extra instructions now distinct. Scene details collapsed. #026 | P08 |
| Sample | Viewer · preview | 7 | 7 | Example film distinct from draft, small mobile viewer. | P08 |
| Script | Viewer · script | 8 | 7 | Readable JSON. Long values require horizontal movement within the code view. | P08 |
| Approved video | Link type · share-approved | 9 | 8 | Approval identifies the intended take. Separate link creation step. | P08 |
| Private review | Link type · share-review | 8 | 8 | Review purpose visible. Recipient label takes a second look. | P08 |
| Run details | Review details · show-run | 8 → 9 | 7 → 9 | Instruction count now labeled. Jump times are estimates. #026 | P08 |
| Feedback | Review details · show-inbox | 8 | 9 | Timed note appeared with the reviewer name. Below the fold on mobile. | P08 |

### Website · 7

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| ItsaDemo! • Your app. On cue. | 4174/ | 9 | 8 | Strong CTA. Development destination needs the documented bridge. | P01, P02, P03, P04, P05, P06, P07, P08, P09, P10 |
| Use your own AI • ItsaDemo! | 4174/your-ai | 9 | 8 | Clear ownership of assistant choice. Practical examples further down. | P08 |
| Missing data or images? A guide to site connections · ItsaDemo! | 4174/site-connections | 8 | 8 | Symptoms lead into checks. Requires knowing which service supplies missing content. | P08 |
| Storage and trash · ItsaDemo! | 4174/recording-storage | 9 | 8 | Trash and storage separated. Detailed recovery guidance takes scrolling. | P08 |
| Scenario Recorder help · ItsaDemo! | 4174/recorder | 9 | 8 | Clear steps versus video distinction. Desktop body text needs zoom on a phone-sized player. | P01 |
| Recorder privacy policy · ItsaDemo! | 4174/recorder-privacy | 9 | 8 | Readable data boundaries. Long single column on small screens. | P08 |
| Record with the CLI | site · #guide | 8 | 7 | Copyable commands. Requires moving between browser and terminal. | P08 |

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
| Verify your email | 4175/ · resend | 9 | 9 | Resend action prominent and local delivery confirmed. Mail opens separately. | P07 |

### Sidebar · 7

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Home | /workspace · Home | 8 → 6 → 9 | 7 → 8 → 3 → 9 | Uploads resume in Edit video with the full frame. Thumbnails remain small. #002 #005 #006 | P01, P02, P05 |
| Applications | /workspace · Applications | 8 | 8 | Origins clear once added. Phone overview needs scrolling. | P06, P09 |
| Scenarios | /workspace · Scenarios | 7 → 8 | 4 → 8 | Video only rows no longer offer batch recording. The detail pane sits below the list on mobile. #005 | P02, P08, P09, P10 |
| Recordings | /workspace · Recordings | 8 → 9 | 8 | Full frame thumbnails. Distinguishing similar takes still depends on time and type. #006 | P01, P02, P06, P07, P09 |
| Production queue | /workspace · Queue | 8 | 6 → 9 → 5 → 8 → 4 → 8 → 5 → 9 | Queue returns on reload. Minute precision requires names to distinguish simultaneous jobs. #002 #010 #014 #019 | P01, P02, P04, P06, P09 |
| Recording devices | /workspace · Devices | 8 | 8 → 4 → 8 → 5 → 9 → 5 → 9 | Setup now includes store search. Computer pairing below browser setup. #012 #015 #027 | P01, P02, P05, P06, P09 |
| Settings | /workspace · Settings | 9 | 8 | Account and workspace controls are distinct. Sign out requires scrolling at 360 px. | P01, P02, P05 |

### Library panes · 6

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Overview | Applications · Overview | 8 | 8 | Local development visible. Creation below the summary. | P06 |
| Environments | Applications · Environments | 8 | 8 | Stage visible. Details follow application list on mobile. | P05 |
| Settings | Applications · Settings | 8 | 8 | Next destination clear. Device setup leaves the application view. | P05 |
| Overview | Scenarios · Overview | 7 → 9 | 3 → 9 | Edit video replaces the placeholder step. Access to all versions still requires Videos. #005 | P02, P10 |
| Runs | Scenarios · Runs | 8 | 8 | Run state visible in context. Detail panel follows the list on phones. | P09 |
| Versions | Scenarios · Versions | 8 | 8 | Restored as draft before Save. Need to open to compare. | P09 |

### Scenario editor · 5

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Editor | edit · Editor | 8 | 7 → 8 | Recognizable hold in seconds. Precision field retains milliseconds. #004 | P01, P02, P03, P04, P05, P06, P08, P09 |
| Style | edit · Style | 8 | 8 | Clear effects, separate library. Sample action copy fixed in confirmation #016. | P07 |
| Script | edit · Script | 7 | 7 | Parse error has line number but no line ruler on mobile. | P01, P03, P06, P07, P08, P09 |
| Runs | edit · Runs | 8 | 8 | Editor keeps the scenario name visible. Run detail separated from steps. | P09 |
| Videos | edit · Videos | 9 → 5 → 9 | 6 → 9 → 5 → 8 → 5 → 9 → 3 → 9 | Older selection survives refresh. Keyboard focus and visibility follow the chosen take. Phone scrolling remains. #002 #006 #022 #024 | P01, P02, P03, P05, P10 |

### Linked tab in editor · 9

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Choose a tab | tab · waiting | 8 | 7 | Clear site choice, toolbar requires switching tabs. | P03, P05 |
| Paused | tab · paused | 8 | 8 | Pause is visible. Manual checkpoint is separate. | P03 |
| Capturing actions in your tab | tab · recording | 8 | 8 | Count and mode are clear but the site is in another tab. | P03 |
| Pick an element | tab · picking | 8 | 8 | Clear prompt. Must switch focus to the linked tab to pick. | P03 |
| Review captured steps | tab · review | 7 | 6 → 3 → 8 | Saving preserves the link. Technical selectors still hide the item name. #025 | P03 |
| Capture off · Private sign-in | tab · Capture off · Private sign-in | 9 | 8 | Capture state clear. Continue is in the toolbar. | P03 |
| Recording video | tab · Recording video | 9 | 8 | Recording state distinct. Tab and editor are separate surfaces. | P03 |
| Playing in your tab | tab · Playing in your tab | 8 | 8 | Playback visible in Workspace. Actual action occurs in the other tab. | P03 |
| Tab linked | tab · Tab linked | 8 | 8 | Progress is precise. Long selectors fill narrow rows. | P03 |

### Browser recorder · 12

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Ready | popup.html · waiting | 8 | 8 | Ready to capture. Requires finding the toolbar again after tab changes. | P03 |
| Recording | popup.html · recording | 9 | 8 | Pause action clear. Popup closes when interacting with the site. | P03 |
| Paused | popup.html · paused | 9 | 9 | Paused state and resume action distinct. Desktop toolbar only. | P03 |
| Pick element | popup.html · picking | 8 | 8 | Selection instructions visible. Must return to the page. | P03 |
| Linked | popup.html · ready | 8 | 8 | Linked state visible. Playback starts in Workspace. | P03 |
| Playing | popup.html · running | 8 | 8 | Running state clear. Short steps pass quickly. | P03 |
| Review | popup.html · review | 8 | 8 | Review handoff visible. Requires returning to Workspace to insert. | P03 |
| ItsaDemo! Scenario Recorder | extension/popup.html | 8 | 7 | Idle state compact. Needs a Workspace session before useful actions. | P03 |
| Review recording · ItsaDemo! | extension/review.html | 8 | 2 → 8 | Static end restored. Scroll to approve. #008 | P03 |
| Recording the linked tab | review.html · Recording the linked tab | 8 | 8 | Names the captured tab. Limited context while waiting. | P03 |
| Review your recording | review.html · Review your recording | 8 | 2 → 8 | Full hold visible in marked and rendered output. Long form. #008 | P03 |
| Capture off | review.html · Capture off | 9 | 9 | Capture off is explicit. Resume requires returning to the workflow. | P03 |

### Workspace dialogs · 34

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Pair this browser | desk-devices · Pair this browser | 8 | 3 → 9 | Invalid names remain editable. Middle dot accepted. Hint first appears on submit. #011 | P05 |
| Record video | desk-devices · Record video | 8 | 9 | Clear recommendation. Some alternatives need scrolling. | P04, P05 |
| Review proposed scenario | desk-handoff · Review proposed scenario | 8 | 9 | Shows proposed steps before saving. Long steps wrap in the dialog. | P03, P09 |
| Review your recording | desk-screen · Review your recording | 8 | 5 → 8 | Static holds recovered. Browser support affects exact duration. #003 | P01 |
| Upload screen recording | desk-screen · Upload screen recording | 8 | 8 → 6 → 9 | Paste retains the full title with a corrective hint. Approval still moves below the fold. #021 | P02, P10 |
| Pair a computer | desk-setup · Pair a computer | 8 | 8 | Code instructions clear. Local origin long on phone. | P06 |
| Finish in the terminal | desk-setup · Finish in the terminal | 8 | 8 | Terminal handoff explicit. Requires switching windows. | P06 |
| New workspace | desk-setup · New workspace | 8 | 9 | Single field and clear confirmation. The primary label wraps at 360 px. | P02, P05 |
| No computer online | desk-setup · No computer online | 8 | 9 | Direct route to Devices. Terminal is separate. | P06 |
| Record on a computer | desk-setup · Record on a computer | 8 | 6 → 9 | Storage scope is explicit. Approval requires switching windows. #013 | P06 |
| Workspace storage is full | desk-setup · Workspace storage is full | 9 | 8 | Clear route to Manage storage. Requires returning to the scenario. | P10 |
| Open scenario | desk-setup · Open scenario | 8 | 8 | Explains why to open the editor. Adds a stop before recording. | P03, P09 |
| Recording options | desk-setup · Recording options | 8 | 8 | Manage site connections nested. | P09 |
| Record in the cloud | desk-setup · Record in the cloud | 8 | 5 → 9 | Count matches editor. Approval is separate. #009 | P04 |
| Record on this device | desk-website · Record on this device | 7 → 9 | 4 → 9 | Change tab recovers wrong selections. Preview remains small on narrow screens. #001 #003 | P01 |
| Edit environment | desk · Edit environment | 8 | 9 | Stage change persisted in application detail. Small edit target. | P05 |
| Add application | desk · Add application | 8 | 8 | Origin and full URL require separate steps. | P06, P09 |
| Capture my actions | desk · Capture my actions | 8 | 8 | Explains review clearly. Separate linking step follows. | P03 |
| Record my website | desk · Record my website | 9 | 8 → 9 | Range visible before input. Optional name still follows the technical URL. #004 | P01, P05 |
| New scenario | desk · New scenario | 8 | 8 | Name is straightforward. Starting page set separately. | P06, P09 |
| Import scenario | desk · Import scenario | 8 | 8 → 5 → 9 | ZIP recovery stays open. No step preview. #018 | P04, P08 |
| Sign in privately | desk · Sign in privately | 9 | 8 | Private sign-in explained. Interrupts batch flow. | P03, P09 |
| Recording setup needed | desk · Recording setup needed | 8 | 8 | Useful next action. Order of selection determines first obstacle. | P03, P09 |
| Combine videos | desk · Combine videos | 8 | 5 → 8 | Scenario limit and CLI handoff now explicit. #020 | P09 |
| Capture actions in the cloud? | scenario-editor · Capture actions in the cloud? | 8 | 9 | Clear cost and duration, another confirmation for each click. | P09 |
| Open live browser? | scenario-editor · Open live browser? | 8 | 9 | Start and cancel distinct. Requires reading scope before opening. | P09 |
| Add scene | scenario-editor · Add scene | 9 | 9 | One named input and clear cancel. Steps added separately. | P09 |
| Add step | scenario-editor · Add step | 8 | 8 | Simple choice. Action needs configuration in a separate pane. | P09 |
| Connect the browser extension | tab-authoring · Connect the browser extension | 7 → 9 | 4 → 8 | Store search and profile guidance now available. Still requires a refresh. #027 | P09 |
| Storage & trash | desk · #storage-panel | 8 | 8 → 5 → 9 | Retention and storage breakdown stay visible. Confirmation repeats seconds, duration and size. #023 | P01, P10 |
| Site connections | desk · #resource-panel | 8 | 8 | Extra connections separate, requires knowing domains. | P09 |
| Private sign-in | desk · #private-panel | 8 | 8 | Focus is visible. The text inside the preview is small at phone width. | P04 |
| Videos | Show files · stored-videos | 8 | 8 → 5 → 9 | Thirteen distinguishable rows. Preview confirms the month. #002 #023 | P01, P10 |
| Trash | Show files · trashed-videos | 8 | 9 | Local deadline and restore are clear. Permanent action sits beside restore. | P10 |

### Video and brand tools · 20

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Video assembly / Edit video | tools · #assembly | 8 → 5 → 8 → 3 → 9 | 7 → 5 → 7 → 4 → 8 | Portrait and Play all now show one readable image. Precise cuts require frame conversion. #006 #007 | P01, P02, P07 |
| Replace footage | tools · #swap | 8 | 8 | Both frames visible. Timing controls take scrolling. | P08 |
| Preview cut | tools · #swap-screen | 9 | 8 | Clear return to replacement. Full preview takes time to render. | P08 |
| Saved cuts | tools · #saved-cuts | 8 | 8 | Saved name visible immediately. Reuse controls inside the disclosure. | P08 |
| Preview cut | tools · #cut-playback | 8 | 8 | Preparation state visible. Wait length unknown. | P08 |
| Edit chapters | tools · #chapter-selection | 8 | 9 | Selection count and action visible. Many options on a phone. | P08 |
| Use chapter | tools · #chapter-reuse | 8 | 8 | Insertion target explicit. Two chapter lists need careful reading. | P08 |
| Importing MP4 | tools · #cut-importing | 9 | 8 | Visible import progress. Completion time varies by file. | P08 |
| Privacy masks | tools · #masks | 8 | 7 | Frame fields precise. Moving details require multiple boxes. | P07 |
| Brands / Workspace brands | tools · #brands | 8 | 7 | The template is identifiable. Mobile users scroll past a long form to reach identity settings. | P02, P07, P08 |
| Chapters | Assembly controls · mix-chapters | 8 | 7 | Chapter naming is clear. Controls are far below the preview at 360 px. | P01, P02, P07 |
| Camera | Assembly controls · cam-tab | 8 | 7 | Precise camera controls. Narrow preview makes framing harder. | P08 |
| Overlays | Assembly controls · ann-tab | 8 | 7 | Movable endpoints, small touch handles. | P07 |
| Captions | Assembly controls · cap-tab | 8 | 8 | Burn option and timing are explicit. Requires scrolling back to preview at 360 px. | P01, P02, P07 |
| Audio mix | Assembly controls · mix-tab | 8 | 8 | Independent starts and level, scroll required. | P07 |
| Saved cut | Preview version · playback-saved | 9 | 8 | Frame stepping works. Rendering takes a wait before first frame. | P08 |
| Current edit | Preview version · playback-current | 9 | 9 | Footage position preserved. Matched time appears below the player. | P08 |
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
| Stop at the permissions screen | checkpoint · Stop at the permissions screen | 8 | 8 | First instruction clear. Timing depends on switching windows. | P06 |
| Sign in privately | checkpoint · Sign in privately | 9 | 8 | Capture state clear. Return to control tab required. | P06 |
| ItsaDemo stopped the return | checkpoint · ItsaDemo stopped the return | 8 | 8 | App-only save clearly labeled. Several warnings before the action. | P06 |
