# Riwaq architecture migration plan

This is the original migration plan, written before the move from the static prototype (now on branch `legacy-prototype`). References to current or today's files mean that prototype. For the system as built, consult the [code guide](CODE_GUIDE.md) and [technology stack](TECHNOLOGY_STACK.md) for the current implementation, and the [production plan](PRODUCTION_PLAN.md) for release work.

This plan converts Riwaq from a static JavaScript site into an application with a separate front end, backend API and database. It covers the technology for each part, the target directory layout, the multi-provider AI chatbot, the data model and a phased migration.

## 1. Goals and principles

1. **Keep the cooling model in one place.** `thermal.js`, `planning.js`, `house.js` and the solar and heat-safety maths become one shared TypeScript package. The browser and the server run the same code.
2. **Offline first.** Sliders, what-if comparisons and scans keep working without a connection. The server adds syncing, scheduled jobs, AI and aggregate data. The app must still work without it.
3. **Private by default.** Room scans, video frames and bill photos stay on the device unless the user chooses to upload them. Every upload needs explicit consent.
4. **No secrets in the browser.** AI keys, Home Assistant tokens, VAPID private keys and database credentials stay on the server or the bridge.
5. **Any of three AI providers.** The chatbot works with Claude (Anthropic), ChatGPT (OpenAI) or Gemini (Google), depending on which key is configured.
6. **Migrate in stages.** Each phase ships a working app. There is no big-bang rewrite.

## 2. Target architecture

```
 ┌───────────────────────────── Device ─────────────────────────────┐
 │  Web app / PWA (React + TypeScript)                              │
 │   ├─ @riwaq/model (instant simulation, offline)                  │
 │   ├─ On-device vision worker (ONNX Runtime Web)                  │
 │   ├─ On-device bill OCR (Tesseract.js)                           │
 │   └─ Local store (IndexedDB via Dexie): rooms, scans, sync queue │
 └───────────────┬──────────────────────────────────────────────────┘
                 │ HTTPS (REST + SSE for chat streaming)
 ┌───────────────▼──────────────── Cloud ───────────────────────────┐
 │  API server (Node.js + Fastify + TypeScript)                     │
 │   ├─ Auth (UAE PASS / OTP)       ├─ AI gateway ─► Claude         │
 │   ├─ Homes, rooms, scenarios     │              ├► ChatGPT       │
 │   ├─ Weather proxy + cache       │              └► Gemini        │
 │   ├─ Bills, meters, savings      ├─ Push notifications           │
 │   └─ Bridge relay (WebSocket)    └─ Regional analytics           │
 │                                                                  │
 │  Worker (BullMQ): daily coach, weather refresh, reports, cleanup │
 │                                                                  │
 │  PostgreSQL + PostGIS  ·  Redis  ·  Object storage (opt-in files)│
 └───────────────▲──────────────────────────────────────────────────┘
                 │ Outbound WebSocket (no open ports at home)
 ┌───────────────┴──────────── Home (optional) ─────────────────────┐
 │  Riwaq bridge agent ─► Home Assistant ─► AC + cooling meter      │
 └──────────────────────────────────────────────────────────────────┘
```

## 3. Technology choices

### 3.1 Repository and tooling

| Concern | Choice | Why |
|---|---|---|
| Language | **TypeScript** everywhere | Lets the front end, API and bridge share the model, types and validation. |
| Monorepo | **pnpm workspaces + Turborepo** | Fast installs; each package builds and tests separately. |
| Linting and formatting | **ESLint + Prettier** | Prettier is already the de facto style in the code. |
| Unit tests | **Vitest** | Vite-native and Jest-compatible. The existing `node:test` suites port almost unchanged. |
| End-to-end tests | **Playwright** | Covers Arabic right-to-left layouts, the offline app and mobile viewports. |
| CI/CD | **GitHub Actions** | The code is already on GitHub. |

### 3.2 Front end (`apps/web`)

