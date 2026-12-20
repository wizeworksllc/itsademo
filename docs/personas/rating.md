# ItsaDemo! screen ratings

**Scored so far: 134 of 134 screens.** The [rulebook](CLAUDE.md) defines the evidence required. A dash means nobody has verified that screen yet.

**Above 9 on both axes: 74 of 134 screens.** The scale uses whole numbers. A screen meets the target when the latest design and ease scores are both 10. A strong score elsewhere cannot offset a difficult step. Keep the earlier score until the fix has been observed and explain both 10s. These are internal assessments.

Use `node docs/personas/inventory.mjs --below-target` to show the remaining gaps in order, starting with the lowest score on either axis.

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

### Local library · 18

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Watch • ItsaDemo! | 4174/watch | 9 → 10 | 9 → 10 | Note this moment paused the private review and focused the note on a phone. Back to video restored focus without losing the timestamp. #073 | P08 |
| Watch • ItsaDemo! | 4174/embed | 9 → 10 | 8 → 9 | Zoom and Fit stay visible in a short embed. At 2×, following a moving detail still requires panning. #059 | P08 |
| Workspace • ItsaDemo! | 4174/workspace | 7 → 8 → 9 → 10 | 6 → 9 | Save project file produced the right portable format. Workspace recognized all three scenes and 11 steps. Moving the file is still manual. #073 | P01, P02, P03, P04, P05, P06, P07, P08, P09, P10 |
| Expanded viewer | local · #large-view | 8 → 10 | 8 → 10 | Zoom and Fit are together. Fit returned to 100% in one action and reopening reset the view. #041 | P01, P08 |
| Projects | local · #projects | 8 → 10 | 6 → 9 → 10 | Clear is beside the empty search. Enter restored the list and kept focus ready to find Atlas. #060 | P08 |
| Back up project | local · #backup | 8 → 10 | 9 | The contents, unencrypted file warning and restore route are together. A new user still has to distinguish a backup from a script. #060 | P08 |
| Project history | local · #history | 8 → 9 → 10 | 8 → 9 → 10 | Latest take per version reduced four entries to one in Atlas. All takes and named versions remained available in the same selector. #074 | P08 |
| Share a recording | local · #share | 8 → 10 | 8 → 10 | The only available take now wraps in full. The title preview, expiration and Create link fit the phone without opening optional settings. #043 | P08 |
| Compare versions | local · #comparison | 8 → 10 | 8 → 10 | Each version opens against the draft. Swap reverses the two labeled choices in place without changing either draft. #042 | P08 |
| Record your demo | local · #handoff | 8 → 10 | 8 → 9 | Separate copy buttons keep both commands legible at 360 px and select the text on failure. Extracting the ZIP is manual. #044 | P08 |
| Recording review | local · #review | 8 → 10 | 8 → 10 | Player and detail shortcuts moved focus in both directions on a phone without losing the recording. #044 | P08 |
| Depends on the open recording | local · #capture | 8 → 9 → 10 | 5 → 9 → 10 | One keyboard action exposed all 15 instructions across 11 authored steps. Collapsing restored the compact view. #074 | P08 |
| Sample | Viewer · preview | 7 → 8 → 10 | 7 → 8 → 9 | The full sample fits immediately with a visible reset. Reading magnified edges still takes panning. #041 | P01, P08 |
| Script | Viewer · script | 8 → 10 | 7 → 8 → 10 | The scene picker reached the last scene without searching JSON. Reopening returned to Start with wrapped lines. #041 | P01, P08 |
| Approved video | Link type · share-approved | 9 → 10 | 8 → 10 | Sharing from the approved take preselected the right target. Creation stayed explicit and the test link was revocable. #061 | P08 |
| Private review | Link type · share-review | 8 → 10 | 8 → 10 | Private review has a distinct selected tab. Editing the title immediately changed the recipient preview. #043 | P08 |
| Run details | Review details · show-run | 8 → 9 → 10 | 7 → 9 | The half-second controls sit beside the timing hint and moved the paused video accurately. The initial jump still uses an estimate. #074 | P08 |
| Feedback | Review details · show-inbox | 8 → 10 | 9 → 10 | Feedback and the player now link both ways. A tap at phone width opened the inbox and moved focus there. #061 | P08 |

