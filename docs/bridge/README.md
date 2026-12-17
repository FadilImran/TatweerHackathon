# Optional Riwaq smart-home bridge

The web app works independently. Run this service on a private always-on machine to enable a single household, one scheduled AC, one cumulative cooling meter and one daily Web Push recipient. It stores the push subscription, VAPID keys, site details and active schedule in `.riwaq-bridge.json` in the service user's home directory. Protect that file and run under a dedicated account. Keep credentials out of the repository and the static site.

## Outbound bridge

Install the workspace from the repository root with Node 22 and `pnpm install`. In **Account & sync**, sync a home and open **Connected services**. Choose **Pair a bridge** and save the bridge ID. On the household machine, set `BRIDGE_URL=wss://your-api.example/v1/devices/connect`, `PAIR_CODE` and the Home Assistant settings below. Run `pnpm bridge`. Use `ws://127.0.0.1:3000/v1/devices/connect` only for loopback development. The code expires after five minutes. Remove it after the first connection. Later connections use an Ed25519 signature and the private key stored in the bridge state file. This mode opens no inbound port.

Use the same bridge ID to submit or stop the schedule. Verify the site and local time first. The last received schedule continues locally during a connection outage. Stop automation and verify it on the device before deleting an account or home. An offline bridge cannot receive a stop request.

## Optional loopback mode

Leave `BRIDGE_URL` unset. Follow the [workspace setup](../DEVELOPMENT.md). Run `pnpm test` at the root for a simulated forecast, AC, meter and notification. Generate a random pairing key with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.

Set these environment variables on the service machine. Start with `pnpm bridge`.

| Setting | Value |
| --- | --- |
| PAIR_KEY | Your random pairing key. Anyone with it can control the configured AC. |
| ORIGINS | Comma-separated web origins. Defaults to https://fadilimran.github.io. Include the exact frontend port for local development. |
| VAPID_CONTACT | A valid mailto URI for the push operator. Leave unset to disable push. |
| HA_URL | The trusted Home Assistant base URL including scheme and port. |
| HA_TOKEN | A dedicated Home Assistant access token. Use the minimum permissions available. |
| CLIMATE_ENTITY | One climate entity supporting temperature, cooling mode and turn off. |
| METER_ENTITY | An increasing cooling energy sensor in kWh, separate from other household consumption. |
| BRIDGE_PORT | Local service port, default 8790. |

Bind a trusted HTTPS reverse proxy to the loopback service at `127.0.0.1:8790`. Restrict access to your household and allow the Authorization header. A browser on the same machine may use the loopback URL directly. Keep the key private. The client keeps it in memory while the panel is open. No Home Assistant credentials are sent to the web app.

## Test a connection

1. In **Smart home**, enter the service URL and pairing key. Check the connected status.
2. To get forecast guidance, grant notification permission and choose a whole local hour. The bridge fetches Open-Meteo at that hour and sends at most one alert that day. Subscribing replaces the previous recipient. iOS may require installation to the home screen. Unsubscribe before switching devices.
3. To automate a unit, first check the site, schedule, target and controller. Approve **Run on my AC** only when ready. Within one minute the bridge applies the current state and updates it at the next transition. Outside scheduled hours it requests turn-off. Equal hours mean all day. Manual controller changes can persist until the next transition. **Stop automation** leaves the current device setting in place. Verify changes on the hardware.
4. For a meter comparison, read the meter and take another reading at least an hour later. Measured use comes from the counter difference. Both savings figures reference the same modeled baseline over the elapsed hours. Clear the reference if the counter resets or the room changes.

The bridge uses the selected site's fixed UTC offset. Re-submit settings after changing location, schedule, room settings or daylight-saving offset. A stopped bridge cannot send notifications or issue commands. Never use it for critical temperature control.
