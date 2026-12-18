# Hosting plan: Render or Railway

This plan puts the **full Riwaq system** online, so judges and visitors can create accounts, sign in with an email code, sync projects across devices and use every tool.

## Status (18 December 2026)

**Part 1 is implemented for Railway.** Render was not set up: there is no `render.yaml`, and the Render steps below are kept for reference. It is live at https://tatweerhackathon-production.up.railway.app (first deployed 18 December 2026); the GitHub Pages demo's tour links to it.

What differs from the original plan:
- **CSP `connect-src` also allows `data:` and `blob:`.** The reconstruction worker fetches scanned frames from `data:` and `blob:` URLs.
- **CSP `img-src` also allows `https://tile.openstreetmap.org`.** The map uses the apex host as well as `*.tile.openstreetmap.org`.
- **`upgrade-insecure-requests` is off.** It would rewrite the Smart home bridge's `http://127.0.0.1` address to `https`.
- **The web app sets zod to jitless** (`apps/web/src/zod-config.ts`), so zod does not probe `new Function()` under the CSP.
- **The global rate limit (120 per minute) applies only to `/v1`.** Loading the web app fetches dozens of files at once, and a production browser run was being rate-limited.
- **Built with Docker.** Railway builds the `site` target of `infra/docker/Dockerfile`, which is the API plus the built web app.
- **Optional demo account.** `pnpm db:migrate`, and the server on each production start, creates the `demo` account, or resets its password, when `DEMO_USER_PASSWORD` is set (10 to 128 characters).
- **Migrations on every start.** In production the server applies the migrations, the seed and the demo account itself, so the pre-deploy command is a safety net (1.7).
- **Email over HTTPS APIs.** Railway blocks outbound SMTP below its Pro plan, so the API also sends codes through Brevo or Resend. The live site uses Brevo (Part 2).
- **`Referrer-Policy: strict-origin-when-cross-origin`.** OpenStreetMap's tile servers refuse requests without a `Referer`. `index.html` sets the same policy in a `<meta name="referrer">` tag, and the Leaflet tile layer sets `referrerPolicy`.
- **Config as code is deprecated on Railway.** `railway.json` still works for existing services until 1 January 2027, but Railway's docs mark it as deprecated. Set the same values in the dashboard as well (Part 3B).
- **Production test result (18 December 2026):** 51 of the 52 browser tests at that date passed against the Docker image with `postgres:16`, Mailpit and a Caddy HTTPS proxy. `sync.spec.ts` needs the fixture's code lookup server, so it runs only against the test fixture. Email codes over SMTP, sessions surviving a restart, the demo login and the PDF report download were checked by hand.

## The setup

