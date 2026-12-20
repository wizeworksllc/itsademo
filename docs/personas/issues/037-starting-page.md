# 037 — Keeping the starting page when adding an application

**Status** Fixed and checked locally\
**Found by** P05, P09 · usability · base 32b9588 · December 20, 2026

## First attempt

Adding a product page requires manually stripping its path, then reconstructing the full address after opening the editor. The application catalog must only contain origins.

## Expected behavior

Accept a full URL, clearly identify what will be saved, and prefill a same-site starting page for immediate scenario creation. Never move a path to another site.

## Confirmation

`platform/desk.mjs` keeps a page suggestion temporarily on the Applications screen. `platform/desk-check.mjs` entered shop.example/products and verified the saved origin, the suggested page, rejection of a different host, and the full URL in Script after creation. Selecting Custom URL or blank cleared the suggestion. P09 checked the error and sample paths. Add environment now has a distinct title and keeps the selected application. Evidence in `recordings/personas/screens/37*`. A separate disposable workspace saved staging.example/checkout as Staging and selected that application address and page on Create scenario. Desktop and 360 px checks used both system preferences.
