# Deploying ItsaDemo!

ItsaDemo runs on the shared WizeWorks AKS cluster (`aks-sparx-prod-cus`) in namespace `itsademo`. [The workflow](../.github/workflows/deploy.yml) builds three images on each push to `main`. The browser image stays outside the normal rollout.

| Host | Service | Source |
| --- | --- | --- |
| `itsademo.app` (`www` redirects) | `site` | [deploy/site](site/) — the home and "your AI" pages from `web/public` |
| `studio.itsademo.app` | `app` | [platform/serve.mjs](../platform/serve.mjs) — API and Studio |
| `mcp.itsademo.app` | `mcp`, which selects the `app` pods | [platform/workspace-mcp.mjs](../platform/workspace-mcp.mjs) — the MCP endpoint only |
| (none) | `render` | [platform/render-worker.mjs](../platform/render-worker.mjs) — exports, previews and probes |

The database, vault, storage, routes, DNS and deploy identity live in `wizeworksllc/wize-infrastructure` (`terraform/envs/azure/itsademo.tf`, `terraform/bootstrap-azure/itsademo.tf`). Change them there and release that repository first.

## How a release works

1. Build `itsademo-platform`, `itsademo-site` and `itsademo-record`. Each Dockerfile runs an import check. Pull requests build without pushing.
2. Read secrets from `kv-itsademo-prod-cus`. A missing required secret stops the release.
3. A Job creates the `itsademo_app` role and gives it the `itsademo` database. The API runs its own migrations at startup as that owner, like the local preview.
4. Apply [deploy/k8s](k8s/) with every image pinned to the commit SHA.

## Secrets

Terraform writes `DATABASE-ADMIN-URL`, `ITSADEMO-APP-PASSWORD`, `ITSADEMO-DATABASE-URL`, `BETTER-AUTH-SECRET`, `ITSADEMO-RENDER-TOKEN`, `ITSADEMO-RUNNER-TOKEN`, `AZURE-STORAGE-ACCOUNT` and `AZURE-STORAGE-KEY`.

A person loads the rest:

```sh
az keyvault secret set --vault-name kv-itsademo-prod-cus --name RESEND-API-KEY --value '<key>'
az keyvault secret set --vault-name kv-itsademo-prod-cus --name ITSADEMO-MAIL-FROM --value 'ItsaDemo! <noreply@itsademo.app>'
az keyvault secret set --vault-name kv-itsademo-prod-cus --name GHCR-PULL-USER --value '<github user>'
az keyvault secret set --vault-name kv-itsademo-prod-cus --name GHCR-PULL-TOKEN --value '<classic token, read:packages only>'
# Optional Google sign-in. Redirect URI: https://studio.itsademo.app/api/auth/callback/google
az keyvault secret set --vault-name kv-itsademo-prod-cus --name GOOGLE-CLIENT-ID --value '<id>'
az keyvault secret set --vault-name kv-itsademo-prod-cus --name GOOGLE-CLIENT-SECRET --value '<secret>'
```

Mail is required: without it nobody can verify an account, so the API refuses to start. Verify `itsademo.app` in Resend and add its DNS records to wize-infrastructure (`terraform/modules/dns`), not by hand in Cloudflare.

## Network policy

