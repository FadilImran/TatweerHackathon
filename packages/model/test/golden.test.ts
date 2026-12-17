import { expect, test } from 'vitest';
import { cities } from '@riwaq/climate';
import { baseRoom, evaluate } from '../src';
const legacy = {
  liwa: [6253.655146381203, 9174.745420055488, 1144.1167571903445],
  mirfa: [6123.606867376549, 8838.768510400554, 2699.6996582811203],
  dhanna: [6111.469321159467, 8905.882884426515, 2447.7533909970266],
  zayed: [6051.703014242135, 8760.646087999427, 1568.3650697308233],
  abu: [6214.351422314982, 8984.227776952106, 2745.747520863955],
  alain: [6062.042537524164, 9140.978937393425, 1156.4042286645536],
  dubai: [6067.112337886002, 9279.136143152211, 2684.5303622642145],
  sharjah: [6026.813260294507, 9180.969181575547, 2635.405576227797],
};
for (const key of Object.keys(legacy) as (keyof typeof cities)[])
  test('2024 reference simulation · ' + key, () => {
    const ref = evaluate(baseRoom(), cities[key]);
    [ref.energy, ref.peak, ref.litres].forEach((value, i) => expect(value).toBeCloseTo(legacy[key][i], 8));
    for (const facing of [0, 1, 2, 3]) {
      const r = { ...baseRoom(), facing };
      expect(evaluate({ ...r, shade: true }, cities[key]).energy).toBeLessThanOrEqual(
        evaluate(r, cities[key]).energy,
      );
    }
  });
