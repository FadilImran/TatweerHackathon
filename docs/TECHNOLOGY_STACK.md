# Riwaq technology stack

The current stack is described below. The [architecture plan](ARCHITECTURE_PLAN.md) also includes proposed choices. Version ranges are in the workspace manifests and resolved versions are in the [pnpm lockfile](../pnpm-lock.yaml).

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
| Identity | Username and password accounts, email one-time codes, Nodemailer for SMTP, openid-client for OIDC | Username and password accounts use salted password hashing (`apps/api/src/modules/auth/passwords.ts`). Delivers email codes through the configured SMTP server. The optional UAE PASS integration is implemented through OIDC. |
| AI | Anthropic SDK, OpenAI SDK, Google Gen AI SDK | Offers Claude, OpenAI and Gemini through server-side adapters. The local advisor has its own scenario matcher and uses the shared model. |
| Files and secrets | AWS SDK for S3 and KMS, MinIO for local development | Uses presigned object URLs and stores selected encrypted secrets through KMS. |
| Device integration | Node.js, ws, Home Assistant HTTP API | Runs a separate bridge that manages its connection and makes Home Assistant calls on the home network. |
| Quality and delivery | Vitest, Playwright, ESLint, Prettier, GitHub Actions, Docker Compose, Terraform | Verifies and builds the workspace. Containers and Terraform are building blocks for deployment. |

See the [root manifest](../package.json), [web manifest](../apps/web/package.json), [API manifest](../apps/api/package.json), [worker manifest](../apps/worker/package.json), [bridge manifest](../apps/bridge/package.json) and [AI manifest](../packages/ai/package.json).

## External dependencies

- Open-Meteo provides the weather series and live weather inputs. Map tiles and place search are used when selecting a site. See the [climate package](../packages/climate/src) and [site picker](../apps/web/src/features/location/SitePicker.tsx).
- Email delivery, UAE PASS and cloud AI require service configuration. Supported provider and server options are described in the [development guide](DEVELOPMENT.md) and [API config](../apps/api/src/config.ts).
- Review provenance and distribution terms for shipped models, weather data, fonts and trained data. The repository identifies the current PP-MobileSeg-Base export and its resize modification. See the [model notice](../apps/web/public/models/mobileseg-notice.txt), [third-party notices](../apps/web/public/licenses), and [data and artwork credits](README.md#sources-and-credits).