### Website · 7

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| ItsaDemo! • Your app. On cue. | 4174/ | 9 → 10 | 8 → 10 | The labeled local Workspace link points straight to the account service. No port lookup is needed. #062 | P01, P02, P03, P04, P05, P06, P07, P08, P09, P10 |
| Use your own AI • ItsaDemo! | 4174/your-ai | 9 → 10 | 8 → 10 | The example is reachable from the introduction and one keyboard action copied the complete three-scene request. #062 | P08 |
| Missing data or images? A guide to site connections · ItsaDemo! | 4174/site-connections | 8 → 9 → 10 | 8 → 9 | Toggling price and photo updated the exact sample addresses independently. Real service ownership still needs confirmation. #075 | P08 |
| Storage and trash · ItsaDemo! | 4174/recording-storage | 9 → 10 | 8 → 10 | Named recovery links reached the matching sections by touch and keyboard. Restore and freeing space have separate targets. #062 | P08 |
| Scenario Recorder help · ItsaDemo! | 4174/recorder | 9 → 10 | 8 → 10 | Topic links separate action capture from video and lead directly to the relevant instructions on a phone. #062 | P01 |
| Recorder privacy policy · ItsaDemo! | 4174/recorder-privacy | 9 → 10 | 8 → 10 | Privacy topics fit at phone width. Each link landed on its heading, including the removal instructions. #062 | P08 |
| Record with the CLI | site · #guide | 8 → 10 | 7 → 9 | The guide focuses the validation command directly. Running it still requires switching to a terminal. #062 | P08 |

### Workspace entry · 4

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Workspace · ItsaDemo! | 4175/workspace | 8 → 9 → 10 | 8 → 9 → 10 | The phone header shows the active workspace and switches directly. The original workspace reopened with its own Home state. #076 | P01, P02, P03, P04, P05, P06, P07, P08, P09, P10 |
| Shared recording · ItsaDemo! | 4175/watch | 9 → 10 | 9 → 10 | Play again appeared when the video ended and restarted it by keyboard. Reopening the revoked link showed the recovery message. #076 | P10 |
| New demo | Home · New demo | 9 → 10 | 9 → 10 | The phone shortcut reached the sample heading without scrolling through the creation choices. The example was usable in a fresh workspace. #076 | P01 |
| Welcome to ItsaDemo! | Home · Welcome to ItsaDemo! | 9 → 10 | 9 → 10 | The privacy default now precedes the first choice. Personal website, sample, upload and import paths stayed distinct at phone width. #076 | P01, P02, P03, P04, P05, P06, P07, P08, P09, P10 |

### Account · 6

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Welcome back | 4175/ · login | 8 → 10 | 8 → 10 | Sign in, password recovery and the distinct Create account button fit the phone. Keyboard switching worked in both directions. #046 | P01, P02, P03, P04, P05, P06, P07, P08, P09, P10 |
| Create your account | 4175/ · signup | 9 → 10 | 8 → 9 | The first field receives focus and the local verification instructions are visible before signup. Local mail still opens separately. #063 | P01, P02, P03, P04, P05, P06, P07, P08, P09, P10 |
| Forgot password? | 4175/ · forgot | 8 → 10 | 8 → 9 | The single email field takes focus immediately. Local reset delivery still involves finding the right mail file. #046 | P10 |
| Choose a password | 4175/ · reset | 9 → 10 | 9 | The reset link focused the password field. Saving explained the next sign-in and focused email. Entering the account again is still required. #077 | P10 |
| Confirm your email | 4175/ · verify | 9 | 9 | The heading received focus and the instructions say to check the recipient. The verification page still lacks a trusted account identifier. #077 | P01, P02, P03, P04, P05, P06, P07, P08, P09, P10 |
| Verify your email | 4175/ · resend | 9 → 10 | 9 | Resend focused the retained address and showed where local verification is delivered. Reading the newest message still means switching windows. #077 | P07 |