- **Platforms.** Either [Render](https://render.com) or [Railway](https://railway.com) works. The code changes are the same for both, and Part 3 gives the steps for each.
- **Email sign-in stays.** Part 2 sets up a real email provider.
- **AI keys come later.** Part 5 covers turning on the online advisor.
- **The GitHub Pages demo stays.** It remains as an always-on, guest-only version.

## What gets deployed

```
Browser ──HTTPS──► Riwaq web service (one Node.js process)
                    ├─ serves the built web app (apps/web/dist)
                    ├─ serves the API under /v1
                    ├─ runs background jobs in-process (reports, clean-up)
                    └─► Managed PostgreSQL 16
                    └─► Email API: Brevo, Resend or SMTP (sign-in codes)
                    └─► AI provider (later, optional)
                    └─► Open-Meteo weather (public, no key)
```

- **One web service plus one managed PostgreSQL database.**
  - **Why one service:** a single address keeps sign-in cookies simple (same origin, no cross-site cookies) and costs one service instead of two.
  - **No Redis, no S3 and no separate worker:** the API's in-process job runner handles reports and clean-up, and PDF reports are stored in the database.
- **Not deployed:**
  - **The Home Assistant bridge,** which needs hardware in a home.
  - **Web Push,** which needs Redis, VAPID keys and KMS.
  - **UAE PASS.**
  - **S3 media storage.** No scan media is stored by design.

See [Future work](FUTURE_WORK.md) for regional analytics.

---

## Part 1. Code changes

Each change keeps local development working exactly as today (`pnpm local`, the start files and the tests). Commit them on `riwaq-system`, and run the full checks before deploying.

### 1.1 Serve the web app from the API
- **Add** `@fastify/static` to `apps/api`.
- **Production setup** (`apps/api/src/app.ts`): when `SERVE_WEB=true`, or by default in production, serve `apps/web/dist` at `/`.
- **SPA fallback.** Any non-`/v1` `GET` that does not match a file returns `index.html`, so `/studio`, `/design`, `/rooms` and deep links work. The app already redirects unknown paths to `/studio`.
- **Caching:**
  - hashed files under `/assets/`: `Cache-Control: public, max-age=31536000, immutable`;
  - `index.html`, `sw.js`, `manifest.webmanifest` and `registerSW.js`: `no-cache`, so new deploys reach users;
  - models (`/models/*`) and OCR data (`/ocr/*`): a long cache. They're large and rarely change.
- **API responses keep `Cache-Control: no-store`.**
- **Check:** `GET /`, `GET /design` and a hashed asset return the right files and headers, and `GET /v1/health` still returns JSON.

### 1.2 A Content Security Policy that fits the app
Helmet is registered with its defaults, which would block parts of the web app once the API serves it. Configure `helmet({ contentSecurityPolicy: { directives } })` for the web responses:

| Directive | Value | Needed for |
|---|---|---|
| `default-src` | `'self'` | everything else |
| `script-src` | `'self' 'wasm-unsafe-eval'` | ONNX Runtime and Tesseract WebAssembly |
| `worker-src` | `'self' blob:` | vision, OCR and reconstruction workers; the service worker |
| `img-src` | `'self' data: blob: https://tile.openstreetmap.org https://*.tile.openstreetmap.org` | frames, previews, QR code and map tiles |
| `media-src` | `'self' blob:` | recorded or uploaded video previews |
| `connect-src` | `'self' data: blob: https://geocoding-api.open-meteo.com https: http://127.0.0.1:* http://localhost:*` | place search; the Smart home tool's user-entered bridge URL; the reconstruction worker reading scanned frames |
| `style-src` | `'self' 'unsafe-inline'` | React inline styles and Leaflet |
| `font-src` | `'self'` | DM Sans |
| `frame-ancestors` | `'none'` | clickjacking protection |
| `upgrade-insecure-requests` | off | keeps the bridge's `http://127.0.0.1` address working |

- **Built:** the policy is `contentSecurityPolicy` in `apps/api/src/app.ts`.
- **Also set** `crossOriginEmbedderPolicy: false`. This is done.
- **zod:** the web app sets `z.config({ jitless: true })` in `apps/web/src/zod-config.ts`, so zod does not try `new Function()`.
- **Check:** the full browser suite against the production server (1.9) passes with no CSP errors in the console.

### 1.3 Production configuration rules
`apps/api/src/config.ts` currently refuses to start in production without Redis and SMTP. Change the rule to require:
- `DATABASE_URL`;
- `SESSION_SECRET` (at least 32 characters);
- an `https://` `WEB_ORIGIN`;
- `SMTP_URL` and `MAIL_FROM`, because email sign-in is kept. If either is missing, fail at startup with a clear message.

Make these optional in production: `REDIS_URL`, `S3_*`, `VAPID_*`, `KMS_KEY_ID` and the UAE PASS settings. When they're absent, the features that need them stay off, as they already do.

**Built, with one change:** `SMTP_URL` can be replaced by `BREVO_API_KEY` or `RESEND_API_KEY`. Production requires `MAIL_FROM` and one of the three (Part 2).

**Check:** a new unit test in `apps/api/test` for the production rules.

### 1.4 Background jobs without Redis
- **Problem 1: the job runner is local-only.** `apps/api/src/server.ts` starts the in-process runner only when `NODE_ENV=development` and `LOCAL_SERVICES=true`.
  - **Fix:** start it whenever there's no `REDIS_URL`.
  - **Effect:** reports render into the database and retention clean-up runs hourly, in production too.
- **Problem 2: restarts would sign everyone out.** The startup step that deletes all sessions currently runs whenever the runner is on (`if (localJobs)`). Tied to the runner, it would sign everyone out on every deploy or restart.
  - **Fix:** run it only for the local system (`NODE_ENV=development` and `LOCAL_SERVICES=true`).
- **Check:**
  - sessions survive an API restart in production mode, and are still cleared in local mode;
  - a PDF report can be requested and downloaded in production mode.

### 1.5 Trust the platform's proxy
- **Problem:** Render and Railway sit behind a proxy. Without `trustProxy`, every visitor appears to come from the proxy's IP, so the sign-in rate limit (6 per 10 minutes) and the global limit (120 per minute) would apply to everyone together.
- **Fix:** set `Fastify({ trustProxy: true })` in production, or the platform's hop count.
- **Also built:** the global limit applies only to `/v1`, so loading the web app's files is not limited.
- **Check:** a test that sends `X-Forwarded-For` shows separate limits per client.

### 1.6 Listen on the platform's address and port
- **Bind** to `HOST=0.0.0.0` in production, and keep `127.0.0.1` locally.
- **Port:** both platforms set `PORT`, which the config already reads.
- **Health check:** `GET /v1/health`.

### 1.7 Database migrations on every deploy
- **Command:** run `pnpm db:migrate` as the pre-deploy command. Render calls it the *Pre-Deploy Command* and Railway the *Pre-deploy Command*.
- **What it does:** applies the Drizzle migrations and the seed against `DATABASE_URL`.
- **Check:** the seed is idempotent, so a second run changes nothing.
- **Also on start (added after the first Railway deploy):** in production the server applies the migrations, the seed and the demo account itself on every start. The first deploy had no tables, so sign-up, email codes and background jobs failed while the health check passed. The pre-deploy command is now a safety net, not a requirement.
- **Logs:** failed requests, email delivery and background jobs log the error code and first message line, for example `42P01 relation "users" does not exist` or `EAUTH`, without request bodies or credentials.
- **Demo account:** when `DEMO_USER_PASSWORD` is set (10 to 128 characters), the same command, and the server on each production start, creates the `demo` account or resets its password.
- **SSL:** if the platform's internal database URL needs SSL, add `?sslmode=require` to the URL, or pass `ssl` to the `pg` `Pool` in `packages/db/src/index.ts`.

### 1.8 Build and runtime
- **Node version:** `.node-version` contains `22`, which matches `engines` in `package.json`.
- **Built with Docker** (what Railway uses):
  - `infra/docker/Dockerfile` has a `web` stage that builds `apps/web`, and a final `site` stage that copies `dist` into the API image. `site` is the last stage, so it is the default target.
  - `.dockerignore` no longer excludes `apps/web`.
  - The web build's `VITE_*` defaults are right: `VITE_BASE=/`, and `VITE_API_URL` and `VITE_GUEST_ONLY` left unset.
- **Start command:** `pnpm --filter @riwaq/api start`. It runs TypeScript through `tsx`, so the API needs no compile step.
- **Without Docker** (for example a Node build on Render): `corepack enable && pnpm install --frozen-lockfile && pnpm --filter @riwaq/web build`, then the same start command.
- **If `dist` is missing,** the API stops at startup with a message saying to build the web app.

### 1.9 Production test before deploying
- **Local production run:** start the API with `NODE_ENV=production` against:
  - a real PostgreSQL, using Compose's `postgres:16` or a free hosted database;
  - a local SMTP catcher, such as smtp4dev or Mailpit, with `SMTP_URL=smtp://localhost:1025`;
  - an `https://` `WEB_ORIGIN`. Production mode requires HTTPS, so run behind a local HTTPS reverse proxy such as Caddy. Alternatively, do this pass on the platform's first deploy before sharing the URL.
- **Browser tests against that server:** make Playwright's base URL configurable, for example `E2E_BASE_URL`, so the suite can target an external server instead of starting its own.
- **Check:**
  - sign-up and sign-in by password and by email code (the code arrives in the SMTP catcher);
  - sync, the scan flow (camera needs HTTPS), reports, the advisor (offline), Arabic and the tour;
  - no CSP or console errors.
- **Built:** `E2E_BASE_URL` points the suite at a running server, and `E2E_IGNORE_HTTPS_ERRORS=true` accepts a local self-signed certificate. The recipe is in the [development guide](DEVELOPMENT.md#hosting-the-full-system). Result on 18 December 2026: 51 of the then 52 tests passed; `sync.spec.ts` runs only against the test fixture. The account linking tests added since also read codes from the fixture, so two of them run only there too.

### 1.10 Platform configuration in the repository
- **Railway (built):** `railway.json` (config as code):
  - builder `DOCKERFILE` with `dockerfilePath` `infra/docker/Dockerfile`;
  - pre-deploy command `pnpm db:migrate`;
  - start command `pnpm --filter @riwaq/api start`;
  - health check `/v1/health`, with a 120-second timeout, and restart on failure.
  - **Deprecation:** Railway's docs mark config as code as deprecated. Existing files keep working for legacy services until 1 January 2027. Set the same values in the dashboard too: **Settings → Build** (Dockerfile path, or the `RAILWAY_DOCKERFILE_PATH` variable) and **Settings → Deploy** (pre-deploy command, start command, health check path).
  - The database is added in the dashboard (Part 3B).
- **Render (not set up):** a `render.yaml` Blueprint would define:
  - the web service: build and start commands, pre-deploy `pnpm db:migrate`, health check `/v1/health`, env vars;
  - a PostgreSQL 16 database, wired to `DATABASE_URL`.

### 1.11 After the first deploy
- **README:** done. The "Try it" section links to the live site next to the Pages guest demo.
- **Tour:** the closing card's **Get the full system** button uses `VITE_FULL_SYSTEM_URL` when it is set, and the GitHub link otherwise. Done: `.github/workflows/pages.yml` sets `VITE_FULL_SYSTEM_URL` to the live URL, and the button reads **Try the full system**.
- **Tour on the live site:** done. The sign-in page offers **Take the guided tour** in every build, and the full system's tour has an extra stop, **Save and sync your projects**.
- **Optional demo account for judges:** built. The `demo` account is created only when `DEMO_USER_PASSWORD` is set (see 1.7).
- **Docs:** update `IMPLEMENTATION_STATUS.md`, `DEVELOPMENT.md` (hosting section), `PRODUCTION_PLAN.md` and the architecture diagram (deploy box), and add a task-log entry.

**Effort for Part 1:** about half a day including tests.

---

## Part 2. Email for sign-in codes

> **Railway blocks SMTP below its Pro plan** ("SMTP is only available on the Pro plan and above", [Railway docs](https://docs.railway.com/reference/outbound-networking)). The first deploy's code requests timed out with `ETIMEDOUT`. The API now also sends through HTTPS email APIs (`apps/api/src/lib/mail.ts`): `BREVO_API_KEY` (works with a single verified sender, no domain needed) or `RESEND_API_KEY` (needs a verified domain to email other people). They are tried in that order, before `SMTP_URL`. The live site uses Brevo.

1. **Choose a transactional email provider.** On Railway below Pro, use Brevo or Resend, which the API calls over HTTPS. Elsewhere, any provider with SMTP access works, for example Brevo, Resend, Mailgun, SendGrid or Postmark. Free tiers usually cover a hackathon's volume. Check current limits.
2. **Verify a sender.**
   - **Best:** verify a domain you control by adding the provider's SPF and DKIM DNS records, so codes don't land in spam.
   - **Without a domain:** some providers, Brevo among them, allow single-sender verification of one email address. Deliverability is weaker.
3. **Create an API key or SMTP credentials,** then set:
   - `BREVO_API_KEY` or `RESEND_API_KEY`; or `SMTP_URL=smtps://USERNAME:PASSWORD@smtp.provider.example:465`, with special characters in the password percent-encoded, or `smtp://…:587` for STARTTLS;
   - `MAIL_FROM=Riwaq <codes@your-domain.example>`, using the verified sender.
4. **Test:**
   - request a code on the live site and sign in with it;
   - check the spam folder and the provider's logs;
   - the API allows 6 code requests per 10 minutes per visitor.

---

## Part 3A. Deploying on Render

Not set up: Railway was chosen. These steps also need a `render.yaml`, which the repository does not have.

1. **Commit** the Part 1 changes and `render.yaml` to `riwaq-system`.
2. **Create the Blueprint.** In Render, choose **New → Blueprint**, connect the GitHub repository, pick branch `riwaq-system`, and apply `render.yaml`. This creates the web service and the PostgreSQL database.
3. **Choose plans.**
   - **Web service:** a paid instance for the judging period. Free web services sleep when idle and take a while to wake.
   - **Database:** a paid PostgreSQL plan. Free databases have limits and may expire.
   - Check current pricing.
4. **Set the environment variables** (Part 4) on the web service. `DATABASE_URL` is wired from the database by the Blueprint.
5. **First deploy:** the build runs, then `pnpm db:migrate`, then the start command. Watch the logs. The health check `/v1/health` must pass.
6. **Set `WEB_ORIGIN`** to the service URL (`https://<name>.onrender.com`, or a custom domain), and redeploy.
7. **Verify** with the checklist in Part 6.

## Part 3B. Deploying on Railway

1. **Commit** the Part 1 changes and `railway.json` to `riwaq-system`.
2. **Create the project.** In Railway, choose **New Project → Deploy from GitHub repo**, pick the repository and branch `riwaq-system`. Railway reads `railway.json` for build, start, pre-deploy and health check. The server also migrates on start, so a missed pre-deploy step does not leave the database empty.
   - **Also set them in the dashboard,** because config as code is deprecated. **Settings → Build:** Dockerfile path `infra/docker/Dockerfile`, or the variable `RAILWAY_DOCKERFILE_PATH=infra/docker/Dockerfile`. **Settings → Deploy:** pre-deploy command `pnpm db:migrate`, start command `pnpm --filter @riwaq/api start`, health check path `/v1/health`.
3. **Add PostgreSQL:** **New → Database → PostgreSQL**. Reference its connection string in the web service as `DATABASE_URL=${{Postgres.DATABASE_URL}}`, using the private network URL.
4. **Set the environment variables** (Part 4).
5. **Domain:** under **Settings → Networking**, generate a public domain (`https://<name>.up.railway.app`) or add a custom domain. Set `WEB_ORIGIN` to it and redeploy.
6. **Plan:** Railway's paid plan bills by usage and doesn't sleep services. Check current pricing and set a usage limit.
7. **Verify** with the checklist in Part 6.

---

## Part 4. Environment variables (web service)

| Variable | Value | Required |
|---|---|---|
| `NODE_ENV` | `production` | Yes |
| `HOST` | `0.0.0.0` (the default in production) | No |
| `PORT` | set by the platform | Automatic |
| `WEB_ORIGIN` | the public `https://` URL, no trailing slash | Yes |
| `DATABASE_URL` | from the managed PostgreSQL | Yes |
| `SESSION_SECRET` | 48+ random characters: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` | Yes |
| `MAIL_FROM` and one of `BREVO_API_KEY`, `RESEND_API_KEY`, `SMTP_URL` | from Part 2; on Railway below Pro, use an API key | Yes (email sign-in) |
| `LOCAL_SERVICES` | `false`, or unset | Yes |
| `DEMO_USER_PASSWORD` | 10 to 128 characters, for the optional `demo` account | Optional |
| `SERVE_WEB`, `WEB_DIST` | leave unset: production serves the web app from `apps/web/dist` | No |
| `AI_PROVIDER`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `*_MODEL`, `AI_FALLBACK_ORDER`, `AI_MAX_OUTPUT_TOKENS`, `AI_DAILY_TOKEN_BUDGET_PER_USER` | Part 5 | Later |
| `REDIS_URL`, `S3_*`, `VAPID_*`, `KMS_KEY_ID`, `UAE_PASS_*` | leave unset | No |

Keep secrets only in the platform's environment settings, never in the repository. `.env` stays git-ignored.

---

## Part 5. AI advisor keys (to do later)

The advisor already works offline in English and Arabic. Adding a key turns on online answers for signed-in users with a synced room. The answers are streamed, can use tools, and run on the same cooling model.

1. **Create an API key** with one or more providers: Anthropic, OpenAI or Google.
2. **Set a spending limit** in each provider's console before adding the key to the live site, because anyone who signs up can use the advisor.
3. **Set the environment variables:**
   - the key, for example `ANTHROPIC_API_KEY`;
   - the model ID, for example `ANTHROPIC_MODEL`, using a current model ID from the provider's documentation;
   - `AI_PROVIDER` (`auto`, or a single provider);
   - optionally `AI_FALLBACK_ORDER`.
4. **Keep the built-in limits:**
   - `AI_MAX_OUTPUT_TOKENS` (default 1,500) caps each answer;
   - `AI_DAILY_TOKEN_BUDGET_PER_USER` (default 200,000) caps each account. Lower it for a public demo.
5. **Redeploy, then test.** Sign in, open a synced room, and ask a "what if" question in English and in Arabic. Check that the answer streams, that tool results match the studio, and that the provider console shows the usage.
6. **Fallback:** if the provider fails or the budget runs out, the app falls back to the offline advisor. Check that this still works with an invalid key.

---

## Part 6. Checklist on the live site

- [ ] `https://<site>/v1/health` returns `{"ok":true}`, and the platform health check is green.
- [ ] The home page loads with the background, fonts and icons, and there are no CSP or console errors.
- [ ] Opening `/design` and `/rooms` directly works, and an unknown path opens the studio.
- [ ] **Create account** with a username and password, sign out, and sign in again.
- [ ] **Email code:** the code arrives within a minute, sign-in works, and the profile shows the email.
- [ ] **Linking:** from the profile, a password account adds an email with a code, and an email account sets a username and password. Both sign-in methods then open the same account. An email or username used by another account is refused.
- [ ] **Delete account:** **Delete account** in the profile, after confirming, removes the account and returns to the sign-in page.
- [ ] Refreshing keeps you signed in. Restarting or redeploying the service also keeps you signed in in production.
- [ ] Edit a room, then open the site in a second browser with the same account: the project syncs. Resolve a sync conflict.
- [ ] **Scan on a phone** over HTTPS: the camera opens, the scan completes, and after a reload the image-free 3D twin returns.
- [ ] **Tools:** bill OCR, PDF report download, the offline advisor, and switching to Arabic and back.
- [ ] **Demo tour:** runs to the end.
- [ ] **Installable app:** the install prompt appears, and offline reload works after first use.
- [ ] **Rate limit:** the sign-in limit triggers for one visitor without affecting another browser or network.
- [ ] **Pages demo:** https://fadilimran.github.io/TatweerHackathon/ still works in guest mode.

---

## Part 7. Running it during judging

- **Deploy at least a day before judging,** and don't push risky changes during the judging window. Both platforms can roll back to the previous deploy with one click.
- **Backups:** take a manual database backup or export before judging. Managed PostgreSQL plans include backups on paid tiers.
- **Logs:** use the platform log view. The API logs requests without bodies or credentials.
- **Costs:** set usage or billing alerts on the platform and every AI provider, and downgrade or delete the services after the event.
- **Secrets:** rotate `SESSION_SECRET` (this signs everyone out), the email API key or SMTP credentials, and AI keys if any leak.

## Order of work

1. **Code changes** 1.1–1.8, with tests.
2. **Production test** (1.9).
3. **Platform config** (1.10).
4. **Email provider set-up** (Part 2), which can run in parallel with step 1.
5. **First deploy** (Part 3A or 3B), then the checklist (Part 6).
6. **Links, demo account and docs** (1.11).
7. **AI keys** (Part 5), when you're ready.

## Out of scope for the hackathon

The Home Assistant bridge, Web Push, Redis and the separate worker, S3 media storage, UAE PASS, regional analytics ([future work](FUTURE_WORK.md)), and the production hardening in the [production plan](PRODUCTION_PLAN.md): monitoring, load tests, restore drills, and privacy and security reviews.
