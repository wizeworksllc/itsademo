# Lowest-rated screen follow-up

December 20, 2026 · base 32b9588 · Windows · Chromium

## Live release

[PR 33](https://github.com/wizeworksllc/itsademo/pull/33) merged after the [external connectivity check](https://github.com/wizeworksllc/itsademo/actions/runs/50674793919), image builds and code checks passed. [Deployment 50675003469](https://github.com/wizeworksllc/itsademo/actions/runs/50675003469) rolled out all four workloads. The post-release check fetched the public home page, followed the expected sign-in redirects, received 204 from both health endpoints, and compared all five selected public Workspace assets with the release. The browser installation guide is in those files. Recording counts apply to the local CLI library.

The owner confirmed normal browser access. The dedicated automated browser still failed before receiving a certificate even at the full test workspace link. The browser helper was disconnected. Signed-in production checks of Queue, Devices and upload validation remain unverified. No network or certificate settings changed. The new public check runs after deployment and can be run independently from GitHub Actions.

## Local changes after that release

Selected all existing rows with a latest design or ease score under 8. The [register](rating.md) preserves the old scores. The additional dialog brings the total from 132 to 133. These are internal assessments based on the observed flows. They do not measure real customer satisfaction.

| Issue | Screens | Confirmation |
| --- | --- | --- |
| [028](issues/028-local-viewer.md) | Local workspace, sample, generated script, new expanded viewer | P01 and P08 checked the local storage message, zoom, wrapped script, keyboard exit and return to Record. |
| [029](issues/029-guide.md) | CLI guide | P08 verified four separate commands against an isolated copy target. |
| [030](issues/030-script-position.md) | Workspace script | P09 repaired a missing brace at line 86 and recovered identical JSON. |
| [031](issues/031-tab-review.md) | Extension idle, waiting and review | P03 used an unpacked extension in a disposable profile. The Workspace received selectors while typed input stayed private. |
| [032](issues/032-mobile-edit.md) | Chapters, Camera and Overlays | P07 and P08 checked both editors, jumps, preview panning and dragging a single endpoint. |
| [033](issues/033-mask-split.md) | Privacy masks | P07 rendered a split mask, reopened each range and played the independent movie. |
| [034](issues/034-identity.md) | Brand tools | P07 reached identity by touch and returned to preview by keyboard. Long brand names wrap on desktop. |

## Above 9 for both design and ease

The first 133 screens had 65 scores of 8 on both axes, 49 with an 8 and a 9, and 19 with two 9s. The new goal requires two 10s. Add environment now has its own title and rating. The [register](rating.md) calculates progress from the last observation on each axis.

| Issue | What changed | How to repeat the check |
| --- | --- | --- |
| [035](issues/035-library-navigation.md) | List and grid selection, mobile counts and navigation | Tap a lower row at 360 px. Check that actions are visible. Go back by keyboard and check focus, filters and batch selection. |
| [036](issues/036-workspace-context.md) | Account placement, workspace identity and naming | Find Sign out on entry, try a blank name and check the browser name guidance before typing. |
| [037](issues/037-starting-page.md) | Site setup and the first scenario | Paste a product page, check the saved site and start a scenario. Check a different host, a duplicate site and the blank option. |
| [038](issues/038-import-preview.md) | Import preview and file recovery | Replace a broken file with a valid one. Check the host and action counts. A subsequent invalid selection must clear the preview. |
| [039](issues/039-take-identification.md) | Recording references and playback controls | Match the same reference across Queue, Runs, Videos and Recordings. Search among similar takes and clear the search. |
| [040](issues/040-compare-versions.md) | Comparison before restore | Change timing, compare the saved versions in place, then open the earlier draft and check that saving is still a separate choice. |

## Evidence and limits

Local evidence stays under the ignored `recordings/personas/` directory. See the issue files for the image names and `P07/Harbour-split.mp4` for the masked movie. The viewport comparisons used 1440 × 900 and 360 × 780, with light and dark preferences and the product's fixed light palette. Popup checks also used 330 px. Touch input was emulated. The changes above are local and have no store submission. No new external publishing, customer jobs or cloud uploads were performed in this pass.

The Workspace, recovery, extension, local take and mask tests passed. New checks cover selector names and the absence of typed data, keyboard error positioning, the expanded viewer, authored step counts, continuous mask ranges and independent geometry. Re-run the inventory after any dialog change.