### Sidebar · 7

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Home | /workspace · Home | 8 → 6 → 9 → 10 | 7 → 8 → 3 → 9 → 10 | Larger previews kept the edited result and original visually distinct. The reference, privacy and playback actions fit below each phone thumbnail. #078 | P01, P02, P05 |
| Applications | /workspace · Applications | 8 → 9 → 10 | 8 → 10 | Active result and counts stay legible at 360 px, including applications with no runs. List and grid return to the same result after setup. #035 #037 | P01, P06, P09 |
| Scenarios | /workspace · Scenarios | 7 → 8 → 9 | 4 → 8 → 10 | Status and step counts are visible on mobile. List and grid retain focus and selection. The batch checkbox is still small. #005 #035 | P01, P02, P08, P09, P10 |
| Recordings | /workspace · Recordings | 8 → 9 → 10 | 8 → 10 | Full thumbnails, visible access and separate touch actions. One search isolated a take among 13 and Escape cleared it. #006 #039 | P01, P02, P06, P07, P09, P10 |
| Production queue | /workspace · Queue | 8 → 9 | 6 → 9 → 5 → 8 → 4 → 8 → 5 → 9 → 10 | The same reference leads to the right take and direct actions. Phone timestamps can split before AM or PM. #002 #010 #014 #019 #039 | P01, P02, P04, P06, P09 |
| Recording devices | /workspace · Devices | 8 → 10 | 8 → 4 → 8 → 5 → 9 → 5 → 9 → 10 | The paired computer shortcut moved keyboard focus past browser setup. Pairing, dispatch and revocation worked from that section. #063 | P01, P02, P05, P06, P09 |
| Settings | /workspace · Settings | 9 → 10 | 8 → 10 | Account and workspace have clear headings. Sign out and new workspace are immediately visible at 360 px and reachable by keyboard. #036 | P01, P02, P05, P09 |

### Library panes · 6

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Overview | Applications · Overview | 8 → 10 | 8 → 10 | Application, environment and Create scenario are visible together. One action opens setup for the right website and Back recovers list focus. #035 #037 | P06, P09 |
| Environments | Applications · Environments | 8 → 9 | 8 → 10 | Edit targets are clearly separated. Add and edit keep the correct application. Short lists leave unused vertical space. #035 #037 | P05, P09 |
| Settings | Applications · Settings | 8 → 9 → 10 | 8 → 9 → 10 | Application settings opened pairing directly for an owner. Cancelling preserved the application and allowed environment editing immediately. #078 | P05, P09 |
| Overview | Scenarios · Overview | 7 → 9 → 10 | 3 → 9 → 10 | Play latest video reached a playable take from Overview. Closing review restored the scenario and the separate Videos action remained available for older takes. #078 | P02, P10 |
| Runs | Scenarios · Runs | 8 → 9 | 8 → 10 | Direct access to the matching take and a focused way back. Long time and reference lines wrap in the side panel. #035 #039 | P09 |
| Versions | Scenarios · Versions | 8 → 9 → 10 | 8 → 9 → 10 | A comparison with seven timing edits showed every changed position in order without exposing input values or website addresses. #079 | P09 |

### Scenario editor · 5

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Editor | edit · Editor | 8 → 10 | 7 → 8 → 10 | Visible seconds changed with both the 2 s preset and 500 ms entry. Script retained the exact duration. #047 | P01, P02, P03, P04, P05, P06, P08, P09 |
| Style | edit · Style | 8 → 10 | 8 → 9 | The effect count and labeled switches share one panel. Seeing the actual combined effect still takes a preview. #047 | P07 |
| Script | edit · Script | 7 → 8 → 10 | 7 → 9 | A bad action named its scene and step and selected the offending key. The author still needs to know a valid replacement. #063 | P01, P03, P06, P07, P08, P09 |
| Runs | edit · Runs | 8 → 10 | 8 → 9 | Run history names the exact step to return to. Details and step configuration remain separate. #047 | P09 |
| Videos | edit · Videos | 9 → 5 → 9 → 10 | 6 → 9 → 5 → 8 → 5 → 9 → 3 → 9 → 10 | Go to scene is beside playback actions above the video. Selecting a timestamp jumped directly to playback and kept the detailed scene list available. #079 | P01, P02, P03, P05, P09, P10 |

