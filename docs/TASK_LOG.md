# Riwaq task log

This log starts with the local startup and accounts request. Add a new task section for each later request. Within each section, record the requested work, progress, verification and anything that still needs to happen.

## Task 1. Local startup, account storage and sign-in

### 1. Root environment configuration

- **Done.** Added an ignored root `.env` initialized from `.env.example`. The launcher, API, worker, bridge and migration commands use the root configuration. The web build reads public `VITE_*` settings.
- **Verified.** Git ignores the real `.env`. The local launcher reads the configured ports and uses the isolated directory supplied for verification.
- **Remaining.** Enter your SMTP server details, AI keys and model names, and any other service credentials you plan to use. The repository contains placeholders.

### 2. Start the local system with one command

- **Done.** Added `pnpm local`. It builds and serves the PWA, starts the API, opens embedded PostgreSQL and runs local report and maintenance jobs. It starts the separately configured worker or bridge when their dependencies are available. `pnpm dev` starts the same core services with the Vite development server.
- **Done.** Added local PDF storage, a browser test notification and an optional simulated Home Assistant AC and meter.
- **Verified.** The launcher started the web app, API and simulated bridge in a disposable configuration. The report integration test generated and downloaded a PDF without Redis or S3 and checked that a session was required.
- **Remaining.** Live Home Assistant, external storage, cloud AI and Web Push depend on the intended services and hardware. Validate those with the deployment configuration before relying on them.

### 3. Automatic project saving and chat history

