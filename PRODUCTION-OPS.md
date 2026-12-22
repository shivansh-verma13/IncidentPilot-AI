# Production operations setup

The public demo remains synthetic. The live deployment uses IncidentPilot owner sessions. Sign in at /#/sign-in, then open /recovery#/self-ops for traffic, release history and application recovery. The service requires a valid session and explicit self_operators membership. Ordinary accounts have no access. When OPS_OWNER_ACCESS is true and both Access settings are absent, /#/ops accepts the owner for viewing. External remediation stays restricted to separately authorized Access approvers.

## Production recovery

The primary Worker has a private BASELINE service binding to incidentpilot-baseline-8405fd8, built from commit 8405fd8 using npm ci and npm run build with the original D1 and AI bindings. Its Wrangler config uses that separate name, workers_dev false and preview_urls false. Keep that deployment frozen. For future releases, create a separately named known-good baseline and verify its compatibility before changing the binding. Retain compatibility with the shared D1 schema.

GET /api/recovery-health checks the private homepage and Worker/D1 status without forwarding cookies. To switch production, enter a reason, select the alternate release and confirm. The server records the owner and revision atomically and rejects stale choices. New application requests follow the selected release. Reload open tabs. Sign-in, operations, analytics, recovery and the asset resolver remain on the controller. The resolver tries the selected release first and uses the other release for missing hashed assets. Switch back at /recovery#/self-ops. This cannot recover a broken controller, service binding or D1 outage. No schema reversal occurs.

### Automatic application rollback

A Cloudflare cron runs every minute while the current release is selected. It independently requests the homepage, its JavaScript entry and /api/showcase on both releases. Three consecutive failed current checks with a healthy baseline trigger an immediate repeat of both probes. If confirmed, the controller atomically appends one system:health-check entry to release_history and routes new traffic to the baseline. No approval is needed. Healthy checks, an unhealthy backup or a skipped minute break the streak. Replayed minutes and obsolete revisions cannot switch traffic. A manual return to current starts a new observation period.

This detects missing or unavailable application resources and failed Worker/database health checks. It cannot detect every browser bug or business logic error. A shared outage, unavailable scheduler, broken controller or exhausted quota can prevent recovery. Automatic return is restricted to the verified paths below. Check release_probe_state for the last UTC minute (Unix minutes), revision, current_ok, baseline_ok and failures. Manual selection of baseline suspends automatic return. The independent GitHub workflow continues checking the public service.

Run node scripts/rollback-drill.js to exercise the release decision in isolation. Never inject failures into production.

### Automatic diagnosis and repair

After a system rollback, the scheduled handler checks the inactive application and the serving baseline once a minute. Release history records the confirmed failing component. The release_repair_state row for each rollback revision records the latest diagnosis, candidate mode, attempts and successful checks. A failed health response or database check blocks return. The probes verify HTML, the entry script response and Worker/D1 status. They do not execute browser logic.

For an unavailable HTML page or entry script, the controller tests the current API with a separate, private static copy of the release. GET /api/repair-health checks this combination. If the original service has recovered, it tests that instead. Five consecutive successful minutes in the same mode and an immediate repeat must pass with a healthy baseline. An atomic release_history entry then selects current traffic via system:asset-repair or system:recovered. Owner decisions take precedence. A new rollback within 24 hours of an automatic return holds the backup until the cooldown expires.

This is a routing repair. It neither edits source nor publishes a new Worker version at runtime. Keep incidentpilot-assets-7cb12da private and frozen. For a new frontend build, publish the same dist directory with a new service name using a versioned copy of wrangler.repair.jsonc, then update REPAIR_ASSETS in the controller configuration. Never point the binding at an unrelated build.

## Application analytics

The controller attempts one D1 counter write per response, including static traffic. It groups status, counts and handler duration by hour and broad request category, with opportunistic cleanup after 30 days. The owner sees 24 hourly buckets. No visitor identifiers or URLs are stored in counters. Provider-side failures, network time and failed writes are excluded. All requests consume Workers and shared D1 quotas. Exhaustion can interrupt both operations and analytics. The public monitor remains sampled. Scheduled Actions checks are independent and may run late.

## Optional Cloudflare Access for external integrations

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
