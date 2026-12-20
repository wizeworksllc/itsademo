# Retesting the 55 screens previously rated 8/8

December 20, 2026 · local work on 32b9588 · Chrome and Chromium

**26 of 55 cleared the target.** This is an internal design and ease assessment. We tracked the original 55 screens through each retest. Screen 34 changed its heading from Open scenario to Recording requirements. The [register](rating.md) retains the score history. A 9 on either axis still falls short.

| Design / ease | Screens |
| --- | ---: |
| 10/10 | 26 |
| 10/9 | 19 |
| 9/10 | 1 |
| 9/9 | 9 |

## Evidence and limits

These are repeat checks of specific tasks from the existing persona journeys. Timing and assistance for complete journeys remain in the earlier logs. The runs exercised the local preview on 4174, Workspace on 4175 and isolated temporary services for account, pairing, extension, recording and checkpoint tests. Local fixtures covered the provider and sign-in flows. No production changes, real grants or external sends.

Screenshots stay in the ignored `recordings/personas/screens/` directory. Append `-1440l.jpg`, `-1440d.jpg`, `-360l.jpg` or `-360d.jpg` to an evidence name. These represent 1440 × 900 and 360 × 780 with light and dark system preferences. The product uses a fixed light palette. The popup also has 330 px captures. Tests used keyboard and emulated touch. The phone checks did not use physical devices. Credential fields and private link controls are masked.

Local scripts named in each issue live under `recordings/personas/` in the relevant persona or screens folder. The scripts use local profiles and disposable records. Keep those outside source control. Permanent checks live in `platform/` and `web/qa/`. Recheck scores against the same tasks after a release. Local results do not establish store availability or the behavior of an installed production extension.

The extension test recorded the fixture, paused for private sign-in, rendered privately and reopened the verified recording for editing. P07 downloaded and independently replayed `recordings/personas/P07/bounds53.mp4` after checking frames 194 and 389. Camera and overlay tests count the fixed corner watermark separately from moving artwork so the badge cannot satisfy a timing check.

## Fixes and checks

| Issue | Area | Screen numbers |
| --- | --- | --- |
| [041](issues/041-sample-navigation.md) | Sample and script navigation | 1, 7, 8 |
| [042](issues/042-draft-comparison.md) | Version history and comparisons | 2, 4 |
| [043](issues/043-share-choices.md) | Sharing and viewer titles | 3, 9 |
| [044](issues/044-local-handoff.md) | Recording commands and take navigation | 5, 6 |
| [045](issues/045-missing-content.md) | Missing website content | 10, 40 |
| [046](issues/046-account-entry.md) | Sign-in and password reset | 11, 12 |
| [047](issues/047-scenario-input.md) | Scenario timing, effects and step creation | 13, 14, 15, 39 |
| [048](issues/048-linked-steps.md) | Linked tab capture and replay | 16, 17, 18, 19, 20, 21 |
| [049](issues/049-toolbar-state.md) | Toolbar state and next action | 22, 23, 24, 25, 26, 27 |
| [050](issues/050-capture-review.md) | Capture status, review and upload | 28, 29, 30, 31 |
| [051](issues/051-pair-commands.md) | Computer pairing and terminal instructions | 32, 33 |
| [052](issues/052-recording-route.md) | Choosing a recording method | 34, 35, 36, 37, 38 |
| [053](issues/053-private-focus.md) | Private field visibility after resizing | 41 |
| [054](issues/054-cut-navigation.md) | Replace, preview and reuse footage | 42, 43, 44, 45 |
| [055](issues/055-timeline-tools.md) | Precise editing and returning to the preview | 46, 47, 48, 49 |
| [056](issues/056-brand-magnification.md) | Inspecting brand cards | 50, 51, 52 |
| [057](issues/057-mask-boundaries.md) | Checking a masked copy | 53 |
| [058](issues/058-checkpoint-return.md) | Permissions and early return | 54, 55 |

## Individual results

