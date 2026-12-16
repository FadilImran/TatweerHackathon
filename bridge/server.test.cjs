const test = require('node:test'),
  assert = require('node:assert/strict');
const { makeServer, coachTip } = require('./server.cjs');
const config = {
  PAIR_KEY: 'this-is-a-test-key-000000',
  HA_URL: 'https://mock.test',
  HA_TOKEN: 'demo',
  CLIMATE_ENTITY: 'climate.example',
  METER_ENTITY: 'sensor.meter',
};
const forecast = {
  utc_offset_seconds: 14400,
  hourly: {
    time: Array.from({ length: 24 }, (_, i) => `2024-07-01T${String(i).padStart(2, '0')}:00`),
    temperature_2m: Array(21).fill(38).concat([20, 20, 21]),
    direct_normal_irradiance: Array(24).fill(670),
    relative_humidity_2m: Array(24).fill(40),
  },
};
const place = { temp: 25, lat: 23, lon: 54, offset: 4, facing: 3 };
function api(server, method, url, body, headers = {}) {
  return new Promise((resolve) => {
    const request = {
      method,
      url,
      headers: { authorization: 'Bearer ' + config.PAIR_KEY, ...headers },
      async *[Symbol.asyncIterator]() {
        yield JSON.stringify(body || {});
      },
    };
    server.emit('request', request, {
      setHeader() {},
      writeHead(status) {
        this.status = status;
      },
      end(data) {
        resolve({ status: this.status, json: JSON.parse(data) });
      },
    });
  });
}
test('single-device schedules are authenticated, timed locally and reversible', async () => {
  const calls = [],
    state = {};
  const { server, tick } = makeServer(
    config,
    state,
    () => {},
    async (url, options) => {
      calls.push([url, options.body && JSON.parse(options.body)]);
      return { ok: true, json: async () => ({ state: '325.4', attributes: { unit_of_measurement: 'kWh' } }) };
    },
  );
  assert.equal((await api(server, 'GET', '/meter', null, { authorization: 'bad' })).status, 401);
  assert.equal((await api(server, 'GET', '/meter', null, { origin: 'https://other.test' })).status, 403);
  assert.equal((await api(server, 'GET', '/meter')).json.kwh, 325.4);
  assert.equal((await api(server, 'POST', '/schedule', { ...place, start: 22, end: 48 })).status, 422);
  assert.equal(
    (await api(server, 'POST', '/schedule', { ...place, start: 9, end: 23, precool: true })).status,
    200,
  );
  await tick(Date.UTC(2024, 6, 1, 8));
  await tick(Date.UTC(2024, 6, 1, 8, 1));
  assert.equal(calls.length, 2);
  assert.equal(calls[1][1].temperature, 23.5);
  await tick(Date.UTC(2024, 6, 1, 20));
  assert.match(calls[2][0], /turn_off$/);
  await api(server, 'DELETE', '/schedule');
  await tick(Date.UTC(2024, 6, 2, 12));
  assert.equal(calls.length, 3);
});
test('daily forecast creates one push per day in the chosen language', async () => {
  assert.match(coachTip(place, forecast), /west.*21:00/);
  const messages = [],
    state = { coach: { ...place, hour: 7, ar: true, subscription: {} } };
  const { tick } = makeServer(
    config,
    state,
    () => {},
    async () => ({ ok: true, json: async () => forecast }),
    async (_, message) => messages.push(message),
  );
  await tick(Date.UTC(2024, 6, 1, 3));
  await tick(Date.UTC(2024, 6, 1, 3, 4));
  await tick(Date.UTC(2024, 6, 2, 3));
  assert.equal(messages.length, 2);
  assert.match(messages[0], /الغربية/);
});
