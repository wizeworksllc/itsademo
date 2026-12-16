# Review editing and delivery

## What to preserve

All paths in this guide are relative to the ItsaDemo root. The [review directory](../review/) contains reproducible code. The [recordings directory](../recordings/review/) is excluded by [the ignore file](../.gitignore) and contains real data. Copying only source code cannot reproduce the existing movies.

| Item | Purpose |
| --- | --- |
| `review/scenes.mjs` and `review/scenarios/*.yaml` | Step helpers for review scripts (`act`, `confirm`, `until`, `pick` by channel ID) and the repeatable read-only scenarios. The YAML files are the source; the old generator was removed on December 15, 2026 because it still held stale channel positions. |
| `review/supervised.mjs` and `review/*-supervised.mjs` | Standard Chrome recording launchers for Google, LinkedIn and TikTok. They read local draft URLs to locate WizeLens Accounts. Google uses the existing Meta draft as its workspace seed. |
| `recordings/review/parts/*.mp4` | **Private** original shots, including incomplete takes. Only a subset appears in the edits. Preserve original filenames and bytes. |
| `recordings/review/edit/sources.json` | SHA-256 map binding checked footage to masks. Preserve it with the original shots. Other edit files include clip caches, concatenation lists and previous ZIPs. |
| `recordings/review/qa/` | Private draft references, generated action scripts, screenshots, temporary inspection material and 15 one-time operation locks at handoff. Do not distribute or clear these to rerun a test. |
| `recordings/review/*.mjs` | Local one-off production helpers. Some publish, reply or modify connections. Never execute as a batch or as a rebuild step. |
| `recordings/review/chapters.json` | Generated frame offsets and lengths per cut. The offline player embeds these at build time. |
| `recordings/review/index.html` and four numbered MP4s | Review-ready for internal viewing. The ZIP contains exactly these five files. No network access is needed for playback. |

For a move to another machine, transfer the source, package lock, images, brands, examples and review tools. For editing, move `parts/` and `edit/sources.json` through a private channel. Preserve QA state securely on the original machine. If continuing live work elsewhere, establish a new dedicated login with the operator. Do not copy browser profiles. If you only need playback, extract the ZIP and open `index.html` beside the MP4s.

## Local pilot helpers

The following files under `recordings/review/` are historical context. Read them to understand how the live operations were guarded. They are outside the package’s test and CLI interface.

| Files | Responsibility |
| --- | --- |
| `film.mjs`, `comments.mjs` | Original composer and delivery passes, including fixed assumptions about channel count. The composer has changed since the first run. |
| `linkedin-thread.mjs`, `ig-reply.mjs` | Matched comment threads, one-time replies and Sent checks. |
| `fb-add.mjs`, `fb-post.mjs`, `fb-watch.mjs`, `fb-thread.mjs`, `fb-confirm.mjs`, `fb-overview.mjs` | Page addition, publication, two-tab observation, reply, external verification and Analytics. |
| `yt-post.mjs`, `yt-thread.mjs`, `yt-confirm.mjs`, `yt-overview.mjs` | Upload, matched comment and reply, public playback and the dated empty report. The overview expects an empty state and a December 14 end date. Prepare a new read-only scenario for populated metrics. |

Some helpers contain one-shot submission guards. A lock can be created before the click, so its presence alone does not prove delivery. A missing lock on another machine does not prove an action is safe to repeat. Reconcile actual receipts and published links in the ledger.

## Offline rebuild

Use this path for an edit or caption change. No provider permissions or network traffic are required. Back up an irreplaceable current output first. The review assembler rewrites the numbered films and chapter file. Its output policy differs from the general CLI’s exclusive output creation.

```powershell
node review/assemble.mjs
if ($LASTEXITCODE -ne 0) { throw 'Assembly failed' }
node review/player.mjs
if ($LASTEXITCODE -ne 0) { throw 'Player generation failed' }
.\review\package.ps1
```

Requirements include the original footage, Node, ffmpeg, ffprobe and Windows Segoe UI Bold. The player needs [the favicon](../images/favicon-128.png). The packager compares entry names and SHA-256 hashes, stages a new ZIP and saves the previous ZIP in `edit/` when replacing it.

## How to add a shot

1. Save a uniquely named MP4 under `parts/`. The assembler expects 1920 × 1080 at 30 fps and a single video stream. Keep the raw file private.
2. Inspect all screen changes and determine exact frame numbers. In [assemble.mjs](../review/assemble.mjs), `clip(key, label, start, end)` maps to `parts/<key>.mp4`. Start is inclusive, end is **exclusive**. Omitting end uses the source frame count. `hold` adds repeated frames.
3. Add masks in `filters` for the specific source. The filters run before trim, so mask ranges use original frame indices. Inspect email, profile photos, personal names, address bar, member accounts, message sidebars, ads, media gallery and dropdown options. Each new take requires new measurements. Never copy timings on faith or remove the hash check to make a changed file pass.
4. Keep consent continuous and label any held frame or setup-only shot accurately. The Google warning and approval occupy contiguous ranges in the 52.1-second source. The 23-frame TikTok capture contributes a clearly labeled five-second still. The LinkedIn edit begins after verification.
5. Update [player.mjs](../review/player.mjs). Each checklist row uses a **zero-based** index into the ordered chapters, a status, a description and optional scopes. Open steps use `null`. When a clip is inserted, recheck all later indices. An in-range number can still jump to the wrong action.
6. Rebuild, watch transitions, verify the chapter jumps and update [the pilot ledger](ROCKETEASE.md) and [review notes](../review/README.md). The assembler caches clips by filter and source signature and decodes each complete output to check for errors.

## Verified package baseline

| File | Frames | Chapters | Checklist jumps |
| --- | ---: | ---: | ---: |
| 01-LinkedIn.mp4 | 3399 | 12 | 4 |
| 02-TikTok.mp4 | 3768 | 15 | 7 |
| 03-Google.mp4 | 4002 | 20 | 8 |
| 04-Meta.mp4 | 5509 | 19 | 4 |

On December 14, the four drafts decoded, all 66 chapter buttons and 23 available checklist jumps were exercised in Chrome, and the narrow layout fit a 390-pixel viewport. The [ZIP](../recordings/review/RocketEase-review-drafts.zip) was 19,547,813 bytes. Its SHA-256 at this snapshot was `46711EF2267CEDB8EC920C170CD80E29FB2F550259C3C1771D15C1A100652ECC`. A rebuild can change archive metadata and the digest.

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath recordings/review/RocketEase-review-drafts.zip
ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate,nb_frames,duration -of json recordings/review/03-Google.mp4
```

This is a working package. Check all edits at full resolution before any external handoff. The films retain real business identities, workspace URLs and metrics. Do not include source takes, QA files or login information in a reviewer package.
