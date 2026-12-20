# 026 — Local recorder counts extra steps

**Status:** fixed locally

**Found by:** P08 · minor · December 20, 2026 · 2321840

## Observation and reproduction

Atlas shows 11 authored steps in the library, then 15 in Record. This suggests the recorder will do more than intended. See recordings/personas/screens/7 before repair.

## Repair

Distinguish authored steps from generated instructions in web/public/record.mjs and retain every item in the expanded scene list. Use the same unit in the run report and jump hint in web/public/review.mjs.

## Confirmation

December 20, 2026. The same Atlas recording showed 11 authored steps and 4 + 5 + 6 instructions. Navigation and three captions explain the difference. The run finished at 27.667 seconds. Reopened Record after importing another MP4 and verified the count again. Opened the original take from History, read “15 of 15 instructions completed” and pressed Enter on instruction ten. Playback moved to 20.035 seconds. Record ease 5 → 9, Run details 7 → 9. Local evidence 7fixed, 7again and 11fixed in [the follow-up log](../remaining-screens.md).
