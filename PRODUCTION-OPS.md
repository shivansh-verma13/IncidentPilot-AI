# Production operations setup

The public demo remains synthetic. The private operations workspace is available at `/#/ops`. It is closed by default and requires Cloudflare Access identity verification and an explicit operator allowlist. No production services are connected by deploying this code alone.

## Configure access

1. Create a Cloudflare Access self-hosted application protecting the hostname path `/api/ops/*`. Include only your authorized operators. Do not protect `/api/integrations/sentry` with interactive login, because Sentry must deliver signed webhooks there.
2. Set Worker variables `ACCESS_TEAM_DOMAIN` (for example `team.cloudflareaccess.com`), `ACCESS_AUD` (the application audience), `OPS_VIEWERS` and `OPS_APPROVERS` (comma-separated email addresses). Approvers also have view access. JWT signatures, issuer, audience and expiry are checked server-side. Configure Access on every hostname that serves this Worker.
3. Use Wrangler secrets or the Cloudflare dashboard for tokens. Never paste secrets into source control or chat.

## Connect Sentry

Create an internal Sentry integration with issue webhooks pointing to `https://YOUR_HOST/api/integrations/sentry`. Set `SENTRY_WEBHOOK_SECRET` to its client secret, `SENTRY_PROJECT_IDS` to the allowed numeric project IDs, `SENTRY_ORG` to the organization slug and `SENTRY_READ_TOKEN` to a token with `event:read` access. The webhook verifies the raw-body HMAC and stores only issue ID, project ID, title, level, status and timestamps. Titles can contain sensitive data, so restrict operator access and review retention before ingestion.

Sentry issue events are queried in adjacent five-minute windows. Counts are capped at 100 and capped results cannot establish recovery. A Sentry issue is not a service-level health guarantee. Check event sampling and ingestion delay before interpreting results.

## Optional Cloudflare Worker telemetry

Set `CF_ACCOUNT_ID`, `CF_ANALYTICS_TOKEN` with read-only account analytics permissions, and `CF_WORKERS_JSON` to a JSON mapping from Sentry project IDs to exact Worker script names. Queries use the Cloudflare GraphQL Analytics API. Only configured scripts can be queried. When enabled, recovery requires both a lower issue count and a lower Worker error rate with nonzero traffic. Adaptive analytics can be delayed or sampled.

## Human-approved remediation

Configure `OPS_ACTIONS_JSON` as an array such as `[{"projectId":"42","key":"rollback_checkout","label":"Roll back checkout","minEvents":10}]`. Keys identify operations implemented by your own deployment service. This does not grant permission to run arbitrary commands.

The operator can investigate, create an allowlisted proposal, approve it and separately dispatch it. A proposal expires after five minutes. Dispatch requires the approving operator, `OPS_DISPATCH_ENABLED=true`, a fixed HTTPS `REMEDIATION_URL` and secret `REMEDIATION_TOKEN`. The endpoint must independently authorize the action, enforce its own safeguards and honor the `Idempotency-Key` header. It receives `actionId`, `action`, `projectId` and `incidentId`. Return `{"applied":true,"actionId":"..."}` only after the change has actually been applied. Any ambiguous response is marked indeterminate and must be reconciled in the deployment system. There is no automatic retry or automatic rollback.

After five minutes, an operator can request measured verification. Audit records are stored in D1. Review retention, monitoring, incident response ownership and disaster recovery before enabling real actions.

## AI and cost

Operations model inference is off by default. `OPS_AI_ENABLED=true` enables an optional Workers AI recommendation using only counts and allowed action keys. It cannot execute actions. Verify the Cloudflare billing plan first. The shared ten-request daily application cap is not a monetary cap. Rules remain available if inference fails. Do not enable paid services without authorization.

## Verification

`npm test` covers signed ingestion, JWT roles, scoped actions, duplicate dispatch prevention and recovery using mocked external services and an in-memory database. Real provider calls require your configured accounts and a controlled test incident. Run the public demo audits after deployment. Test the private flow with a staging project and non-production remediation endpoint before authorizing production dispatch.

References

- https://docs.sentry.io/integrations/integration-platform/webhooks/
- https://docs.sentry.io/api/events/list-an-issues-events/
- https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/
- https://developers.cloudflare.com/analytics/graphql-api/tutorials/querying-workers-metrics/
