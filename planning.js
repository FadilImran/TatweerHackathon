(function () {
  'use strict';
  const T = typeof module === 'undefined' ? window.Thermal : require('./thermal');
  const tariffs = {
    flat: ['Flat rate'],
    nationalFlat: ['UAE national · apartment', 0.067, 0.075, 30],
    nationalVilla: ['UAE national · villa', 0.067, 0.075, 400],
    expatFlat: ['Expat · apartment', 0.268, 0.305, 20],
    expatVilla: ['Expat · villa', 0.268, 0.305, 200],
  };
  const upgrades = [
    ['shade', 'Exterior shading', 1200, { shade: true }],
    ['glazing', 'Low-E windows', 3500, { glazing: 'lowe' }],
    ['wall', 'Improved insulation', 4500, { wall: 'insulated' }],
    ['inverter', 'Inverter AC', 3000, { inverter: true }],
    ['service', 'Service the AC', 160, { filter: 'clean', service: 0 }],
    ['coolRoof', 'Reflective roof', 1800, { coolRoof: true }],
  ];
  const passive = [
    ['tower', 'Barjeel', 'Wind tower adds 1.4 air changes per hour in cooler, drier weather.'],
    ['screen', 'Mashrabiya', 'Screens reduce incoming window sunlight by 42%.'],
    ['court', 'Shaded courtyard', 'A shaded inner court reduces window sunlight by 13%.'],
    ['thick', 'Thick walls', 'Higher effective thermal mass and 22% less wall conduction.'],
    ['arcade', 'Riwaq colonnade', 'A covered walkway reduces window sunlight by 27%.'],
    ['night', 'Night ventilation', 'Adds 2.3 air changes per hour from 20:00 to 06:00 when cool and dry.'],
  ];
  function cost(kwh, index, settings) {
    const [, green, red, limit] = tariffs[settings.rate] || tariffs.flat;
    if (!green) return kwh * settings.tariff;
    const remaining = Math.max(0, (limit - (settings.otherDaily || 0)) * T.monthDays[index]);
    return green * Math.min(remaining, kwh) + red * Math.max(0, kwh - remaining);
  }
  function bill(stats, settings, index = -1) {
    if (index >= 0) return cost(stats.months[index].energy, index, settings);
    return stats.months.reduce((sum, m, i) => sum + cost(m.energy, i, settings), 0);
  }
  function options(room, city, state) {
    const ref = T.evaluate(room, city);
    const all = upgrades.filter(([key]) => key !== 'coolRoof' || room.top);
    if (room.floors) {
      const best = (possibilities) =>
        possibilities
          .map((patch) => ({ patch, use: T.evaluate({ ...room, ...patch }, city).energy }))
          .sort((a, b) => a.use - b.use)[0].patch;
      all.push(['orient', 'Rotate building', 0, best(T.directions.map((_, facing) => ({ facing })))]);
      all.push([
        'trim',
        'Reduce glazing',
        2500,
        best(
          room.ratios.map((_, j) => ({ ratios: room.ratios.map((x, i) => (i === j ? Math.min(15, x) : x)) })),
        ),
      ]);
      const prices = { tower: 12000, screen: 4500, court: 18000, thick: 9000, arcade: 15500, night: 0 };
      for (const [key, label] of passive) all.push([key, label, prices[key], { [key]: true }]);
    }
    if (room.temp < 27) all.push(['warmer', 'Raise target by 1°C', 0, { temp: room.temp + 1 }]);
    return all
      .map(([key, label, price, patch]) => {
        const result = T.evaluate({ ...room, ...patch }, city);
        const investment = state.prices?.[key] ?? price;
        const saved = bill(ref, state) - bill(result, state);
        return {
          key,
          label,
          patch,
          investment,
          saved,
          delta: ref.energy - result.energy,
          roi: investment ? saved / investment : Infinity,
        };
      })
      .filter((x) => x.delta > 0.01)
      .sort((a, b) => b.roi - a.roi || b.saved - a.saved);
  }
  function packageFor(room, city, state, choices = options(room, city, state)) {
    const plan = Object.assign({}, room, ...choices.map((o) => o.patch));
    const start = T.evaluate(room, city),
      after = T.evaluate(plan, city);
    return {
      plan,
      investment: choices.reduce((sum, o) => sum + o.investment, 0),
      saved: bill(start, state) - bill(after, state),
      delta: start.energy - after.energy,
    };
  }
  function solar(stats, city, settings, config) {
    const { roof } = T.sunData(city);
    const yieldPerKW = roof.reduce((s, n) => s + n, 0) * 0.0008;
    const matched = yieldPerKW ? Math.ceil(stats.energy / yieldPerKW / 0.45) : 0;
    const panels = Math.min(Math.floor(config.roofArea / 2.2), config.panels ?? matched);
    const capacity = panels * 0.45;
    let stored = 0,
      generated = 0,
      avoided = 0;
    const curve = Array(24).fill(0),
      grid = Array(12).fill(0);
    stats.power.forEach((kWh, i) => {
      const pv = roof[i] * capacity * 0.0008;
      const direct = Math.min(pv, kWh);
      const discharge = Math.min(stored, kWh - direct);
      stored = Math.min(config.battery, stored - discharge + (pv - direct) * 0.9);
      generated += pv;
      avoided += direct + discharge;
      curve[i % 24] += pv / stats.days;
      grid[T.monthOf[i]] += kWh - direct - discharge;
    });
    const savings = bill(stats, settings) - grid.reduce((s, kwh, i) => s + cost(kwh, i, settings), 0);
    return {
      matched,
      panels,
      capacity,
      generated,
      avoided,
      savings,
      curve,
      coverage: stats.energy ? (avoided / stats.energy) * 100 : 0,
      investment: config.perKW * capacity + config.battery * config.perKWh,
    };
  }
  function peakWindow(stats) {
    let peak = 0;
    stats.power.forEach((p, i) => {
      if (i % 24 >= 14 && i % 24 < 18) peak = Math.max(peak, p);
    });
    return peak;
  }
  function outage(r, city, start, initial, threshold) {
    const s = T.evaluate(r, city),
      temps = [initial];
    for (let hour = 0; hour < 24; hour++) {
      const i = (start + hour) % s.power.length;
      const k = Math.max(0.01, s.transfer[i]);
      const outdoor = city.hours[0][i] + (r.future ? 2 : 0);
      const target = outdoor + s.gain[i] / k;
      temps.push(target + (temps[hour] - target) * Math.exp(-k / s.capacity));
    }
    const found = temps.findIndex((t) => t >= threshold);
    return { temps, cross: found < 0 ? 25 : found, peak: Math.max(...temps) };
  }
  function sumStats(stats) {
    const power = stats[0].power.map((_, i) => stats.reduce((s, r) => s + r.power[i], 0));
    const sum = (key) => stats.reduce((s, r) => s + r[key], 0);
    return {
      energy: sum('energy'),
      litres: sum('litres'),
      power,
      days: stats[0].days,
      hourly: stats[0].hourly.map((_, i) => stats.reduce((s, r) => s + r.hourly[i], 0)),
      months: T.monthDays.map((_, i) => ({
        energy: stats.reduce((s, r) => s + r.months[i].energy, 0),
        litres: stats.reduce((s, r) => s + r.months[i].litres, 0),
      })),
    };
  }
  function parseBill(text) {
    const normalized = text
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[,\u066c]/g, '')
      .replace(/\u066b/g, '.');
    const number = '(\\d+(?:\\.\\d+)?)',
      unit = '(?:k\\s*w\\s*h|ك\\s*\\.?و\\.?س|كيلوواط)';
    for (const pattern of [
      number + '\\s*' + unit,
      unit + '\\s*[:\\-]?\\s*' + number,
      '(?:electricity consumption|الاستهلاك)\\s*[:\\-]?\\s*' + number,
    ]) {
      const m = normalized.match(new RegExp(pattern, 'i'));
      if (m) return Number(m[1]);
    }
    return null;
  }
  const api = {
    tariffs,
    passive,
    upgrades,
    cost,
    bill,
    options,
    packageFor,
    solar,
    peakWindow,
    outage,
    sumStats,
    parseBill,
  };
  if (typeof module === 'undefined') window.Planning = api;
  else module.exports = api;
})();
