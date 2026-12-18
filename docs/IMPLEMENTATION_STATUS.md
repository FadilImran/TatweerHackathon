# Riwaq implementation status

The workspace contains a working development system and a browser application suitable for demonstration. The deployment infrastructure and optional live integrations still need production validation. See the [production plan](PRODUCTION_PLAN.md) for how to close those gaps.

## Completed in the workspace

| Area | What has been implemented | Evidence |
| --- | --- | --- |
| Workspace | Web, API, worker and bridge apps. Shared model, database, climate, validation, AI and localization packages. Project Markdown in `docs/`. | [Code guide](CODE_GUIDE.md) |
| Entry and accounts | First-visit sign-in with a username and password or an email code, plus **Continue as guest**. A profile menu in the header shows account details, takes an editable display name and has sign-out. Footer account dialog, OTP sessions and ownership checks. Account export in the UI and account deletion in the API. | [API tests](../apps/api/test/api.test.ts) and [browser entry tests](../apps/web/e2e) |
| Cooling and design | Room and building comparisons, connected rooms, monthly results, PV and battery estimates, tariffs, upgrade payback, schedule and outage comparisons. | [Model tests](../packages/model/test) and [feature regressions](../apps/web/test/roadmap.test.js) |
| Local capture and offline tools | On-device segmentation and reconstruction, bill OCR and installable PWA. Scan videos, photos and frames stay in memory for the visit and are never saved. | [Browser suite](../apps/web/e2e/app.spec.ts) and [reconstruction tests](../apps/web/test/tour.test.js) |
| Sync | Automatic signed-in project saving and retrieval, including an image-free 3D layout of each scanned room. Local edit queue, item deletion and whole-home conflict resolution. | [API tests](../apps/api/test/api.test.ts) and [two-browser sync test](../apps/web/e2e/sync.spec.ts) |
| Advisor | Bilingual local intent matching, online tool-backed streaming, three provider adapters, provider fallback and usage accounting. | [Agent and adapter tests](../packages/ai/evals) and [streaming API test](../apps/api/test/chat.test.ts) |
| Connected services | PDF reports and retention clean-up run in the API process whenever Redis is not configured, in production too. A Home Assistant simulator. Code for signed bridge pairing, schedules, meter reads, live notifications and retention. | [Bridge tests](../apps/bridge/test), [API tests](../apps/api/test/api.test.ts) and [PDF test](../apps/worker/test/report.test.ts) |
| Delivery | CI workflow, TypeScript and lint checks, web build, OpenAPI output, local service definitions, containers and partial AWS infrastructure. A GitHub Pages workflow publishes a guest-mode demo, and double-click start files (`Start_Riwaq.cmd` and `Start_Riwaq.command`) run the full system locally. A guided demo tour (13 steps in the guest demo, 14 with an accounts stop in the full system) opens from **Take the guided tour** on the welcome screen, **Demo tour** in the footer or `?tour`. Hosting for Railway: the default Docker target serves the API and the built web app from one service, with `railway.json`, migrations before each deploy and an optional `demo` account. | [CI workflow](../.github/workflows/ci.yml), [infrastructure](../infra) and [hosting plan](HOSTING_PLAN.md) |

As of 17 December 2026, branch `riwaq-system` passes the production web build, type checks, lint, 91 unit and integration tests and 52 browser tests. The browser tests ran in Edge. Verification used embedded PostgreSQL, an SMTP test server and a simulated Home Assistant device. The live services still require configuration and validation. See the [task log](TASK_LOG.md).

On 18 December 2026 the hosting image ran in production mode against `postgres:16`, Mailpit and a Caddy HTTPS proxy. 51 of 52 browser tests passed; `sync.spec.ts` needs the test fixture's code lookup server and runs only there. Email codes over SMTP, sessions surviving a restart, the demo login and the PDF report download were checked by hand. The full system has been live on Railway since 18 December 2026: https://tatweerhackathon-production.up.railway.app.

## Implemented in code, pending live verification

| Capability | Evidence still needed |
| --- | --- |
| SMTP and UAE PASS | Confirm live code delivery, expiry and retries, deployed cookie behavior, and optional UAE PASS issuer and callbacks. |
| Online AI | Verify the selected live provider, model and credentials. Evaluate response quality in both languages, privacy behavior, latency, failover and cost. |
| Postgres, Redis and object storage | Run the full stack from a clean setup. Verify service recovery, object access and expiry on the intended deployment. |
| Push, PDF and Home Assistant | Deliver push on supported devices, download a worker-generated cloud report, and complete a schedule and meter cycle on actual hardware. |

## Engineering work still open

- **React migration: done (December 2026).** The whole web interface renders through React and TypeScript components, with 52 browser tests covering the migrated flows. Three.js, Leaflet, the camera and the vision pipeline stay imperative behind components. One follow-up remains: move on-page translation to i18next keys. See the [task log](TASK_LOG.md).
- **Cloud workflows.** The regular sync flow covers manual and scanned rooms (settings and the image-free 3D layout) and preset locations. The API supports consented scan upload, while the regular browser flow uploads and stores no scan images. It saves only each room's image-free 3D layout with the project. Bill readings and design alternatives already save inside the project workspace. Decide whether cloud media management and the API's separate bill and scenario records are part of a release.
- **Accounts and synchronization.** Define the user-facing account deletion flow and verify what happens to saved objects and queued jobs. Review conflict recovery across tabs, devices and account changes before a broad launch.
- **Device and model validation.** Extend browser and phone coverage beyond the current Chromium suite. Benchmark memory and capture quality. Compare modeled results with representative buildings and review the inputs and intended uses with a domain expert.
- **Operations.** The full system is live on Railway (see the [hosting plan](HOSTING_PLAN.md)). Finish the wider deployment stack and release automation. Add production telemetry, restore drills, load tests, operational ownership, and privacy and asset distribution review. See the [release acceptance checks](PRODUCTION_PLAN.md).
- **Regional analytics (removed).** An early regional roll-up and dashboard was removed in December 2026 because it could not be demonstrated. The plan for a proper version is in [future work](FUTURE_WORK.md).