### Linked tab in editor · 9

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Choose a tab | tab · waiting | 8 → 9 → 10 | 7 → 8 → 9 | The website action appears above the pinning instructions. Opening the extension on the intended tab still requires the browser toolbar. #080 | P03, P05 |
| Paused | tab · paused | 8 → 10 | 8 → 9 | Capture off and the linked host are clear before Resume. Confirming private information is hidden requires the site tab. #048 | P03 |
| Capturing actions in your tab | tab · recording | 8 → 10 | 8 → 9 | The host, count and action-only state sit next to Go to tab. Watching the actions still takes a tab switch. #048 | P03 |
| Pick an element | tab · picking | 8 → 10 | 8 → 10 | Go to tab is prominent. The picker verified the target without activating it and paused afterward. #048 | P03 |
| Review captured steps | tab · review | 7 → 8 → 9 → 10 | 6 → 3 → 8 → 9 | Find empty text field focused the missing test input in a six-step capture. Position-based selectors still need human review. #080 | P03 |
| Capture off · Private sign-in | tab · Capture off · Private sign-in | 9 → 10 | 8 → 9 | The sign-in action now appears before the mobile step list. Going to the tab left capture off. Resuming still requires the extension. #081 | P03 |
| Recording video | tab · Recording video | 9 → 10 | 8 → 9 | Recording status, Watch in tab and Stop are grouped above the steps on phones. Monitoring the site still takes another tab. #081 | P03 |
| Playing in your tab | tab · Playing in your tab | 8 → 10 | 8 → 9 | Progress and the next action appear beside Stop. Watching the actual result still requires the linked tab. #048 | P03 |
| Tab linked | tab · Tab linked | 8 → 10 | 8 → 10 | The linked host and separate starting points for a step and a full run are explicit. Replay returned to the linked state. #048 | P03 |

### Browser recorder · 12

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Ready | popup.html · waiting | 8 → 9 → 10 | 8 → 9 | The popup distinguishes a matching site from a wrong tab. The user still has to change tabs and reopen the toolbar when the site is wrong. #081 | P03 |
| Recording | popup.html · recording | 9 → 10 | 8 → 9 | The REC badge explanation stays next to Pause. The popup still closes on return to the site. #064 | P03 |
| Paused | popup.html · paused | 9 → 10 | 9 | Paused explains what stays private and offers a way back to Workspace. Reopening the popup is still necessary after interacting with the page. #081 | P03 |
| Pick element | popup.html · picking | 8 → 10 | 8 → 10 | The short instructions explain the visibility check and automatic pause. Cancel stays available and the verified button did not fire. #049 | P03 |
| Linked | popup.html · ready | 8 → 10 | 8 → 10 | The status names the site and Return to Workspace leads the next actions. Disconnect is separate from running a scenario. #049 | P03 |
| Playing | popup.html · running | 8 → 10 | 8 → 9 | The popup distinguishes playback and video and shows progress. Brief steps can pass between refreshes. #049 | P03 |
| Review | popup.html · review | 8 → 10 | 8 → 10 | Return to Workspace is the single clear next action. Review leaves steps uncommitted until the user adds them. #049 | P03 |
| ItsaDemo! Scenario Recorder | extension/popup.html | 8 → 10 | 7 → 8 → 9 | One clear Workspace action and pinning instructions fit the toolbar. The user still has to find the scenario. #049 | P03 |
| Review recording · ItsaDemo! | extension/review.html | 8 → 10 | 2 → 8 → 10 | Review upload options and Back to video moved between the local player and the private render choices without submitting. #050 | P03 |
| Recording the linked tab | review.html · Recording the linked tab | 8 → 10 | 8 → 10 | Active capture has its own timer and stop instructions. The counter disappears for private sign-in and review. #050 | P03 |
| Review your recording | review.html · Review your recording | 8 → 10 | 2 → 8 → 9 | Local download and private rendering stay distinct with a route back to the player. Reviewing every option takes scrolling. #050 | P03 |
| Capture off | review.html · Capture off | 9 → 10 | 9 → 10 | Go to sign-in tab focused the linked page without starting capture. Capture off and the hidden timer remained consistent until explicit continuation. #081 | P03 |

