# 050 — Capture status, review and upload

**Status** Improved and retested locally on December 20, 2026

**Journey** P03, P01 · usability · local changes on 32b9588 · extension/review.js and platform/desk-screen.mjs

**Severity** Minor usability issue

## Expected outcome

Know when recording is active and inspect the file before approving any upload.

## Check

Run a private checkpoint between visible color frames. Verify the timer hides, sign-in frames stay absent, then move between video and private upload. Check the separate local screen video metadata, review and download.

## Results

| Screen | Original observation at 8/8 | Retest and remaining gap | Design / ease | Evidence |
| --- | --- | --- | --- | --- |
| 28. extension/review.html | Static end restored. Scroll to approve. #008 | Review upload options and Back to video moved between the local player and the private render choices without submitting. | 10/10 | `low-pass28` |
| 29. review.html · Recording the linked tab | Names the captured tab. Limited context while waiting. | Active capture has its own timer and stop instructions. The counter disappears for private sign-in and review. | 10/10 | `low-34` |
| 30. review.html · Review your recording | Full hold visible in marked and rendered output. Long form. #008 | Local download and private rendering stay distinct with a route back to the player. Reviewing every option takes scrolling. | 10/9 | `low-pass30` |
| 31. desk-screen · Review your recording | Static holds recovered. Browser support affects exact duration. #003 | Dimensions and size accompany the silent local video before approval. Some browsers omit the initial duration. | 10/9 | `pass31` |

**Reproduction** screens/passExt.mjs, screens/on55.mjs and platform/onboarding-check.mjs. The [retest log](../eight-by-eight.md) lists paths, viewport checks and limits.
