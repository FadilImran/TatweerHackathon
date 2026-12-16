'use strict';
const http = require('node:http'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  crypto = require('node:crypto'),
  push = require('web-push');
const Thermal = require('../thermal');
const number = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;
const hour = (h) => Number.isInteger(h) && number(h, 0, 23);
const time = (now, offset) => new Date(now + offset * 3600000).toISOString();
function coachTip(place, forecast) {
  const { temp, facing, ar } = place;
  const f = forecast.hourly,
    lat = place.lat,
    lon = place.lon,
    offset = forecast.utc_offset_seconds / 3600;
  const date = f.time[0].slice(0, 10),
    day = 1 + (Date.parse(date) - Date.parse(date.slice(0, 4) + '-01-01')) / 86400000;
  const hour = (i) => f.time[i].slice(11, 16);
  const night = f.temperature_2m.findIndex(
    (t, i) => i >= 19 && i <= 23 && t < temp - 1 && f.relative_humidity_2m[i] < 65,
  );
  const shade = f.direct_normal_irradiance.findIndex((dni, i) => {
    const s = Thermal.solarPosition({ lat, lon, offset }, day, i - 0.5);
    return s.up > 0 && dni * [s.north, s.east, -s.north, -s.east][facing] > 160;
  });
  const side = ar
    ? ['الشمالية', 'الشرقية', 'الجنوبية', 'الغربية'][facing]
    : Thermal.directions[facing].toLowerCase();
  return (
    [
      shade >= 0
        ? ar
          ? `أغلق الستائر ${side} بحلول ${hour(Math.max(shade - 1, 0))}.`
          : `Close the ${side} blinds by ${hour(Math.max(shade - 1, 0))}.`
        : '',
      night >= 0
        ? ar
          ? `إذا كان الهواء نقياً جرّب التهوية عند ${hour(night)}.`
          : `If the air is clean, try opening windows at ${hour(night)}.`
        : '',
    ]
      .filter(Boolean)
      .join(' ') ||
    (ar
      ? `أعلى حرارة متوقعة ${Math.max(...f.temperature_2m)}°م. اضبط المكيف على ${temp}°م أثناء الاستخدام.`
      : `High of ${Math.max(...f.temperature_2m)}°C. Aim for ${temp}°C when occupied.`)
  );
}
function makeServer(config, store, save, request = fetch, send = push.sendNotification.bind(push)) {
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
if (require.main === module) {
  const file = path.join(os.homedir(), '.riwaq-bridge.json');
  const state = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, 'utf8'))
    : { vapid: push.generateVAPIDKeys() };
  const save = () => {
    fs.writeFileSync(file + '.tmp', JSON.stringify(state), { mode: 0o600 });
    fs.renameSync(file + '.tmp', file);
  };
  const { server, tick } = makeServer(process.env, state, save);
  save();
  server.listen(Number(process.env.PORT || 8790), '127.0.0.1', () => {
    console.log('Riwaq bridge listening on loopback');
    tick();
    setInterval(() => tick(), 60000);
  });
}
module.exports = { makeServer, coachTip };
