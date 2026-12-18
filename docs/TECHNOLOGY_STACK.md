# Riwaq technology stack

The current stack is described below, followed by [why each technology was chosen](#why-these-choices) over the alternatives. The original [architecture plan](ARCHITECTURE_PLAN.md) also includes proposed choices. Version ranges are in the workspace manifests and resolved versions are in the [pnpm lockfile](../pnpm-lock.yaml).

| Layer | Technology | How Riwaq uses it |
| --- | --- | --- |
| Workspace | Node.js 22, TypeScript, JavaScript, pnpm, Turborepo | Runs the application and shares model and validation code across packages. The web interface is React and TypeScript. Five test files and the bridge's loopback module (`apps/bridge/src/local.js`) are still JavaScript. |
| Web application | React 19, Vite, TanStack Router | React renders the whole interface. Vite builds the client and the router serves the studio, rooms and design routes. |
| UI state and forms | TanStack Query, Zustand, React Hook Form, Zod, Radix UI | Handles server data, exposes sync state and validates forms. Radix supplies the account dialog. |
| Styles and language | CSS, Tailwind CSS, Lucide (`lucide-react`), i18next, react-i18next | Combines existing styles with utility classes, icons and English and Arabic resources. Supports right-to-left layout. |
| 3D and maps | Three.js, WebGL, Leaflet | Renders room and building previews and displays site locations. |
| Local data and PWA | IndexedDB, Dexie, Workbox and Vite PWA | Queues signed-in edits and the project binding in IndexedDB. Caches the application and, after first use, the vision and OCR models. Scans are never stored. |
| Room scanning | Browser media APIs, Web Workers, ONNX Runtime Web, PP-MobileSeg | Samples capture frames, identifies visible features and creates inputs for approximate room geometry and visual previews. |
| Bill recognition | Tesseract.js, WebAssembly, English and Arabic trained data | Reads a candidate kWh value from a bill image for user confirmation. |
| API | Fastify, Zod, OpenAPI, WebSockets, Server-Sent Events | Validates API requests and exposes data and identity routes. WebSockets carry bridge traffic. Server-Sent Events stream advisor responses. |
| Database | PostgreSQL 16 in Compose, Drizzle ORM, PGlite | Persists account and application data. Drizzle defines tables and migrations. Embedded PostgreSQL supports development and tests. |
| Jobs | Redis, BullMQ, PDFKit, Web Push with VAPID | Schedules jobs, refreshes forecasts, creates reports, sends configured notifications and runs retention cleanup. |
| Identity | Username and password accounts, email one-time codes, the Brevo and Resend HTTPS APIs, Nodemailer for SMTP, openid-client for OIDC | Username and password accounts use salted password hashing (`apps/api/src/modules/auth/passwords.ts`). Delivers email codes through Brevo or Resend over HTTPS, or the configured SMTP server (`apps/api/src/lib/mail.ts`). One account can hold both sign-in methods. The optional UAE PASS integration is implemented through OIDC. |
| AI | Anthropic SDK, OpenAI SDK, Google Gen AI SDK | Offers Claude, OpenAI and Gemini through server-side adapters. The local advisor has its own scenario matcher and uses the shared model. |
| Files and secrets | AWS SDK for S3 and KMS, MinIO for local development | Uses presigned object URLs and stores selected encrypted secrets through KMS. |
| Device integration | Node.js, ws, Home Assistant HTTP API | Runs a separate bridge that manages its connection and makes Home Assistant calls on the home network. |
| Quality and delivery | Vitest, Playwright, ESLint, Prettier, GitHub Actions, Docker, Docker Compose, Terraform, Railway | Verifies and builds the workspace. Railway builds the Docker image and hosts the live system with its managed PostgreSQL. Compose and Terraform are building blocks for other deployments. |

See the [root manifest](../package.json), [web manifest](../apps/web/package.json), [API manifest](../apps/api/package.json), [worker manifest](../apps/worker/package.json), [bridge manifest](../apps/bridge/package.json) and [AI manifest](../packages/ai/package.json).

## Why these choices

Most of the reasoning comes back to a few needs:
- **One model everywhere.** The same cooling model runs in the browser, the API and background jobs.
- **Privacy.** Room photos, video and bills are analysed on the device.
- **Offline.** The app works without a connection after first use.
- **Arabic.** Arabic and English, with right-to-left layout.
- **Little to install.** It runs locally with one command and no Docker.
- **Speed.** A small team can build and change it fast.

Each entry below gives the reason for the choice and the main alternatives that were passed over.

### Language and workspace

- **TypeScript everywhere, on Node.js 22.**
  - **Why:** the cooling model (`packages/model`), validation schemas (`packages/shared`) and climate data are imported unchanged by the browser, the API and the worker, so an estimate is identical wherever it is calculated. Types catch mistakes across these boundaries, for example a room field renamed in the schema but not in the UI. Node 22 is a current long-term-support release with built-in `.env` loading, which the launcher uses.
  - **Not Python (FastAPI or Django) for the backend:** the model would exist twice, in TypeScript for the browser and Python for the server, and drift apart.
  - **Not plain JavaScript:** it lacks the safety net that made the large React migration and the multi-agent work practical.
- **pnpm workspaces and Turborepo.**
  - **Why:** one repository holds 4 apps and 7 packages that depend on each other. pnpm installs quickly, uses little disk space and refuses undeclared dependencies. Turborepo runs typecheck and build across packages in dependency order and caches the results.
  - **Not npm or Yarn workspaces:** slower installs and looser dependency isolation.
  - **Not Nx:** more configuration than a project this size needs.

### Web application

- **React 19.**
  - **Why:** a component model for a large interactive interface (studio, design lab, rooms, about 10 tools, dialogs and a tour), with the biggest ecosystem of libraries, testing tools and people who know it.
  - **Not Vue or Svelte:** both would work, but fewer of the libraries chosen here have first-class support, and React was the target of the original migration plan.
- **Vite.**
  - **Why:** an instant development server, fast production builds, first-class support for web workers and WebAssembly (both needed for on-device vision and OCR), and a PWA plugin.
  - **Not Next.js:** server rendering adds nothing to an app that works offline, and it would rule out hosting the client as static files on GitHub Pages.
  - **Not webpack:** slower, and more configuration for the same result.
- **TanStack Router.**
  - **Why:** type-safe routes for the three pages (`/studio`, `/design`, `/rooms`), with a base path so the same build runs at `/` and under `/TatweerHackathon/` on Pages.
  - **Not React Router:** it would also have worked. TanStack Router was picked for its typed navigation and its fit with TanStack Query.
- **TanStack Query.**
  - **Why:** handles fetching, caching and refetching for server data such as the session, projects and chat history, so components don't hand-write loading and error state.
  - **Not hand-rolled `useEffect` fetching:** more code, more bugs, and no cache shared between components.
- **Zustand.**
  - **Why:** a very small store for the studio state and sync status. It can be read outside React, which the sync code and the 3D scene need.
  - **Not Redux Toolkit:** more ceremony for the same job.
  - **Not React Context alone:** re-renders too broadly for a state object this busy.
- **React Hook Form and Zod.**
  - **Why:** forms with little re-rendering, validated by the same Zod schemas the API uses, so a rule such as "a username is 3 to 32 characters" lives in one place.
  - **Not Formik:** heavier, and less actively maintained.
  - **Not Yup:** Zod's TypeScript type inference is better, and Fastify already validates with Zod.
- **Radix UI (dialog).**
  - **Why:** unstyled, accessible building blocks (focus trap, Escape to close, screen-reader labels) that keep Riwaq's own look.
  - **Not MUI or Chakra:** they bring their own visual style, which would fight the custom desert design, and add weight.
- **CSS plus Tailwind utilities.**
  - **Why:** the existing hand-written stylesheets carry the distinctive design. Tailwind is available for small utility tweaks without new class names.
  - **Not CSS-in-JS:** runtime cost, and no benefit for this design.
- **Lucide icons (`lucide-react`).**
  - **Why:** a large, consistent and openly licensed (ISC) icon set, imported per icon so only the icons used are shipped. The same icons appear in the diagrams.
  - **Not Font Awesome:** a heavier icon font and a mixed licence.
- **i18next and react-i18next, plus the on-page translator.**
  - **Why:** i18next is the standard for React translation and supports right-to-left text. Arabic is currently applied by an on-page translator (`apps/web/src/i18n.ts`) that rewrites text nodes, which let Arabic ship without rewriting every string. Moving to i18next keys is a planned follow-up.
  - **Not FormatJS:** heavier, and only one of the two needed.

### 3D, maps and the installable app

- **Three.js (WebGL).**
  - **Why:** the most mature browser 3D library, used for the room twin, the building preview, sun and shadow, and moving furniture. It's wrapped behind a React component.
  - **Not Babylon.js:** heavier, and game-oriented.
  - **Not React Three Fiber:** a good fit too, but the scene engine predated the React migration and works well behind a ref.
- **Leaflet with OpenStreetMap tiles.**
  - **Why:** a small, dependable map library for picking a site, with free tiles and no API key.
  - **Not Google Maps or Mapbox:** they need keys and billing accounts, and have usage terms that don't suit a free public demo.
- **IndexedDB through Dexie.**
  - **Why:** IndexedDB is the browser storage that survives offline. Dexie makes it simple and reliable for the offline queue of signed-in edits and the project binding.
  - **Not localStorage:** small, blocking, and string-only.
  - **Not raw IndexedDB:** verbose and error-prone.
- **Workbox through `vite-plugin-pwa`.**
  - **Why:** produces the service worker that makes Riwaq installable and usable offline, including caching the large vision and OCR models after first use.
  - **Not a hand-written service worker:** easy to get caching and updates wrong.

### On-device vision and bill reading

- **ONNX Runtime Web with PP-MobileSeg.**
  - **Why:** runs the segmentation model in the browser using WebAssembly in a web worker, so room photos and video never leave the device. PP-MobileSeg is small enough to download and fast enough on phones, and it is Apache-2.0 licensed.
  - **Not cloud vision APIs:** they would upload images of people's homes, breaking the privacy promise, and cost money per scan.
  - **Not TensorFlow.js:** ONNX Runtime runs the PaddlePaddle model's ONNX export directly, with no conversion to a TensorFlow format.
  - **Not SegFormer** (used in the prototype): its licence allows non-commercial use only.
- **Tesseract.js with English and Arabic data.**
  - **Why:** reads the kWh value from a bill photo on the device, in both languages, offline after first use.
  - **Not cloud OCR** (Google Vision, AWS Textract): it would upload bills, which hold names, addresses and account numbers, and needs keys.

### API and data

- **Fastify.**
  - **Why:** a fast Node server with first-class TypeScript support, schema validation through Zod (`fastify-type-provider-zod`), automatic OpenAPI generation, and official plugins for cookies, CORS, rate limits, Helmet and WebSockets.
  - **Not Express:** slower, with no built-in validation or typing.
  - **Not NestJS:** a much heavier framework than this API needs.
  - **Not Hono:** good for edge runtimes, but Riwaq needs long-lived WebSockets and in-process jobs on a normal server.
- **Server-Sent Events for advisor answers, WebSockets for the bridge.**
  - **Why:** SSE streams the advisor's answer one way over plain HTTP, which works through proxies and is simple to consume. The Home Assistant bridge needs a long-lived, two-way connection that the bridge itself opens, so no port has to be opened on a home router. That calls for WebSockets.
  - **Not WebSockets for chat as well:** they would add connection state for what is a one-way stream.
- **PostgreSQL 16.**
  - **Why:** relational data (users, homes, rooms, sessions, reports) with transactions for sync conflict handling, plus JSONB for flexible project workspaces such as design alternatives, bill readings and 3D twins. Every hosting platform offers it as a managed service.
  - **Not MongoDB:** sync conflicts and ownership checks are easier with relations and transactions.
  - **Not SQLite:** fine on one machine, but a weaker fit for a hosted service.
- **PGlite (embedded PostgreSQL) for local runs and tests.**
  - **Why:** the same PostgreSQL engine running inside Node. `pnpm local`, the start files and the tests need no Docker or database install, yet use exactly the SQL that production runs.
  - **Not Docker Postgres for everyday use:** a heavy prerequisite for judges and new developers.
  - **Not SQLite locally:** a different SQL dialect from production.
- **Drizzle ORM.**
  - **Why:** schemas written in TypeScript, SQL-like queries with full types, and plain SQL migrations generated by `drizzle-kit`. It works with both the PostgreSQL driver and PGlite.
  - **Not Prisma:** a separate query engine and its own schema language. Drizzle stays plain TypeScript and plain SQL, and plugs into PGlite directly.
  - **Not TypeORM:** weaker typing and a more error-prone migration flow.

### Background work, accounts and AI

- **BullMQ on Redis when hosted at scale, an in-process runner otherwise.**
  - **Why:** BullMQ provides reliable scheduled and retried jobs across several processes, for reports, forecasts and clean-up. The in-process runner does the same small set of jobs when there's no Redis, which keeps local use and a simple hosted setup free of an extra service.
  - **Not cron alone:** no retries and no job state.
- **PDFKit.**
  - **Why:** builds the cooling report PDF directly in Node, quickly and with no browser.
  - **Not Puppeteer printing HTML:** it needs a headless Chrome on the server, which is heavy, slow to start and hard on small hosting plans. The browser's own print-to-PDF covers the local report.
- **Web Push (VAPID).**
  - **Why:** the browser standard for notifications, with no app store or vendor SDK. It is off unless configured.
- **Username and password with Node's built-in `scrypt`, email codes through Nodemailer, and UAE PASS through `openid-client`.**
  - **Why passwords:** they need no outside service, which matters for local runs and demos. `scrypt` is a memory-hard password hash in Node's standard library, used with a random salt and constant-time comparison, so no native add-on is needed.
  - **Why email codes:** passwordless sign-in for people who'd rather not have a password. Nodemailer speaks plain SMTP, so any email provider works. Brevo's and Resend's HTTPS APIs are tried first, because Railway blocks outbound SMTP below its Pro plan; they are plain `fetch` calls with no SDK.
  - **Why UAE PASS:** it is the UAE national digital identity, built on standard OpenID Connect, and `openid-client` is the certified Node library for that.
  - **Not Auth0, Clerk or Firebase Auth:** user data would sit with a third party, a free demo would need an outside account, and local runs would depend on the internet.
- **Server-side adapters for Anthropic, OpenAI and Google.**
  - **Why:** the online advisor isn't tied to one vendor. Whichever key is configured is used, with automatic fallback to the next provider and then to the offline advisor. Keys stay on the server, and the per-user token budget limits cost.
  - **Not calling a provider from the browser:** it would expose the API key.
  - **Not LangChain or a similar framework:** a large dependency for a small, well-defined tool loop.

### Files, secrets, devices and delivery

- **The S3 API (AWS SDK) with MinIO locally, and KMS for secrets.**
  - **Why:** S3 is the de facto object-storage API. The same code works with AWS, Cloudflare R2 and Backblaze, and with MinIO locally, using presigned URLs so files never pass through the API. KMS keeps device and notification secrets encrypted. Both are optional and off unless configured.
- **A Home Assistant bridge built on Node and `ws`.**
  - **Why:** Home Assistant already connects to thousands of AC units and meters. Riwaq talks to one open hub instead of each brand's cloud. The bridge runs in the home and only connects outward.
  - **Not per-brand AC cloud APIs:** each needs its own account, approval and integration.
- **Vitest and Playwright.**
  - **Why Vitest:** fast, TypeScript-native, and the same configuration style as Vite. It runs 119 unit and integration tests.
  - **Why Playwright:** drives real Chromium and Edge with a fake camera, a fixed clock and mocked APIs. It covers 56 browser tests, including the full scan, sync, account linking and tour flows.
  - **Not Jest:** slower, with awkward ESM and TypeScript setup.
  - **Not Cypress:** weaker multi-tab, camera and parallel support.
- **ESLint and Prettier.**
  - **Why:** consistent, automatically checked code. That matters when several people and AI agents edit the same files.
- **GitHub Actions.**
  - **Why:** CI and the Pages deploy live next to the code, are free for public repositories and need no other account.
- **Docker Compose, a Dockerfile and Terraform.**
  - **Why:** standard building blocks for anyone hosting Riwaq outside the hackathon set-up. Compose starts PostgreSQL, Redis and MinIO for local testing, and the Dockerfile and Terraform sketch a cloud deployment. For the hackathon, the simpler [hosting plan](HOSTING_PLAN.md) is used instead of AWS or Azure: the default `site` image runs on Railway.

### External services

- **Open-Meteo.**
  - **Why:** free, high-quality historical and forecast weather with no API key and an open licence (CC BY 4.0). The bundled 2024 hourly data for 8 UAE locations makes the model work offline.
  - **Not paid weather APIs:** keys and costs for no gain here.
- **Open-Meteo geocoding and OpenStreetMap tiles.**
  - **Why:** free place search and maps with no key, matching the free public demo.
- **Railway.**
  - **Why:** hosts the [live full system](https://tatweerhackathon-production.up.railway.app) as one Docker service plus managed PostgreSQL, built from the repository with no servers to manage.
  - **Not Render:** it would also have worked; the [hosting plan](HOSTING_PLAN.md) keeps its steps for reference.
  - **Not AWS:** the Terraform sketch needs far more set-up than a hackathon deployment.
- **Brevo (and Resend as an alternative) for email.**
  - **Why:** sends sign-in codes over an HTTPS API, which works on Railway's plans that block SMTP. Brevo can send from a single verified sender address without a domain. Resend needs a verified domain to email other people.

## External dependencies

- Open-Meteo provides the weather series and live weather inputs. Map tiles and place search are used when selecting a site. See the [climate package](../packages/climate/src) and [site picker](../apps/web/src/features/location/SitePicker.tsx).
- Email delivery (Brevo, Resend or SMTP), UAE PASS and cloud AI require service configuration. Supported provider and server options are described in the [development guide](DEVELOPMENT.md) and [API config](../apps/api/src/config.ts).
- Review provenance and distribution terms for shipped models, weather data, fonts and trained data. The repository identifies the current PP-MobileSeg-Base export and its resize modification. See the [model notice](../apps/web/public/models/mobileseg-notice.txt), [third-party notices](../apps/web/public/licenses), and [data and artwork credits](README.md#sources-and-credits).
