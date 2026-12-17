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
