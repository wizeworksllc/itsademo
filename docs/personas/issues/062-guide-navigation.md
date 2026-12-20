# 062 — Finding instructions at the moment of need

**Status** Improved and retested locally on December 20, 2026

**Journey** P01, P08 · local changes on 32b9588 · web/public/index, site and guide pages

**Severity** Minor usability issue

## Task and expected behavior

Start at port 4174. Inspect the local account destination, use the keyboard to jump to CLI validation, then copy the sample into an isolated clipboard. Tap every topic and check the selected heading. The recorder route is a written guide. The earlier player observation belongs to the embed.

## Observations and confirmation

| Screen | Previous design / ease and friction | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 7. 4174/ | 9/8 · Strong CTA. Development destination needs the documented bridge. | The labeled local Workspace link points straight to the account service. No port lookup is needed. | 10/10 | `b07` |
| 8. 4174/your-ai | 9/8 · Clear ownership of assistant choice. Practical examples further down. | The example is reachable from the introduction and one keyboard action copied the complete three-scene request. | 10/10 | `b08` |
| 9. 4174/recording-storage | 9/8 · Trash and storage separated. Detailed recovery guidance takes scrolling. | Named recovery links reached the matching sections by touch and keyboard. Restore and freeing space have separate targets. | 10/10 | `b09` |
| 10. 4174/recorder | 9/8 · Clear steps versus video distinction. Desktop body text needs zoom on a phone-sized player. | Topic links separate action capture from video and lead directly to the relevant instructions on a phone. | 10/10 | `b10` |
| 11. 4174/recorder-privacy | 9/8 · Readable data boundaries. Long single column on small screens. | Privacy topics fit at phone width. Each link landed on its heading, including the removal instructions. | 10/10 | `b11` |
| 12. site · #guide | 8/9 · One copy per command with the current export path. Terminal required. #029 | The guide focuses the validation command directly. Running it still requires switching to a terminal. | 10/9 | `b12` |

**Reproduction** P01/s-b42.mjs. The [retest log](../remaining-eights.md) covers devices, local paths and limits.