- **Done.** Signed-in room settings, reviewed scan inputs, design alternatives and recorded bill readings save to account projects. Users can reopen projects, delete selected items or delete all projects. Recent saved advisor exchanges can be read, deleted individually or cleared. Guest project edits, scans and chat history stay in memory for the visit.
- **Done.** Preserved version checks and conflict resolution. Added migrations for the saved project workspace. Media and exact custom pins remain outside the saved project. A saved custom location uses the nearest preset. Review the [storage behavior](LOCAL_SETUP.md#accounts-projects-and-history).
- **Verified.** Browser tests restored work after sign-out and sign-in, deleted selected projects and chat messages, exercised sync conflicts across two browsers and confirmed guest edits clear on reload. API tests checked ownership for selected and bulk deletion.

### 4. Username, password and SMTP

- **Done.** Added username/password registration and sign-in with salted password hashing. Email codes still establish sessions and now use the configured SMTP transport when supplied. UAE PASS retains the existing optional OIDC configuration.
- **Verified.** Registration and repeat sign-in ran through the web UI. The SMTP integration test captured an actual SMTP message and used its code to establish a session.
- **Remaining.** Inbox delivery through your own provider needs your `SMTP_URL` and `MAIL_FROM`. Full live UAE PASS setup is a later task.

### 5. Documentation

- **Done.** Added the [local setup guide](LOCAL_SETUP.md), refreshed relevant product and architecture documentation, and regenerated the [OpenAPI reference](api/openapi.json).

## Task 2. Run the local launcher on Windows

- **Finding.** Node and `npm.cmd` are available in PowerShell. The standalone `pnpm` command is absent from PATH.
- **Done.** Added Windows install and startup commands to the [local setup guide](LOCAL_SETUP.md). The startup command uses `npm.cmd` to run the pinned pnpm version.
- **Verified.** The Windows command served the app and passed the API health check using alternate ports and a disposable database.

## Task 3. Architecture status diagram

- **Done.** Added [architecture-status.png](architecture-status.png) and its [SVG source](architecture-status.svg). The diagram shows the planned system from the [architecture plan](ARCHITECTURE_PLAN.md), colours each part as done, built but unverified, or remaining, and tracks the migration phases. It is linked from the [documentation index](README.md).

## Task 4. Show the signed-in user's name in the header

- **Done.** `/v1/auth/me` and the sign-in responses now include `name`: the username for password accounts, or the email for email-code and UAE PASS accounts. The header shows an avatar initial with "Welcome back" and the name, or the part of an email before the @. Below 1280px only the avatar shows, with the full name as a tooltip. Guests see nothing. Nav labels no longer wrap when space is tight.
- **Verified.** API tests check the name after registration and email sign-in. Typecheck, lint and the unit and integration suite pass. Screenshots at 1024–1920px, in Arabic and on a 390px phone confirmed the header stays on one line without overflow.
- **Remaining.** The Playwright suite was not re-run because its pinned browser build is not installed on this machine.

## Task 5. Profile panel with sign-out

- **Done.** The header name is now a button that opens a profile panel with the account's display name, email or username, sign-in method and join date. Any signed-in user can set or clear a display name, and the panel has a **Sign out** button. Added the `users.display_name` column (migration `0003_profile`) and `PATCH /v1/auth/me`, accepting up to 40 characters with no control characters. Sign-in and `/auth/me` responses now return the full profile. The footer **Account & sync** dialog and the panel share one sign-out helper. The OpenAPI reference has been regenerated.
- **Verified.** API tests cover setting, trimming, clearing and rejecting display names and require a session. In the running app, editing the name updated the header, Escape and outside clicks closed the panel, and signing out returned to the sign-in page with the session ended. Checked in English, Arabic and a 390px phone layout.
- **Remaining.** The Playwright suite was not re-run because its pinned browser build is not installed. A React `flushSync` warning at startup comes from existing code in `Controls.tsx` and `RoomList.tsx`, not from this change.

## Task 6. Finish the React migration

**Goal.** Every part of the web interface renders through React components. Remove the HTML template strings, the shared `data-action` click handler and the hand-built dialogs. Code that drives Three.js, Leaflet, the camera or the vision pipeline stays imperative behind React components. That is the standard React pattern for those libraries, and those files move from JavaScript to TypeScript.

**Scope decisions.**
- **Translations.** The existing on-page Arabic translator (`i18n.js`) stays in place. Moving every string to i18next keys is a separate follow-up.
- **Visible behaviour.** It must not change, including element IDs and `data-action` names that the browser tests use. Where a test selector has to change, the test changes with it.
- **Verification.** Each step must pass typecheck, lint, the unit and integration tests, the web build and the Playwright suite. Locally, the suite runs with Edge through `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`.

**Baseline.** Before any change, all 9 browser tests passed with Edge.

### Plan and progress

- [x] **Phase 0. Test setup.** `E2E_PORT_BASE` and `E2E_WEB_PORT` move the Playwright ports so agents can run suites side by side. The defaults are unchanged. Verified on alternate ports, 9 of 9 passed.
- [x] **Phase 1a. Studio core.** `app/studio.js` and `routes/studio/index.js` are deleted.
  - **Store.** `app/store.ts` (zustand) holds the project, tab, view, sun time, undo snapshot, toast and open dialog. `commit()`, `render()` and `update()` drive re-rendering and saving.
  - **Commands and dialogs.** `app/commands.tsx` and `app/dialog.tsx` hold the commands and the React dialog host. The dialogs themselves are in `app/dialogs/*`: edit and add room, choose room, scan picker, progress, error and review, help, confirm, Refine 3D, window heat gain and whole-home plan.
  - **Studio page.** `routes/studio/` has `StudioPage`, `Visual` (with `TwinCanvas` wrapping the Three.js scene), `ImpactPanel`, `Curve`, `FloorPlan`, `Sunlight`, `QrCode` and a plain `Controls` component. The header, undo, mobile impact bar and toast in `Layout.tsx` use React handlers. The `flushSync` warning at startup is gone.
  - **Bridge.** `app/legacy.tsx` keeps the unconverted feature modules working. Its header comment lists each bridge export and what converted code should use instead.
  - **Tests.** 17 new browser tests in `e2e/studio.spec.ts` passed against the old code before the conversion and pass after it.
  - **Integration.** After merging with Phase 1b, I replaced the studio's placeholder scan and reconstruction types with the real ones from `features/scan/types`, `vision` and `scene`.
  - **Verified on `riwaq-system`.** Typecheck, lint, 86 of 86 unit tests, the web build, 26 of 26 browser tests and the OpenAPI drift check pass.
  - **Intentional small differences.**
    - Switching the period or another plain re-render keeps the 3D camera and the expanded view as they are.
    - Toggling a frame boundary in scan review keeps edits in unaffected room groups.
    - The collapse button's label returns to "Expand room".
- [x] **Phase 1b. Engines to TypeScript.** `features/twin/scene`, `features/scan/{vision,geometry,reconstruction}`, `workers/stitch`, `routes/rooms/data` and `i18n` are now TypeScript, with no behaviour change and no caller edits. Shared scan types are in `features/scan/types.ts`, and `@types/three` is a dev dependency. Merged into `riwaq-system`. Verified after the merge: typecheck, lint, 86 of 86 unit tests, the web build and 9 of 9 browser tests pass.
  - [x] **Fixed: unchecked imported rates.** `importData` in `routes/rooms/data.ts` now keeps an imported tariff of 0–99 AED/kWh and carbon of 0–10 kg/kWh, and drops anything else, including strings, NaN and Infinity. These are the same bounds the sharing module used when applying them. Unit tests cover valid, boundary and malformed values.
  - [x] **Fixed: reconstruction source type.** `source` is optional on reconstruction objects in `packages/model/src/house.ts`, matching suggested AC objects, which have no source frame. Ordering doors by source is unchanged.
- [x] **Phase 2a. Design lab.** `routes/design`. Owner: Codex, on branch `phase-2a-design`. The design lab is React: `DesignPage`, `DesignDialogs`, `BuildingFields`, `BuildingInsights` and `designModel`. Codex added browser tests in `e2e/design.spec.ts`. Merged, with bridge conflicts resolved. The design page now uses `<ToolStrip/>` from 2b, and its coordinate form uses `openLocationAt` from 2c.
- [x] **Phase 2b. Tools strip.** `features/impact`, `features/sunpath`, `routes/advisor`, `routes/bills`, `routes/connect`. Owner: Codex, on branch `phase-2b-tools`. The tools are React: `ToolStrip`, `CoolingTools`, `SunCamera`, `Advisor`, `Bills` and `SmartHome`. Codex added browser tests in `e2e/tools.spec.ts`. Merged, with bridge and Studio page conflicts resolved. 41 of 41 browser tests passed after this merge.
- [x] **Phase 2c. Rooms, location and sharing.** `routes/rooms`, `features/house`, `features/location`, `features/sharing`, `lib/offline`. Owner: Codex, on branch `phase-2c-rooms`. The rooms page, house view, location picker (with `@types/leaflet`), sharing and install dialogs are React. `RoomList` no longer uses `createRoot` or `flushSync`. Codex added browser tests in `e2e/rooms.spec.ts`. Merged last.
- [x] **Phase 2d. Room advice, schedule and recorder.** `features/advice`, `features/schedule` and `features/scan/capture`. Owner: Claude. Merged into `riwaq-system`.
  - **What changed.** The three modules are React components (`advice/index.tsx`, `schedule/index.tsx` and `scan/capture.tsx`) opened through `openDialog`, and the bridge no longer wires them.
    - **Recommendations** recalculate in place after you apply one.
    - **The schedule** keeps the forecast and its status in a small store.
    - **The recorder** keeps the camera, MediaRecorder and timer in refs and releases them when the dialog closes or the page is hidden.
  - **Tests.** 4 new browser tests (`e2e/advice.spec.ts` and `e2e/recorder.spec.ts`) passed against the legacy code first and pass after the conversion. The recorder tests use Chromium's fake camera and a run with no camera. The schedule test pins a July date and mocks the forecast API.
  - **Verified.** Typecheck, lint, 86 of 86 unit tests, the web build and 30 of 30 browser tests pass.
- [x] **Handover written.** [HANDOVER.md](../HANDOVER.md) splits Phase 2 between Codex (2a to 2c) and Claude (2d, merges and Phase 3). [AGENTS.md](../AGENTS.md) points Codex to it.
- [x] **Phase 3. Clean-up.** This was done as part of merging 2c, because no module used the bridge any more.
  - **Removed.** `app/legacy.tsx` is deleted, including the legacy `dialog()`, the HTML helpers, the `data-action` dispatcher, `LegacyPage` and the string copies of React components. The unused `lucide` DOM-icon package and the `replaceview` event are also gone.
  - **Confirmed.** No `.js` files remain in `apps/web/src`. Nothing in the app uses `innerHTML` or `createIcons`, apart from the Three.js engine's own markers. No `flushSync` mounts remain.
  - **Docs.** `CODE_GUIDE.md`, `AGENTS.md` and `HANDOVER.md` describe the finished state.
  - **Recorder test.** The test now waits for the camera tracks to end after the dialog closes. The camera is released in the unmount clean-up, a moment after the close.
  - **Verified on `riwaq-system` after all merges.** Typecheck, lint, 86 of 86 unit tests, the web build and 50 of 50 browser tests pass.

## Task 7. Refresh the diagram and docs, and remove old worktrees

- **Done. Architecture diagram.** [architecture-status.png](architecture-status.png) and its [SVG](architecture-status.svg) are regenerated for the post-migration state.
  - **Now done:** the React UI, migration Phase 2, and committing and pushing on `riwaq-system`.
  - **Updated:** the CI test counts and the profile menu.
  - **Still open:** the web deployment, now described as a Pages job needed before merging into `master`.
- **Done. Docs.**
  - `TECHNOLOGY_STACK.md`, `DEVELOPMENT.md` (web structure, browser-test ports and browser, fake camera and fixed date), `IMPLEMENTATION_STATUS.md` (sign-in options, profile menu, current test counts) and `PRODUCT_GUIDE.md` (profile menu) now describe the current state.
  - `ROADMAP.md` stays as the original proposal list.
- **Done. Worktrees.** I removed the six merged worktrees: `riwaq-2a` to `riwaq-2d`, and the two agent worktrees under `.claude/worktrees`. I also deleted their merged local branches. Each was checked first: clean, and fully contained in `riwaq-system`. `riwaq-system` and `master` remain.

## Task 8. Guest demo on GitHub Pages, double-click launchers and a product overview

- **Done. GitHub Pages guest demo.**
  - **Workflow.** [`.github/workflows/pages.yml`](../.github/workflows/pages.yml) builds `apps/web` with `VITE_BASE=/TatweerHackathon/` and `VITE_GUEST_ONLY=true`. It adds a `404.html` copy so deep links work, and deploys on every push to `riwaq-system`.
  - **Guest build.** `api()` fails at once instead of calling a server. The welcome screen and the account dialog explain that accounts, sync and the online advisor need the full system.
  - **Verified locally.** The guest build ran under `/TatweerHackathon/`. The studio, advice, tools, design lab, rooms and the account note all worked. A direct `/design` link loaded, with no API requests and no page errors.
  - **Remaining (owner).** In the repository settings, set **Pages → Source** to **GitHub Actions** and allow `riwaq-system` to deploy in **Environments → github-pages**. See [DEVELOPMENT.md](DEVELOPMENT.md#guest-demo-on-github-pages).
- **Done. Start files.**
  - **Files.** `Start_Riwaq.cmd` (Windows) and `Start_Riwaq.command` (macOS, marked executable) run [`scripts/start.mjs`](../scripts/start.mjs).
  - **What it does.** It checks for Node.js 22.13 or newer and creates `.env` from `.env.example`. It installs packages on the first run or after a lockfile change, and opens the browser if Riwaq is already running. Otherwise it starts the full system and opens the browser when the app is ready.
  - **Line endings.** `.gitattributes` keeps `.cmd` files as CRLF and `.command` files as LF.
  - **Verified.** On Windows, the start file brought up the API and web app on test ports and reported "Riwaq is ready". The already-running check also worked.
  - **Not verified.** The macOS file passed a syntax check but has not run on a Mac.
- **Done. Product overview.** [riwaq-overview.png](riwaq-overview.png) and its [SVG](riwaq-overview.svg) cover who Riwaq helps, how it works, the twelve tools and the outcomes, using the app's own Lucide icons. The architecture diagram now shows the Pages demo as partial deployment and lists the start files.
- **Done. Docs.** `README.md`, `LOCAL_SETUP.md` (double-click quick start), `DEVELOPMENT.md` (Pages workflow and setup), `IMPLEMENTATION_STATUS.md` and `AGENTS.md` are updated.

## Task 9. Fix the "Not Found" screen and email codes with the start file

- **Done. "Not Found" screen.**
  - **Cause.** The router only defines `/`, `/studio`, `/design` and `/rooms`. Any other path, for example `/index.html` from a bookmark, an installed app or a restored tab, showed TanStack Router's bare "Not Found".
  - **Fix.** `main.tsx` now redirects unknown paths to `/studio`, replacing the bad URL in the history.
- **Done. Email codes with the start file.** Both launch methods sent codes successfully in testing, so the following changes cover the likely causes:
  - **Already-running detection.** The start file checked only IPv4. On Windows `localhost` is IPv6, so it never saw a running Riwaq and started a second system next to the first. That rebuilt the web app the first copy was serving and left the second API without a port. It now asks Riwaq's health endpoint first and opens the running copy. If a port is held by something else, it checks IPv4 and IPv6 and explains which port is blocked.
  - **Where the code is.** Without SMTP, codes are printed in the Riwaq window, which is easy to miss with the start file. `/auth/options` now reports `localCodes`, and the sign-in form then says where to find the code.
  - **Loopback origins.** Outside production, the API accepts `localhost`, `127.0.0.1` and `[::1]` on the configured web port. Opening the app by IP therefore no longer rejects sign-in as a cross-origin request. Production still requires the exact `WEB_ORIGIN`. New unit tests are in `apps/api/test/origins.test.ts`.
- **Verified.**
  - **Both launch methods** were run on the default ports with a scratch database. `/index.html` now opens the studio, email-code requests succeed, the hint appears and the code is printed.
  - **Start file:** a second launch reuses the running copy, and a port blocked by another program gives a clear error.
  - **Checks:** typecheck, lint, 88 of 88 unit tests, no OpenAPI changes, the build and 50 of 50 browser tests pass.
- **Not committed.** The owner asked to hold the commit until they approve.

## Task 10. Sign out when the application closes

- **Done.**
  - **Sign-out on restart.** When the local system starts (`LOCAL_SERVICES=true` in development), `apps/api/src/server.ts` deletes every session left from the previous run. Each launch therefore starts at the sign-in page, and refreshing while Riwaq runs keeps you signed in.
  - **Browser-session cookie.** The sign-in cookie no longer has a `maxAge`, so closing the browser also signs out. The server still caps a session at 7 days.
  - **Production** keeps its sessions across API restarts, because the startup clean-up only runs in local mode.
- **Verified.**
  - **Behaviour:** on a scratch database, refreshing kept the session. The cookie is a browser-session cookie. After restarting Riwaq, the old cookie landed on the sign-in page.
  - **Checks:** typecheck, lint, 88 of 88 unit tests and 50 of 50 browser tests pass.
- **Not committed.** This waits for the owner's approval, together with Task 9.

## Task 11. Guided demo tour for the GitHub Pages demo

- **Done.** [`features/tour/Tour.tsx`](../apps/web/src/features/tour/Tour.tsx) is a 13-card walkthrough: an introduction, 11 feature stops and a closing card that links to the full system.
  - **Feature stops:** the 3D room, room scanning, cooling settings, impact, ranked recommendations, AC sizing, the daily schedule, the tool strip, the whole-home rooms page, the design lab and Arabic.
  - **How each stop works.** It switches page when needed, scrolls to the feature and highlights it with a gold outline over a dimmed page. The page stays clickable, so visitors can try each feature. The card sits in a corner that doesn't cover the feature, or becomes a bottom sheet on phones.
  - **How to start it.** On the guest build, the welcome screen offers **Take the guided tour**. Every build has **Demo tour** in the footer, and `?tour` in the URL starts it too. The old first-run guide is hidden while the tour is open.
- **Verified.**
  - **Tests:** the new browser test `e2e/tour.spec.ts` goes through every step and page, plus Back, Finish and Close.
  - **By eye:** I looked at screenshots of the guest build on desktop and a phone, with no page errors.
  - **Checks:** typecheck, lint, 88 of 88 unit tests, the build and 51 of 51 browser tests pass.

## Task 12. Fix the failing CI browser test

- **What was wrong.** The Pages deploys succeeded. The red ✗ came from the separate CI workflow, which had failed on every push since the React migration merge. In each failing run, one browser test failed on GitHub's Linux runner: `tools.spec.ts`, "sun camera releases video and orientation tracking". The other 49 passed.
- **Cause.** That runner's Chromium offers `DeviceOrientationEvent.requestPermission()`, and a headless run never grants it. The sun camera therefore correctly fell back to "Use manual controls", while the test expected sensor tracking. Locally, Edge does not offer the permission request, so the test passed. Running the suite with the browser forced to UTC ruled out the time zone.
- **Fix.** The test now grants the motion-sensor permission explicitly, so it behaves the same in every browser. The app is unchanged.
- **Verified locally.** 11 of 11 tool tests pass. Confirming on CI needs a push.

## Task 13. New background: a mashrabiya lattice over the Liwa oasis

- **Options shown first.** The owner compared mock-ups on the real studio page:
  - **Round 1:** dune horizon, oasis backdrop, mashrabiya pattern and desert dusk.
  - **Round 2:** darker pattern variants.
  - **Chosen:** C1's darker gold lattice layered over the oasis scene.
- **Done.**
  - **Background.** `body` in `styles/oasis.css` now layers a gold eight-point star (khatam) lattice from the new `public/assets/mashrabiya.svg`, a cream fade, and the existing `liwa.svg` oasis scene. The layers stay fixed while the page scrolls.
  - **Readability.** `.method-row` lines and the footer credits get a soft cream backing.
  - **Welcome screen.** It now shows the same background.
  - **Override removed.** A leftover `body` gradient in `styles/tour.css` was overriding the change, so I removed it.
- **Verified.** Screenshots of the welcome screen, studio and rooms page at 1920px, and of a phone in Arabic, showed no page errors. Typecheck, lint, 88 of 88 unit tests, the build and 51 of 51 browser tests pass.

## Task 14. Make riwaq-system the main branch

- **Done.**
  - **Default branch.** On GitHub, `riwaq-system` is now the default, so visitors and clones get the current system.
  - **Old branch.** `master` is renamed to `legacy-prototype` and kept as a secondary branch with the original static prototype (`20428bb`). GitHub redirects links to `master` there.
  - **Pages.** The Pages demo was unaffected, because it deploys from `riwaq-system` through Actions.
  - **Local copy.** Local `master` is renamed and tracks `origin/legacy-prototype`, and `origin/HEAD` points to `riwaq-system`.
  - **Docs.** `DEVELOPMENT.md` and the architecture diagram describe the new branch layout.

## Task 15. Save an image-free 3D twin of scanned rooms

- **Done.**
  - **Schema.** `packages/shared` defines `twin` and `twinObject`, stored as `workspace.twins` keyed by room ID, with no database migration. A twin holds each detected object's type, direction, distance, size, scale, colour and moved position, plus the wall and floor colours, the scan's turn direction, its frame count and whether the AC was confirmed.
  - **Images are stripped.** The schema removes unknown fields, so image crops and photo data can never be saved. Invalid objects are dropped one by one, so a bad value can't block a save.
  - **Sync and restore.** `lib/sync.ts` adds `twinOf()` and saves twins with signed-in projects. `commands.reload()` rebuilds scanned rooms from them. After a reload or on another device, the 3D twin returns with its furniture layout and colours, and the photo-based views (Inside, Walls, Panorama) are gone, because images were never stored.
  - **Nothing stored.** Videos, photos, frames, crops and panoramas are not saved anywhere, in the account or on the device. The unused on-device scan option (`kept`) is removed.
  - **Labels.** Signed-in scans show "3D layout saved, no images kept", and the scan dialog's privacy note is updated.
  - **Docs.** A subagent updated `README.md`, `LOCAL_SETUP.md`, `PRODUCT_GUIDE.md`, `IMPLEMENTATION_STATUS.md` and `CODE_GUIDE.md`. I regenerated the OpenAPI reference.
- **Verified.**
  - **Unit tests:** new tests in `packages/shared/test/twin.test.ts` confirm that image data is stripped, that bad objects are rejected and that twins are keyed by room ID.
  - **Browser test:** a new test in `account-storage.spec.ts` signs in and scans a room. It checks the saved project has a twin but no image data, then reloads and checks that the twin and its objects return without the photo views.
  - **Checks:** typecheck, lint, 91 of 91 unit tests and 52 of 52 browser tests pass.

## Task 16. Remove regional analytics, plan it as future work, and audit the docs

- **Done. Removed regional analytics.**
  - **Code removed:** the monthly roll-up job (worker and local runner), the `GET /v1/analytics/regions` route and its analyst-only gate, the `analyst` role checks in the web app, and the dashboard table in Account & sync.
  - **Database:** the `analytics_rollups` table goes in migration `0004_drop_analytics`. The unused PostGIS extension and `home_locations` view are gone, and Compose and CI now use plain `postgres:16`.
  - **Why.** The feature could not be demonstrated: there was no way to get the analyst role, and no data ever reached the five-account threshold.
- **Done. Future work.** [FUTURE_WORK.md](FUTURE_WORK.md) plans a proper version, covering opt-in consent, a k-anonymity threshold, an analyst role and demo account, a map dashboard, seeded demo data and tests. It is linked from the README, implementation status, production and development docs.
- **Done. Docs and diagrams.**
  - **Analytics claims removed** from the code guide, development, implementation status, local setup, production plan and technology stack docs.
  - **Overview diagram:** "Utilities and planners" is replaced by "Smart-home owners", and "Twelve tools" is now "Twelve things you can do", because the tool strip has 10 tools.
  - **Architecture diagram:** the analytics box is gone and the test counts are updated.
- **Done. Accuracy audit.** A subagent compared every doc with the code. I fixed what it found:
  - **Stale facts:** test counts (now 91 and 52); claims that scans, weather or designs are stored on the device; "JavaScript modules carried over"; the "roadmap features" heading.
  - **Missing information:** username and password sign-in left out of descriptions, a missing build step before `pnpm e2e`, and the pre-migration framing of the architecture plan.
  - **Wrong details:** the sign-out-on-close scope, the guest demo's welcome screen, and the broken link to the deleted `legacy.tsx`.
  - **Code comment:** a stale comment about saved scans.
- **Verified.** Typecheck, lint, 91 of 91 unit tests, the web build and 52 of 52 browser tests pass. The OpenAPI reference is regenerated, and every relative Markdown link resolves.

## Task 17. Hosting plan for Render or Railway

- **Done.** [HOSTING_PLAN.md](HOSTING_PLAN.md) plans hosting the full system on Render or Railway, keeping email sign-in, with AI keys added later.
  - **Code changes, each with a check:**
    - serve the web app from the API;
    - a Content Security Policy that allows WebAssembly, blobs, map tiles and place search;
    - production config rules that require SMTP but not Redis;
    - the in-process job runner in production, with the startup session wipe limited to local mode, so deploys don't sign users out;
    - `trustProxy`, binding to `0.0.0.0`, and migrations on deploy;
    - build settings, a production test run, and platform config files.
  - **Platform and operations:** email provider set-up, step-by-step deploys on Render and on Railway, an environment-variable table, the AI-key item, a live-site checklist, and operations during judging.
  - **Three blockers found while preparing it:** Helmet's default security policy would block the app; tying the session wipe to the job runner would sign everyone out on every deploy; and without `trustProxy`, the rate limit would be shared by all visitors.

## Task 18. Justify the technology choices

- **Done.** [TECHNOLOGY_STACK.md](TECHNOLOGY_STACK.md) has a new "Why these choices" section. It starts from the project's needs: one model shared by browser and server, on-device privacy, offline use, Arabic, running with no Docker, and speed. Then, for every technology in the stack, it gives the reason for the choice and the main alternatives that were passed over.
  - **Language and workspace:** TypeScript on Node 22, pnpm and Turborepo.
  - **Web app:** React, Vite, TanStack Router and Query, Zustand, React Hook Form with Zod, Radix, Tailwind, Lucide and i18next.
  - **Browser features:** Three.js, Leaflet with OpenStreetMap, Dexie and Workbox.
  - **On-device AI:** ONNX Runtime Web with PP-MobileSeg, and Tesseract.js.
  - **Server:** Fastify, SSE and WebSockets, PostgreSQL, PGlite, Drizzle, BullMQ with the in-process runner, PDFKit and Web Push.
  - **Accounts and AI:** sign-in (scrypt, Nodemailer, openid-client) and the multi-provider AI adapters.
  - **Files, devices and delivery:** S3 and KMS, the Home Assistant bridge, Vitest and Playwright, ESLint and Prettier, GitHub Actions, Docker and Terraform.
  - **External services:** Open-Meteo and OpenStreetMap.