### Workspace dialogs · 35

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Pair this browser | desk-devices · Pair this browser | 8 → 10 | 3 → 9 → 10 | Approval rules, naming guidance, field and action fit together at 360 px. Correction preserved the name and pairing persisted after reload. #011 #036 | P05 |
| Record video | desk-devices · Record video | 8 → 10 | 9 → 10 | The recommendation is distinct. With three options, the existing video button selected upload and changed the action to Choose file without submitting. #065 | P04, P05 |
| Review proposed scenario | desk-handoff · Review proposed scenario | 8 → 10 | 9 | The summary flags private sign-in and groups the ordered steps separately from the script. Long proposals still require scrolling. #065 | P03, P09 |
| Review your recording | desk-screen · Review your recording | 8 → 10 | 5 → 8 → 9 | Dimensions and size accompany the silent local video before approval. Some browsers omit the initial duration. #050 | P01 |
| Upload screen recording | desk-screen · Upload screen recording | 8 → 10 | 8 → 6 → 9 → 10 | Go to upload approval focused the unchecked consent box, preserving the decision. The private portrait video downloaded and reopened. #065 | P02, P10 |
| Pair a computer | desk-setup · Pair a computer | 8 → 9 → 10 | 8 → 9 | PowerShell and macOS or Linux produced different commands with the local origin included. The user still has to run one outside Workspace. #082 | P06 |
| Finish in the terminal | desk-setup · Finish in the terminal | 8 → 10 | 8 → 9 | The workspace and computer are named beside the copyable run command. Final confirmation happens in another window. #051 | P06 |
| New workspace | desk-setup · New workspace | 8 → 10 | 9 → 10 | One labeled field, visible name limit and clear destination. Inline correction retains the form and the full action fits at 360 px. #036 | P01, P02, P05, P09 |
| No computer online | desk-setup · No computer online | 8 → 9 → 10 | 9 | The dialog distinguishes first pairing from an offline computer. A blocked clipboard selected the run command for manual copying. Both cases still need a terminal. #082 | P06 |
| Record on a computer | desk-setup · Record on a computer | 8 → 10 | 6 → 9 | The destination hint changed with the selection and named both uploaded files. Approval still happens on the paired computer. #066 | P06 |
| Workspace storage is full | desk-setup · Workspace storage is full | 9 → 10 | 8 → 10 | The recovery path names the saved scenario. After filtering storage, Return opened that project directly. #066 | P10 |
| Recording requirements | desk-setup · Recording requirements | 8 → 9 | 8 → 10 | Show extension controls focused the right button and preserved the draft. At 360 px the heading and action each wrap to two lines. #052 | P03, P09 |
| Recording options | desk-setup · Recording options | 8 → 10 | 8 → 10 | The method list contains only recording devices. The separate missing-content action opened site settings directly. #052 | P09 |
| Record in the cloud | desk-setup · Record in the cloud | 8 → 10 | 5 → 9 → 10 | Step count matched the editor and the cloud start cost was visible before the separate approval. Continuing without approval submitted no job. #067 | P04 |
| Record on this device | desk-website · Record on this device | 7 → 9 → 10 | 4 → 9 → 10 | The preview enlarged and fit again. Changing tabs stopped the old stream, and the approved replacement produced a private MP4. #083 | P01 |
| Edit environment | desk · Edit environment | 8 → 9 → 10 | 9 → 10 | A 44 px edit control opens a focused form. The fixed site is separate from the editable name and environment. The changed stage persisted in detail. #035 #037 | P05, P09 |
| Add environment | desk · Add environment | 9 → 10 | 9 → 10 | Fixed application is distinct. Duplicate recovery, saved Staging label and prefilled checkout page passed in the isolated test. #037 | P09 |
| Add application | desk · Add application | 8 → 10 | 8 → 10 | The live hint shows the exact site to save. Pasting a product page carries it to the next scenario and invalid entries are correctable in place. #037 | P06, P09 |
| Capture my actions | desk · Capture my actions | 8 → 10 | 8 → 9 | The capture form explains review and that no video is being recorded. Linking the application tab remains a separate step. #052 | P03 |
| Record my website | desk · Record my website | 9 → 10 | 8 → 9 → 10 | Typing a site without a scheme previewed its hostname as the default demo name. Invalid credentials were rejected before saving. #083 | P01, P05 |
| New scenario | desk · New scenario | 8 → 9 → 10 | 8 → 10 | Application and Starting page now have distinct labels. Cross-site correction, a blank draft and a prefilled page each worked without leaving the form. #037 | P06, P09 |
| Import scenario | desk · Import scenario | 8 → 10 | 8 → 5 → 9 → 10 | The destination, site, counts and action summary fit without exposing typed values. ZIP and malformed file errors recover in place before import. #018 #038 | P04, P08, P09 |
| Sign in privately | desk · Sign in privately | 9 → 10 | 8 → 9 | The summary gives the blocked count and confirms no job started. A single selector replaced repeated instructions. Each session still needs a separate sign-in. #084 | P03, P09 |
| Recording setup needed | desk · Recording setup needed | 8 → 10 | 8 → 10 | Both selection orders exposed every blocked scenario and its remedy. The user can choose which to fix before jobs start. #052 | P03, P09 |
| Combine videos | desk · Combine videos | 8 → 9 → 10 | 5 → 8 → 9 | The selected scenario shows available footage and total time. An ordered command example helps, but combining different scenarios still takes a terminal. #084 | P09 |
| Capture actions in the cloud? | scenario-editor · Capture actions in the cloud? | 8 → 10 | 9 | The site, time limit, cost and no-video scope stand out. Reviewing actions individually still takes time. #067 | P09 |
| Open live browser? | scenario-editor · Open live browser? | 8 → 10 | 9 → 10 | The summary gives the origin, duration and cost in one glance. Cancel exited without opening a browser or spending a start. #067 | P09 |
| Add scene | scenario-editor · Add scene | 9 → 10 | 9 → 10 | The form rejected a blank name, hid wait duration for a click and created a 2.5 second wait in one submission. Undo removed it. #084 | P09 |
| Add step | scenario-editor · Add step | 8 → 10 | 8 → 10 | The dialog names the insertion point, uses field labels for text entry and retains values across action changes. The configured step appeared in place. #047 | P09 |
| Connect the browser extension | tab-authoring · Connect the browser extension | 7 → 9 | 4 → 8 → 9 | Retry and refresh instructions appear once. A missing extension still requires a store search and potentially a refresh. #084 | P09 |
| Storage & trash | desk · #storage-panel | 8 → 10 | 8 → 5 → 9 | Usage, retention and the two file counts are grouped above the list. Comparing file sizes still involves scanning rows. #068 | P01, P10 |
| Site connections | desk · #resource-panel | 8 → 9 → 10 | 8 → 9 | The form distinguished an invalid page path from the exact site that would be allowed. Identifying an unfamiliar service still needs help. #085 | P09 |
| Private sign-in | desk · #private-panel | 8 → 9 → 10 | 8 → 9 | Find selected field recentered the highlight and restored text focus. The fixture completed sign-in with no private frames. On-screen keyboards on physical phones remain unverified. #085 | P04 |
| Videos | Show files · stored-videos | 8 → 10 | 8 → 5 → 9 | A labeled filter and result count made an empty result recoverable. Search is limited to the current page. #068 | P01, P10 |
| Trash | Show files · trashed-videos | 8 → 10 | 9 → 10 | Restore is the visible recovery action. Delete forever required opening More actions. The restored recording stayed private. #068 | P10 |

