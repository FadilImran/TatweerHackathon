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
  function evaluate(r, city) {
    const { normals, roof, moisture } = sunData(city);
    const temperature = city.hours[0];
    const footprint = r.width * r.depth;
    const floors = r.floors || 1;
    const area = footprint * floors;
    const wall = wallTypes[r.wall],
      glass = glazing[r.glazing];
    const surfaces = [r.width, r.depth, r.width, r.depth].map((w, j) =>
      j < r.exposed ? w * r.height * floors : 0,
    );
    const windows = r.ratios ? surfaces.map((s, i) => (s * r.ratios[i]) / 100) : [r.glass, 0, 0, 0];
    const ext = surfaces.map((s, i) => s - windows[i]);
    const shadeFactor = (r.shade ? 0.36 : 1) * (1 - (r.obstruction || 0) / 100);
    const conductance =
      ext.reduce((sum, m) => sum + m, 0) * wall.u +
      windows.reduce((a, b) => a + b, 0) * glass.u +
      (r.top ? footprint * wall.roof : 0);
    const massFlow = (area * r.height * (r.ach ?? 0.5) * 1.18) / 3600;
    const targetHumidity = humidityRatio(r.temp, 55);
    const cop = r.inverter ? Math.max(3.9, r.cop) : r.cop;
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
      const outside = temperature[i];
      let solar = 0;
      for (let j = 0; j < r.exposed; j++)
        solar += normals[(r.facing + j) % 4][i] * windows[j] * glass.solar * shadeFactor;
      weather[h] += outside / days;
      sunlight[h] += solar / days;
      if (!occupied(r, h)) continue;
      let absorbed = r.top ? footprint * wall.roof * roof[i] * (r.coolRoof ? 0.011 : 0.025) : 0;
      for (let j = 0; j < r.exposed; j++)
        absorbed += ext[j] * wall.u * normals[(r.facing + j) % 4][i] * 0.025;
      const skin = conductance * (outside - r.temp) + absorbed;
      const air = massFlow * 1006 * (outside - r.temp);
      const internal = r.people * 75 + r.equipment + (r.fan ? 45 : 0);
      const sensible = Math.max(0, skin + solar + air + internal);
      const latent =
        sensible > 0 ? Math.max(0, massFlow * (moisture[i] - targetHumidity) * 2450000 + r.people * 55) : 0;
      const load = sensible + latent;
      if (load > peak) {
        peak = load;
        peakHour = h;
      }
      const watts = load / cop + (r.fan ? 45 : 0);
      hourly[h] += watts / days / 1000;
      energy += watts / 1000;
      litres += (latent * 3600) / 2450000;
      components[0] += solar;
      components[1] += Math.max(0, skin);
      components[2] += Math.max(0, air) + latent;
      components[3] += internal;
    }
    return { energy, litres, hourly, peak, peakHour, components, sunlight, weather, days };
  }
  function equipment(peak) {
    const btu = peak * 3.41214;
    if (btu <= 0) return { count: 0, size: 0, btu: 0 };
    const count = Math.ceil(btu / 24000);
    const size = [6000, 9000, 12000, 18000, 24000].find((n) => n * count >= btu);
    return { count, size, btu };
  }
  const api = { baseRoom, evaluate, equipment, directions, glazing, wallTypes, occupied };
  if (typeof module !== 'undefined') module.exports = api;
  else window.Thermal = api;
})();
