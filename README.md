# IncidentPilot AI

An incident investigation and fix verification workspace for small backend teams. The interface is adapted from the approved IncidentPilot production prototype. All incidents and rollout results are synthetic.

Live Cloudflare deployment: https://incidentpilot-ai.incidentpilot-ai.workers.dev

## Architecture

The React interface calls a Cloudflare Worker. The Worker reads incidents and stores scoped comparison, approval, simulation and regression records in D1. The deterministic simulator runs inside the Worker. Optional Workers AI suggestions are validated against the evidence-backed configuration. No production systems are connected.

The Worker defaults to rules only. AI is disabled until the account owner confirms the Workers Free plan and explicitly enables it. The optional AI adapter supports Qwen and GPT-OSS, with a ten-request daily application cap and a deterministic fallback. This cap does not guarantee zero cost on a paid account. Keep the account on Free and check Cloudflare usage.

## Local development

Use Node.js 24 or newer.

```sh
npm ci
npm test
npm run build
npx wrangler d1 migrations apply incidentpilot-ai --local
npx wrangler dev --local --port 8787
```

Open http://localhost:8787. Run `node scripts/smoke.js http://localhost:8787` against the running Worker. Run `npx playwright install chromium` and `node scripts/visual-check.js` for desktop and mobile workflow checks.

## Cloudflare Free deployment

1. Authenticate with Wrangler using an account on Workers Free.
2. Create the D1 database with `npx wrangler d1 create incidentpilot-ai`. Replace the placeholder database ID in `wrangler.jsonc` with the returned ID.
3. Apply migrations with `npx wrangler d1 migrations apply incidentpilot-ai --remote`.
4. Run `npm run build` and `npx wrangler deploy`.
5. Run the smoke test against the returned HTTPS origin. Review Workers observability and D1 usage.

The GitHub workflow verifies tests and builds on pushes and pull requests. Deployment remains manual until a narrowly scoped Cloudflare CI token is configured. No paid fallback or automatic upgrade is configured.

## Workflow

Open the checkout incident, inspect its evidence and run the investigation. In Fix Lab compare the candidate, approve the controlled simulation, simulate rollout and verify the measured windows. Save the regression test to D1. A demo session owns its records. Demo sessions are anonymous and do not grant production privileges.

Three seeded scenarios are available in the D1 incident API. The approved interface showcases checkout. Real identity, ingestion and production deployment integrations are future work.

## Limits and references

Cloudflare Workers Free has request and CPU limits. D1 and Workers AI have separate quotas. Workers AI offers 10,000 neurons per day on Free; excess calls fail. See [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) and [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/). Keep inference disabled until the account plan is verified.

The architecture handoff and user guide are included in `architecture.html` and `guide.md`. The design source is the approved production prototype from the earlier design conversation.
