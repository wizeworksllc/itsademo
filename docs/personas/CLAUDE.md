# ItsaDemo! persona testing

Version 1.0 · Codex · December 20, 2026

These instructions govern `docs/personas/` alongside [the repository rules](../../CLAUDE.md). Each of the ten [customers](README.md) has a script that becomes their run log. Start by reading the whole file. Mark it in progress, date the first entry, and update each act while working.

## 1. Judge the experience as the customer

Could Nia get her first private video without advice? Start on the website. Observe what she can see. A missing way back from the editor, an ambiguous Record button or a hidden download is a failure even if the operation works internally. Log the first attempt before offering help or a workaround. Quote the words that prompted the choice.

Use the visible UI, including the actual terminal for a CLI customer. Never use an API or database to create the result, skip a step or claim success. Inspect source after a screen establishes a defect. Confirm saved work by reopening it. Distinguish CLI files, the local library and the signed-in account.

## 2. Enter realistic data

Use the assigned names, prices, accented text, durations and media exactly. All people and businesses are fictional. Use fresh test profiles, owned local fixtures and specifically designated public demo targets. Keep credentials, cookies, emailed links, private recordings and device codes out of Git and the logs. Store private evidence under ignored `recordings/personas/Pnn/`. Never use RocketEase sessions, production devices, customer accounts or the review scripts. Do not approve an external change just because it appeared during playback.

## 3. Repair and prove each defect

1. Give the next global number to a copy of [the issue template](issues/_TEMPLATE.md) in `issues/NNN-short-slug.md`. Use the customer's description, exact steps, expected and observed behavior, affected build, evidence and severity. List the directory to find existing issues.
2. Fix the common cause in scope. Examine sibling renderers and entry points. Preserve unrelated changes.
3. Repeat the exact job with the original data on the same screen. Automated checks supplement this proof.
4. Record what was seen, date, code location and confirmation in the issue before marking fixed. Keep the file. Include a regression confirmation for a shared fix.
5. Update the [rating](rating.md) with both scores before and after. Then resume.

A privacy leak, data loss or inability to proceed is a blocker. Stop on a leak. Treat a false promise or failed core job as major. Use minor for friction, design for broken hierarchy, clipped controls, illegible states or inconsistent Workspace navigation, and copy for confusing but accurate words. Keep unresolved work open. Name the blocking decision, scope, service, permission or migration. Continue independent checks where safe. Ask Brandon about product choices. Do not migrate a shared database, commit, push or deploy as part of a run without authorization.

## 4. Distinguish unknown from zero

Write **not checked** with the reason for every missing measurement. Distinguish an empty list from a failed load, local mail from inbox delivery, a selected browser from a connected one, a preview from a saved file, and emulation from a physical device. Record each manual assist and delay, including time spent finding the next step.

## 5. Establish the shared journey once

P01 checks discovery, signup, mail, verification, first sign-in, workspace provisioning, onboarding, recording, editing and download in depth. Check the actual owner, starter project and job counts. Later customers start fresh and document differences. After a shared change repeat the affected baseline. Local and deployed entry routes differ. Follow [discovery](discovery.md) and log the crossing between ports. Start the five-minute timer when registration is submitted. Stop at the first independently playable private download and also time the edited result. Include verification, processing and transfer.

## 6. Score every screen reached

Use [the screen register](rating.md). Check desktop and 360 CSS pixels under light and dark system preferences, in isolated emulation without resizing the owner's window. Record any fixed palette or width constraint. For native recorder surfaces test their actual supported width too. If evidence for a required combination is missing, leave the row unscored and log why. Check keyboard, touch and waiting, empty and error states. Design judges layout, contrast, hierarchy and consistency. Ease judges discovery, recovery, familiar words and the effort to complete the job.

Give both axes 1–10. A 1–2 means the person would stop, 3–4 means persistent effort, 5–6 means a second look or attempt, 7–8 means named polish items and 9–10 means little or nothing left. Explain each deduction or why a 10 holds. Preserve prior numbers with an arrow. Quote the lower number if a single result is needed.

## 7. Keep customers separate and repeat earlier work