| No. | Register key | Design / ease | Issue | Evidence |
| --- | --- | --- | --- | --- |
| 1 | local · #large-view | 10/10 | [041](issues/041-sample-navigation.md) | `pass01` |
| 2 | local · #history | 9/9 | [042](issues/042-draft-comparison.md) | `pass02` |
| 3 | local · #share | 10/10 | [043](issues/043-share-choices.md) | `pass03` |
| 4 | local · #comparison | 10/10 | [042](issues/042-draft-comparison.md) | `pass04` |
| 5 | local · #handoff | 10/9 | [044](issues/044-local-handoff.md) | `pass05` |
| 6 | local · #review | 10/10 | [044](issues/044-local-handoff.md) | `pass06` |
| 7 | Viewer · preview | 10/9 | [041](issues/041-sample-navigation.md) | `pass07` |
| 8 | Viewer · script | 10/10 | [041](issues/041-sample-navigation.md) | `pass08` |
| 9 | Link type · share-review | 10/10 | [043](issues/043-share-choices.md) | `pass09` |
| 10 | 4174/site-connections | 9/9 | [045](issues/045-missing-content.md) | `pass10` |
| 11 | 4175/ · login | 10/10 | [046](issues/046-account-entry.md) | `pass11` |
| 12 | 4175/ · forgot | 10/9 | [046](issues/046-account-entry.md) | `pass12` |
| 13 | edit · Editor | 10/10 | [047](issues/047-scenario-input.md) | `pass13` |
| 14 | edit · Style | 10/9 | [047](issues/047-scenario-input.md) | `pass14` |
| 15 | edit · Runs | 10/9 | [047](issues/047-scenario-input.md) | `pass15` |
| 16 | tab · paused | 10/9 | [048](issues/048-linked-steps.md) | `low-pass16` |
| 17 | tab · recording | 10/9 | [048](issues/048-linked-steps.md) | `low-pass17` |
| 18 | tab · picking | 10/10 | [048](issues/048-linked-steps.md) | `low-23` |
| 19 | tab · review | 9/9 | [048](issues/048-linked-steps.md) | `low-31review` |
| 20 | tab · Playing in your tab | 10/9 | [048](issues/048-linked-steps.md) | `low-25` |
| 21 | tab · Tab linked | 10/10 | [048](issues/048-linked-steps.md) | `low-pass21` |
| 22 | popup.html · waiting | 9/9 | [049](issues/049-toolbar-state.md) | `low-26` |
| 23 | popup.html · picking | 10/10 | [049](issues/049-toolbar-state.md) | `low-29` |
| 24 | popup.html · ready | 10/10 | [049](issues/049-toolbar-state.md) | `low-30` |
| 25 | popup.html · running | 10/9 | [049](issues/049-toolbar-state.md) | `low-31` |
| 26 | popup.html · review | 10/10 | [049](issues/049-toolbar-state.md) | `low-32` |
| 27 | extension/popup.html | 10/9 | [049](issues/049-toolbar-state.md) | `low-31idle` |
| 28 | extension/review.html | 10/10 | [050](issues/050-capture-review.md) | `low-pass28` |
| 29 | review.html · Recording the linked tab | 10/10 | [050](issues/050-capture-review.md) | `low-34` |
| 30 | review.html · Review your recording | 10/9 | [050](issues/050-capture-review.md) | `low-pass30` |
| 31 | desk-screen · Review your recording | 10/9 | [050](issues/050-capture-review.md) | `pass31` |
| 32 | desk-setup · Pair a computer | 9/9 | [051](issues/051-pair-commands.md) | `pass32` |
| 33 | desk-setup · Finish in the terminal | 10/9 | [051](issues/051-pair-commands.md) | `pass33` |
| 34 | desk-setup · Recording requirements | 9/10 | [052](issues/052-recording-route.md) | `pass34` |
| 35 | desk-setup · Recording options | 10/10 | [052](issues/052-recording-route.md) | `pass35` |
| 36 | desk · Capture my actions | 10/9 | [052](issues/052-recording-route.md) | `pass36` |
| 37 | desk · Recording setup needed | 10/10 | [052](issues/052-recording-route.md) | `pass37a` |
| 38 | desk · Combine videos | 9/9 | [052](issues/052-recording-route.md) | `pass38` |
| 39 | scenario-editor · Add step | 10/10 | [047](issues/047-scenario-input.md) | `pass39` |
| 40 | desk · #resource-panel | 9/9 | [045](issues/045-missing-content.md) | `pass40` |
| 41 | desk · #private-panel | 9/9 | [053](issues/053-private-focus.md) | `pass41` |
| 42 | tools · #swap | 10/10 | [054](issues/054-cut-navigation.md) | `pass42` |
| 43 | tools · #saved-cuts | 10/10 | [054](issues/054-cut-navigation.md) | `pass43` |
| 44 | tools · #cut-playback | 10/9 | [054](issues/054-cut-navigation.md) | `pass44` |
| 45 | tools · #chapter-reuse | 10/10 | [054](issues/054-cut-navigation.md) | `pass45` |
| 46 | Assembly controls · cam-tab | 10/9 | [055](issues/055-timeline-tools.md) | `pass46` |
| 47 | Assembly controls · ann-tab | 10/9 | [055](issues/055-timeline-tools.md) | `pass47` |
| 48 | Assembly controls · cap-tab | 10/10 | [055](issues/055-timeline-tools.md) | `pass48` |
| 49 | Assembly controls · mix-tab | 10/10 | [055](issues/055-timeline-tools.md) | `pass49` |
| 50 | Preview card · intro | 10/9 | [056](issues/056-brand-magnification.md) | `pass50` |
| 51 | Preview card · frame | 10/9 | [056](issues/056-brand-magnification.md) | `pass51` |
| 52 | Preview card · outro | 10/10 | [056](issues/056-brand-magnification.md) | `pass52` |
| 53 | review · #masked-title | 10/10 | [057](issues/057-mask-boundaries.md) | `pass53` |
| 54 | checkpoint · Stop at the permissions screen | 9/9 | [058](issues/058-checkpoint-return.md) | `57` |
| 55 | checkpoint · ItsaDemo stopped the return | 10/10 | [058](issues/058-checkpoint-return.md) | `59` |
