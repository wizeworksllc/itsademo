# Session handoff · December 14, 2026

## What is here

ItsaDemo! is a working local CLI for scripted product demos and supervised review footage. The name and domain **itsademo.app** were chosen, and the domain was purchased. The code is in `G:\code\@wizeworks\itsademo`. The live pilot is [RocketEase](https://app.rocketease.com/) in workspace **WizeLens**. Its separate source tree is `G:\code\@wizeworks\rocketease`. Changes to this CLI do not deploy RocketEase.

At handoff, `git rev-parse --show-toplevel` reported no repository here. No branch, commit or remote can be assumed. Check the actual directory before attempting Git operations. The project has a lockfile and installed dependencies on this machine. Preserve local recordings and source edits.

## Give Claude this starting request

> Read docs/README.md, docs/HANDOFF.md and the relevant task guide. Inspect the current files before changing anything. Work in ItsaDemo unless I explicitly request RocketEase changes. For recorder development use the local fixture first. For the app-review project compare the local player and docs/ROCKETEASE.md before proposing any live action. Keep existing recordings, lock files and connected accounts intact. Report what you verified, what remains and which decisions still need me.

## Most recent work

- **December 14, later.** The project is now a local Git repository (branch `main`, no remote). Added [review profiles](SCENARIOS.md#review-profiles) for Google, Meta, TikTok and LinkedIn, [run evidence](SCENARIOS.md#run-evidence) for every `record`, and the [`batch` command](SCENARIOS.md#batches). 50 tests pass. The example batch was recorded end to end.
- The user confirmed the Google identity: their own account, posting to the WizeWorks brand account. The Meta basket was read in the console: 16 Meta + 6 Threads permissions + `public_profile` + Marketing API Access Tier = 24. Threads has no footage yet. See [the ledger](ROCKETEASE.md#meta).
- Direction: ItsaDemo! will be a public product. Build the CLI to near perfection before any hosted UI. All current videos are RocketEase reviews filmed in the WizeLens workspace. Its developer audience accepts visible test posts.

- The first two Google takes stopped at about 10 and 13 seconds. One pause log reported an out-of-range Chrome window. The Windows controller now checks eligible window dimensions before switching targets, logs why it paused and turns amber on interruption. A new **52.1-second** take completed without an automatic pause.
- The operator chose WizeWorks on the Google brand picker and approved the YouTube permissions. The sign-in identity differed from the account named in the supplied checklist. The user approved using masked footage. A separate web-client consent page was not established.
- WizeWorks YouTube showed healthy. One approved public [12-second test](https://www.youtube.com/watch?v=UKak9WRYetc), a public business comment and one Inbox reply were completed. A signed-out viewer could see all three. The approved public test was separate from the submission screencast.
- The Google draft is now **2:13**. A fresh Analytics check through December 14 showed no channel metrics. The four internal drafts were assembled and decoded, the player was tested in clean Chrome and the ZIP was checked against the five packaged files. No review was submitted.
- Node test discovery originally ran the playback fixture generator as a test. Its name is now [generate-youtube-fixture.mjs](../review/generate-youtube-fixture.mjs). It refuses to replace an existing clip.

## Where to resume

| Priority | First action | Completion evidence |
| --- | --- | --- |
| 1 · Google | Recheck the YouTube report for a period including the actual upload. Verify today’s channel ordering first. | The report identifies the correct channel and shows populated data. Otherwise keep the partial status. |
| 2 · Google resources | Establish which Business Profile location, quota and populated GA4 property are available. The user controls live authorization. | Film the real decision, picker and report for each available integration. Film the missing web-client consent. |
| 3 · Remaining review evidence | Follow the [provider ledger](ROCKETEASE.md). Keep TikTok phone shots deferred until the user resumes them. | Each claimed action has real footage, a chapter and verified delivery where applicable. |
| 4 · Product engineering | Add `review` blocks to the pilot scenarios, add evidence to supervised takes, then a deterministic test for window changes and selection by stable identity. | Each pilot scenario validates against its profile. Reproduce failures locally without opening a live provider. |

The user prefers the recorder to do the work, see actual results and avoid repeated permissions questions. Sign-in and consent are supervised. Existing authorization covered specific test posts, new public test comments and associated replies. Those actions have already happened. Do not repeat them to obtain better footage. No authorization was established for ad spend, DMs, unrelated conversations, revocations, new account changes or external review submissions.

## First five minutes

1. Check [development requirements](DEVELOPMENT.md) and run `node bin/itsademo.js --help`.
2. Run `node bin/itsademo.js validate examples/onboarding.yaml` and `npm test`. Use `npm run demo` to see a local recording.
3. For review work, open [the player](../recordings/review/index.html). Check [chapter data](../recordings/review/chapters.json) and [source fingerprints](../recordings/review/edit/sources.json) before an offline rebuild.
4. Check [capture boundaries](CAPTURE.md) before using any real sign-in. If local media is missing, ask for the existing private files or use the packaged drafts. Never recreate missing shots by replaying production actions automatically.
