# 004 — My ten seconds became 10000 in the editor

**Status:** fixed
**Severity:** minor
**Found by:** P01 · Fieldnotes Training · act 3
**Surface:** Record my website and Editor
**Filed:** 2026-12-20
**Fixed:** 2026-12-20
**Confirmed by:** Repeated 61 then 10 seconds. The new form displays the limits, the existing saved step reads Wait 10 seconds and the recording prompt agrees.
**Blocked on:** —

## What happened

The page asks for seconds but does not show the limits until a mistake. After entering 61, correcting to 10 and saving, Nia saw “Wait 10000 ms” with no indication of the original seconds. See website and editor images at both widths on Chrome 159.

## Expected and impact

Show the range before submission and preserve recognizable units in the step summary so a new trainer can check the saved value without conversion. Preserve precision for authors editing in milliseconds.

## Fix and regression

Updated platform/desk.mjs and the shared step summary in platform/desk-ui.mjs. Preserve millisecond input and stored values. Confirmed on both widths and with a fresh disposable signup and new website scenario in onboarding-check.mjs.

## Rating effect

Record my website · Ease 8 → 9. Editor · Ease 7 → 8. See [screen ratings](../rating.md).
