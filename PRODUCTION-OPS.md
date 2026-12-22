# Production operations setup

The public demo remains synthetic. The private operations workspace is available at `/#/ops`. It is closed by default and requires Cloudflare Access identity verification and an explicit operator allowlist. No production services are connected by deploying this code alone.

## Configure access

1. Create a Cloudflare Access self-hosted application protecting the hostname path `/api/ops/*`. Include only your authorized operators. Do not protect `/api/integrations/sentry` with interactive login, because Sentry must deliver signed webhooks there.
2. Set Worker variables `ACCESS_TEAM_DOMAIN` (for example `team.cloudflareaccess.com`), `ACCESS_AUD` (the application audience), `OPS_VIEWERS` and `OPS_APPROVERS` (comma-separated email addresses). Approvers also have view access. JWT signatures, issuer, audience and expiry are checked server-side. Configure Access on every hostname that serves this Worker.
3. Use Wrangler secrets or the Cloudflare dashboard for tokens. Never paste secrets into source control or chat.

## Optional Sentry connection

Only use Sentry if the required integration and API are available on your existing free plan. Do not upgrade or start a paid trial. Create an internal Sentry integration with issue webhooks pointing to `https://YOUR_HOST/api/integrations/sentry`. Set `SENTRY_WEBHOOK_SECRET` to its client secret, `SENTRY_PROJECT_IDS` to the allowed numeric project IDs, `SENTRY_ORG` to the organization slug and `SENTRY_READ_TOKEN` to a token with `event:read` access. The webhook verifies the raw-body HMAC and stores only issue ID, project ID, title, level, status and timestamps. Titles can contain sensitive data, so restrict operator access and review retention before ingestion.

Sentry issue events are queried in adjacent five-minute windows. Counts are capped at 100 and capped results cannot establish recovery. A Sentry issue is not a service-level health guarantee. Check event sampling and ingestion delay before interpreting results.

## Free-first Cloudflare Workers monitoring

Sentry is not required. Set `CF_ACCOUNT_ID`, a narrowly scoped read-only `CF_ANALYTICS_TOKEN`, and `CF_WORKERS_JSON` to a mapping from numeric local project IDs to Worker script names, for example `{"42":"my-worker"}`. These IDs are local labels, not Cloudflare account IDs. Use the private workspace's **Sync Cloudflare Workers** button as an authorized operator. It creates or updates incidents when a five-minute window has errors and an error rate of at least 5%. Sync is limited to once per minute and ten configured Workers. A window with no traffic is inconclusive.

Configure Cloudflare Access using the steps above. Confirm the Workers and D1 account plans are Free before enabling monitoring. The application cannot inspect or change your account billing plan. Do not upgrade to resolve a quota error.

## Additional Cloudflare telemetry

Set `CF_ACCOUNT_ID`, `CF_ANALYTICS_TOKEN` with read-only account analytics permissions, and `CF_WORKERS_JSON` to a JSON mapping from Sentry project IDs to exact Worker script names. Queries use the Cloudflare GraphQL Analytics API. Only configured scripts can be queried. When enabled, recovery requires both a lower issue count and a lower Worker error rate with nonzero traffic. Adaptive analytics can be delayed or sampled.

## Human-approved remediation

Configure `OPS_ACTIONS_JSON` as an array such as `[{"projectId":"42","key":"rollback_checkout","label":"Roll back checkout","minEvents":10}]`. Keys identify operations implemented by your own deployment service. This does not grant permission to run arbitrary commands.

The operator can investigate, create an allowlisted proposal, approve it and separately dispatch it. A proposal expires after five minutes. Dispatch requires the approving operator, `OPS_DISPATCH_ENABLED=true`, a fixed HTTPS `REMEDIATION_URL` and secret `REMEDIATION_TOKEN`. The endpoint must independently authorize the action, enforce its own safeguards and honor the `Idempotency-Key` header. It receives `actionId`, `action`, `projectId` and `incidentId`. Return `{"applied":true,"actionId":"..."}` only after the change has actually been applied. Any ambiguous response is marked indeterminate and must be reconciled in the deployment system. There is no automatic retry or automatic rollback.

After five minutes, an operator can request measured verification. Audit records are stored in D1. Review retention, monitoring, incident response ownership and disaster recovery before enabling real actions.

## AI and cost

The Worker uses a direct Workers AI binding for synthetic investigations and explicitly opted-in private workspace reviews. The application caps calls at 12 per UTC day. The separate operations workspace remains on rules unless CLOUD_OPS_AI_ENABLED is explicitly enabled after reviewing its data handling. Local inference remains available for development through LOCAL_MODEL_URL.

Cloudflare Free quotas can interrupt service. A paid account can still incur its existing subscription or usage charges. Confirm the account is on Free and leave paid upgrades, trials and overages disabled.

## Verification

`npm test` covers signed ingestion, JWT roles, scoped actions, duplicate dispatch prevention and recovery using mocked external services and an in-memory database. Real provider calls require your configured accounts and a controlled test incident. Run the public demo audits after deployment. Test the private flow with a staging project and non-production remediation endpoint before authorizing production dispatch.

References

- https://docs.sentry.io/integrations/integration-platform/webhooks/
- https://docs.sentry.io/api/events/list-an-issues-events/
- https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/
- https://developers.cloudflare.com/analytics/graphql-api/tutorials/querying-workers-metrics/

## IncidentPilot service operations

The account shivansh_ip has owner-only Service operations access. It can propose, approve and apply a live Cloud AI configuration change, then propose a rollback. The control changes configuration in D1, not Worker code. Verification after five minutes uses sampled API errors and can be inconclusive. No action is applied automatically.

The signed GitHub status feed creates a private owner incident when the pinned verification workflow reports a failure. Repeated reports for the same run are deduplicated.

For a Worker code version rollback, an operator with Cloudflare Workers deployment access can list versions with npm run rollback:worker -- --list. Run npm run rollback:worker -- VERSION_ID in an interactive terminal to confirm a real rollback and provide a reason. The command checks Worker and D1 health afterward. This is a local operator command. Browser-triggered Worker version deployment requires a separately authorized deployment credential and executor.
