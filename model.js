/* Daily irrigation allocation, in cubic metres and dS/m. */
(function () {
  'use strict';

  // FAO Water Quality for Agriculture, Table 4: ECw at 100% yield potential.
  const cropLimits = Object.freeze({
    'Date palms': 2.7, 'Barley': 5.3, 'Tomatoes': 1.7, 'Cucumbers': 1.7,
    'Peppers': 1.0, 'Lettuce': 0.9
  });
  const example = {
    freshEC: 0.8, brackishEC: 6, freshSupply: 590, brackishSupply: 380,
    plots: [
      { id: 'P01', farm: 'Farm A', name: 'North grove', crop: 'Date palms', demand: 120 },
      { id: 'P02', farm: 'Farm A', name: 'Upper field', crop: 'Barley', demand: 80 },
      { id: 'P03', farm: 'Farm B', name: 'East terrace', crop: 'Tomatoes', demand: 110 },
      { id: 'P04', farm: 'Farm B', name: 'Central terrace', crop: 'Cucumbers', demand: 95 },
      { id: 'P05', farm: 'Farm C', name: 'West beds', crop: 'Peppers', demand: 105 },
      { id: 'P06', farm: 'Farm C', name: 'South beds', crop: 'Lettuce', demand: 90 }
    ].map(plot => ({ ...plot, limit: cropLimits[plot.crop] }))
  };
  const EPS = 1e-8;
  const sum = (items, key) => items.reduce((total, item) => total + item[key], 0);
  const validNumber = n => Number.isFinite(n) && n >= 0 && n <= 1000000;

  function validate(s) {
    if (!s || !['freshEC', 'brackishEC', 'freshSupply', 'brackishSupply'].every(k => validNumber(s[k])))
      throw new Error('Enter a value from 0 to 1,000,000 for each supply and source salinity.');
    if (s.freshEC > s.brackishEC)
      throw new Error('The fresher source must have an EC at or below the brackish source.');
    if (!Array.isArray(s.plots) || s.plots.length !== example.plots.length ||
        !s.plots.every((p, i) => p && p.id === example.plots[i].id &&
          p.farm === example.plots[i].farm && typeof p.name === 'string' &&
          (p.crop === undefined || (typeof p.crop === 'string' && Object.hasOwn(cropLimits, p.crop))) &&
          p.name.trim().length && p.name.length <= 40 && validNumber(p.demand) && validNumber(p.limit)))
      throw new Error('Check the plot names, daily demand and salinity limits.');
  }

  function allocate(s, method) {
    validate(s);
    if (!['tailored', 'uniform'].includes(method)) throw new Error('Unknown allocation method.');
    const rows = s.plots.map(plot => {
      const eligible = plot.limit >= s.freshEC;
      const range = s.brackishEC - s.freshEC;
      const minFresh = eligible && range > 0 ? Math.max(0, (s.brackishEC - plot.limit) / range) : 0;
      return { ...plot, crop: plot.crop ?? 'Date palms', eligible, minFresh };
    });
    const active = rows.filter(r => r.eligible && r.demand > 0);
    const commonRatio = Math.max(0, ...active.map(r => r.minFresh));
    const demand = sum(active, 'demand');
    for (const r of active) r.ratio = method === 'uniform' ? commonRatio : r.minFresh;
    const requiredFresh = active.reduce((a, r) => a + r.demand * r.ratio, 0);
    // Serve the same share of eligible demand when supply is tight.
    const coverage = Math.min(1, demand ? (s.freshSupply + s.brackishSupply) / demand : 1,
      requiredFresh ? s.freshSupply / requiredFresh : 1);
    const preferredBrackish = (demand - requiredFresh) * coverage;
    const brackishShare = preferredBrackish > 0 ? Math.min(1, s.brackishSupply / preferredBrackish) : 1;
    for (const r of rows) {
      r.delivered = r.eligible ? r.demand * coverage : 0;
      r.brackish = r.delivered * (1 - (r.ratio || 0)) * brackishShare;
      r.fresh = r.delivered - r.brackish;
      r.ec = r.delivered > 0 ? (r.fresh * s.freshEC + r.brackish * s.brackishEC) / r.delivered : null;
      r.status = r.demand === 0 ? 'No demand' : !r.eligible ? 'EC too high' :
        r.demand - r.delivered > EPS ? 'Shortfall' : 'Met';
    }
    const groups = new Map();
    for (const row of rows) {
      if (!groups.has(row.farm)) groups.set(row.farm, []);
      groups.get(row.farm).push(row);
    }
    const farms = Array.from(groups, ([name, plots]) => {
      const delivered = sum(plots, 'delivered');
      const brackish = sum(plots, 'brackish');
      return { name, plots, delivered, brackish, share: delivered > 0 ? brackish / delivered : null };
    });
    return { rows, farms, fresh: sum(rows, 'fresh'), brackish: sum(rows, 'brackish'),
      delivered: sum(rows, 'delivered'), demand: sum(rows, 'demand') };
  }

  const api = { defaultScenario: () => JSON.parse(JSON.stringify(example)), cropLimits, validate, allocate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.Irrigation = api;
})();