| Concern | Choice |
|---|---|
| Framework | **React 19 + Vite** (single-page app). Next.js is not needed because the app runs mostly on the client and must work offline. |
| Routing | **TanStack Router** (type-safe; replaces the hash routing) |
| Server data | **TanStack Query** (caching, retries, offline mutation queue) |
| Local state | **Zustand** (active room, view mode, unsaved changes) |
| Local persistence | **Dexie** (IndexedDB) for rooms, scans, sync queue and cached weather |
| Forms and validation | **React Hook Form + Zod** (schemas shared with the API through `@riwaq/shared`) |
| Styling | **Tailwind CSS** with logical properties and `rtl:` variants. Carry the existing colours and typography over as design tokens. |
| UI primitives | **Radix UI** (accessible dialogs, menus, switches, tabs), replacing the hand-built `<dialog>` handling |
| Icons | **lucide-react** (same icon set as today) |
| 3D twin | **React Three Fiber + drei** on Three.js, porting `scene.js`, `house.js` rendering and the shadow and sun features |
| Maps | **react-leaflet** with OpenStreetMap tiles |
| Charts | **visx** or **Recharts** for the hourly, monthly, solar-vs-AC and savings-tracking charts |
| Translations | **i18next + react-i18next**, moving the strings in `translations.js` into JSON catalogues (`en`, `ar`) |
| On-device vision | **ONNX Runtime Web** in a **Web Worker** with the existing segmentation model |
| On-device bill OCR | **Tesseract.js** in a Web Worker (already bundled) |
| QR codes | **qrcode** |
| Offline / installable app | **vite-plugin-pwa** (Workbox) generating the service worker and manifest, replacing the hand-written `sw.js` |
| Native wrapper (later) | **Capacitor**, for iOS/Android store builds, background push and better compass/camera access, without a rewrite |
| Chat UI | Streams the reply from the server (Server-Sent Events) and shows "simulation results" cards for each tool call |

### 3.3 Shared packages

| Package | Contents |
|---|---|
| `@riwaq/model` | Cooling simulation, sun position, solar output, heat storage and heat-safety, AC sizing, upgrade packages, peak shifting, payback. Pure functions with no DOM or network. |
| `@riwaq/shared` | Zod schemas (Room, Home, Scenario, Bill, MeterReading, ChatMessage), API types, unit helpers, tariff tables, constants |
| `@riwaq/i18n` | Translation catalogues and helpers for Arabic and English numbers and units |
| `@riwaq/climate` | Bundled 2024 hourly weather for the preset locations, plus a loader for weather fetched by the server |
| `@riwaq/ai` | Provider-neutral chatbot layer: adapters, tool definitions and prompts (see section 4) |

### 3.4 Backend (`apps/api`, `apps/worker`)

