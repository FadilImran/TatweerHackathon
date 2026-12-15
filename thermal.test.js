const test = require('node:test');
const assert = require('node:assert/strict');
const { baseRoom, evaluate, equipment, occupied } = require('./thermal');
global.window = {};
require('./assets/climate');
const cities = window.climateData;

test('each location has four complete local-hour series for 2024', () => {
  assert.equal(Object.keys(cities).length, 8);
  for (const city of Object.values(cities)) {
    for (const column of city.hours) {
      assert.equal(column.length, 8784);
      assert.ok(column.every(Number.isFinite));
    }
    const r = evaluate(baseRoom(), city);
    assert.ok(r.energy > 0 && r.peak > 0 && r.litres >= 0);
    assert.ok(Math.abs(r.hourly.reduce((a, b) => a + b, 0) * 366 - r.energy) < 1e-6);
  }
});

test('overnight occupancy crosses midnight and respects the end hour', () => {
  const room = { start: 22, end: 7 };
  assert.ok(occupied(room, 23) && occupied(room, 6));
  assert.ok(!occupied(room, 7) && !occupied(room, 21));
  assert.ok(occupied({ start: 0, end: 0 }, 12));
});

test('thermal load and electrical input are distinct', () => {
  const a = evaluate(baseRoom(), cities.liwa);
  const b = evaluate({ ...baseRoom(), inverter: true }, cities.liwa);
  assert.equal(a.peak, b.peak);
  assert.equal(a.litres, b.litres);
  assert.ok(b.energy < a.energy);
});

test('shade has no effect on a windowless room', () => {
  const room = { ...baseRoom(), glass: 0 };
  const a = evaluate(room, cities.liwa);
  const b = evaluate({ ...room, shade: true }, cities.liwa);
  assert.equal(a.energy, b.energy);
  assert.ok(
    evaluate({ ...baseRoom(), shade: true }, cities.liwa).energy < evaluate(baseRoom(), cities.liwa).energy,
  );
});

test('nominal AC capacity covers the screening peak', () => {
  for (const peak of [0, 1, 2800, 7200, 21000]) {
    const unit = equipment(peak);
    assert.ok(unit.size * unit.count >= peak * 3.41214);
  }
});

test('changing cities and rotating the facade change the plan', () => {
  const room = baseRoom();
  const a = evaluate(room, cities.liwa);
  assert.notEqual(a.energy, evaluate(room, cities.mirfa).energy);
  assert.notEqual(a.energy, evaluate({ ...room, facing: 0 }, cities.liwa).energy);
});
