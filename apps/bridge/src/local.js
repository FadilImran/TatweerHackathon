import http from 'node:http';
import crypto from 'node:crypto';
import push from 'web-push';
import { Thermal, coachTip } from '@riwaq/model';
export { coachTip };
const number = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;
const hour = (h) => Number.isInteger(h) && number(h, 0, 23);
const time = (now, offset) => new Date(now + offset * 3600000).toISOString();
export function makeServer(config, store, save, request = fetch, send = push.sendNotification.bind(push)) {
  const origins = (config.ORIGINS || 'https://fadilimran.github.io').split(',').map((s) => s.trim());
  const key = config.PAIR_KEY;
  if (!key || key.length < 24) throw Error('Set PAIR_KEY to a long random value (24 characters minimum).');
  if (config.VAPID_CONTACT)
    push.setVapidDetails(config.VAPID_CONTACT, store.vapid.publicKey, store.vapid.privateKey);
  async function ha(route, data) {
    if (!config.HA_URL || !config.HA_TOKEN) throw Error('Configure Home Assistant');
    const response = await request(config.HA_URL.replace(/\/$/, '') + '/api/' + route, {
      method: data ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${config.HA_TOKEN}`, 'Content-Type': 'application/json' },
      body: data ? JSON.stringify(data) : undefined,
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw Error('Home Assistant offline');
    return response.json();
  }
  let busy = false;
  async function tick(now = Date.now()) {
    if (busy) return;
    busy = true;
    try {
      const schedule = store.schedule;
      if (schedule) {
        const local = time(now, schedule.offset),
          h = +local.slice(11, 13),
          on = Thermal.occupied(schedule, h);
        const temp = Math.max(
          18,
          Math.min(
            30,
            schedule.temp + (schedule.precool ? (h >= 11 && h < 14 ? -1.5 : h >= 14 && h < 18 ? 1 : 0) : 0),
          ),
        );
        const desired = on ? 'cool' + temp : 'off';
        if (schedule.last !== desired) {
          try {
            const entity_id = config.CLIMATE_ENTITY;
            if (on)
              await ha('services/climate/set_temperature', {
                entity_id,
                temperature: temp,
                hvac_mode: 'cool',
              });
            else await ha('services/climate/turn_off', { entity_id });
            schedule.last = desired;
            save();
          } catch {
            console.warn('AC action failed. Retrying on next tick.');
          }
        }
      }
      const c = store.coach;
      if (c) {
        const local = time(now, c.offset),
          date = local.slice(0, 10);
        if (+local.slice(11, 13) === c.hour && c.sent !== date) {
          try {
            const query = new URLSearchParams({
              latitude: c.lat,
              longitude: c.lon,
              timezone: 'auto',
              forecast_days: 1,
              hourly: 'temperature_2m,relative_humidity_2m,direct_normal_irradiance',
            });
            const res = await request('https://api.open-meteo.com/v1/forecast?' + query, {
              signal: AbortSignal.timeout(12000),
            });
            if (!res.ok) throw Error('Forecast unavailable');
            const forecast = await res.json();
            await send(c.subscription, coachTip(c, forecast), { TTL: 7200, timeout: 10000 });
            c.sent = date;
            save();
          } catch (e) {
            if ([404, 410].includes(e.statusCode)) {
              delete store.coach;
              save();
            } else console.warn('Forecast or push unavailable.');
          }
        }
      }
    } finally {
      busy = false;
    }
  }
  const server = http.createServer(async (req, res) => {
    const reply = (code, data = {}) => {
      res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    };
    const origin = req.headers.origin;
    if (origin && !origins.includes(origin)) return reply(403);
    if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
    if (req.method === 'OPTIONS') return reply(204);
    const auth = Buffer.from(req.headers.authorization || '');
    const expected = Buffer.from('Bearer ' + key);
    if (auth.length !== expected.length || !crypto.timingSafeEqual(auth, expected)) return reply(401);
    try {
      const method = req.method,
        url = req.url;
      if (url === '/status' && method === 'GET')
        return reply(200, {
          vapid: config.VAPID_CONTACT ? store.vapid.publicKey : null,
          scheduled: !!store.schedule,
          coach: !!store.coach,
          climate: !!config.CLIMATE_ENTITY,
          meter: !!config.METER_ENTITY,
        });
      if (url === '/meter' && method === 'GET' && config.METER_ENTITY) {
        const value = await ha('states/' + encodeURIComponent(config.METER_ENTITY));
        if (value.attributes?.unit_of_measurement !== 'kWh' || !value.state || !number(+value.state, 0, 1e12))
          return reply(422);
        return reply(200, { kwh: +value.state, at: Date.now() });
      }
      if (!['/coach', '/schedule'].includes(url)) return reply(404);
      if (method === 'DELETE') {
        delete store[url.slice(1)];
        save();
        return reply(200);
      }
      if (method !== 'POST') return reply(405);
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 8192) return reply(413);
      }
      const data = JSON.parse(raw),
        { temp, offset, precool, start, end, lat, lon, facing, hour: h, subscription, ar } = data;
      if (!number(temp, 18, 30) || !number(offset, -12, 14)) return reply(400);
      if (url === '/schedule') {
        if (!hour(start) || !hour(end) || !config.CLIMATE_ENTITY || !config.HA_URL || !config.HA_TOKEN)
          return reply(422);
        store.schedule = { temp, start, end, offset, precool: !!precool };
      } else {
        if (
          !config.VAPID_CONTACT ||
          !hour(h) ||
          !number(lat, -90, 90) ||
          !number(lon, -180, 180) ||
          !Number.isInteger(facing) ||
          !number(facing, 0, 3)
        )
          return reply(422);
        const dest = new URL(subscription.endpoint);
        if (
          dest.protocol !== 'https:' ||
          dest.port ||
          dest.username ||
          dest.password ||
          ![
            'fcm.googleapis.com',
            'updates.push.services.mozilla.com',
            'web.push.apple.com',
            'wns.windows.com',
          ].some((d) => dest.hostname === d || dest.hostname.endsWith('.' + d)) ||
          !subscription.keys?.auth ||
          !subscription.keys?.p256dh
        )
          return reply(400);
        store.coach = { temp, lat, lon, facing, offset, hour: h, subscription, ar: !!ar };
      }
      save();
      return reply(200, { saved: true });
    } catch (e) {
      return reply(e instanceof SyntaxError || e instanceof TypeError ? 400 : 502);
    }
  });
  return { server, tick };
}
