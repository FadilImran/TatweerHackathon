# Start Riwaq locally

## Quick start: double-click

1. Install the [Node.js 22 LTS](https://nodejs.org) (22.13 or newer).
2. In the project folder, double-click the start file for your system:
   - **Windows:** `Start_Riwaq.cmd`
   - **macOS:** `Start_Riwaq.command`. If macOS says it can't verify the file, right-click it and choose **Open** once. If it won't run, open Terminal in the folder and run `chmod +x Start_Riwaq.command` first.
3. Keep the window that opens. On the first run, or after an update, it installs packages, which takes a few minutes. It then creates `.env` from `.env.example` if needed and starts the database, API and web app. When the app is ready, it opens http://localhost:5173 in your browser.
4. To stop Riwaq, press **Ctrl+C** in that window or close it.

If Riwaq is already running, the start file opens it in the browser instead of starting a second copy. If port 5173 or 3000 is taken by another program, or by a copy that stopped responding, the start file says so and stops. Set `RIWAQ_NO_BROWSER=1` to skip opening the browser. The start files run [scripts/start.mjs](../scripts/start.mjs), which you can also run directly with `node scripts/start.mjs`, on Linux too.

A guest-mode copy of the web app is also published to GitHub Pages at https://fadilimran.github.io/TatweerHackathon/. It needs no install. Accounts, sync and the online advisor need the full system described here.

## Start from a terminal

Use Node.js 22.13 or later in the 22.x series. From the project root, install dependencies once and start the app.

```sh
pnpm install --frozen-lockfile
pnpm local
```

If Windows PowerShell says pnpm is unrecognized, run these from the project root.

```powershell
npm.cmd exec --yes --package=pnpm@10.32.1 -- pnpm install --frozen-lockfile
npm.cmd exec --yes --package=pnpm@10.32.1 -- pnpm local
```

Open http://localhost:5173. The launcher builds and serves the installable web app and starts the API. For hot reload use pnpm dev. The default configuration uses embedded PostgreSQL and a local runner for PDF reports and cleanup. It does not require Docker. Stop the launcher with Ctrl+C.

## Configure services in the root .env

An ignored root `.env` holds your local settings. Use `.env.example` as the template for a fresh checkout. Restart Riwaq after changing it. Only `VITE_*` settings belong in client-facing configuration. Put credentials in server settings.

| Service | Settings and behavior |
| --- | --- |
| Local database | Leave `DATABASE_URL` and `REDIS_URL` blank to use `.local/postgres`. Change `LOCAL_DB_DIR` to use another directory. |
| Optional external database and jobs | Set both `DATABASE_URL` and `REDIS_URL`. The launcher applies migrations and starts the separate worker. Start the dependency services first if you use the provided Compose file. |
| Email codes | Set `MAIL_FROM` and one of `BREVO_API_KEY`, `RESEND_API_KEY` or `SMTP_URL`, which are tried in that order. Brevo and Resend send over HTTPS. For SMTP, use your provider's address and credentials, and percent-encode special characters in the URL. Without email configured, loopback development prints the code in the window where Riwaq runs. |
| Advisor | The built-in advisor works locally. For online chat set a provider's API key and model ID together. Configure `AI_PROVIDER` or the fallback order if needed. |
| Reports and media | The default runner stores PDFs in the local database and serves them to their owner. Cloud PDFs and consented media uploads use S3-compatible storage when configured. |
| Notifications | Live Web Push needs the separate worker, VAPID configuration, and KMS for subscription encryption. Browser push delivery uses an external push service. In local mode, the Connected services panel can display a test notification with browser permission. |
| Home Assistant | Configure the bridge and supported Home Assistant entities. To try the loopback bridge without hardware, set `LOCAL_SIMULATE_BRIDGE=true`, then use the simulator's temporary pairing key printed at startup in the studio's Smart home tool. The simulator provides a test AC and meter. |
| UAE PASS | The existing optional OIDC path stays in place. Leave its settings blank until the issuer credentials and callback are ready. |

The embedded setup starts without external credentials. Actual email delivery, live AI, UAE PASS, current weather and live push still depend on network access and the corresponding provider. See the [bridge guide](bridge/README.md) for real hardware and the [development guide](DEVELOPMENT.md) for advanced setup.

## Accounts, projects, and history

- **Username and password.** Choose **Create account**, enter an available username and a password, and use **Username and password** when returning. These accounts use their own identity. Signing in by email creates or opens the email account associated with that address.
- **Email code.** Request a one-time code from the sign-in page and enter it to start your session. When email is configured, check your mailbox for the code. Without it, no email is sent: the code is printed in the window where Riwaq runs, on the line `Local Riwaq sign-in code`, and the sign-in form says so.
- **Continue as guest.** Edit and scan rooms or use the advisor during the visit. Guest projects, scans and chats disappear on reload or closing the tab. App code and public model files can still be cached for the installed app.
- **Profile and sign-out.** When signed in, select your name at the top of the page to see your account details: email or username, sign-in method and join date. From there you can set a display name, which replaces the username or email shown in the header, or select **Sign out**. Signing out saves any queued edits first, then returns to the sign-in page.
- **Linking sign-in methods.** An account has at most one email and one username. In the profile panel, a password account shows **Add email**: enter the address, then the six-digit code sent to it. Without email configured, the code is printed in the Riwaq window, as for sign-in. An email account shows **Set username and password**. Either way, you can then sign in to the same account both ways. An email or username that already belongs to another account is refused; accounts are never merged. A linking code cannot sign you in, and a sign-in code cannot link. If you signed in with an email code before and want a password, sign in with the email and set the username and password in the profile, rather than creating a new account; the **Create account** form says so.
- **Deleting the account.** In the profile panel, select **Delete account** under **Sign out**, then confirm. This deletes the account with its projects, chats and other saved data, and clears edits still queued for it on this device.
- **Staying signed in.** Refreshing the page keeps you signed in. Closing Riwaq (the start-file window, or Ctrl+C on `pnpm local`) signs everyone out, so the next launch starts at the sign-in page. This applies to the default embedded setup; with external `DATABASE_URL` and `REDIS_URL`, sessions survive a restart. Closing the browser also signs you out, because the sign-in cookie lasts only for the browser session. Some browsers keep session cookies when they reopen previous tabs. Your projects stay saved in the account either way.
- **Saved projects.** Changes save automatically when you are signed in. When you return, the app opens the last project used on that browser, or the most recently updated one. In **Account & sync → My projects**, open a project, create a new one, delete selected projects, or delete all. Confirming deletion removes saved copies from the account. Signed-in edits can queue locally until they can reach the server. Resolve a conflicting edit with **Keep mine** or **Keep server**.
- **Saved content.** Room settings, design alternatives and entered bill readings are saved. Each scanned room also saves an image-free 3D layout: detected object types, directions, distances, sizes, colours, moved positions, wall and floor colours and scan details, as numbers and labels only. After a reload or on another device the room returns as a 3D model with its results. The photo-based views (Inside, Walls, Panorama) need the original images and are not available then. Videos, photos, frames, crops and panoramas are never saved, in the account or on the device. Exact custom map pins stay out of account storage. Custom locations are represented in saved projects by a nearby preset. Existing server-saved homes are available to their owner. The legacy guest-only browser store is kept untouched and is no longer loaded into the studio.
- **Chat history.** Signed-in advisor exchanges appear in **Account & sync → Chat history**. Select exchanges to delete, or clear all saved message text. Cloud usage totals may remain for accounting. Guest chats remain temporary. Signed-in local replies need a reachable API to save their history.
