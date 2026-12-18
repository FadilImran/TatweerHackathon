# Developing Riwaq

Read the [code guide](CODE_GUIDE.md) for the repository layout and runtime flows. For release work and acceptance checks, see the [production plan](PRODUCTION_PLAN.md).

Use Node.js 22.13 or newer in the 22.x series and pnpm 10.32.1. From the repository root, run the following commands.

```sh
pnpm install --frozen-lockfile
pnpm local
```

If pnpm is unavailable, substitute `corepack pnpm` for `pnpm`. On Windows with PowerShell script execution disabled, use `corepack.cmd pnpm` or `npm.cmd exec --yes --package=pnpm@10.32.1 -- pnpm local`.

Open [the web client](http://localhost:5173) and [the interactive API reference](http://127.0.0.1:3000/docs). The Vite dev server proxies `/v1` to the local API. Set `WEB_ORIGIN` to the exact browser origin when changing the hostname. The root `.env` file is loaded only by the server processes. The front end accepts the public build settings `VITE_BASE` and `VITE_API_URL` from the build environment. Keep credentials out of Vite settings.

## Local accounts and rooms

Use the [local setup guide](LOCAL_SETUP.md) for the launcher, root environment settings, sign-in methods, automatic project saving and chat deletion. The embedded database lives in `.local/postgres` by default.

## Shared services

Copy `.env.example` to `.env` and enable the PostgreSQL, Redis and MinIO lines for the local stack. Do this before starting the API and worker.

```sh
docker compose -f infra/compose.yaml up -d
pnpm db:migrate
pnpm dev
```

The launcher starts the separate worker when both the PostgreSQL and Redis URLs are configured. The worker shares the server database and Redis queue. It refreshes forecasts, schedules the coach and bill reminders, renders optional PDF reports and removes expired data. Regional analytics are not part of the current system; see [future work](FUTURE_WORK.md).

MinIO credentials in the example are for local testing only. Configure bucket CORS for the app origin and PUT requests if enabling the scan API. Keep storage private. Configure automatic expiry for scans after 30 days and reports after one day, including objects orphaned by deletion. Scan upload URLs require a per-request consent flag, a supported MIME type, signed length and a maximum size of 50 MiB. The web client has no automatic media upload. Add quarantine and scanning at the bucket before enabling production uploads.

### Advisor and notifications

The bilingual local advisor is always available. To use online chat, set both the API key and model ID for one or more providers in the server environment. The supported pairs are `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL`, `OPENAI_API_KEY` and `OPENAI_MODEL`, and `GEMINI_API_KEY` and `GEMINI_MODEL`. With a synced preset room, open **Ask Riwaq** and select online AI. Keep personal information out of questions. Online requests use the last synced settings. When streaming is unavailable, the local classifier handles the question.

Automatic provider selection uses `AI_FALLBACK_ORDER`. An unavailable provider can be retried once on a second provider before any answer is displayed. The API records token counts, latency, provider and tool names. Message text is stored only when a client opts in. The signed-in UI saves advisor exchanges to the account history. Guests have no saved chat history. The daily counter reserves capacity before each request and reconciles with provider usage. Tool calls and concurrent requests can make final usage exceed the reservation. Set provider-side spending limits as well.

Environment keys work without KMS. Admin-managed keys and stored push subscriptions require AWS KMS, the region, a key ID and a service identity allowed to generate and decrypt data keys. VAPID requires the public key, private key and contact in the API and worker environments. Keep Home Assistant credentials on the [bridge](bridge/README.md). An example AWS data tier is provided in `infra/terraform`. It uses the UAE region and expects private subnets and restricted security groups. Review instance types, Redis access controls, IAM, TLS, backups and costs before applying anything.

## Build and test

| Command | Purpose |
| --- | --- |
| `pnpm typecheck` | Check TypeScript across workspaces |
| `pnpm lint` | Check source and test modules |
| `pnpm test` | Run Vitest including an isolated database and simulated devices |
| `pnpm build` | Check backend source and build the installable client in `apps/web/dist` |
| `pnpm --filter @riwaq/web exec playwright install chromium` | Install the test browser once |
| `pnpm e2e` | Run Playwright against the production web build and isolated test API. Run `pnpm build` first. |
| `pnpm openapi` | Regenerate [the OpenAPI description](api/openapi.json) |
| `pnpm db:generate` | Create a Drizzle migration after changing the schema |

Use an empty disposable database if setting `TEST_DATABASE_URL`.

**Browser test ports.** By default the browser tests bind loopback ports 4173 (web), 3101 (test API) and 3102 (OTP fixture). To run several suites side by side, set `E2E_PORT_BASE` and `E2E_WEB_PORT`. The API then uses the base plus 1 and the OTP fixture the base plus 2. The OTP fixture runs only with the browser tests. Never expose it as an application server.

**Using an installed browser.** Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to use a locally installed Chromium-based browser instead of Playwright's download. For example, use Microsoft Edge at `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe` on Windows.

The recorder tests launch Chromium with a fake camera. The schedule tests fix the browser date and mock the forecast API, so they behave the same all year.

Build containers from the repository root with `docker build -f infra/docker/Dockerfile --target api -t riwaq-api .`. Replace `api` with `worker` or `bridge` for those services. Mount persistent storage for the bridge state file. To serve the web app from a separate host instead, serve `apps/web/dist` over HTTPS, route `/studio`, `/design` and `/rooms` to `index.html`, and proxy `/v1` to the API with WebSockets enabled and SSE buffering disabled. Preserve the configured base path for subdirectory hosting.

## Hosting the full system

The hosted system is one service on Railway plus a managed PostgreSQL database. The [hosting plan](HOSTING_PLAN.md) has the platform steps and the live-site checklist.

**The image.** The default target of `infra/docker/Dockerfile` is `site`: the API with the built web app in `apps/web/dist`. Build it with `docker build -f infra/docker/Dockerfile -t riwaq-site .`. Railway builds the same target, using [railway.json](../railway.json).

**What the API does in production.**
- **Web app:** it serves `apps/web/dist` at `/` ([web.ts](../apps/api/src/web.ts)). Page paths outside `/v1` and `/docs` return `index.html`. Entry files are `no-cache`, hashed files under `/assets` are cached for a year, `/models` and `/ocr` for 30 days, and other files for an hour. If `dist` is not built, startup stops with a message.
- **Background jobs:** without `REDIS_URL`, reports and retention clean-up run in the API process. Sessions survive restarts; only the local system (`NODE_ENV=development` and `LOCAL_SERVICES=true`) signs everyone out on launch.
- **Proxy and limits:** it trusts the platform's proxy for visitor addresses. The global limit of 120 requests per minute applies only to `/v1`.
- **Address:** `HOST` defaults to `0.0.0.0` in production and `127.0.0.1` elsewhere. The platform sets `PORT`.

**Environment variables.**

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL`, `SESSION_SECRET` (32+ characters), `WEB_ORIGIN` (`https://`), `MAIL_FROM` | Required in production. Startup names any that are missing. |
| `BREVO_API_KEY`, `RESEND_API_KEY` or `SMTP_URL` | One is required in production, to send sign-in codes. They are tried in that order. Railway blocks outbound SMTP below its Pro plan, so the live site uses Brevo's HTTPS API ([mail.ts](../apps/api/src/lib/mail.ts)). |
| `SERVE_WEB` | `true` or `false`. Serves the web app from the API. Defaults to on in production only. |
| `WEB_DIST` | An absolute path to another folder to serve instead of `apps/web/dist`. |
| `DEMO_USER_PASSWORD` | When set (10 to 128 characters), `pnpm db:migrate`, and the server on each production start, creates the `demo` account or resets its password. |
| `REDIS_URL`, `S3_*`, `VAPID_*`, `KMS_KEY_ID`, `UAE_PASS_*` | Optional. The features that need them stay off without them. |

**Deploying.** Each deploy runs `pnpm db:migrate` as the pre-deploy command, then `pnpm --filter @riwaq/api start`. The health check is `/v1/health`. In production the server also applies the migrations, the seed and the optional `demo` account on every start ([server.ts](../apps/api/src/server.ts)), so the pre-deploy command is only a safety net.

**Logs.** Failed requests, email delivery and background jobs log an error code and the first line of the message ([errors.ts](../apps/api/src/lib/errors.ts)), without request bodies or credentials. A unique-constraint violation, such as registering a username that is taken, returns 409.

**Production test on this machine.** This runs the image with PostgreSQL, the Mailpit email catcher and a Caddy HTTPS proxy in Docker. Keep the env file under the ignored `.local/` folder. Avoid ports 3000 and 5173.

1. Write `.local/prod.env`:
   ```sh
   NODE_ENV=production
   PORT=8080
   WEB_ORIGIN=https://localhost:8443
   DATABASE_URL=postgres://riwaq:riwaq@db:5432/riwaq
   SESSION_SECRET=<48 or more random characters>
   SMTP_URL=smtp://mail:1025
   MAIL_FROM=Riwaq <codes@localhost>
   DEMO_USER_PASSWORD=<optional, 10 to 128 characters>
   ```
2. Start the services, migrate, and run the app behind HTTPS:
   ```sh
   docker build -f infra/docker/Dockerfile -t riwaq-site .
   docker network create riwaq-prod
   docker run -d --name db --network riwaq-prod -e POSTGRES_USER=riwaq -e POSTGRES_PASSWORD=riwaq -e POSTGRES_DB=riwaq postgres:16
   docker run -d --name mail --network riwaq-prod -p 127.0.0.1:8025:8025 axllent/mailpit
   docker run --rm --network riwaq-prod --env-file .local/prod.env riwaq-site pnpm db:migrate
   docker run -d --name app --network riwaq-prod --env-file .local/prod.env riwaq-site
   docker run -d --name proxy --network riwaq-prod -p 127.0.0.1:8443:8443 caddy caddy reverse-proxy --from https://localhost:8443 --to app:8080 --internal-certs
   ```
3. Open `https://localhost:8443`. Email codes appear in Mailpit at `http://localhost:8025`.
4. Run the browser suite against it:
   ```sh
   E2E_BASE_URL=https://localhost:8443 E2E_IGNORE_HTTPS_ERRORS=true pnpm --filter @riwaq/web e2e
   ```
   - **`E2E_BASE_URL`** makes Playwright test that server instead of starting its own fixtures.
   - **`E2E_IGNORE_HTTPS_ERRORS=true`** accepts Caddy's self-signed certificate and starts the browser with `--ignore-certificate-errors`, so the service worker registers. Never set it for the live site.
   - **Expected result:** every test passes except the three that read email codes from the fixture's code lookup server: `sync.spec.ts` and the two sign-in linking tests in `account-linking.spec.ts`. They run only against the fixture. On 18 December 2026, before the linking tests existed, 51 of the then 52 tests passed.
5. Remove the containers with `docker rm -f app proxy mail db` and `docker network rm riwaq-prod`.

## Guest demo on GitHub Pages

The [Pages workflow](../.github/workflows/pages.yml) runs on every push to `riwaq-system`, or manually from the Actions tab.

**What it does.** It builds `apps/web` with `VITE_BASE=/<repository>/` and `VITE_GUEST_ONLY=true`. It copies `index.html` to `404.html` so that deep links such as `/design` load the app. Then it deploys the build to GitHub Pages.

**What the guest build changes.** `api()` in `apps/web/src/lib/api.ts` fails immediately instead of calling a server. The welcome screen and the account dialog explain that accounts, sync and the online advisor need the full system. All local tools work as they do offline: the cooling model, scanning, bill reading, design lab, rooms, the advisor's local mode, place search and the bundled weather.

**Guided demo tour.** The welcome screen offers **Take the guided tour** in every build; it starts the tour as a guest. [`features/tour/Tour.tsx`](../apps/web/src/features/tour/Tour.tsx) defines the steps. Each step can switch pages, highlights an element and explains it. The tour is also available from **Demo tour** in the footer of every build, and from `?tour` in the URL. The browser test `e2e/tour.spec.ts` goes through every step. The full system adds a centred stop, **Save and sync your projects** (saving, sync, linking sign-in methods and deleting the account), so it has 14 cards; the guest build skips it and has 13. In the guest build, the closing card's **Try the full system** button opens `VITE_FULL_SYSTEM_URL`, which the Pages workflow sets to the [live site](https://tatweerhackathon-production.up.railway.app); without it the button reads **Get the full system** and opens the GitHub repository. In the full system, the closing card invites guests to **Create an account** on the sign-in page.

**One-time setup in the repository settings.**
1. In **Settings → Pages**, set **Source** to **GitHub Actions**.
2. In **Settings → Environments → github-pages**, allow deployments from `riwaq-system`. By default only the default branch can deploy.

The published site replaced the old static prototype that Pages used to serve from `master`.

**Branches.** `riwaq-system` is the default branch and holds the current system. The original static prototype is kept on the secondary branch `legacy-prototype`, which was formerly `master`. GitHub redirects links to `master` there.

**Local check.** To try the guest build locally, run it from PowerShell, or prefix the command with `MSYS_NO_PATHCONV=1` in Git Bash so the base path is not rewritten:

```sh
VITE_BASE=/TatweerHackathon/ VITE_GUEST_ONLY=true pnpm --filter @riwaq/web exec vite build --outDir <folder>
```

Then serve the folder under `/TatweerHackathon/`.

## Web app structure

The whole interface is React and TypeScript. That covers the studio, design lab, rooms page, tools, dialogs, header and account panel. Three.js scenes, the Leaflet map, the camera recorder and the vision pipeline stay imperative behind React components, and all of them share the TypeScript model. Arabic is applied by the on-page translator in `apps/web/src/i18n.ts`. Moving strings to i18next keys is a planned follow-up. The PWA loads vision and OCR data lazily, so use each tool once while online before an offline visit. The database stores room input objects in JSONB, with ownership and entity relationships enforced by PostgreSQL. Meter and billing tables are currently unpartitioned. The single-process WebSocket registry requires the API receiving a schedule to own that connection.

CI checks the workspace and generates a web artifact. The infrastructure files provision part of the proposed AWS stack only. The [live full system](https://tatweerhackathon-production.up.railway.app) runs on Railway. Partner onboarding, commercial model licensing, production telemetry, load and privacy reviews, real device testing and live provider evaluations remain release work. See the [architecture plan](ARCHITECTURE_PLAN.md) for the intended end state and [roadmap](ROADMAP.md) for the original feature list.