### Video and brand tools · 20

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Video assembly / Edit video | tools · #assembly | 8 → 5 → 8 → 3 → 9 | 7 → 5 → 7 → 4 → 8 → 10 | Entering 2.5 source seconds selected frame 75 directly. The phone timeline and numeric controls still compete for space. #069 | P01, P02, P07 |
| Replace footage | tools · #swap | 8 → 10 | 8 → 10 | Both frame previews are labeled. Source and timing shortcuts returned focus to the chosen controls without replacing the clip. #054 | P08 |
| Preview cut | tools · #swap-screen | 9 → 10 | 8 → 9 | Play replacement only returned to a playable clip while the full preview was preparing. Checking the complete cut still takes a render. #069 | P08 |
| Saved cuts | tools · #saved-cuts | 8 → 10 | 8 → 10 | Preview and Use chapter are visible on a closed cut. Both opened the correct tools without expanding comparison details. #054 | P08 |
| Preview cut | tools · #cut-playback | 8 → 10 | 8 → 9 | The visible elapsed counter cleared once the movie loaded. Time remaining is unknown. #054 | P08 |
| Edit chapters | tools · #chapter-selection | 8 → 10 | 9 → 10 | Review order moved focus to the proposed chapter list. It was possible to check the result and close without applying edits. #069 | P08 |
| Use chapter | tools · #chapter-reuse | 8 → 10 | 8 → 10 | Source and destination are shown together above insertion. Reuse, undo and restored chapter order passed. #054 | P08 |
| Importing MP4 | tools · #cut-importing | 9 → 10 | 8 → 9 | The import names the current stage alongside size and elapsed time. The clip was added and undone. Time remaining within a stage is still unknown. #086 | P08 |
| Privacy masks | tools · #masks | 8 → 10 | 7 → 9 | Boundary controls went to frames 194 and 389 exactly. Following a moving subject still requires manual adjustments. #070 | P07 |
| Brands / Workspace brands | tools · #brands | 8 → 10 | 7 → 9 → 10 | Both Harbour matches fit on a phone. Escape cleared the empty search without closing the brand editor. #070 | P02, P07, P08 |
| Chapters | Assembly controls · mix-chapters | 8 → 10 | 7 → 9 → 10 | Find selected chapter moved focus straight to the active row. It stayed identifiable in the narrow layout. #071 | P01, P02, P07, P08 |
| Camera | Assembly controls · cam-tab | 8 → 10 | 7 → 8 → 9 | One-pixel moves sit next to the framing overview and preserve undo. The full preview is separate on a phone. #055 | P07, P08 |
| Overlays | Assembly controls · ann-tab | 8 → 10 | 7 → 8 → 9 | The selected overlay has dedicated movement buttons and undo. Resizing nearby handles can still require precision. #055 | P07, P08 |
| Captions | Assembly controls · cap-tab | 8 → 10 | 8 → 10 | The phone panel separates adding from importing. Back to preview returned focus directly and the active tab survived the round trip. #055 | P01, P02, P07 |
| Audio mix | Assembly controls · mix-tab | 8 → 10 | 8 → 10 | Voiceover and music remain distinct. The preview shortcut returned to playback without searching past the timeline. #055 | P07 |
| Saved cut | Preview version · playback-saved | 9 → 10 | 8 → 9 | The chapter selector is legible during preparation. Playback opened at chapter two and stepped forward, but the render still delays inspection. #071 | P08 |
| Current edit | Preview version · playback-current | 9 → 10 | 9 → 10 | The matched time appears beside the comparison controls above the player. Switching to the current edit matched footage at 0:00.03. #086 | P08 |
| Intro | Preview card · intro | 8 → 10 | 8 → 9 | Enlarge and Fit make the opening title readable. Long titles require horizontal panning at high zoom. #056 | P07 |
| Frame | Preview card · frame | 8 → 10 | 8 → 9 | The frame can be inspected with keyboard or touch and reset in one action. Magnified edges still need panning. #056 | P07 |
| Outro | Preview card · outro | 8 → 10 | 8 → 10 | The centered closing mark stayed visible when enlarged. Fit restored the complete card in one action. #056 | P07 |

