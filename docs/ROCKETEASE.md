# RocketEase review ledger

**As of December 14, 2026.** Target [app.rocketease.com](https://app.rocketease.com/) · WizeLens workspace · WizeWorks business channels. This is a record of what the pilot demonstrated. A recorded scope caption does not prove a grant or a successful API operation.

The supplied [app review checklist](../../rocketease/docs/app-review-demo.md) and [Google shot list](../../rocketease/docs/provider-apps.md#demo-video--the-shot-list) live in the sibling source tree. They describe desired evidence. Use current operator approval for live changes and current UI state for account availability. [The review guide](../review/README.md) includes links to relevant RocketEase code.

## Deliverables

Open the [offline player](../recordings/review/index.html) for exact chapter jumps or use the [five-file ZIP](../recordings/review/RocketEase-review-drafts.zip). All cuts are internal drafts, silent H.264 at 1920 × 1080, 30 fps with English captions. No provider review has been submitted.

| Network | File and length | Covered | Missing or incomplete |
| --- | --- | --- | --- |
| LinkedIn | [01](../recordings/review/01-LinkedIn.mp4) · 1:53 | Page selection, sync, publication, public comment, report and Inbox reply | RocketEase sign-in and a separate LinkedIn permission list |
| TikTok | [02](../recordings/review/02-TikTok.mp4) · 2:06 | Picker still, creator, settings, private publication and draft receipts | Sign-in, consent, both phone shots and provider-backed list or link evidence |
| Google | [03](../recordings/review/03-Google.mp4) · 2:13 | Web sign-in return, provider warning, YouTube consent, channel, upload and public reply | Separate web-client consent, populated metrics, Business Profile and GA4 |
| Threads (Meta basket) | [05](../recordings/review/05-Threads.mp4) · 2:42 | Reconnect and short consent, all 6 Threads permissions: profile, publish, receipt, keyword search, replies, hide, insights, public reply | Full Threads permission list (returning-user screen only) |
| Meta | [04](../recordings/review/04-Meta-with-consent.mp4) · 4:30 | Facebook consent, Page and Instagram choice, access list, both channels healthy, publishing, public replies and reports | Messaging, ads and live webhook evidence |

## LinkedIn

The operator went from LinkedIn phone verification directly to the WizeLens account picker. The recording omits verification and masks personal identity and other Pages. WizeWorks subsequently showed healthy. The publishing segment predates this supervised pass.

- [Original Page update](https://www.linkedin.com/feed/update/urn:li:share:7538393792874258432). A separate public comment was posted as the Page. Inbox showed it after about 11 minutes. One reply from RocketEase was marked Sent and verified in the signed-in LinkedIn thread. Signed-out playback showed the top-level comment only.
- The follow-up grayscale video was 40,010 bytes and LinkedIn required 75 KB. Leave the failed destination alone. A [corrected text-only update](https://www.linkedin.com/feed/update/urn:li:share:7538397464114999296) was published. Its first comment was not verified.
- Existing footage covers actions associated with `rw_organization_admin`, `w_organization_social`, `r_organization_social`, `r_organization_social_feed` and `w_organization_social_feed`. For a final consent pass, use a suitable authorized Page administrator who sees the real permission list.

## TikTok

The provider returned automatically. Only 23 frames showed the WizeWorks picker, so the edit explicitly labels a held frame as a still. A subsequent account check showed healthy. No separate permissions screen was observed.

The first video is an **Only me** direct publication. A different test was **sent to drafts**. Leave that draft unpublished. The user deferred both phone shots. When resumed, record only the relevant creator notification and private color-chart post. A filtered RocketEase Posts list alone does not demonstrate `video.list`. The draft also addresses `user.info.basic`, `user.info.profile`, `user.info.stats`, `video.publish` and `video.upload`.

## Google and YouTube

The first two local takes lasted approximately 10.2 and 13.3 seconds. The successful source is `google-supervised-1797309103544.mp4`, 52.1 seconds. Its masked segments are used in the Google edit. Raw takes contain private details and must stay local.

| Time | What the cut shows |
| --- | --- |
| 0:00–0:13 | Sign-in entry, masked account chooser and return to WizeLens. The entry comes from the separate login shot. A distinct `rocketease-web` consent screen remains unverified. |
| 0:13–0:36 | YouTube selection through `rocketease-providers`, WizeWorks brand account, Google warning, permission checks, Continue, account picker and sync. The warning, decision and return are continuous. |
| 0:36–1:07 | Healthy channel, title, attached playback clip, publication and receipt. |
| 1:07–1:44 | Exact Inbox thread, reply, Sent and signed-out YouTube evidence. |
| 1:44–2:00 | WizeWorks report through the upload date, with no metrics. |
| 2:00–end | Business Profile menu and GA4 setup previews only. |

The sign-in identity differed from the Google test user named in the checklist. On December 14 the user confirmed this is the intended identity: the user's own Google account, posting to the WizeWorks brand account. No separate test user is needed for this take. The permissions shown cover `youtube.readonly`, `youtube.upload`, `youtube.force-ssl` and `yt-analytics.readonly`.

The user explicitly approved public upload and the business comment test despite possible subscriber notifications. [Video UKak9WRYetc](https://www.youtube.com/watch?v=UKak9WRYetc) is the single published 12-second test. The account switcher initially had a different channel active. The dedicated profile was switched to **@wizeworks** and verified before commenting. One new business comment and one RocketEase reply were confirmed publicly. Do not publish another copy.

A manual Analytics refresh cleared YouTube from the degraded list. A custom period through December 14 still showed no metrics. Recheck with a date range that includes the upload. Show populated results when available. The deployment exposes Business Profile and GA4 setup. Business Profile quota and location availability remain unknown. The live GA4 form requires a numeric property ID before authorization. Capture `business.manage` and `analytics.readonly` when the user can supply the corresponding demo resources. An eventual unlisted review upload is a separate decision.

## Meta

- Facebook began with a pending connection and **all 18 choices checked**. The user approved exactly the WizeWorks Page. The recorder cleared every choice and verified a single submitted value. The existing Instagram business account stayed healthy. No ad account was connected.
- [Facebook post and thread](https://www.facebook.com/122118715563400189/posts/122138549931400189). The original receipt and the Inbox permalink shared the same post ID. The Page comment and one public reply were confirmed signed in. Signed-out Facebook reported unavailable content.
- A fresh filtered Inbox first displayed the comment 11 minutes into monitoring. The untouched tab remained empty 75 seconds later. That observation establishes a stale open view for this test. It cannot identify webhook versus polling delivery. Confirm the event receipt, worker processing and open-tab update separately using an approved inbound test.
- [Instagram color Reel](https://www.instagram.com/reel/Dg8tNNbhq8p/) demonstrates publishing. The [grayscale Reel](https://www.instagram.com/reel/Dg8uYMuK-pU/) is a separate comment test. Its platform-specific comment reached Inbox. One reply was marked Sent. Signed-out Instagram showed the original comment only.
- **The App Review basket holds 24 items**, read in the Meta console on December 14 (not submitted, nothing changed):
  - 16 Meta permissions. They match the checklist steps and the connector's `SCOPES` list (`packages/providers/src/meta/index.ts`).
  - 6 Threads permissions: `threads_basic`, `threads_content_publish`, `threads_read_replies`, `threads_manage_replies`, `threads_manage_insights` and `threads_keyword_search` (`packages/providers/src/threads/client.ts`).
  - `public_profile`, added by Facebook Login.
  - The **Marketing API Access Tier** feature.
- **Rechecked December 15, 9:25 PM (read-only, not submitted):** still the same 24 items. Footage now exists for the 6 Threads items (`05-Threads.mp4`), `public_profile`, `pages_show_list` and `business_management` (consent take), and publishing, comments, replies and reports (`04-Meta.mp4`). No footage: `pages_messaging`, `instagram_manage_messages`, `ads_read`, `ads_management`, Marketing API Access Tier (no ad account) and live webhook proof for `pages_manage_metadata`. Removing an item needs the user's decision; RocketEase's Meta `SCOPES` would then need the same change.
- Meta wants a recording for every item. The current Meta draft covers none of the 6 Threads permissions. No Threads footage exists yet. The checklist must also explain `public_profile` and the Marketing API Access Tier. No DMs were sent and no ad spend was made. A separate reviewer login, test conversations, ad account and paid confirmation require further coordination.

## Threads

The user approved one public test post on @wize.works and one RocketEase reply to the user's own test reply (December 14). The helper is `recordings/review/threads.mjs`. Each shot validates against the `meta` profile before recording.

- **Done:** one Threads-only test post, published 9:28 PM after one attempt. A signed-out viewer saw it. Lock: `qa/threads-submit.lock`. Do not publish another.
- **Shots in `parts/`:** `threads-publish` (`threads_content_publish`), `threads-receipt` (Published row), `threads-account` (`threads_basic`, panel listing all 6 granted permissions) and `threads-listening` (`threads_keyword_search`, saved query "WizeLens on Threads", Check now, Threads feed hit). Until Meta approves public search, Threads search finds only the account's own posts.
- **Blocked:** the user replied from another account on the older "WizeLens Test" post. At 9:40 PM the Threads Inbox filter still showed "No comments here." The adapter polls (no webhooks). The RocketEase team is investigating. No RocketEase reply was sent, so `threads_read_replies` and `threads_manage_replies` have no footage yet.
- **2026-12-15, TikTok for Business prototype take (section 7 of `docs/app-review-demo.md` on RocketEase branch `provider-permission-audit`):** the user's "Test response." reached the Inbox by then. Script: `recordings/review/tiktok-business.mjs` (`dry` sends nothing; `once` writes `qa/threads-reply.lock`). The take sent 1 RocketEase reply at 6:16 PM. Threads refused it: "Failed — The requested resource does not exist". The reply is not public. The take then hid "Test response." (worked, "Hidden on Threads") and failed: the page does not refresh by itself, so "Show again" never appeared on camera. "Show again" was clicked afterwards; a signed-out viewer sees "Test response." again. No video was kept. Do not click Retry on the failed reply until RocketEase fixes the cause (`packages/providers/src/threads/inbox.ts` `reply()`).
- **2026-12-15, fixed and recorded:** RocketEase commit `6a3291f` (wait for the reply container) went live. The failed reply was retried outside the take and is public (7:25 PM). The user then approved 1 more reply. The take (lock `qa/tiktok-business.lock`) sent "WizeWorks test reply 2: sent on camera from the RocketEase Inbox." at 7:35 PM (Sent), hid "Test response." and showed it again. Clips: `parts/tiktok-business.mp4` (96 s), `parts/tiktok-business-threads.mp4` (signed-out @wize.works Replies tab, `recordings/review/threads-replies.mjs`), joined as `parts/tiktok-business-full.mp4` (105 s, 3.3 MB). Do not send another reply for this clip.
- **Still to film:** `threads_manage_insights` once the 15-minute insights fetch has data, and the reply flow after the Inbox fix. Consent is a separate supervised take.

- **Done, December 15, 8:26 PM:** the user approved, and all 3 shots were recorded with every outcome `confirmed`: `parts/threads-reply.mp4` ("test reply 3" Sent), `parts/threads-moderate.mp4` (hidden, then shown again) and `parts/threads-insights.mp4`. `parts/threads-public.mp4` shows reply 3 signed out. All 8 Threads shots are joined as `05-Threads.mp4` (2:09) with one chapter per shot and `05-Threads.run.json`. Locks: `qa/threads-reply.threads-reply.lock`, `qa/threads-moderate.threads-hide.lock`, `qa/threads-moderate.threads-unhide.lock`. Do not send another reply or hide for this video. Still open for Meta: Threads consent (supervised take). **First try, December 15, 8:51 PM, failed:** the user signed in to Threads as the personal profile, and Threads answered `The user has not accepted the invite to test the app.` (error 1349245). No consent screen appeared. RocketEase kept the existing @wize.works connection (Healthy). The take `parts/threads-supervised-1797396645871.mp4` shows a CAPTCHA and the personal Threads feed; do not use it. **Second try, 9:03 PM, worked:** the user disconnected the Threads profile in RocketEase on camera, signed in to Threads as @wize.works and continued. Threads showed only its short returning-user screen ("You previously connected RocketEase to your Threads account"), not the full permission list. RocketEase kept the same channel ID (`dabb34a4…`), the Inbox history and the posts; the profile is Healthy. `parts/threads-consent.mp4` is seconds 44 to 77 of `parts/threads-supervised-1797396842630.mp4`; the earlier part shows the personal feed and must not be used. `05-Threads.mp4` is now 2:42 with the consent clip first. Showing the full permission list would need the app removed from the profile's Threads website permissions; that was not done and needs approval.
- **How these shots were built (December 15):** `node recordings/review/threads.mjs plan` checks `reply` (`threads_read_replies`, `threads_manage_replies`), `moderate` (`threads_manage_replies`) and `insights` (`threads_manage_insights`) against the Meta profile. `rehearse <shot>` stops before the first live action; all 3 rehearsals passed and left no draft. The live shots use CLI outcome locks (`qa/threads-<shot>.<outcome>.lock`). `reply` sends 1 new reply ("test reply 3") to the user's "Test response."; `moderate` hides and shows that comment. Both need the user's approval first. `insights` only reads.

### Meta consent take

- **December 15, 9:09 PM, worked:** supervised take `parts/meta-supervised-1797397659228.mp4` (86 s, kept whole as `parts/meta-consent.mp4`). The user clicked Reconnect on the Facebook Page. Facebook showed "Continue as", Edit settings, the Pages choice (all current and future Pages), the Businesses choice, the Instagram choice and "Review RocketEase's access request", then RocketEase's "Choose accounts for WizeLens". **The user narrowed the Instagram choice to @wize.works only**; stumbleable, helpninja.ai and syntaxstyles are no longer granted to the RocketEase app. Afterwards WizeLens still had the same 7 accounts, all Healthy, with unchanged channel IDs; no Page was added.
- **Ads, December 15, 9:22–9:30 PM:** the user created ad account "WizeWorks Ads" (ID 1694848032086756, WizeWork LLC, USD, Pacific time) and accepted Meta's terms; Claude closed the payment form, so it has **no payment method**. Claude created the RocketEase test campaign "WizeLens Meta ads review" (`qa/meta-ads-campaign.txt`, lock `qa/meta-ads-campaign.lock`). Script: `recordings/review/meta-ads.mjs`. The first connect take connected the account but failed its check (it waited for "Imported"; RocketEase shows "No channel is linked to this ad account, so spend is imported without facts"), and the CLI kept no video of a failed take. The account was disconnected off camera (lock `qa/meta-ads-disconnect-1.lock`) and connected again on camera: `parts/meta-ads-connect.mp4` (15 s, `ads_read`, outcome `meta-ads-connect2` confirmed). RocketEase issues for its team: the "Available to your connections" list repeats the Meta login 3 times, and it also offers the user's personal and JobSight ad accounts.
- `04-Meta-with-consent.mp4` (4:30) is the consent take followed by the old `04-Meta.mp4`, which keeps its own file. Still missing for Meta: ads and live webhook evidence. Messaging is back on (9:30 PM): an earlier note dropped it after a misread. **Standing approval from the user (December 15):** test posts, replies, comments and messages on the WizeWorks test profiles need no per-action ask; live testing is a feature. No ad spend. The user still accepts legal terms and submits review forms. Ad account "WizeWorks Ads" (WizeWork LLC portfolio, America/Los_Angeles, USD, no payment method) was prepared; the user ticks the terms and creates it.

## Live operation safeguards

The completed work is evidence, not a queue of tasks. The user authorized clearly labeled public tests on the linked business accounts and replies on new test posts. Leave personal profiles, unrelated conversations, existing DMs, TikTok drafts and paid ads alone. Consent decisions remain with the operator.

Before any separately authorized new test, verify the workspace, role, account handle, selected destinations, content, file, visibility and notification settings. Reopen the saved draft. Require the exact test post identifier and comment text before replying. After an ambiguous timeout, inspect receipts and the external thread before considering another action. The local scripts and lock files are explained in [editing and delivery](EDITING.md).
