# ItsaDemo! Scenario Recorder · Store release

**Local release candidate for Chrome and Edge desktop.** Keep the full kit private. Give each store only its own ZIP from `uploads/`. Neither store needs the reviewer notes, screenshots or the outer ZIP inside the extension.

## Checklist for the publisher

1. Review [the disclosures](disclosures.md) against service operations and the current developer agreements. Confirm the publisher identity, support@itsademo.app mailbox, and privacy statements, including Chrome Limited Use and Workspace scenario handling.
2. Release the website and compatible Workspace. From a signed-out session, check [help](https://itsademo.app/recorder), [privacy](https://itsademo.app/recorder-privacy), [sample download](https://itsademo.app/forma.itsademo.json) and [practice site](https://itsademo.app/forma.html). Keep these URLs available without signing in. Verify the email address accepts requests.
3. Prepare two isolated reviewer accounts with no customer material. Run [the reviewer flow](reviewer.md) on the deployed service from clean browser profiles. Supply credentials only through each store’s private access fields.
4. Use [listing.md](listing.md) for the description and links. Pick the four browser-specific screenshots starting with 04, then 02, 01 and 03. The artwork folder holds shared 440 × 280 and 1400 × 560 promotional tiles.
5. Follow [Chrome Web Store publishing](https://developer.chrome.com/docs/webstore/publish) in the [developer dashboard](https://chrome.google.com/webstore/devconsole). Register the verified publisher, upload the Chrome ZIP, use the 128 px icon and [Chrome image guidance](https://developer.chrome.com/docs/webstore/images). Complete privacy, test access, distribution and visibility choices. Use deferred publishing to keep release under publisher control.
6. Follow [Edge Add-ons publishing](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension) in [Partner Center](https://partner.microsoft.com/dashboard/microsoftedge/overview). Use the Edge ZIP and 300 px logo. Check publisher details, markets, language, privacy responses, support and certification notes. Confirm publishing settings before submitting.
7. After approval, record both store IDs and URLs. Test each store-signed install and update independently. Verify Devices, pairing, private upload, review, editing and download before promoting the links. Existing unpacked users should finish local recordings and uploads, unpair and disable the unpacked copy, then install and pair the store copy. Local extension data belongs to a particular installation.

## Reproduce from the repository root

Use project dependencies, Chrome and Edge desktop, and the local platform test PostgreSQL service. Set `ITSADEMO_LOCAL_PG_PORT` to the local Compose port if needed.

- `npm run store:build` creates the two upload files, icons and SHA256SUMS. The same reviewed bytes work for both stores. Only the production Workspace can coordinate the store build. Local development uses the separate unpacked source.
- `npm run store:test` rebuilds and tests those package entries in temporary browser profiles against a local test workspace. It captures sample interactions, checks omission of typed text, imports the six-step Forma scenario, links a tab, approves playback, watches the recording and verifies download. Requests for the production workspace and sample page are routed locally. This check does not test live authentication or store signing.
- `npm run store:kit` rebuilds and checks that both browser test receipts match the upload hashes. It produces the full kit in `browser-stores/out/<version>/`. Check the screenshots manually before each submission. The checks folder contains the tested browser builds and package hashes.
- For changes to pairing, upload or rendering, also run `node platform/extension-check.mjs --devices --azurite --docker-render` against the local test services.

For later revisions bump the manifest and both recorderBuild constants together. Rebuild and rerun all tests for each release. Keep store account credentials and private keys out of version control.

## Other browsers

- **Safari on iPhone, iPad and Mac** is the next mobile target. [Apple’s App Store Connect packager](https://developer.apple.com/safari/extensions/) accepts a web extension from any computer. First adapt background events, permissions, tab selection, storage and update detection. Prove recording with explicit user approval, private checkpoints, file review and uploads on physical devices through TestFlight. Use screen recording and file import where direct tab video is unavailable.
- **Firefox and Zen** share a distribution path. Prepare a [Mozilla Add-ons build](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/) with a Gecko ID, background scripts and [data collection declarations and consent](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/). [Zen installs Mozilla add-ons](https://docs.zen-browser.app/user-manual/extensions). Test both independently.
- **Shared engineering constraint** — movie.js requests chrome.tabCapture.getMediaStreamId with a consumer tab. worker.js uses importScripts and runtime.getContexts. Verify equivalents, media encoding, storage.session and user gesture rules on each target. See [Mozilla’s tabCapture tracker](https://bugzilla.mozilla.org/show_bug.cgi?id=1391223). Hide unsupported capabilities and distinguish step authoring from video recording. Do not ship a renamed Chromium ZIP to these stores.
- **Additional reach** — test the existing Chrome listing on [Brave](https://brave.com/learn/using-chrome-extensions-in-brave/) and [Vivaldi](https://help.vivaldi.com/desktop/appearance-customization/extensions/). Evaluate [Opera Add-ons](https://addons.opera.com/en/extensions/) separately and [Samsung Internet](https://developer.samsung.com/browser/android/extensions-dev-overview.html) for Android. Store availability alone does not establish recording compatibility.