| Concern | Choice |
|---|---|
| Runtime | **Node.js 22 LTS** |
| HTTP framework | **Fastify** with `@fastify/type-provider-zod`; Zod schemas validate requests and generate OpenAPI |
| API docs | **@fastify/swagger** (OpenAPI 3.1) + Scalar or Swagger UI |
| Database access | **Drizzle ORM** + **drizzle-kit** migrations |
| Background jobs | **BullMQ** on **Redis**, in a separate worker process |
| Real-time | **Server-Sent Events** for chat streaming; **WebSocket** (`@fastify/websocket`) for bridge connections |
| Push notifications | **web-push** (VAPID), already used by the bridge. Add **Firebase Cloud Messaging** / **APNs** once the Capacitor apps exist. |
| Weather | Open-Meteo forecast and archive APIs, fetched only by the server and cached in Redis (short term) and Postgres (archive) |
| File uploads | Pre-signed URLs straight to object storage; the API never streams large files |
| Rate limiting | **@fastify/rate-limit** backed by Redis |
| Security headers and CORS | **@fastify/helmet**, **@fastify/cors** |
| Logging | **pino** (Fastify's built-in logger) with redaction rules for keys, tokens and coordinates |
| Configuration | Environment variables validated with Zod at startup (`apps/api/src/config.ts`) |
| Optional heavy processing | **Python + FastAPI** GPU worker (`services/vision`), only if whole-house reconstruction moves off the phone |

### 3.5 Database and storage

| Concern | Choice |
|---|---|
| Main database | **PostgreSQL 16** |
| Location data | **PostGIS** (home locations, nearest weather grid, regional aggregation) |
| Time series | Plain partitioned tables for meter readings and bills. Add **TimescaleDB** only if volume needs it. |
| Cache, queues, rate limits | **Redis 7** |
| Files | S3-compatible object storage: **Azure Blob Storage**, **AWS S3** or **Cloudflare R2**. Used only for opted-in scans, report PDFs and uploaded design files. |
| Secret encryption | Envelope encryption: a cloud KMS (**Azure Key Vault** or **AWS KMS**) protects a data key that encrypts stored AI keys and bridge credentials with AES-256-GCM. |

### 3.6 Login and accounts

| Concern | Choice |
|---|---|
| Identity | **UAE PASS** (OpenID Connect) for Emirati residents and government or utility partners, plus **email or phone one-time codes** |
| Implementation | **Better Auth** or **Auth.js**, self-hosted, so user data stays in the UAE region. Managed alternative: **Clerk** or **Auth0**, if their data residency is acceptable. |
| Sessions | HttpOnly, Secure, SameSite=Lax cookies. Short-lived access tokens for the Capacitor apps. |
| Roles | `resident`, `installer`, `landlord`, `analyst` (regional dashboard, aggregate data only), `admin` |
| Guest mode | The first-visit sign-in page offers **Continue as guest**. Guests can use the cooling tools with data stored in IndexedDB and can opt into sync after signing in through **Account & sync**. |

### 3.7 Infrastructure

| Concern | Choice |
|---|---|
| Region | **Azure UAE North** or **AWS me-central-1 (UAE)**, for UAE PDPL and data residency |
| Containers | Docker images for `api`, `worker` and `bridge` |
| Hosting | **Azure Container Apps** or **AWS ECS Fargate** |
| Front end | Static build on **Azure Static Web Apps**, **CloudFront + S3** or **Cloudflare Pages** |
| Database | **Azure Database for PostgreSQL Flexible Server** or **Amazon RDS** (PostGIS enabled) |
| Redis | **Azure Cache for Redis** or **ElastiCache** |
| Infrastructure as code | **Terraform** |
| Monitoring | **Sentry** (errors, front end and back end), **OpenTelemetry** traces to **Grafana** or **Azure Monitor** |
| Local development | `docker compose` with Postgres+PostGIS, Redis and MinIO (local S3) |

## 4. AI chatbot with Claude, ChatGPT or Gemini

### 4.1 How it works

```
User message ─► POST /v1/chat (SSE)
                  │
                  ▼
           AI gateway (apps/api)
                  │ picks the provider from configuration
                  ▼
      ChatProvider interface (@riwaq/ai)
        ├─ AnthropicProvider  (Claude)
        ├─ OpenAIProvider     (ChatGPT)
        └─ GeminiProvider     (Gemini)
                  │ model requests a tool
                  ▼
      Riwaq tools ─► @riwaq/model (simulation runs on the server)
                  │ tool result goes back to the model
                  ▼
      Streamed answer + structured result cards ─► browser
```

The model never invents numbers. Every figure in a reply comes from a tool call into `@riwaq/model`, using the user's own room data and location.

### 4.2 Provider interface

Each provider has a small adapter that converts between Riwaq's neutral message format and the provider's SDK.

```ts
// packages/ai/src/types.ts
export type ProviderId = 'anthropic' | 'openai' | 'google';

export interface ChatTurn {
  role: 'user' | 'assistant' | 'tool';
  content: string;
  toolCalls?: { id: string; name: string; input: unknown }[];
  toolCallId?: string;
}

export interface ToolSpec {
  name: string;
  description: string;
  input: z.ZodTypeAny;                  // converted to each provider's JSON Schema format
  run: (input: unknown, ctx: ToolContext) => Promise<unknown>;
}

export interface ChatProvider {
  id: ProviderId;
  stream(args: {
    system: string;
    messages: ChatTurn[];
    tools: ToolSpec[];
    maxOutputTokens: number;
    signal: AbortSignal;
  }): AsyncIterable<ChatEvent>;        // text deltas, tool calls, usage, done
}
```

| Provider | SDK | Adapter file |
|---|---|---|
| Claude (Anthropic) | `@anthropic-ai/sdk` | `packages/ai/src/providers/anthropic.ts` |
| ChatGPT (OpenAI) | `openai` | `packages/ai/src/providers/openai.ts` |
| Gemini (Google) | `@google/genai` | `packages/ai/src/providers/gemini.ts` |

The tool-calling loop lives in `packages/ai/src/agent.ts` and is shared by all three:

1. Send the conversation and tool definitions to the provider.
2. Stream text deltas to the browser.
3. When the model requests a tool, validate its input with Zod, run the tool, send the result back, and continue.
4. Stop when the model finishes, or after at most 6 tool rounds.

The official SDKs are used directly, so each provider's latest features stay available. The Vercel AI SDK (`ai` with `@ai-sdk/anthropic`, `@ai-sdk/openai` and `@ai-sdk/google`) is an alternative for this layer if the team prefers a single library; the `ChatProvider` interface would stay the same either way.

### 4.3 Choosing a provider and supplying keys

Two ways to supply a key:

1. **Deployment key (default).** The operator sets environment variables. Keys live in the cloud secret store and are injected at runtime.

   ```env
   # One or more of these
   ANTHROPIC_API_KEY=
   OPENAI_API_KEY=
   GEMINI_API_KEY=

   # Which provider to use. "auto" picks the first configured key in AI_FALLBACK_ORDER.
   AI_PROVIDER=auto                      # anthropic | openai | google | auto
   AI_FALLBACK_ORDER=anthropic,openai,google

   # Models are configuration, not code, so they can be updated without a release.
   ANTHROPIC_MODEL=claude-sonnet-5-5
   OPENAI_MODEL=<current GPT model from OpenAI's model list>
   GEMINI_MODEL=<current Gemini model from Google's model list>

   AI_MAX_OUTPUT_TOKENS=1500
   AI_DAILY_TOKEN_BUDGET_PER_USER=200000
   ```

2. **Admin settings page (optional).** An admin pastes a key for any of the three providers in `/admin/ai`. The API:
   - Checks the key with a minimal test request.
   - Encrypts it (section 3.5) and stores it in `ai_provider_credentials`.
   - Only ever returns `{ provider, configured: true, lastFour, model }` to the browser.

How the provider is chosen:

- `AI_PROVIDER` set to a specific provider → use it.
- `auto` → use the first provider in `AI_FALLBACK_ORDER` that has a key.
- **Fallback:** if a provider times out, rate-limits or has an outage, retry once with the next configured provider. The reply notes which provider answered.
- **No key configured:** the chat uses the existing on-device bilingual intent classifier (`advisor.js`, ported into `@riwaq/ai/offline`), so the feature still works offline or without keys.

### 4.4 Tools available to the chatbot

| Tool | What it does |
|---|---|
| `get_home_summary` | Rooms, areas, settings, location and current results for the signed-in user's home |
| `simulate_room` | Runs the simulation with a list of changes and returns kWh, cost, CO₂, peak and condensate against the baseline |
| `compare_upgrades` | Ranks upgrades by kWh saved, cost, payback and combined package |
| `size_ac` | Recommended capacity, unit type and comparison with the installed unit |
| `heat_safety` | Hours until unsafe temperatures if the AC fails, and the safest room |
| `solar_sizing` | PV size, share of cooling covered, payback and grid kWh avoided |
| `get_forecast_plan` | Today's cooling schedule, pre-cooling window and ventilation hours |
| `explain_assumptions` | Returns model limitations and coefficients so the model can explain them accurately |

Tools are read-only. Changing the user's plan needs a separate confirmed action in the UI ("Apply this change"), never a tool call alone.

### 4.5 Prompt, safety and cost controls

- **System prompt** (`packages/ai/src/prompts/system.ts`): answer in the user's language (Arabic or English); use only tool results for numbers; state that figures are estimates; refer HVAC sizing, electrical and structural work to qualified professionals; never ask for or reveal personal data.
- **Context minimisation:** send room geometry and settings, never photos, exact addresses, names or phone numbers. Round coordinates to about 1 km before including them.
- **Limits:** per-user rate limit and daily token budget in Redis; cap message length; at most 6 tool rounds per reply.
- **Logging:** store token usage, provider, latency and tool names. Store conversation text only when the user opts into chat history.
- **Evaluation:** `packages/ai/evals` holds 40+ bilingual questions with expected tool calls and number ranges, run in CI against each configured provider with a small budget.

## 5. Directory outline

```
riwaq/
├─ apps/
│  ├─ web/                              # React PWA (front end)
│  │  ├─ public/
│  │  │  ├─ icons/                      # icon-192.png, icon-512.png, riwaq.svg
│  │  │  ├─ models/                     # segmentation ONNX model (lazy loaded)
│  │  │  └─ ocr/                        # eng/ara Tesseract trained data
│  │  ├─ src/
│  │  │  ├─ main.tsx
│  │  │  ├─ app/                        # providers, router, layout, error boundary
│  │  │  ├─ routes/
│  │  │  │  ├─ studio/                  # Home cooling
│  │  │  │  ├─ design/                  # Design lab
│  │  │  │  ├─ rooms/                   # My rooms / whole-house view
│  │  │  │  ├─ advisor/                 # AI chat
│  │  │  │  ├─ bills/                   # Bill capture and savings tracking
│  │  │  │  ├─ connect/                 # Smart home pairing
│  │  │  │  ├─ settings/                # Location, tariff, language, privacy
│  │  │  │  ├─ admin/                   # AI keys, tariffs, users (admin only)
│  │  │  │  └─ dashboard/               # Regional analytics (analyst role)
│  │  │  ├─ features/
│  │  │  │  ├─ scan/                    # capture, review, room split
│  │  │  │  ├─ twin/                    # R3F scene, objects, shadows, refine 3D
│  │  │  │  ├─ house/                   # whole-house twin
│  │  │  │  ├─ sunpath/                 # camera sun path overlay
│  │  │  │  ├─ impact/                  # figures, monthly chart, equivalents
│  │  │  │  ├─ advice/                  # recommendations, package, payback
│  │  │  │  ├─ schedule/                # daily plan, pre-cooling, coach
│  │  │  │  ├─ solar/                   # PV sizing
│  │  │  │  ├─ safety/                  # heat-safety alert
│  │  │  │  ├─ location/                # map picker
│  │  │  │  ├─ sharing/                 # QR, import/export, report PDF
│  │  │  │  └─ onboarding/              # guided first run
│  │  │  ├─ workers/
│  │  │  │  ├─ vision.worker.ts         # ONNX segmentation
│  │  │  │  ├─ reconstruction.worker.ts # frame registration, stitching
│  │  │  │  └─ ocr.worker.ts            # Tesseract bill reading
│  │  │  ├─ lib/
│  │  │  │  ├─ api.ts                   # typed API client
│  │  │  │  ├─ db.ts                    # Dexie schema
│  │  │  │  ├─ sync.ts                  # offline queue + conflict handling
│  │  │  │  └─ push.ts                  # Web Push subscription
│  │  │  ├─ components/                 # shared UI (Button, Dialog, Stat, Toggle…)
│  │  │  ├─ styles/                     # Tailwind config, tokens, fonts
│  │  │  └─ i18n.ts
│  │  ├─ e2e/                           # Playwright tests
│  │  ├─ index.html
│  │  └─ vite.config.ts
│  │
│  ├─ api/                              # Fastify HTTP API
│  │  ├─ src/
│  │  │  ├─ server.ts
│  │  │  ├─ config.ts                   # Zod-validated environment
│  │  │  ├─ plugins/                    # auth, db, redis, rate-limit, cors, swagger
│  │  │  ├─ modules/
│  │  │  │  ├─ auth/
│  │  │  │  ├─ homes/
│  │  │  │  ├─ rooms/
│  │  │  │  ├─ scenarios/
│  │  │  │  ├─ scans/                   # pre-signed uploads, consent
│  │  │  │  ├─ weather/                 # Open-Meteo proxy + cache
│  │  │  │  ├─ bills/
│  │  │  │  ├─ meters/
│  │  │  │  ├─ chat/                    # SSE endpoint, conversation storage
│  │  │  │  ├─ ai-admin/                # key management, provider status
│  │  │  │  ├─ notifications/
│  │  │  │  ├─ devices/                 # bridge pairing + WebSocket relay
│  │  │  │  ├─ reports/                 # PDF generation
│  │  │  │  ├─ tariffs/
│  │  │  │  └─ analytics/               # aggregate regional statistics
│  │  │  └─ lib/                        # crypto, errors, pagination
│  │  └─ test/
│  │
│  ├─ worker/                           # BullMQ background jobs
│  │  └─ src/jobs/
│  │     ├─ daily-coach.ts
│  │     ├─ weather-refresh.ts
│  │     ├─ bill-reminder.ts
│  │     ├─ report-render.ts
│  │     ├─ analytics-rollup.ts
│  │     └─ retention-cleanup.ts
│  │
│  └─ bridge/                           # home agent (current bridge/, in TypeScript)
│     ├─ src/
│     │  ├─ index.ts                    # outbound WebSocket to the API
│     │  ├─ home-assistant.ts
│     │  └─ schedule.ts
│     └─ test/
│
├─ packages/
│  ├─ model/                            # @riwaq/model (shared simulation)
│  │  ├─ src/
│  │  │  ├─ thermal.ts                  # from thermal.js
│  │  │  ├─ planning.ts                 # from planning.js
│  │  │  ├─ house.ts                    # multi-room model from house.js
│  │  │  ├─ sun.ts                      # solar geometry (thermal.js + sunpath.js)
│  │  │  ├─ solar-pv.ts
│  │  │  ├─ safety.ts
│  │  │  ├─ sizing.ts
│  │  │  ├─ payback.ts
│  │  │  └─ index.ts
│  │  └─ test/                          # ported thermal/studio/roadmap tests
│  ├─ shared/                           # @riwaq/shared (schemas, types, tariffs)
│  ├─ climate/                          # @riwaq/climate (from assets/climate.js)
│  ├─ i18n/                             # @riwaq/i18n (from translations.js)
│  │  └─ locales/{en,ar}/*.json
│  ├─ ai/                               # @riwaq/ai
│  │  ├─ src/
│  │  │  ├─ types.ts
│  │  │  ├─ agent.ts                    # provider-neutral tool loop
│  │  │  ├─ registry.ts                 # provider selection + fallback
│  │  │  ├─ providers/
│  │  │  │  ├─ anthropic.ts
│  │  │  │  ├─ openai.ts
│  │  │  │  └─ gemini.ts
│  │  │  ├─ tools/                      # simulate_room, compare_upgrades, …
│  │  │  ├─ prompts/
│  │  │  └─ offline/                    # port of advisor.js intent classifier
│  │  └─ evals/
│  ├─ db/                               # Drizzle schema, migrations, seed data
│  │  ├─ schema/
│  │  ├─ migrations/
│  │  └─ seed/                          # preset locations, tariffs, upgrade costs
│  └─ config/                           # shared tsconfig, eslint, tailwind presets
│
├─ services/
│  └─ vision/                           # optional Python + FastAPI GPU worker
│
├─ infra/
│  ├─ docker/                           # Dockerfiles for api, worker, bridge
│  ├─ compose.yaml                      # local Postgres+PostGIS, Redis, MinIO
│  └─ terraform/                        # cloud resources per environment
│
├─ docs/
│  ├─ ARCHITECTURE_PLAN.md
│  ├─ ROADMAP.md
│  ├─ api/                              # generated OpenAPI
│  └─ adr/                              # architecture decision records
│
├─ .github/workflows/                   # ci.yml, deploy-web.yml, deploy-api.yml
├─ package.json
├─ pnpm-workspace.yaml
├─ turbo.json
└─ .env.example
```

### 5.1 Where today's files go

| Current file | New location |
|---|---|
| `thermal.js` | `packages/model/src/thermal.ts` |
| `planning.js` | `packages/model/src/planning.ts` |
| `house.js` | `packages/model/src/house.ts` (maths) + `apps/web/src/features/house/` (UI) |
| `sunpath.js` | `packages/model/src/sun.ts` + `apps/web/src/features/sunpath/` |
| `insights.js` | `packages/model/src/` (solar, safety, payback) + matching `features/` folders |
| `advice.js` | `apps/web/src/features/advice/` |
| `schedule.js` | `apps/web/src/features/schedule/` + `apps/worker/src/jobs/daily-coach.ts` |
| `rooms.js` | `apps/web/src/routes/rooms/` |
| `sharing.js` | `apps/web/src/features/sharing/` |
| `bills.js` | `apps/web/src/routes/bills/` + `workers/ocr.worker.ts` |
| `connect.js` | `apps/web/src/routes/connect/` |
| `advisor.js` | `packages/ai/src/offline/` + `apps/web/src/routes/advisor/` |
| `designer.js` | `apps/web/src/routes/design/` |
| `locations.js` | `apps/web/src/features/location/` + `apps/api/src/modules/weather/` |
| `capture.js`, `vision.js` | `apps/web/src/features/scan/` + `workers/vision.worker.ts` |
| `reconstruction.js` | `apps/web/src/workers/reconstruction.worker.ts` |
| `scene.js` | `apps/web/src/features/twin/` (React Three Fiber) |
| `translations.js` | `packages/i18n/locales/{en,ar}/` |
| `offline.js`, `sw.js`, `manifest.webmanifest` | Generated by `vite-plugin-pwa` in `apps/web` |
| `app.js` | Split across `apps/web/src/app/`, `routes/` and `features/` |
| `*.css` | Tailwind tokens + component styles in `apps/web/src/styles/` |
| `assets/climate.js` | `packages/climate/` |
| `bridge/server.cjs` | `apps/bridge/src/` |
| `serve.py`, `Start_Riwaq.cmd` | Replaced by `pnpm dev` and `infra/compose.yaml` |
| `vendor/*` | npm dependencies; model and OCR data move to `apps/web/public/` |
| `*.test.js` | `packages/model/test/` and `apps/*/test/` |

## 6. Data model

| Table | Key columns |
|---|---|
| `users` | id, auth_provider, locale, role, created_at |
| `homes` | id, owner_id, name, location (PostGIS point, rounded), weather_grid_id, tariff_id, carbon_factor |
| `rooms` | id, home_id, name, width, depth, height, facing, exposed, floors, glazing, wall, settings (JSONB), layout (JSONB: 3D objects, adjacency) |
| `scenarios` | id, room_id, kind (`baseline`/`plan`/`alternative`), settings (JSONB), results (JSONB cache), model_version |
| `design_projects` | id, owner_id, site location, inputs (JSONB), alternatives (JSONB) |
| `scans` | id, room_id, storage_key, frame_count, consent_at, expires_at |
| `bills` | id, home_id, period_start, period_end, kwh, amount_aed, source (`ocr`/`manual`) |
| `meter_readings` | id, device_id, read_at, kwh_total |
| `devices` | id, home_id, kind (`bridge`), public_key, last_seen_at, capabilities (JSONB) |
| `automation_schedules` | id, device_id, room_id, start_hour, end_hour, target, precool, active |
| `push_subscriptions` | id, user_id, endpoint, keys (encrypted), coach_hour |
| `tariffs` | id, utility, customer_type, tiers (JSONB), valid_from |
| `upgrade_costs` | id, upgrade, unit, cost_low, cost_high, region, valid_from |
| `ai_provider_credentials` | id, provider, encrypted_key, key_last_four, model, created_by, verified_at |
| `chat_conversations` / `chat_messages` | id, user_id, provider, model, tokens_in, tokens_out, content (only if opted in) |
| `consents` | id, user_id, purpose, granted_at, withdrawn_at |
| `analytics_rollups` | region_cell, period, homes, kwh_saved, peak_kw_reduced, co2_avoided (no per-home data) |

`model_version` on cached results lets the app recalculate saved results when the simulation changes.

## 7. API outline

All routes are under `/v1` and validated by shared Zod schemas.

| Method and path | Purpose |
|---|---|
| `POST /auth/otp`, `POST /auth/verify`, `GET /auth/uaepass/callback` | Sign in |
| `GET/POST/PATCH/DELETE /homes`, `/homes/:id/rooms`, `/rooms/:id/scenarios` | Home, room and scenario management |
| `POST /sync` | Batch upload of offline changes, with conflict results |
| `POST /rooms/:id/simulate` | Authoritative simulation (same code as the browser) |
| `GET /weather/forecast?cell=`, `GET /weather/archive?cell=&year=` | Cached weather |
| `POST /scans/upload-url`, `DELETE /scans/:id` | Opt-in scan storage |
| `GET/POST /homes/:id/bills`, `GET /homes/:id/savings` | Bills and measured savings |
| `POST /chat` (SSE) | AI advisor stream |
| `GET /chat/providers` | Which providers are configured (no key material) |
| `PUT /admin/ai/:provider`, `DELETE /admin/ai/:provider`, `POST /admin/ai/:provider/test` | AI key management (admin only) |
| `POST /push/subscribe`, `DELETE /push/subscribe` | Daily coach notifications |
| `POST /devices/pair`, `GET /devices/:id`, `PUT /devices/:id/schedule` | Smart home |
| `WS /devices/connect` | Bridge agent connection |
| `POST /reports` | Render the PDF report |
| `GET /analytics/regions` | Aggregate regional data (analyst role) |

## 8. Offline and sync

- Dexie (IndexedDB) is the source of truth on the device. Every change is written locally first, then queued.
- `lib/sync.ts` sends queued changes to `POST /sync` when online. Each record has `updated_at` and `version`. The server rejects stale versions, and the client shows a "keep mine / keep server" choice for the rare conflict.
- Guest users sync nothing. Signing up offers to upload local rooms.
- Scans and photos are never synced unless the user enables "Back up scans" for that room.
- The service worker precaches the app shell, fonts, icons and bundled climate data. Vision and OCR models are cached the first time they're used.

## 9. Security and privacy

- **UAE PDPL:** record consent per purpose (`consents` table), provide export and delete-account endpoints, and host in a UAE region.
- **Secrets:** stored in the cloud secret store; AI keys in the database are envelope-encrypted; nothing secret is returned to the browser.
- **Bridge:** the home agent makes outbound connections only. It is paired with a one-time code and authenticates with a device key pair. Home Assistant tokens never leave the home.
- **Location:** home coordinates rounded to about 1 km for analytics and AI context; exact pins stay on the device unless the user saves them.
- **AI:** no photos, names or contact details in prompts; per-user rate limits; tools are read-only.
- **Uploads:** file type and size checks, pre-signed URLs with short expiry, malware scanning on the bucket.
- **Licences:** the vision model's licence must allow commercial use before a production launch.

## 10. Migration phases

| Phase | Work | Done when |
|---|---|---|
| **0. Foundations** (1 week) | Create the monorepo, TypeScript config, ESLint/Prettier, Vitest, CI, `infra/compose.yaml`. | `pnpm dev` starts an empty web app and API; CI passes. |
| **1. Shared model** (1–2 weeks) | Port `thermal.js`, `planning.js`, `house.js`, sun, solar, safety and payback to `@riwaq/model`; port all existing tests. Make the current static site import the built package so behaviour stays the same. | All existing tests pass against the TypeScript package; results match the old code within rounding. |
| **2. React front end** (3–5 weeks) | Rebuild Home cooling, then My rooms, then Design lab, then the remaining tools. Move strings to i18next and the service worker to vite-plugin-pwa. Move vision, reconstruction and OCR into Web Workers. | Feature parity with the static site, including Arabic RTL and offline use; Playwright suite green. |
| **3. Backend and database** (2–3 weeks) | Fastify API, Drizzle schema, auth (OTP first, UAE PASS next), homes/rooms/scenarios, weather proxy, Dexie sync. | A user can sign in on two devices and see the same rooms; offline edits sync. |
| **4. AI gateway** (1–2 weeks) | `@riwaq/ai` with the three providers, tools, SSE chat, admin key page, fallback, budgets and evals. Offline classifier as the fallback. | Chat works with any one of the three keys; evals pass for each configured provider. |
| **5. Server features** (2–3 weeks) | Worker jobs (daily coach, bill reminders, report PDFs), push notifications, bills and savings, bridge relay with the outbound agent. | Daily coach notifications arrive; bridge works without opening ports at home. |
| **6. Regional and production readiness** (2 weeks) | Analytics rollups and dashboard, Terraform, monitoring, load tests, privacy review, licence review. | Staging and production deployed in a UAE region; security checklist signed off. |

Phases 2 and 3 can overlap once phase 1 is done.

## 11. Environments and deployment

| Environment | Purpose | Notes |
|---|---|---|
| Local | Development | `docker compose up` + `pnpm dev`; MinIO replaces cloud storage; AI keys from `.env.local` |
| Preview | Every pull request | Front-end preview deploy; API against a shared staging database |
| Staging | Pre-release testing | Same infrastructure as production with test keys and synthetic data |
| Production | Live | UAE region, daily database backups with point-in-time recovery, alerts in Sentry/Grafana |

Releases go through GitHub Actions: lint → type-check → unit tests → Playwright → build images → migrate the database → deploy.

## 12. Testing strategy

- **Model:** golden-value tests for each preset location and room type; property tests (for example, more shading never increases solar gain).
- **API:** route tests with a disposable Postgres (Testcontainers); auth and permission tests per role.
- **AI:** adapter contract tests with recorded responses for each provider; bilingual evals for tool selection and number accuracy.
- **Front end:** component tests with Testing Library; Playwright flows for scanning (fixture video), the offline app, Arabic RTL and chat.
- **Bridge:** simulated Home Assistant and meter, as in today's `server.test.cjs`.

## 13. Open decisions

- **Cloud:** Azure UAE North or AWS me-central-1. Choose based on likely partners (government and utility contracts often prefer one).
- **Login:** confirm UAE PASS onboarding requirements and timeline; start with OTP so it isn't a blocker.
- **AI chat history:** default off, or on with a retention period.
- **Scan backup:** whether to offer it at launch, given storage cost and privacy review.
- **Vision model:** confirm the licence for commercial use, or train or license a replacement.
