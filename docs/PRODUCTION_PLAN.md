# From prototype to production

A realistic first release is a cooling-planning product for residents and designers. The guest studio is a viable starting scope. Accounts, online AI, cloud media, notifications and device automation each bring service dependencies and can be rolled out separately. Regional analytics are planned separately in [future work](FUTURE_WORK.md).

## 1. Define the release

| Decision | What to agree and record |
| --- | --- |
| Intended users and devices | Audience, supported browsers and phones, accessibility and English and Arabic acceptance criteria. |
| Launch scope | The guest and account workflows in scope. Decide whether to enable each optional integration. |
| Intended use of estimates | A reviewed description of model assumptions, validation evidence, uncertainty, and how the UI presents AC sizing and outage comparisons. |
| Operating targets | Measurable service availability, latency, budget, backup recovery objectives and who responds to incidents. Set the targets with pilot measurements and product needs. |

**Exit check.** The team has agreed on the launch scope, supported environments and observable release criteria.

## 2. Deploy a complete staging system

- **Hackathon hosting.** The [hosting plan](HOSTING_PLAN.md) runs the whole system as one Railway service plus managed PostgreSQL, [live](https://tatweerhackathon-production.up.railway.app) since 18 December 2026. The API serves the web app and runs background jobs in-process, so Redis, object storage and the separate worker are optional.
- Finish infrastructure for the chosen provider. The AWS example covers parts of the data tier and an ECS cluster. Complete the networking, workload identity, image registry, API and worker compute, ingress with DNS and TLS, and static web hosting or CDN.
- Deploy the web, API and worker from a compatible release. Verify SPA routing, `/v1`, WebSocket upgrades and unbuffered chat streaming through real ingress. Supply the production API settings. Startup requires `DATABASE_URL`, a `SESSION_SECRET` of at least 32 characters, an `https://` `WEB_ORIGIN`, `MAIL_FROM` and one of `BREVO_API_KEY`, `RESEND_API_KEY` or `SMTP_URL`, and names any that are missing. Redis, S3, VAPID, KMS and UAE PASS are optional; without Redis, jobs run in the API process. Use the [development guide](DEVELOPMENT.md) and [infrastructure files](../infra) as starting points.
- Run versioned migrations as part of deployment and exercise rollback against existing records and PWA caches. Set up backups and private object lifecycle rules. Restore into a clean environment to verify recovery of application data and jobs.

**Exit check.** Versioned files can provision staging, and the team has demonstrated deployment, rollback and restore.

## 3. Harden identity and data handling

- Inventory browser, API and object-storage data. Include project snapshots, location, media, bills, advisor history and usage, push subscriptions and device credentials. Assign retention rules and responsible owners.
- Test access across accounts and roles. Exercise expiry, sign-out, export and deletion. Document and verify the handling of objects, queued jobs, retained backups and copies saved in the user's browser.
- Manage deployment credentials through production secret storage. Verify rotation, narrowly scoped access and logging that avoids sensitive data.
- If cloud media is included, complete the consent, upload, viewing and removal flow. Verify access, object expiry, cleanup of incomplete uploads, content validation and the intended quarantine and scanning process.
- Review privacy practices, release security and the distribution terms for packaged models, trained data, climate data, fonts and artwork before launch.

**Exit check.** Cross-account isolation, data lifecycle, secret rotation and operational handling have staging evidence and the appropriate release reviews.

## 4. Prove each feature selected for launch

| Workstream | Evidence to collect |
| --- | --- |
| Cooling and cost modeling | Reviewed assumptions and expected ranges, illustrative cases and comparisons with representative buildings or readings. Verify where the UI differentiates modeled savings and measured use. |
| Web and offline | Supported desktop and phone matrix, Arabic and English journeys, keyboard and assistive technology tests, low storage, photo and video quality, slow connections, PWA cache upgrades. |
| Accounts and sync | Live OTP delivery, linking both sign-in methods to one account, account deletion, deployed session behavior, update conflicts across devices, retry and reconnect, and both conflict resolution choices. Test actual UAE PASS login if included. |
| AI advisor | Real provider calls and bilingual questions, model tool results, fallback, limits, request privacy and representative provider spend. |
| Hardware and push | Pair and reconnect supported physical devices, observe schedule updates and stop behavior, validate meter readings, and receive notifications on supported devices. |
| Reports | Generate and download reports through the worker and storage, and recover failed jobs. |

**Exit check.** Every enabled integration has end-to-end evidence in staging. Remaining integrations are tracked against a later release.

## 5. Operate a controlled pilot

- Instrument the API, web client, workers and dependencies. Monitor sign-in delivery, queue lag, failed jobs, sync errors, AI cost and latency, storage growth and bridge health. Add a dependency readiness check alongside the current API health endpoint.
- Define alert ownership and write runbooks for login failures, database recovery, worker interruptions, provider outages and device issues. Practice response and recovery.
- Load-test the expected traffic and test dependency outages. The bridge WebSocket registry currently lives in one API process. Before scaling bridge traffic across replicas, design and verify how schedule updates reach the process that holds the device connection.
- Start with a small supported cohort. Check first-visit completion, model usefulness, capture quality, sync recovery, support needs and cost. Use pilot findings to decide whether to expand or enable another integration.

**Exit check.** The pilot meets the agreed targets, operators can restore service during a drill, and a release owner has recorded the rollout and rollback decision.

See [current implementation status](IMPLEMENTATION_STATUS.md) for repository evidence and the [architecture plan](ARCHITECTURE_PLAN.md) for the original target.
