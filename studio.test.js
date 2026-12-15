const test = require('node:test');
const assert = require('node:assert/strict');
const { baseRoom, evaluate } = require('./thermal');
global.window = {};
require('./assets/climate');
require('./reconstruction');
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
const energy = (patch) => evaluate({ ...plan, ...patch }, window.climateData.liwa).energy;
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
test('Image registration recovers a known pan and rejects featureless views', () => {
  const sample = (offset) => {
    const gray = new Float32Array(112 * 72),
      edges = gray.slice();
    for (let y = 0; y < 72; y++)
      for (let x = 0; x < 112; x++) {
        const i = y * 112 + x;
        gray[i] = Math.sin((y * 7 + (x + offset) * 37.73) ** 2) * 110 + 125;
        edges[i] = Math.cos((y * 127 + (x + offset) * 13.1) ** 2) * 64;
      }
    return { gray, edges };
  };
  const a = sample(0),
    b = sample(22);
  const delta = window.Reconstruction.match(a, b);
  assert.equal(delta.x, 22 / 112);
  assert.equal(delta.y, 0);
  assert.equal(window.Reconstruction.match(a, { gray: new Float32Array(112 * 72), edges: b.edges }), null);
});