[network-policy.yaml](k8s/network-policy.yaml) denies all traffic, then allows Caddy to `site` and `app`, `render` to `app`, and `app` to its database subnet and public HTTPS. Cilium is active on the shared cluster. Before another cluster-wide node replacement, review the [ingress interruptions and recording checks](../docs/AKS-RECORDING.md#production-trial-results).

## Recording and review

The API applies migrations through 015 on startup. Roll out the matching API and render image together. The render worker handles video inspection, assembly exports and interactive privacy masks. Masked copies return directly to the browser for review and download. They do not replace originals. The static site serves the guides at `/site-connections` and `/recording-storage`.

The optional API settings `ITSADEMO_CLOUD_STARTS_24H` and `ITSADEMO_WORKSPACE_MEDIA_BYTES` are unset by default. See [workspace storage](../platform/README.md#storage-and-trash) and [account starts](../platform/README.md#account-cloud-starts). The settings do not start a recording worker.

## Workspace MCP

The platform image also installs the locked MCP package. The API serves the endpoint on the host in `ITSADEMO_MCP_ORIGIN`, at `/` and `/mcp`, with videos at `/mcp/videos/{id}`. Sign-in stays on the Studio host. Preserve the Authorization header, and exclude those headers and request bodies from logs. The release check verifies that the endpoint returns 401 without credentials and that both metadata addresses answer. After a change, then test one disposable [Workspace connection](../mcp/README.md#connect-an-assistant-to-workspace) and revoke it.

## External recording rollout

The API supports [on-demand recording workers](../platform/README.md#external-recording-workers). Keep the production environment variable `ITSADEMO_EXTERNAL_RECORDING` in GitHub Actions unset while the execution environment is being prepared. A normal release then leaves cloud recording disabled. Setting it to `true` makes the next release require `ITSADEMO-RUNNER-TOKEN` from Key Vault. The render deployment continues to receive only its own worker credential.

1. Test in staging with an isolated recording host. The current supervisor requires a trusted Docker host, a local pinned browser image and the verified sandbox profile. Run `node platform/record-worker.mjs --watch` on that host for a self-contained scheduler. The browser-only `Record.Dockerfile` cannot claim jobs. Never give it the runner credential or a Docker socket.
2. For the [AKS trial](../docs/AKS-RECORDING.md), keep the Container Apps job disabled. The [separate template](aks-recording/trial.yaml) starts paused with zero relay replicas. Run only after testing enforcement and the sandbox. KEDA polls the relay for a count every 15 seconds and can schedule at most one browser at a time. The trial is limited to one workspace. Keep the general external recording setting off.
3. Confirm a zero metric when idle. Start a signed-out walkthrough from a phone and close the tab. Check the saved video and download. Repeat with private sign-in, confirm the form is absent from the movie and verify that cancelling before capture leaves no output. Check isolation between two simultaneous workspaces. Monitor queued age and failures as well as polling. A recent poll cannot prove that a browser successfully started.
4. To disable, pause new requests, drain or cancel any queued and active takes, stop the scheduler, unset the GitHub variable and redeploy. Revoking the credential during a take can interrupt it. Inspect the target before starting a replacement.

### Temporary single-workspace verification

With the full pool off, an operator can set `ITSADEMO_RECORD_TRIAL` on the API deployment to `workspace-uuid:expires-unix-ms:sha256-hex`. Generate a fresh 32-byte random key locally, give the trusted supervisor its lowercase hex form and compute the fingerprint over that hex string. Keep the key in process memory. Use an expiry within one hour. The API limits visibility, submissions, demand, claims and lease access to that workspace and rejects the key after expiry. Finish or cancel test jobs before stopping the worker and removing the setting. Never set this alongside `ITSADEMO_RUNNER_TOKEN`.

## Recording isolation trial

Use [Recording isolation trial](../.github/workflows/recording.yml) on the deployed main revision. It shares the production deployment lock. Start with `verify` to run a blank, credential-free Chromium pod and network checks on the Spot pool. The temporary Jobs are removed after the check. A positive result still needs a real Studio test.

For an approved session, choose `start` and the UUID of the designated workspace. This repeats the checks, enables a 45-minute trial, and starts a single relay. The API automatically expires access. Drain the queue and choose `stop` to pause KEDA, scale down the relay and remove the trial setting and credentials. Stop before a normal release. Never run this alongside the full external scheduler.

## Remaining checks

- **Phone acceptance.** Verify public and signed-in capture on a phone with the author's computer offline.
- **Automated tests in CI.** Run `npm test` and `npm run test:platform` locally before merging.
