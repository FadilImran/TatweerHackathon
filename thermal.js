/* Screening model. SI units throughout, except the final AC product size. */
(function () {
  'use strict';
  const rad = Math.PI / 180;
  const directions = ['North', 'East', 'South', 'West'];
  const climateCache = new WeakMap();
  const glazing = {
    single: { u: 5.7, solar: 0.78, name: 'Single clear' },
    double: { u: 2.8, solar: 0.58, name: 'Double clear' },
    lowe: { u: 1.7, solar: 0.32, name: 'Double low-E' },
  };
  const wallTypes = {
    block: { u: 2.1, roof: 2.4, name: 'Bare block' },
    standard: { u: 1.25, roof: 1.4, name: 'Light insulation' },
    insulated: { u: 0.42, roof: 0.32, name: 'Insulated' },
  };
  function baseRoom(name = 'Living room') {
    return {
      name,
      width: 6,
      depth: 5,
      height: 3,
      glass: 5.5,
      facing: 3,
      people: 3,
      top: true,
      exposed: 2,
      start: 9,
      end: 23,
      temp: 22,
      glazing: 'single',
      wall: 'standard',
      shade: false,
      inverter: false,
      fan: false,
      equipment: 180,
      existing: 0,
      cop: 2.8,
    };
  }
  function humidityRatio(temp, rh) {
    const vapour = (rh / 100) * 0.61078 * Math.exp((17.27 * temp) / (temp + 237.3));
    return (0.622 * vapour) / (101.325 - vapour);
  }
  function sunData(city) {
    if (climateCache.has(city)) return climateCache.get(city);
    const [temperature, humidity, beam, diffuse] = city.hours;
    const lat = city.lat * rad;
    const normals = directions.map(() => new Float32Array(temperature.length));
    const roof = new Float32Array(temperature.length);
    const moisture = new Float32Array(temperature.length);
    for (let i = 0; i < temperature.length; i++) {
      const day = Math.floor(i / 24) + (city.firstDay || 1);
      const declination = 23.45 * rad * Math.sin((2 * Math.PI * (284 + day)) / 365);
      const angle = ((i % 24) - 0.5 - 12 + city.lon / 15 - city.offset) * 15 * rad;
      const east = -Math.cos(declination) * Math.sin(angle);
      const north =
        Math.cos(lat) * Math.sin(declination) - Math.sin(lat) * Math.cos(declination) * Math.cos(angle);
      const up =
        Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(angle);
      roof[i] = Math.max(0, up) * beam[i] + diffuse[i];
      const axes = [north, east, -north, -east];
      for (let face = 0; face < 4; face++) {
        normals[face][i] = Math.max(0, axes[face]) * beam[i] + diffuse[i] * 0.5 + roof[i] * 0.1;
      }
      moisture[i] = humidityRatio(temperature[i], humidity[i]);
    }
    const result = { normals, roof, moisture };
    climateCache.set(city, result);
    return result;
  }
  function occupied(room, hour) {
    if (room.start === room.end) return true;
    return room.start < room.end
      ? hour >= room.start && hour < room.end
      : hour >= room.start || hour < room.end;
  }

  const monthDays = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const monthOf = Uint8Array.from(monthDays.flatMap((days, i) => Array(days * 24).fill(i)));
  const results = new WeakMap();
  function evaluate(r, city) {
    let cache = results.get(city);
    if (!cache) {
      cache = new Map();
      results.set(city, cache);
    }
    const key = JSON.stringify(r);
    if (cache.has(key)) return cache.get(key);
    const result = simulate(r, city);
    if (cache.size >= 48) cache.delete(cache.keys().next().value);
    cache.set(key, result);
    return result;
  }
  function efficiency(r) {
    const ageLoss = Math.min(0.18, Math.max(0, (r.age || 0) - 4) * 0.009);
    const serviceLoss = Math.min(0.1, Math.max(0, (r.service || 0) - 6) * 0.004);
    const filterLoss = { clean: 0, dusty: 0.05, blocked: 0.12 }[r.filter] || 0;
    return (r.inverter ? Math.max(3.9, r.cop) : r.cop) * (1 - ageLoss - serviceLoss - filterLoss);
  }
  function solarPosition(city, day, hour) {
    const declination = 23.45 * rad * Math.sin((2 * Math.PI * (day + 284)) / 365);
    const lat = city.lat * rad,
      angle = (hour - 12 + city.lon / 15 - city.offset) * 15 * rad;
    const east = -Math.cos(declination) * Math.sin(angle);
    const north =
      Math.cos(lat) * Math.sin(declination) - Math.sin(lat) * Math.cos(declination) * Math.cos(angle);
    const up =
      Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(angle);
    return {
      east,
      north,
      up,
      azimuth: (Math.atan2(east, north) / rad + 360) % 360,
      altitude: Math.asin(up) / rad,
    };
  }
  function simulate(r, city) {
    const { normals, roof, moisture } = sunData(city);
    const temperature = city.hours[0];
    const footprint = r.width * r.depth;
    const floors = r.floors || 1;
    const area = footprint * floors;
    const wall = wallTypes[r.wall],
      glass = glazing[r.glazing];
    const surfaces = [r.width, r.depth, r.width, r.depth].map((w, j) =>
      j < r.exposed ? Math.max(0, w * r.height * floors - (r.shared?.[j] || 0)) : 0,
    );
    const windows = r.ratios
      ? surfaces.map((s, i) => (s * r.ratios[i]) / 100)
      : [Math.min(surfaces[0], r.glass), 0, 0, 0];
    const ext = surfaces.map((s, i) => Math.max(0, s - windows[i]));
    const shadeFactor =
      (r.shade ? 0.36 : 1) *
      (1 - (r.obstruction || 0) / 100) *
      (r.screen ? 0.58 : 1) *
      (r.arcade ? 0.73 : 1) *
      (r.court ? 0.87 : 1);
    const conductance =
      ext.reduce((sum, m) => sum + m, 0) * wall.u * (r.thick ? 0.78 : 1) +
      windows.reduce((a, b) => a + b, 0) * glass.u +
      (r.top ? footprint * wall.roof : 0);
    const massFlow = (area * r.height * (r.ach ?? 0.5) * 1.18) / 3600;
    const targetHumidity = humidityRatio(r.temp, 55);
    const cop = efficiency(r);
    const months = monthDays.map(() => ({ energy: 0, litres: 0, peak: 0 }));
    const power = new Float64Array(temperature.length);
    const temperatures = new Float32Array(temperature.length);
    const gain = new Float32Array(temperature.length);
    const transfer = new Float32Array(temperature.length);
    const capacity = area * (r.thick ? 105 : 52);
    const calibration = r.calibration ?? 1;
    let indoor = r.temp;
    let peak = 0,
      energy = 0,
      litres = 0,
      peakHour = 0;
    const components = [0, 0, 0, 0];
    const hourly = Array(24).fill(0);
    const sunlight = Array(24).fill(0);
    const weather = Array(24).fill(0);
    const days = temperature.length / 24;
    for (let i = 0; i < temperature.length; i++) {
      const h = i % 24;
      const outside = temperature[i] + (r.future ? 2 : 0);
      let solar = 0;
      for (let j = 0; j < r.exposed; j++)
        solar += normals[(r.facing + j) % 4][i] * windows[j] * glass.solar * shadeFactor;
      weather[h] += outside / days;
      sunlight[h] += solar / days;

      let absorbed = r.top ? footprint * wall.roof * roof[i] * (r.coolRoof ? 0.011 : 0.025) : 0;
      for (let j = 0; j < r.exposed; j++)
        absorbed += ext[j] * wall.u * normals[(r.facing + j) % 4][i] * 0.025;

      const active = occupied(r, h);
      const internal = active ? r.people * 75 + r.equipment + (r.fan ? 45 : 0) : 0;
      const cooler = outside < indoor - 1 && city.hours[1][i] < 65;
      const ventilation = cooler ? (r.tower ? 1.4 : 0) + (r.night && (h >= 20 || h < 6) ? 2.3 : 0) : 0;
      const airFlow = massFlow + (area * r.height * ventilation * 1.18) / 3600;
      const transmission = conductance + airFlow * 1006;
      const incoming = solar + absorbed + internal + (r.partitionWatts || 0);
      transfer[i] = transmission;
      gain[i] = incoming;
      // Effective heat capacity is in Wh/K. Exact free response over one hour.
      const decay = Math.exp(-transmission / capacity);
      const free =
        outside + (indoor - outside) * decay + (incoming * (1 - decay)) / Math.max(0.001, transmission);
      const early = r.precool && h >= 11 && h < 14;
      const target = r.temp + (early ? -1.5 : r.precool && h >= 14 && h < 18 ? 1 : 0);
      const sensible = active ? Math.max(0, (free - target) * capacity) : 0;
      indoor = free - sensible / capacity;
      temperatures[i] = indoor;
      if (!active) continue;
      const skin = conductance * (outside - target) + absorbed;
      const air = airFlow * 1006 * (outside - target);
      const latent =
        sensible > 0 ? Math.max(0, airFlow * (moisture[i] - targetHumidity) * 2450000 + r.people * 55) : 0;
      const load = sensible + latent;
      // Allow three hours of pull-down for the nominal equipment estimate.
      const design = Math.min(load, Math.max(0, skin + solar + air + internal) + latent + sensible / 3);
      if (design > peak) {
        peak = design;
        peakHour = h;
      }
      const kWh = ((load / cop + (r.fan ? 45 : 0)) * calibration) / 1000;
      const water = (latent * 3600) / 2450000;
      power[i] = kWh;
      hourly[h] += kWh / days;
      energy += kWh;
      litres += water;
      const m = months[monthOf[i] ?? 0];
      m.energy += kWh;
      m.litres += water;
      m.peak = Math.max(m.peak, kWh);
      components[0] += solar;
      components[1] += Math.max(0, skin);
      components[2] += Math.max(0, air) + latent;
      components[3] += internal;
    }
    return {
      energy,
      litres,
      hourly,
      peak,
      peakHour,
      components,
      sunlight,
      weather,
      days,
      months,
      power,
      temperatures,
      capacity,
      transfer,
      gain,
      cop,
    };
  }
  function equipment(peak) {
    const btu = peak * 3.41214;
    if (btu <= 0) return { count: 0, size: 0, btu: 0 };
    const count = Math.ceil(btu / 24000);
    const size = [6000, 9000, 12000, 18000, 24000].find((n) => n * count >= btu);
    return { count, size, btu };
  }
  const api = {
    baseRoom,
    evaluate,
    equipment,
    directions,
    glazing,
    wallTypes,
    occupied,
    solarPosition,
    efficiency,
    monthDays,
    monthOf,
    sunData,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else window.Thermal = api;
})();
