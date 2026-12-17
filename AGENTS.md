# Agent guide for Riwaq

Riwaq is a cooling-planning web app for homes in the UAE. It is a pnpm and Turborepo monorepo.

| Path | Contents |
| --- | --- |
| `apps/web` | React 19 and Vite progressive web app |
| `apps/api` | Fastify API |
| `apps/worker` | Background jobs |
| `apps/bridge` | Home Assistant bridge |
| `packages/*` | Shared cooling model, AI adapters, database, climate data, schemas and translations |

For where each part lives, read [docs/CODE_GUIDE.md](docs/CODE_GUIDE.md).

## Web app structure

The web app is React and TypeScript throughout; the migration finished in December 2026. [HANDOVER.md](HANDOVER.md) is kept as a record of how it was split.
- **Building new UI.** New interface code goes in `.tsx` components. Open dialogs with `openDialog` from `apps/web/src/app/dialog.tsx`. Read and change shared state through `apps/web/src/app/store.ts`.
- **Imperative libraries.** Wrap Three.js, Leaflet or camera code in a component with a ref and effects.
- **Translation.** Keep each translatable sentence in a single text node, because the on-page Arabic translator (`apps/web/src/i18n.ts`) matches whole phrases.

## Conventions

- **Starting the app.** Non-developers double-click `Start_Riwaq.cmd` (Windows) or `Start_Riwaq.command` (macOS), which run `scripts/start.mjs`. The GitHub Pages guest demo is built by `.github/workflows/pages.yml` with `VITE_GUEST_ONLY=true`. Keep guest-only code paths working when you add API calls.
- **Running pnpm on this Windows machine.** pnpm is not on PATH. Run it as `npm.cmd exec --yes --package=pnpm@10.32.1 -- pnpm <args>`.
- **Checks before committing.** Run `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm --filter @riwaq/web build`. Then build the web app and run the Playwright suite with `pnpm --filter @riwaq/web e2e`.
  - **Browser.** On this machine, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`.
  - **Ports.** Set `E2E_PORT_BASE` and `E2E_WEB_PORT` to unused ports when running several suites at once.
- **Formatting.** Format with Prettier (`.prettierrc`). The code is TypeScript first. Avoid `any`; use `unknown` and narrow it.
- **The owner's servers.** The owner runs the app locally on ports 3000 and 5173. Do not use those ports, and do not stop processes you did not start.
- **Database.** Schema changes go through Drizzle in `packages/db`. Generate a migration with `pnpm --filter @riwaq/db exec drizzle-kit generate --name <name>`.
- **API changes.** Regenerate `docs/api/openapi.json` with `pnpm openapi`. CI fails if it is out of date.
- **Files to leave alone.** Do not commit `.env` or anything under `.local/`. Do not edit `docs/TASK_LOG.md`; the coordinator maintains it.
