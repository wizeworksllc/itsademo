# Retesting the 40 screens previously rated 9/9

December 20, 2026 · local changes on 32b9588 · Chrome and Chromium

**19 of 40 cleared the target.** Another 19 reached 10 for design and 9 for ease. Two remained at 9/9. The [register](rating.md) preserves earlier scores. We retained the same whole-number rubric used in the [previous pass](remaining-eights.md). A passing browser test alone cannot establish exceptional usability.

## What held the remaining screens back

- Email verification still relies on checking the recipient of the email. The link screen does not have a verified identifier to display. We kept the verification decision explicit.
- Extension setup still involves finding the listing in the store. Checking the current browser profile again may require a refresh.
- The 19 other screens still require a handoff, judgment or waiting. Examples include running a terminal command, confirming a service domain and waiting for the editing copy to finish.

## Evidence and limits

The issues describe each repeat task, the starting gap and the reason for each score. The local evidence folder is `recordings/personas/screens/`. Append `-1440l.jpg`, `-1440d.jpg`, `-360l.jpg` or `-360d.jpg` to each stem for 1440 × 900 and 360 × 780 under light and dark system preferences. The product uses a fixed light palette. The 40 screens have 160 primary screenshots plus 20 images of additional states. The popup was also checked at 330 px. The waiting popup image shows a mismatched tab. The extension check also exercised the matching tab before starting capture.

The repeat scripts are under `recordings/personas/` unless a repository path is given. Profiles, private links, local mail, recordings and screenshots stay outside Git. The account exercise used disposable local mail. The imported Atlas file was validated and cancelled before saving a duplicate. A local test recording was made accessible by link, replayed in an isolated browser, then returned to private and checked after revocation. The linked extension recorded the controlled shop with a private pause. The CLI checkpoint used test providers. Its optional return to the control tab never authorizes capture or provider consent.

**Not checked** Physical devices and their on-screen keyboards, delivery to a real inbox, live provider approval, external cloud runs and the published extension. These are internal assessments using keyboard and emulated touch across the tasks. The local shell options were checked as command text. Pairing and revocation used a test computer. The runs did not time an unaided customer journey.

## Individual results

| # | Screen | Design / ease | Issue | Evidence |
| ---: | --- | --- | --- | --- |
| 1 | 4174/watch | 10/10 | [073](issues/073-review-transfer.md) | `n01` |
| 2 | 4174/workspace | 10/9 | [073](issues/073-review-transfer.md) | `n02`, `n02preview` |
| 3 | local · #history | 10/10 | [074](issues/074-takes-instructions.md) | `n03` |
| 4 | local · #capture | 10/10 | [074](issues/074-takes-instructions.md) | `n04` |
| 5 | Review details · show-run | 10/9 | [074](issues/074-takes-instructions.md) | `n05` |
| 6 | 4174/site-connections | 10/9 | [075](issues/075-sample-services.md) | `n06` |
| 7 | 4175/workspace | 10/10 | [076](issues/076-workspace-entry-points.md) | `n07` |
| 8 | 4175/watch | 10/10 | [076](issues/076-workspace-entry-points.md) | `n08` |
| 9 | Home · New demo | 10/10 | [076](issues/076-workspace-entry-points.md) | `n09` |
| 10 | Home · Welcome to ItsaDemo! | 10/10 | [076](issues/076-workspace-entry-points.md) | `n10` |
| 11 | 4175/ · reset | 10/9 | [077](issues/077-account-link-focus.md) | `n11` |
| 12 | 4175/ · verify | 9/9 | [077](issues/077-account-link-focus.md) | `n12` |
| 13 | 4175/ · resend | 10/9 | [077](issues/077-account-link-focus.md) | `n13` |
| 14 | /workspace · Home | 10/10 | [078](issues/078-home-and-overview.md) | `n14` |
| 15 | Applications · Settings | 10/10 | [078](issues/078-home-and-overview.md) | `n15` |
| 16 | Scenarios · Overview | 10/10 | [078](issues/078-home-and-overview.md) | `n16`, `n16open` |
| 17 | Scenarios · Versions | 10/10 | [079](issues/079-long-comparisons.md) | `n17`, `n17all` |
| 18 | edit · Videos | 10/10 | [079](issues/079-long-comparisons.md) | `n18` |
| 19 | tab · waiting | 10/9 | [080](issues/080-captured-inputs.md) | `nx-31wait` |
| 20 | tab · review | 10/9 | [080](issues/080-captured-inputs.md) | `nx-31review` |
| 21 | tab · Capture off · Private sign-in | 10/9 | [081](issues/081-private-tab-controls.md) | `nx-private` |
| 22 | tab · Recording video | 10/9 | [081](issues/081-private-tab-controls.md) | `nx-24` |
| 23 | popup.html · waiting | 10/9 | [081](issues/081-private-tab-controls.md) | `nx-26` |
| 24 | popup.html · paused | 10/9 | [081](issues/081-private-tab-controls.md) | `nx-28` |
| 25 | review.html · Capture off | 10/10 | [081](issues/081-private-tab-controls.md) | `nx-35` |
| 26 | desk-setup · Pair a computer | 10/9 | [082](issues/082-terminal-pairing.md) | `n26` |
| 27 | desk-setup · No computer online | 10/9 | [082](issues/082-terminal-pairing.md) | `n27`, `n27offline` |
| 28 | desk-website · Record on this device | 10/10 | [083](issues/083-choose-tab.md) | `n28` |
| 29 | desk · Record my website | 10/10 | [083](issues/083-choose-tab.md) | `n29` |
| 30 | desk · Sign in privately | 10/9 | [084](issues/084-scenario-choices.md) | `n30` |
| 31 | desk · Combine videos | 10/9 | [084](issues/084-scenario-choices.md) | `n31` |
| 32 | scenario-editor · Add scene | 10/10 | [084](issues/084-scenario-choices.md) | `n32` |
| 33 | tab-authoring · Connect the browser extension | 9/9 | [084](issues/084-scenario-choices.md) | `n33` |
| 34 | desk · #resource-panel | 10/9 | [085](issues/085-preview-controls.md) | `n34` |
| 35 | desk · #private-panel | 10/9 | [085](issues/085-preview-controls.md) | `n35` |
| 36 | tools · #cut-importing | 10/9 | [086](issues/086-editing-progress.md) | `n36` |
| 37 | Preview version · playback-current | 10/10 | [086](issues/086-editing-progress.md) | `n37` |
| 38 | review · #review-title | 10/10 | [086](issues/086-editing-progress.md) | `n38` |
| 39 | checkpoint · Stop at the permissions screen | 10/10 | [087](issues/087-checkpoint-focus.md) | `n39` |
| 40 | checkpoint · Sign in privately | 10/9 | [087](issues/087-checkpoint-focus.md) | `n40`, `n40ready` |
