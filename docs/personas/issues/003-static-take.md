# 003 — My four-second recording ends almost a second early

**Status:** fixed
**Severity:** major
**Found by:** P01 · controlled Orchard account · act 7
**Surface:** Record on this device and Review your recording
**Filed:** 2026-12-20
**Fixed:** 2026-12-20
**Confirmed by:** Repeated Orchard on the same motionless guide. The preview played for 3.900 s. Nia’s ten-second repeat reached 10.010 s. Both checks were discarded before upload.
**Blocked on:** —

## What happened

A four-second static shot of the recorder guide produced 3.133 s after upload. Repeating it in Chrome 159 without scrolling yielded 3.116 s in the device preview. The missing time preceded processing. A one-second hold could become too short to watch.

## Reproduce and expected result

Reopen Orchard night shift, share the guide tab, leave it still for the full four seconds and play to the end. A static page should keep the same hold as a moving one within a small frame tolerance.

## Fix and regression

Request at least 15 fps after validating the selected tab in platform/desk-website.mjs. Keep the original stream if the browser cannot honor the minimum. Verify stream ownership after the asynchronous update. The regression uses a static tab and a 0.25 s tolerance on the downloaded three-second file. The moving ten-second take also remains playable.

## Rating effect

Review your recording · Ease 5 → 8. See [screen ratings](../rating.md).