### Playback · 2

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Depends on the open recording | review · #review-title | 8 → 4 → 9 → 10 | 7 → 9 → 5 → 9 → 10 | Download and share moved focus directly to the MP4 from the review header. The phone layout leaves a full row for the shortcut and preserves the title. #086 | P01, P02, P03, P04, P05, P07, P09, P10 |
| Masked copy | review · #masked-title | 8 → 10 | 8 → 10 | The silent copy is clearly labeled. Both mask boundaries were reachable and the downloaded MP4 replayed independently. #057 | P07 |

### CLI checkpoints · 3

| Screen | Key | Design | Ease | Gap to 10 | Persona |
| --- | --- | --- | --- | --- | --- |
| Stop at the permissions screen | checkpoint · Stop at the permissions screen | 8 → 9 → 10 | 8 → 9 → 10 | The choice to return automatically is visible before sign-in and starts unchecked. The fixture honored the selection while keeping recording paused. #087 | P06 |
| Sign in privately | checkpoint · Sign in privately | 9 → 10 | 8 → 9 | After a stable match the opted-in controls came forward with capture still off. A missed match still requires finding the controls manually. #087 | P06 |
| ItsaDemo stopped the return | checkpoint · ItsaDemo stopped the return | 8 → 10 | 8 → 10 | The recovery screen distinguishes app-only footage from permissions. Save and discard produced separate, verified outcomes. #058 | P06 |