Use only controlled local neighbors. For P01 create a separate local owner in another profile through signup after the timed job. Give that account a private sample called **Orchard night shift**. For each run search the specified marker and open the other owner's saved private review URL as the current customer. Check that no title, thumbnail, video or download appears. Switch between owned workspaces and check the whole identity, device list, brands and results. Public links require their own signed-out check. Stop at the first cross-owner leak, preserve sanitized evidence and file a blocker. Never guess IDs or probe unrelated accounts.

For each fix to a shared screen, reopen the earliest affected persona and do a real job there. Put that second confirmation in the issue. During P01 use the pre-fix baseline for comparison.

## 8. Deliver the actual video

Complete the inventory in the persona file. Keep the original, editable work and final MP4 where that customer expects them. Play the downloaded file independently from beginning to end. Inspect the first and last frames, key actions, omitted private intervals, watermark, intended sound and readability on a small screen. Compare runtime, order and audience against the inventory. Verify who can reopen a private or unlisted result. A successful render message alone proves none of these.

## Standing checks and measures

- Make all three mistakes in the file. Check for duplicate work and lost edits.
- Reload the named screen, reopen its address in a fresh window and while signed out, then sign back in. Record what survived.
- Record the timezone, time boundary, hand calculation, actual total and any rounding.
- Act as the named recipient. Complete one whole job with the keyboard, including dialog exit, visible focus and return. Try the same controls by touch.
- Run the controlled isolation check above. Log each result as it happens.
- Record build, date, profile, browser, device, actual target, elapsed time by stage, assistance, job counts by state, original and export durations, file size, visibility, saved evidence location and issue IDs. Record partial or blocked work explicitly.

## Local operation

| Surface | Port | Command from repo root |
| --- | --- | --- |
| Marketing and browser-local library | 4174 | `node web/server.mjs` |
| Account Workspace and workers | 4175 | `npm run dev --prefix platform` |
| Live public browser alternative | 4175 | `npm run build:record --prefix platform` then `npm run dev:live --prefix platform` in place of regular dev |
| PostgreSQL and blob emulator | 55432 and 10000 | `npm run infra:up --prefix platform` |
| Optional cache and MCP | 56379 and 4180 | See [discovery](discovery.md) |

Brandon authorized reusing running services and starting missing local ones. Check listeners, the local database port override and whether outbound mail is disabled first. Do not replace an existing process, take over a real pairing or start a competing instance. Coordinate restarts. Follow [platform setup](../../platform/README.md) for any required schema changes. Start at http://127.0.0.1:4174/ and record the local bridge to 4175 where needed.

## Accounts and mail

Use one new local account per persona, as named in the file, and a unique generated password of at least 12 characters in a private credential store. Never write passwords in these files. For repeats preserve the first account for regression. Use a numbered suffix before the @ for a fresh run. Record only nonsecret identifiers and routes. Ensure Better Auth shows local delivery before signup. Use only the matching recipient's newest text file under `platform/.local/mail/` and inspect its HTML counterpart. The local mailer overwrites the same kind and recipient. Open links privately. The transport was checked with synthetic mail on December 20, 2026. P01 verified local signup and redemption. Do not infer external delivery from a local file.

## Read-only corroboration

From the root, use the local application role only with read-only transactions. For example, in PowerShell with the local Compose instance running, check the first owner after the UI step.

```powershell
@'
BEGIN READ ONLY;
SELECT w.name, m.role, count(p.id) AS projects
FROM "user" u JOIN members m ON m.user_id=u.id
JOIN workspaces w ON w.id=m.workspace LEFT JOIN projects p ON p.workspace=w.id
WHERE u.email='p01.nia@itsademo.test'
GROUP BY w.id,w.name,m.role;
ROLLBACK;
'@ | docker compose -f platform/compose.yaml exec -T -e PGOPTIONS=-cdefault_transaction_read_only=on postgres psql -X -v ON_ERROR_STOP=1 -U itsademo -d itsademo
```

The application role can write outside this guard. Never run writes, inspect secrets or query another customer's records. Use the actual persona address. Compare job state and downloaded evidence to the queue. A missing local connection is unverified. No dedicated read-only login was found.

## Close a run

Complete the account, checks, metrics and verification sections. Mark done only once each act has an outcome, the artifact passes and issues link to evidence. Keep blocked runs visible. Update the roster and score count. The exercise is complete when ten customers have usable outputs, each reached screen has evidence, and every fixed issue has a same-screen confirmation.
