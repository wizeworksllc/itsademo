# 005 — Resuming an upload opens a wait step

**Status:** fixed locally\
**Severity:** major\
**Found by:** P02 · Luz Café · act 3\
**Surface:** Home · /workspace\
**Filed:** 2026-12-20\
**Fixed:** 2026-12-20\
**Confirmed by:** P02 and P01 · 2026-12-20\
**Blocked on:** —\

## What happened

“Continue editing” opens “Wait 1.4 seconds” after a 12-second MOV upload. Home says “1 steps”.

## What should have happened

Resume the uploaded video directly. Do not present a placeholder as recorded interaction.

## How to reproduce

Local owner on 97f4eff plus P01 fixes, Chrome touch emulation at 360 × 780, both preferences. Upload Retirada – São João.mov to a new demo. Reopen Home and continue editing. Reproduced on first visit, home and scenario screenshots. Evidence in ignored recordings/personas/P02/.

## Why it matters

A first-time editor gets sent to automation instead of trimming the clip.

## Where it lives

platform/desk.mjs used the default blank automation draft from web/public/model.mjs for every uploaded video. The library and Home both displayed its seed pause.

## The fix

Use the completed source for a version-one, single-step project without a website. Offer Edit video and Play on Home. Identify Video only in Scenarios, leave Build scenario available and exclude that row from individual and batch recording. Website drafts retain their normal controls.

## Confirmed by

Home and its Open button both restored the saved trim and one corrected caption. The scenario overview showed the private 12-second recording and no step. Selecting all eligible scenarios excluded the upload. See resumeFixed, finalLibrary, overviewMobile and platform/onboarding-check.mjs. P01 still showed a real 10-second wait, opened in the scenario editor and downloaded an identical Fieldnotes MP4.

## Rating effect

Home design 6 → 9 and ease 3 → 9. Scenarios 7 → 8 and 4 → 8. Overview 7 → 9 and 3 → 9. Thumbnails are small and details require scrolling. See [screen register](../rating.md).
