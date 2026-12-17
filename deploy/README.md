# Deploying ItsaDemo!

ItsaDemo runs on the shared WizeWorks AKS cluster (`aks-sparx-prod-cus`) in namespace `itsademo`. [The workflow](../.github/workflows/deploy.yml) builds three images on every push to `main` and deploys them.

| Host | Service | Source |
| --- | --- | --- |
| `itsademo.app` (`www` redirects) | `site` | [deploy/site](site/) — the home and "your AI" pages from `web/public` |
| `studio.itsademo.app` | `app` | [platform/serve.mjs](../platform/serve.mjs) — API and Studio |
| `mcp.itsademo.app` | `mcp` | [mcp/server.mjs](../mcp/server.mjs) |
| (none) | `render` | [platform/render-worker.mjs](../platform/render-worker.mjs) — exports, previews and probes |

The database, vault, storage, routes, DNS and deploy identity live in `wizeworksllc/wize-infrastructure` (`terraform/envs/azure/itsademo.tf`, `terraform/bootstrap-azure/itsademo.tf`). Change them there and release that repository first.

## How a release works

1. Build `itsademo-platform`, `itsademo-site` and `itsademo-mcp`. Each Dockerfile runs an import check. Pull requests build without pushing.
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

[network-policy.yaml](k8s/network-policy.yaml) denies all traffic, then allows Caddy to `site`, `app` and `mcp`, `render` to `app`, and `app` to its database subnet and public HTTPS. The cluster enforces it only after Cilium network policy is turned on in wize-infrastructure.

## Recording and review

The API applies migrations through 013 on startup. Roll out the matching API and render image together. The render worker handles video inspection, assembly exports and interactive privacy masks. Masked copies return directly to the browser for review and download. They do not replace originals. The static site serves the guides at `/site-connections` and `/recording-storage`.

The optional API settings `ITSADEMO_CLOUD_STARTS_24H` and `ITSADEMO_WORKSPACE_MEDIA_BYTES` are unset by default. See [workspace storage](../platform/README.md#storage-and-trash) and [account starts](../platform/README.md#account-cloud-starts). The settings do not start a recording worker.

## Not here yet

- **Managed cloud recording.** It will run in Azure Container Apps jobs (`itsademo_recorder_enabled` in wize-infrastructure, off by default): zero when idle, at most 2 at a time, never retried. The recorder polls the API with `ITSADEMO-RUNNER-TOKEN`. The API needs a `/v1/runner/backlog` count for the scaler and an external runner credential. Register `Microsoft.App` in the subscription first.
- **Automated tests in CI.** Run `npm test` and `npm run test:platform` locally before merging.
