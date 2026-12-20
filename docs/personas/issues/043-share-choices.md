# 043 — Sharing and viewer titles

**Status** Improved and retested locally on December 20, 2026

**Journey** P08 · usability · local changes on 32b9588 · web/public/share.mjs

**Severity** Minor usability issue

## Expected outcome

See the recording and recipient title before making a link to avoid sharing the wrong take.

## Check

Open Share on an approved take. Switch to private review, edit the recipient title, create a local link and check access and revocation.

## Results

| Screen | Original observation at 8/8 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 3. local · #share | Link purpose is explicit. Several optional fields precede creation. | The only available take now wraps in full. The title preview, expiration and Create link fit the phone without opening optional settings. | 10/10 | `pass03` |
| 9. Link type · share-review | Review purpose visible. Recipient label takes a second look. | Private review has a distinct selected tab. Editing the title immediately changed the recipient preview. | 10/10 | `pass09` |

**Reproduction** s-one9plus.mjs and web/qa/sharing.mjs. The [retest log](../eight-by-eight.md) lists paths, viewport checks and limits.
