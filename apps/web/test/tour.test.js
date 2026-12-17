import { test } from 'vitest';
import assert from 'node:assert/strict';
import * as Reconstruction from '../src/features/scan/geometry';
const { geometry } = Reconstruction;
function frame(features = []) {
  const gray = new Float32Array(112 * 72),
    edges = gray.slice();
  return { features, aspect: 1.5, sample: { gray, edges } };
}
test('Separate same-class objects in a single frame survive association', () => {
  const f = frame([0.36, 0.52].map((x) => ({ label: 'Chair', x, size: 0.08, depth: 1.8, widthHint: 0.86 })));
  const { objects } = geometry([f], 0, { width: 5, depth: 4 });
  assert.equal(objects.length, 2);
  assert.ok(objects.every((o) => o.radius > 0 && o.scale === 1));
});
test('Only an explicit full sweep closes the loop in the specified direction', () => {
  const views = Array.from({ length: 8 }, () => frame());
  assert.equal(geometry(views).sections, 8);
  for (const sign of [-1, 1]) {
    const h = geometry(views, sign).headings;
    assert.ok(Math.abs(h.at(-1) - h[0] - 360 * sign) < 1e-5);
  }
});
test('Portrait footage has a narrower horizontal field than landscape footage', () => {
  const f = frame();
  const r = geometry([f, { ...f, aspect: 0.5 }]);
  assert.ok(r.tangents[0] > r.tangents[1]);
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
  const delta = Reconstruction.match(a, b);
  assert.equal(delta.x, 22 / 112);
  assert.equal(delta.y, 0);
  assert.equal(Reconstruction.match(a, { gray: new Float32Array(112 * 72), edges: b.edges }), null);
});
