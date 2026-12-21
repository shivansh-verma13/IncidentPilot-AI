# IncidentPilot AI

An incident investigation and fix verification workspace for small backend teams. The interface is adapted from the approved IncidentPilot production prototype. The public demo uses synthetic incidents and rollout results. Signed-in users can record their own incident evidence and decisions.

Live Cloudflare deployment: https://incidentpilot-ai.incidentpilot-ai.workers.dev

## Architecture

The React interface calls a Cloudflare Worker. The Worker reads incidents and stores scoped comparison, approval, simulation and regression records in D1. The deterministic simulator runs inside the Worker. The public demo uses Cloudflare Qwen for bounded, validated suggestions with a deterministic fallback. The separate operations workspace supports optional production integrations.

The deployed Worker uses the Cloudflare Workers AI binding on Workers Free. Local Qwen inference remains available for self-hosted development, with a rules fallback. No paid provider is configured.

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

Three seeded scenarios are available in the D1 incident API. The approved interface showcases checkout. The private workspace supports passkey registration and sign-in, incident recording, deterministic evidence review, proposal approval and manually recorded verification. It does not deploy production changes. Connected operations require separate configuration.

## Limits and references

Cloudflare Workers and D1 have separate free-tier limits. Check the account plan and usage before connecting real traffic. Free-tier limits may interrupt service. See [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/).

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

Hosted inference is enabled on the deployed Worker under the confirmed Workers Free configuration. The local model can choose the order of the two read-only evidence tools. The orchestrator validates proposals and uses rules when no local model is configured. The public demo uses synthetic rollout and verification signals.

## Production operations

A separate authenticated operations workspace, signed Sentry ingestion, optional Cloudflare Worker metrics, allowlisted human-approved remediation and measured verification are implemented behind configuration. See [Production operations setup](PRODUCTION-OPS.md). Real accounts and credentials must be configured before these integrations are active.

## Cloud AI and measured signals

The deployed Worker calls Cloudflare Qwen through its Workers AI binding. Synthetic investigations are cached for 24 hours. Private evidence is sent to Workers AI only when the signed-in user explicitly selects cloud review. Model output is treated as a suggestion and validated or replaced with rules.

The application limits inference to 12 calls per UTC day across all users. This is a request limit, not a billing cap. Cloudflare Workers Free provides 10,000 free neurons per day and rejects further inference when exhausted. Do not upgrade to Paid or configure paid AI Gateway billing. Reconfirm the plan if account settings change.

IncidentPilot samples one in eight API responses without recording request bodies or identifiers. The live status page displays five-minute sample counts and server errors. Low traffic is inconclusive. An authenticated user can record an elevated sampled signal as an incident. Sampling cannot establish a root cause or prove recovery.

The separate production operations integration remains gated. Configure authorized monitoring and a deployment service before using real remediation. See [Production operations setup](PRODUCTION-OPS.md).

[Cloudflare Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)

## Private accounts

Open [Sign in](https://incidentpilot-ai.incidentpilot-ai.workers.dev/#/sign-in) and choose Create account. Public registration uses a device passkey. Operator-issued access keys can also be used to sign in. Each account has an isolated D1 workspace. Passkey recovery and additional passkeys are not yet supported, so retain access to the registered passkey provider. Private evidence stays in D1 unless the user explicitly requests cloud review. Approval records a decision and never changes production. Use `node scripts/account-check.js http://localhost:8791` against a local Wrangler server to exercise registration, sign-in, isolation and the review workflow with a virtual authenticator.

## Operator-issued access keys

The Access key tab on the sign-in page accepts operator-issued, cryptographically random 256-bit keys. Only SHA-256 hashes of these keys are stored in D1. Access keys provide access to the associated private workspace. Store them securely and rotate them if exposed. Public registration continues to use passkeys.
