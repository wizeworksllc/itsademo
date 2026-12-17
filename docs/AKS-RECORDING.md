# On-demand recording on AKS

**Scoped AKS trial, 16 December 2026.** The [orchestrator](../platform/aks-orchestrator.mjs) and [browser client](../platform/aks-browser.mjs) share the existing runner, live network controls and video verification path. Regular releases build the images. The [manual workflow](../.github/workflows/recording.yml) controls the trial separately. Use `verify` for blank checks, `start` with the approved workspace UUID for up to 45 minutes, then `stop` to pause scaling, shut down the relay and remove temporary credentials. Expiry alone does not clean up resources.

## Why reuse the cluster

A second running AKS cluster needs its own [system pool](https://learn.microsoft.com/en-us/azure/aks/start-stop-cluster). The current cluster already pays for that capacity. A separate [autoscaled user pool](https://learn.microsoft.com/en-us/azure/aks/scale-cluster) can have a minimum of zero. Start with a maximum of one node and one simultaneous recording. Increase the limits after measuring performance and cost.

Pod lifetime and node billing differ. The first take after idle may wait for node provisioning, scheduling and a browser image pull. The node can remain billable during [autoscaler cooldown](https://learn.microsoft.com/en-us/azure/aks/cluster-autoscaler). Measure total node minutes, including startup and idle time, per successful video. Show users “Starting a cloud browser” while waiting and offer cancellation.

## Spot and regular capacity

Use regular nodes for the orchestrator and a dedicated [Spot pool](https://learn.microsoft.com/en-us/azure/aks/spot-node-pool) called `recspot` for disposable tests, minimum zero and maximum one. Spot capacity can disappear mid-take. Plan a separate regular pool for work that cannot tolerate interruption. Priority is fixed at pool creation.

On 16 December 2026 the [Azure retail API](https://learn.microsoft.com/en-us/rest/api/cost-management/retail-prices/azure-retail-prices) listed Central US Linux Standard_D4ads_v7 compute at $0.228/hour regular and $0.042066/hour Spot. That saves about $18.59 per 100 allocated node-hours at those rates. Excludes disks, network, other services and failed attempts. Refresh the rates before provisioning. The approved Central US Spot limit is now four vCPUs. Azure reported zero used and listed this four-vCPU, 16 GiB SKU as Spot-capable with no subscription restrictions. Quota does not reserve capacity. No matching historical eviction rate was returned. The [VM family](https://learn.microsoft.com/en-us/azure/virtual-machines/sizes/general-purpose/dadsv7-series) supports nested virtualization. Check actual [Kata](https://learn.microsoft.com/en-us/azure/aks/use-pod-sandboxing) scheduling and capacity in a trial.

Before claim, a missing worker leaves the take queued and cancellable. After claim, loss of the browser interrupts the take. A replacement pod may serve the next eligible job but must never silently repeat clicks, form submissions or private sign-in. Test both cases before permitting any recording on Spot.

## What runs where

1. **Studio API and PostgreSQL** retain the existing queue, workspace limits, approval, private preview and storage rules. Enqueue once and keep the take cancellable while waiting.
2. **The trusted relay** on the existing pool holds the runner credential. Each [KEDA metrics request](https://keda.sh/docs/2.21/scalers/metrics-api/) to `GET /backlog` on port 8080 polls `GET /v1/runner/trial/backlog`. Only the count (zero or one) reaches KEDA. An unavailable API returns 503. Polling with zero browsers keeps Studio online. If polling stops, the API's 90-second availability window expires.
3. **KEDA** creates a [ScaledJob](https://keda.sh/docs/2.21/reference/scaledjob-spec/) for a waiting take. Pin the browser image by digest. Require the dedicated pool, a matching taint and toleration, and the [Kata runtime](https://learn.microsoft.com/en-us/azure/aks/use-pod-sandboxing). Use one pod per Job, `restartPolicy: Never`, `backoffLimit: 0`, a bounded deadline and cleanup after termination. Test pending-job accounting before increasing concurrency. The API metric excludes claimed jobs.
4. **The browser pod** starts and closes a sandboxed Chromium instance before opening an HTTP/2 stream over TLS 1.3. The [admission check](../platform/aks-identity.mjs) uses [TokenReview](https://kubernetes.io/docs/reference/access-authn-authz/service-accounts-admin/) for a projected, pod-bound token with a dedicated audience. It checks the running pod, source IP, owner, service account, pool, runtime and digest. Creating a Kubernetes Lease named after the pod UID consumes that identity once, including across relay restarts. The marker is garbage collected with the pod. The browser receives no runner, storage or general Kubernetes API credentials.
5. **The trusted relay** claims a take with `POST /v1/runner/trial/claim` only after admission. Both trial routes require the matching `X-Recording-Workspace` and active trial credential. The 15-second recording lease starts after the cold start. An empty claim ends the spare pod. The [network relay](../platform/live-network.mjs) enforces the approved destinations. One stream carries the validated script, private control packets, scene signals, report and MP4. Keep stream contents and credentials out of logs.
6. **Completion** uses the existing API to verify and publish the MP4 and report. Delete temporary data and exit. A lost worker interrupts the take. Never replay a user’s clicks automatically. Confirm the worker pool scales down when idle.

## Production trial results

On 16 December 2026, the [infrastructure release](https://github.com/wizeworksllc/wize-infrastructure/actions/runs/49963554810) migrated the cluster to Cilium. Public routes timed out twice as the Caddy replicas sharing a single ReadWriteOnce disk moved together onto and off the surge node. RocketEase and WizeLens were among the affected routes. All ten public checks recovered. Before another node reimage, verify that ingress can serve from independent nodes through a drain, including certificate storage. Track this in the shared infrastructure project.

The initial browser check failed because it assumed Docker's filter count. After the [fix](https://github.com/wizeworksllc/itsademo/pull/7), the [scoped trial](https://github.com/wizeworksllc/itsademo/actions/runs/49968759162) recorded the [HTTPBin example](../platform/examples/live-uuid.json) twice from hosted Studio. Both used the already provisioned Spot node. Queue-to-completion times exclude provisioning.

| Take | Elapsed | Video | Decoded frames | Bytes |
| --- | ---: | ---: | ---: | ---: |
| First | 26.1 s | 9.533 s | 286 | 410,168 |
| Second | 17.6 s | 9.500 s | 285 | 409,425 |

Both private H.264 files were 1440 × 810. Each SHA-256 matched its stored checksum and FFprobe decoded every frame. The first played through to the HTTP 200 response and generated UUID in Studio. The blocked Google Fonts request did not prevent the walkthrough. Leave optional domains blocked unless the user needs them. The [stop workflow](https://github.com/wizeworksllc/itsademo/actions/runs/49969376858) paused KEDA, scaled the relay to zero and removed temporary access. The videos remain in the test workspace.

## Authenticated browser results

On 16 December 2026, the [private Studio trial](https://github.com/wizeworksllc/itsademo/actions/runs/49990025450) reached the protected SauceDemo catalog with capture off. The first-screen review expired before capture. A later preview started after the queue check and was interrupted by shutdown. Neither produced a movie. The stop workflow now checks for active browser pods again before shutdown. Keep checking the queue as well.

The separate [automated Azure check](https://github.com/wizeworksllc/itsademo/actions/runs/49992516834) passed with an Azure Kata browser and a local phone-sized Studio panel. The controller used the published training account. The first attempt stopped at sandbox verification because a Kata exec process lacked the entrypoint's NoNewPrivs flag. The test launcher now applies `setpriv --no-new-privs` before Node starts. The original renderer checks still run.

The test verified zoom, forward and backward navigation, focus outlines on both fields and private text submission. All 19 reported steps across four scenes completed. The H.264 movie ran 25.767 seconds at 1440 × 810. Its SHA-256 matched the report. All 773 frames decoded and passed the login-screen comparison. No sample values were found in the movie bytes or serialized job and report. Two resource requests were blocked. Visual review confirmed Products, the open price menu, the $9.99 bike light and the return to Products. The test left the cart alone.

A separate local Studio run with PostgreSQL and Azurite passed background capture, playback, download, checksum verification and cancellation before approval.

### Live Studio verification

The [hosted release](https://github.com/wizeworksllc/itsademo/actions/runs/49997300316) and [scoped Azure trial](https://github.com/wizeworksllc/itsademo/actions/runs/49997584563) passed both paths on 16 December 2026. The author signed in to hosted Studio in a fresh Chrome window. Both private videos played to the end in Studio. Downloads matched the reports and storage checksums. Anonymous media requests were denied.

| Recording path | Request to completion | Video | Result |
| --- | ---: | ---: | --- |
| Hosted Studio to paired CLI | 19.2 s | 12.167 s | Recorded Forma, uploaded and reviewed. Revoked the test device and removed its local credential. |
| Hosted Studio to AKS | 70.5 s | 25.767 s | Signed in to SauceDemo with the public sample through the regular private panel. Recorded and reviewed all four scenes. |

The second take ran with the CLI unpaired and the normal `start` configuration. The browser was already provisioned for isolation checks. Timing includes the private handoff and excludes pool startup. The test closed the author tab during recording, then reopened Studio for playback and download. All 773 frames passed comparison against the sign-in form. Neither the downloaded report nor movie bytes contained the sample values. The author confirmed receipt of the completion email. This run predates inline email stills.

The [stop workflow](https://github.com/wizeworksllc/itsademo/actions/runs/49998343482) removed temporary access. Physical phone testing with the desktop switched off remains a separate launch check.

## Readiness checks

The shared cluster now has Cilium enforcement, managed KEDA and a separate Kata Spot pool capped at $0.06 per allocated compute hour. The first blank check scaled from zero to one and confirmed the relay was reachable while the six restricted TCP destinations were blocked. Repeat the checks on every trial.

- Start with a non-recording test pod. Verify actual isolation from other namespaces, cluster services, node and metadata endpoints, and direct Internet access. [Enabling enforcement](https://learn.microsoft.com/en-us/azure/aks/use-network-policies) affects the shared cluster and needs a separate rollout plan. Do not run an untrusted browser there until these tests pass.
- The [preflight](../platform/aks-sandbox.mjs) checks a blank page before the trial and before each browser connects. The first Kata guest reported zero launcher filters and one Chromium renderer filter. Docker reported one and two. Require every renderer to add a filter and PID namespace over its own launcher's baseline, with seccomp filter mode and no new privileges. Missing evidence blocks the take. Keep the pod's RuntimeDefault setting and Kata isolation. This check does not establish that the guest applies a container-wide seccomp filter.
- Restrict the first live test to **Live recording test**. From a phone with the desktop off, record a public HTTPS site, close Studio after capture starts, reopen it, play the video and compare the downloaded checksum. Repeat with a signed-in training app. Check that login frames stay out of the recording, and cancel a private preview to verify no output is published.
- Test cancellation during a cold start, loss of an active worker, duplicate scheduling and workspace isolation. Record cold and warm wait times, peak memory and time to zero nodes. Disable new starts, drain running work and revoke the trial credential when finished.


## Reproduce the local checks

Run from the repository root with Node 24, both sets of npm dependencies, OpenSSL on PATH and the local PostgreSQL fixture available. The optional browser checks also require Docker Desktop, FFprobe and public HTTPS access. The private sign-in check uses local Chrome and FFmpeg.

```sh
npm run test:aks --prefix platform
node platform/browser-sandbox.mjs
docker build -t itsademo-platform:aks-check -f platform/Dockerfile .
docker build -t itsademo-record:aks-check -f platform/Record.Dockerfile .
npm run test:aks:browser --prefix platform
npm run test:aks:store --prefix platform
node platform/aks.test.mjs --browser --training
```

The [tests](../platform/aks.test.mjs) exercise actual TLS and HTTP/2 with simulated Kubernetes admission and runner responses. They check rejection of a mismatched certificate, one-use pod identity, duplicate capacity, private control handoff, interruption, cancellation, block upload and checksum. The hosted API tests use disposable PostgreSQL databases. The optional smoke test runs real Chromium without a Docker network, bridges only TLS bytes to the local relay, and records the [HTTPBin UUID walkthrough](../platform/examples/live-uuid.json). It verifies the received file with FFprobe and removes it. A local pass does not establish AKS isolation.

The optional `test:aks:store` check runs [Find a product by price](../platform/examples/live-store.json) through the TLS relay. A disposable, phone-sized Studio panel uses the public sample account shown by the SauceDemo training store. The test checks focus, zoom and navigation, approves the protected start, closes the author tab and verifies the four scenes and MP4 checksum. It checks for sample values in the output and compares decoded frames against the empty sign-in form. This visual check only detects similar frames. It cannot rule out arbitrary personal information. The test simulates the Kubernetes and API endpoints locally and leaves the hosted trial unchanged.

## Automated Azure sign-in check

Use the same local prerequisites as the browser checks, plus kubectl access to the recording namespace. Select `verify-store` on main in the [trial workflow](../.github/workflows/recording.yml). Leave the workspace blank. After the network and sandbox probes pass, wait for the `store-check` pod to be Ready, then run this command within six minutes.

```sh
node platform/aks.test.mjs --browser --store --azure-store
```

The phone-sized Studio panel and TLS relay run on the operator's computer. The unmodified public SauceDemo walkthrough runs in Chromium on the Azure Spot node. The panel taps the username field, zooms, checks both directions of field navigation and the focus outline, submits the public sample values, checks Products and approves capture. It closes the author tab as recording begins. Only the isolated test uses a simulated queue and admission response. The browser pod has no mounted credentials. The operator streams TLS over kubectl and saves the checked MP4 in a new ignored `platform/.local/azure-store-*` folder. No movie goes to GitHub or Studio.

The workflow removes both probes and the test Job after verification or timeout. No separate stop operation is required. Check the pool returns to zero. This exercises the real Azure browser and private panel, leaving hosted Studio storage, production scheduling and physical phone acceptance for supervised trials.

## Hosted training store check

For the approved test workspace only, select `start-store` in the [trial workflow](../.github/workflows/recording.yml). This opts the isolated browser into the public sample login for the unchanged [training project](../platform/examples/live-store.json). In Studio, select **Sign in before recording** and **Open private browser**. The test reads the standard sample credentials from SauceDemo at runtime and opens Products before the private preview. Never enter a personal account. Verify Products, choose **Check start page**, then **Start recording**. Check all four scenes, the saved checksum and the first frame. Drain and run `stop` as usual.

The sample requires the exact scenario hash, a private start, and only the training origin. Extra connections, alternate sign-in providers and custom branding are excluded. The default `start` workflow has no sample login. The local `--training` check exercises the same setup. Keep `test:aks:store` for manual field navigation coverage.

## Running another supervised trial

1. Keep the general scheduler off. Confirm the deployed API matches main and the designated workspace has no outstanding jobs. Review permissions on the recording namespace, especially workload creation, token issuance, TokenReview, pod reads and Lease creation.
2. Use [Recording isolation trial](../.github/workflows/recording.yml) on main. The [controller](../deploy/aks-recording/control.mjs) resolves digests and the Service IP, dry-runs resources and launches the two temporary checks. Use `verify` to test without enabling capture. A failed probe must stop activation.
3. For an approved session, choose `start` with the workspace UUID. It repeats verification, generates temporary credentials and activates the relay and scaler. In Studio, confirm the intended project, destination and sign-in mode before recording. No browser job should run while idle.
4. Verify one new Job per take, a single-use Lease, a terminal Studio state and a playable MP4. KEDA reported a stale Paused condition even while creating Jobs in this trial. Check the pause annotation, scaler events and actual Job activity together. Avoid logging tokens, scripts, sign-in details or video content.
5. Drain the queue and run `stop` before the trial expires or a normal release starts. The workflow rechecks for active browser pods. If a new browser appeared, let it finish or cancel the preview, then repeat the stop. Check the pause annotation is true, the relay is at zero and the API trial setting, trial and TLS Secrets and temporary CA are gone. The pull Secret stays in the restricted namespace. A completed Job may remain until cleanup. The cluster currently requires ten unneeded minutes before removing a node. Confirm both the AKS pool count and Kubernetes node list reach zero.
