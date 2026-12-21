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

## Verification and local inference

Run the following against a local Worker after applying the D1 migrations and building.

```sh
npm test
node scripts/audit-api.js http://localhost:8787
node scripts/smoke.js http://localhost:8787
npx playwright install chromium
node scripts/visual-check.js http://localhost:8787
node scripts/interaction-check.js http://localhost:8787
```

The API audit covers all three synthetic incidents, cross-session isolation, same-origin checks, invalid candidates, approval ordering, simulation, verification and saved regression tests. Browser checks cover the checkout UI on desktop and mobile, keyboard controls, reduced motion and rejected candidates.

For a free CPU model, run a loopback-only [llama.cpp server](https://github.com/ggml-org/llama.cpp/releases) with a locally downloaded [Qwen2.5 0.5B Instruct GGUF](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF). For example, use `llama-server --model model.gguf --host 127.0.0.1 --port 8099 --n-gpu-layers 0`. The model and runtime are not included in the repository.

```sh
node scripts/benchmark-local.js http://127.0.0.1:8099
npx wrangler dev --local --port 8790 --var LOCAL_MODEL_URL:http://127.0.0.1:8099
```

Open http://localhost:8790 to try local inference. The Worker accepts only loopback HTTP model endpoints when explicitly configured. Never set this variable for a public deployment. The adapter validates structured output and falls back to rules on errors. The benchmark reports actual source, validation and latency for each scenario. Its detection metrics use 15 labeled synthetic windows and do not establish real-world accuracy.

Hosted inference remains disabled in the deployed configuration. Cloudflare model access and billing must be checked before enabling it. The application cap counts requests, not neurons, and does not guarantee a spending limit on paid plans. The model can choose the order of the two read-only evidence tools. The orchestrator enforces the allowlist, requires both sources and validates the proposal. Rules provide the same workflow when inference is disabled or fails. The model cannot approve or execute changes. All rollout and verification signals are synthetic.

## Production operations

A separate authenticated operations workspace, signed Sentry ingestion, optional Cloudflare Worker metrics, allowlisted human-approved remediation and measured verification are implemented behind configuration. See [Production operations setup](PRODUCTION-OPS.md). Real accounts and credentials must be configured before these integrations are active.
