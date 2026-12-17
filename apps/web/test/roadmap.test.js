import { test } from 'vitest';
import assert from 'node:assert/strict';
import { cities } from '@riwaq/climate';
import { Thermal as T, Planning as P, House as H } from '@riwaq/model';
import * as R from '../src/routes/rooms/data';
import { classify } from '@riwaq/ai/offline';
const city = cities.liwa,
  r = T.baseRoom(),
  state = { tariff: 0.27, place: 'cityDevice', carbon: 0.3 },
  stats = T.evaluate(r, city);
const sum = (values) => values.reduce((a, b) => a + b, 0);
test('validation identifies visible form fields', () => {
  assert.throws(() => R.validateRoom({ ...r, cop: 0 }), /Rated cooling COP/);
  assert.throws(() => R.validateRoom({ ...r, people: 1.1 }), /People/);
  assert.throws(() => R.validateRoom({ ...r, glass: 100 }), /Window area/);
  assert.throws(() => R.validateRoom({ ...r, glazing: 'constructor' }), /glass/);
});
test('share and import validate settings and leave location, bills and imagery behind', () => {
  const raw = {
    plan: { ...r, image: 'private', service: 10, latitude: 5 },
    base: r,
    readings: [{}],
    scanned: true,
    reconstruction: {},
    image: 'secret',
  };
  const share = R.shareData(raw, state);
  assert.equal(share.place, 'local-site');
  assert.equal(share.plan.service, 10);
  assert.doesNotMatch(JSON.stringify(share), /secret|private|image|latitude|cityDevice|readings/);
  assert.deepEqual(R.importData(share), share);
  assert.throws(() => R.importData({ ...share, plan: { ...r, temp: 50 } }), /Target/);
  assert.equal(R.importData(share).tariff, 0.27);
  assert.equal(R.importData(share).carbon, 0.3);
  for (const bad of ['0.5', -1, 1e9, Number.NaN, Infinity, null, { valueOf: () => 1 }]) {
    const imported = R.importData({ ...share, tariff: bad, carbon: bad });
    assert.equal(imported.tariff, undefined);
    assert.equal(imported.carbon, undefined);
  }
  assert.equal(R.importData({ ...share, tariff: 99, carbon: 10 }).tariff, 99);
  assert.equal(R.importData({ ...share, tariff: 99, carbon: 10 }).carbon, 10);
  const example = { plan: r, base: r };
  assert.deepEqual(R.withoutRoomScans({ rooms: [raw], active: 0 }, [example]).rooms, [example]);
  assert.equal(R.withoutRoomScans({ rooms: [raw, example], active: 1 }, []).active, 0);
});
test('calendar bins conserve electricity and water, with a summer peak and memoized results', () => {
  assert.equal(T.evaluate({ ...r }, city), stats);
  assert.equal(stats.power.length, 8784);
  assert.ok(Math.abs(sum(stats.months.map((m) => m.energy)) - stats.energy) < 1e-6);
  assert.ok(Math.abs(sum(stats.months.map((m) => m.litres)) - stats.litres) < 1e-6);
  assert.ok(stats.months[6].energy > stats.months[0].energy);
  assert.equal(stats.months[1].peak, Math.max(...stats.power.slice(31 * 24, 60 * 24)));
  assert.ok(T.evaluate({ ...r, future: true }, city).energy > stats.energy);
});
test('hourly battery and PV do not claim exported electricity as cooling', () => {
  const conf = { roofArea: 100, battery: 0, perKW: 3000, perKWh: 950 };
  const pv = P.solar(stats, city, state, conf),
    battery = P.solar(stats, city, state, { ...conf, battery: 9 });
  assert.ok(battery.avoided > pv.avoided && battery.coverage <= 100 && battery.avoided <= battery.generated);
  assert.equal(P.solar(stats, city, state, { ...conf, roofArea: 0 }).avoided, 0);
});
test('tier thresholds and combined upgrade payback use recomputed bills', () => {
  assert.ok(Math.abs(P.cost(610, 1, { rate: 'expatFlat' }) - (580 * 0.268 + 30 * 0.305)) < 1e-7);
  assert.equal(P.cost(10, 2, { rate: 'nationalVilla', otherDaily: 410 }), 0.75);
  const choices = P.options(r, city, state),
    pack = P.packageFor(r, city, state, choices);
  assert.ok(pack.delta > 0 && pack.delta < sum(choices.map((o) => o.delta)));
  assert.equal(pack.saved, P.bill(stats, state) - P.bill(T.evaluate(pack.plan, city), state));
  assert.equal(P.parseBill('Electricity consumption 2,325.7 kWh'), 2325.7);
  assert.equal(P.parseBill('١٬٢٥٠ ك.و.س'), 1250);
  assert.equal(P.parseBill('Total due AED 1250'), null);
});
test('thermal mass changes outage response, peak shifting and ventilation', () => {
  const hot = city.hours[0].indexOf(Math.max(...city.hours[0]));
  const base = P.outage(r, city, hot, 23, 33),
    thick = P.outage({ ...r, thick: true }, city, hot, 23, 33);
  assert.ok(base.temps[3] > thick.temps[3] && base.temps[3] > 23);
  assert.equal(P.outage(r, city, hot, 37, 32).cross, 0);
  assert.ok(P.peakWindow(T.evaluate({ ...r, precool: true }, city)) < P.peakWindow(stats));
  assert.ok(T.efficiency({ ...r, age: 12, service: 15, filter: 'dusty' }) < T.efficiency(r));
  for (const [k] of P.passive) assert.notEqual(T.evaluate({ ...r, [k]: true }, city).energy, stats.energy, k);
});
test('connected rooms respect a door heading and conserve shared heat', () => {
  const entries = [
    { plan: r, reconstruction: { objects: [{ label: 'Door', angle: 90, x: 0.4, source: 1 }] } },
    { plan: { ...r, temp: 26 } },
    { plan: { ...r, width: 4 }, side: 1 },
  ];
  const model = H.evaluate(entries, 'plan', city);
  assert.equal(model.links.length, 2);
  assert.equal(model.links[0].side, 0);
  assert.equal(model.spaces[2].side, 1);
  assert.equal(sum(model.spaces.map((a) => a.partitionWatts)), 0);
  assert.ok(model.spaces[0].partitionWatts > 0);
  assert.notEqual(model.total.energy, sum(entries.map((e) => T.evaluate(e.plan, city).energy)));
  assert.equal(model.total.energy, sum(model.plans.map((p) => p.energy)));
});
test('bilingual advisor recognizes individual upgrades', () => {
  assert.equal(classify('إغلاق الستائر')[0][0], 'shade');
  assert.equal(classify('insulate walls')[0][0], 'wall');
});
