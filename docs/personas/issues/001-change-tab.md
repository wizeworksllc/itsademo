# 001 — I chose the wrong tab and cannot change it from the preview

**Status:** fixed
**Severity:** major
**Found by:** P01 · Fieldnotes Training · act 4
**Surface:** Record on this device
**Filed:** 2026-12-20
**Fixed:** 2026-12-20
**Confirmed by:** Selected Forma, then Change tab and the guide on the same saved scenario. The original stream ended and the guide alone was recorded.
**Blocked on:** —

## What happened

In Chrome 159 on 97f4eff, previewing Forma instead of the recorder guide offered only Record 10 seconds or Cancel. The two pages have the same host. Cancel exits to the editor. See wrong-1440l.jpg and wrong-360d.jpg in the private P01 folder.

## Expected and reproduction

Save the 10-second guide scenario, choose a different website tab and check the preview. The user should be able to stop sharing it and select another without leaving setup. Otherwise a novice risks filming the wrong tab or abandoning the job.

## Where it lives

The live preview in platform/desk-website.mjs hides the preparation panel and has no path back to it until the stream ends.

## Fix and regression

The preview now releases its stream and reopens the chooser in a single gesture. The button is hidden during recording. Reconfirmed with a second real stream in the disposable onboarding test and a separate canceled chooser.

## Rating effect

Record on this device · Ease 4 → 9, Design 7 → 9. See [screen ratings](../rating.md).
