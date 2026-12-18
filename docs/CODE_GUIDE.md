# Riwaq code guide

Riwaq is a pnpm workspace. The browser and server import a shared model so the same inputs can be evaluated in the browser, by the API and by background jobs. The web interface is React and TypeScript throughout.

```mermaid
flowchart LR
    Web["Browser and PWA"] --> DBLocal["IndexedDB on this device"]
    Web --> Model["Shared cooling model"]
    Web -->|"HTTPS API and chat stream"| API["Fastify API"]
    API --> Model
    API --> Postgres["PostgreSQL"]
    API --> Redis["Redis and BullMQ"]
    Redis --> Worker["Background worker"]
    Worker --> Postgres
    Worker --> Model
    API --> AI["Configured AI provider"]
    API --> Weather["Open-Meteo"]
    API --> Objects["Private object storage"]
    API --> Mail["Email: Brevo, Resend or SMTP"]
    Worker --> Objects
    Bridge["Home Assistant bridge"] -->|"Outbound WebSocket"| API
    Bridge --> HA["Home Assistant"]
```

## Applications and shared packages

| Path | Responsibility |
| --- | --- |
| [apps/web](../apps/web) | App entry, interactive cooling tools, translations, local persistence, web workers and browser tests |
| [apps/api](../apps/api) | HTTP and WebSocket routes, accounts, authorization, data sync, AI orchestration and service access |
| [apps/worker](../apps/worker) | Recurring weather and notification jobs, reports and retention cleanup |
| [apps/bridge](../apps/bridge) | Relay and local bridge modes, schedule evaluation, Home Assistant requests and meter readings |
| [packages/model](../packages/model) | Thermal simulation, solar and outage calculations, upgrade planning, AC sizing, payback and connected-room modeling |
| [packages/shared](../packages/shared) | Common types, Zod schemas and constants used across processes |
| [packages/climate](../packages/climate) | Bundled 2024 hourly weather and normalization for retrieved weather |
| [packages/i18n](../packages/i18n) | English and Arabic resources and i18next setup |
| [packages/db](../packages/db) | Drizzle schema, SQL migration, seeds, database adapters and secret helpers |
| [packages/ai](../packages/ai) | Provider adapters, shared model tools and the bilingual local advisor |
| [infra](../infra) | Local Compose dependencies, container targets (the default `site` target is the hosted API and web app) and partial AWS Terraform definitions |
| [railway.json](../railway.json) | Railway build, pre-deploy, start and health-check settings for the [live system](https://tatweerhackathon-production.up.railway.app) |

## Browser entry and feature code

[main.tsx](../apps/web/src/main.tsx) creates the React root and TanStack router, initializes providers and gates the studio behind the first-visit screen. [Welcome.tsx](../apps/web/src/routes/settings/Welcome.tsx) checks for an existing session and offers guest entry. [SignInForm.tsx](../apps/web/src/routes/settings/SignInForm.tsx) is shared with the [account panel](../apps/web/src/routes/settings/Account.tsx). Guest entry is temporary, while account authentication is a server session. The [profile menu](../apps/web/src/app/ProfileMenu.tsx) in the header shows the account, the display name, sign-out and account deletion. It uses [AccountLinking.tsx](../apps/web/src/app/AccountLinking.tsx) to add the missing sign-in method: an email confirmed by a code, or a username and password.

The web interface is React throughout. The [store](../apps/web/src/app/store.ts) holds the single project object and its `commit()`/`render()`/`save()` path. [Commands](../apps/web/src/app/commands.tsx) hold the studio actions, and [dialog.tsx](../apps/web/src/app/dialog.tsx) hosts every dialog. Each page and feature is a component:

- **Studio:** the [Studio page](../apps/web/src/routes/studio/StudioPage.tsx).
- **Design lab:** the [design lab](../apps/web/src/routes/design/DesignPage.tsx).
- **Rooms:** the [rooms page](../apps/web/src/routes/rooms/RoomsPage.tsx).
- **Tools:** the [tool strip and tool dialogs](../apps/web/src/features/impact).
- **Location picker:** the [location picker](../apps/web/src/features/location/SitePicker.tsx).

Three.js, Leaflet, the camera and the vision pipeline stay imperative behind refs and effects. Arabic text is still applied by the on-page translator in [i18n.ts](../apps/web/src/i18n.ts).

[Vite's configuration](../apps/web/vite.config.ts) generates the PWA manifest and Workbox service worker. It precaches app assets and caches vision and OCR files after use. Local processing is isolated in [web workers](../apps/web/src/workers). The scan flow samples media frames, runs segmentation, derives geometric hints, and reconstructs visual previews with browser APIs. OCR loads English and Arabic trained data to suggest a value for confirmation.

## Cooling model and weather

1. [Shared schemas](../packages/shared/src/index.ts) describe room settings and project payloads. [Climate](../packages/climate/src) supplies the time series used in the calculation.
2. [Thermal evaluation](../packages/model/src/thermal.ts) processes hourly weather, solar gains, occupancy, envelope heat transfer, ventilation, humidity and the equipment schedule. It returns per-hour, monthly and annual results. The estimate distinguishes thermal load from electricity input.
3. [House modeling](../packages/model/src/house.ts) builds the connected-room representation and accounts for shared surfaces. [Planning](../packages/model/src/planning.ts) compares upgrades. The model also has dedicated modules for [solar PV](../packages/model/src/solar-pv.ts), [tariffs and payback](../packages/model/src/payback.ts), [nominal AC sizing](../packages/model/src/sizing.ts) and [outage and peak comparisons](../packages/model/src/safety.ts).
4. The browser renders those results locally. The API also exposes simulation for a saved room. The online advisor calls controlled tools that use the same model. The [reference tests](../packages/model/test/golden.test.ts) check results across the bundled locations.

## Storage, identity and sync

[db.ts](../apps/web/src/lib/db.ts) defines the account-scoped Dexie queue and project binding. Guest projects stay in memory. Scan media (videos, photos, sampled frames, fixture crops, panoramas and projected wall photos) stays in memory for every user and is never written to the account or IndexedDB. [sync.ts](../apps/web/src/lib/sync.ts) saves the project, creates a filtered sync snapshot, queues eligible edits in IndexedDB and checks that the current session matches the sync binding before sending them. Its `deleteAccount()` stops saving, deletes the account through the API and clears this device's queued edits for it.

For signed-in users the project workspace also carries `workspace.twins`, keyed by room ID. Each entry is an image-free 3D layout: detected object types, bearings, distances from the room centre, sizes, scale, colours, user-moved positions, wall and floor colours, scan sweep direction, frame count and AC confirmation. The [shared schema](../packages/shared/src/index.ts) strips any image fields from it. After a reload the room is rebuilt as a 3D model from this layout, without the photo-based views.

1. Signing in establishes a session and opens the most recently used saved project. Edits automatically queue account saves.
2. A queued change includes the home ID and version. The server validates the payload and checks ownership before applying eligible changes inside a database transaction.
3. An edit with an outdated version yields a conflict. **Keep mine** submits the local copy against the latest known version. **Keep server** loads the server snapshot. The conflict covers the home as a whole.

[app.ts](../apps/api/src/app.ts) assembles the Fastify plugins, the Content Security Policy and route groups under `/v1`. In production, [web.ts](../apps/api/src/web.ts) also serves the built web app at `/`, with deep links falling back to `index.html`. [Authentication](../apps/api/src/modules/auth/index.ts) handles username and password accounts, email codes, the optional UAE PASS login, profiles and session cookies. Its `linking()` routes add an email (`POST /v1/account/email/code`, then `POST /v1/account/email`) or a username and password (`POST /v1/account/password`) to the signed-in account. They refuse an email or username that belongs to another account. Linking codes are bound to the account and cannot sign in. [mail.ts](../apps/api/src/lib/mail.ts) sends codes through Brevo's or Resend's HTTPS API, or SMTP, in that order. [errors.ts](../apps/api/src/lib/errors.ts) turns an error into a short code and message for the logs; the error handler in `app.ts` maps unique-constraint violations to 409. [Home routes](../apps/api/src/modules/homes/index.ts) handle homes, room settings, scenarios, bills, simulation and account data operations, including account export and `DELETE /v1/account`. In production, [server.ts](../apps/api/src/server.ts) applies the migrations, the seed and the optional demo account on every start. [Schema](../packages/db/schema/index.ts) and [migrations](../packages/db/migrations) define the underlying relational records. Use the [generated OpenAPI reference](api/openapi.json) for HTTP paths and schemas.

## AI, jobs and equipment

- **Advisor.** The local classifier is in [packages/ai/src/offline](../packages/ai/src/offline). For cloud chat, the [browser stream client](../apps/web/src/routes/advisor/stream.ts) sends a question and room ID. The [chat route](../apps/api/src/modules/chat/index.ts) authorizes the room and selects an available provider. The [agent](../packages/ai/src/agent.ts) runs validated, read-only tools and streams results and text back. See [provider adapters](../packages/ai/src/providers) and [model tools](../packages/ai/src/tools).
- **Background work.** The [worker entry](../apps/worker/src/index.ts) registers BullMQ jobs for weather, notifications, reports and data cleanup. Without Redis, the API runs reports and clean-up in its own process instead, including on the hosted system. Reports can write PDF output to object storage. The [service routes](../apps/api/src/modules/services/index.ts) expose the corresponding requests and status checks.
- **Home Assistant.** The [device module](../apps/api/src/modules/devices/index.ts) handles pairing, relay connections, schedules and meter reads. In outbound mode, the [bridge](../apps/bridge/src/relay.ts) connects to the API, authenticates using a signed challenge, stores its received schedule and calls Home Assistant locally. An optional loopback mode is also documented in the [bridge guide](bridge/README.md).

For commands, environment variables and local service setup, use the [development guide](DEVELOPMENT.md).
