# IncidentPilot AI — User and architecture guide

## What are we building?

IncidentPilot helps small backend teams investigate service failures and test proposed fixes in a safe, repeatable simulation. Individual developers can also use the included scenarios to learn incident response.

Imagine checkout starts returning errors after a release. The workspace shows what changed, helps investigate the evidence, and lets an engineer compare a proposed configuration with the original. The engineer can save the scenario as a regression test.

The first release uses fictional data. It cannot inspect or change a real production service.

## Open the designs

1. Open **architecture.html** in your browser to see the system diagram.
2. Open **screens.html** for the interactive interface preview.
3. In the preview, open the checkout incident, open Investigation, run the demo investigation, compare a fix, approve the simulation and save the test.

The preview is a design prototype. Its data and results are scripted. It does not call an AI model, store real incidents or deploy changes. Refreshing resets its state.

## Understand the architecture

| Part | What it does |
|---|---|
| React interface | Displays incidents, evidence, agent activity and simulation results. |
| Cloudflare Worker | Receives requests, checks permissions and coordinates the investigation. |
| D1 | Stores synthetic incidents, evidence, approved runs and saved tests. |
| Workers AI | Optionally generates structured suggestions using a hosted model. |
| Simulator | Runs a bounded, deterministic scenario with a chosen configuration. |
| Rules | Detect unusual metrics and provide a model-free fallback. |

The Worker serves the interface and API in the proposed deployment. The simulator and rules run as application modules. They are not separate servers. D1 and Workers AI are accessed through server-side bindings.

## Follow one incident

1. Choose a synthetic scenario from Incidents.
2. Read the timeline and inspect source records.
3. Run an investigation. The agent chooses from permitted read-only tools, such as querying metrics or comparing deployments.
4. Review the proposed explanation and its evidence. A hypothesis can remain unverified.
5. Review a candidate configuration and explicitly approve the simulation.
6. Compare baseline and candidate metrics using the same workload and seed.
7. Save a regression scenario with its configuration, seed and expected thresholds.

Simulation results describe the controlled model only. They cannot guarantee a production fix.

## AI and ML

Qwen3 and GPT-OSS 20B are candidates for the cloud benchmark. Test tool selection, evidence accuracy, latency and neuron usage on the same labeled scenarios before choosing. Model availability and free allocations can change.

Start anomaly detection with a rolling baseline and a simple threshold. Evaluate it against labeled normal and anomalous windows. Record precision and recall alongside root-cause ranking accuracy and unsupported claims. Include a deterministic fallback when inference is unavailable.

## First-release screens

| Screen | Purpose |
|---|---|
| Overview | Show active incidents, key metrics and recent activity. |
| Incidents | Filter the incident list by status. |
| Incident details | Inspect the timeline, metric chart and source evidence. |
| Investigation | See tool calls, hypotheses and supporting evidence. |
| Fix comparison | Review a candidate, approve a simulation and compare results. |
| Regression tests | Browse saved scenarios and expected checks. |
| Settings | Explain provider, data and budget controls. |

The design uses dark surfaces, readable text, teal for primary actions, amber for uncertainty and red for critical incidents. Status labels accompany colors. On narrow screens the navigation becomes horizontally scrollable and panels stack.

## Budget and safety

The target is ₹0. Stay on free plans and do not enable paid inference or automatic upgrades. Cloudflare free limits can interrupt requests. Limit tool steps, input size, output tokens and public usage. Cache suitable demo results and provide a clearly labeled fallback. Verify account billing settings and current quotas before deployment.

Do not place tokens in frontend code or commit secrets. Treat log text as untrusted input. Enforce tool permissions and approval on the server. The public demo accepts synthetic data only.

## Release scope

The first release covers connection-pool exhaustion, deployment latency and downstream failure. Synthetic data keeps the demo reproducible. Sanitized uploads and telemetry connections are future extensions that need their own privacy and access controls.

## How we will check the design

- Test the same scenario twice with the same seed and compare results.
- Check that an unapproved simulation cannot run.
- Verify evidence links and detect unsupported model claims.
- Test quota exhaustion and offline fallback.
- Check keyboard navigation, mobile layout and readable status labels.
- Measure Worker CPU use and free-plan consumption before publishing.

## Reference links

- [Cloudflare Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
- [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- [Cloudflare D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)
- [Incident.io investigations](https://incident.io/solution/ai-sre)
- [IncidentFox](https://github.com/incidentfox/incidentfox)
