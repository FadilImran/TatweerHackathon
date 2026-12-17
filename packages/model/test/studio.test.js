import { test } from 'vitest';
import assert from 'node:assert/strict';
import { cities } from '@riwaq/climate';
import { baseRoom, evaluate } from '../src';
const plan = {
  ...baseRoom(),
  width: 14,
  depth: 10,
  height: 3.2,
  exposed: 4,
  floors: 2,
  ratios: [38, 20, 18, 20],
  obstruction: 0,
};
const energy = (patch) => evaluate({ ...plan, ...patch }, cities.liwa).energy;
test('Shade, glazing and a cool roof reduce building demand in Liwa', () => {
  const reference = energy({});
  for (const patch of [
    { coolRoof: true },
    { obstruction: 20 },
    { glazing: 'lowe' },
    { shade: true },
    { ratios: [15, 20, 18, 20] },
  ])
    assert.ok(energy(patch) < reference);
  assert.ok(energy({ floors: 3 }) > reference);
  assert.equal(energy({ obstruction: 100 }), energy({ obstruction: 100, shade: true }));
});
test('Clockwise rotation with remapped façade areas preserves demand', () => {
  assert.ok(
    Math.abs(
      energy({}) - energy({ facing: 0, width: plan.depth, depth: plan.width, ratios: [20, 18, 20, 38] }),
    ) < 1e-6,
  );
});
