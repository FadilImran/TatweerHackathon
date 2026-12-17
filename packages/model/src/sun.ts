import { directions, type Climate } from '@riwaq/shared';
const rad = Math.PI / 180;
const climateCache = new WeakMap<
  Climate,
  { normals: Float32Array[]; roof: Float32Array; moisture: Float32Array }
>();
function humidityRatio(temp: number, rh: number) {
  const vapour = (rh / 100) * 0.61078 * Math.exp((17.27 * temp) / (temp + 237.3));
  return (0.622 * vapour) / (101.325 - vapour);
}
function sunData(city: Climate) {
  const cached = climateCache.get(city);
  if (cached) return cached;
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
function solarPosition(city: Pick<Climate, 'lat' | 'lon' | 'offset'>, day: number, hour: number) {
  const declination = 23.45 * rad * Math.sin((2 * Math.PI * (day + 284)) / 365);
  const lat = city.lat * rad,
    angle = (hour - 12 + city.lon / 15 - city.offset) * 15 * rad;
  const east = -Math.cos(declination) * Math.sin(angle);
  const north =
    Math.cos(lat) * Math.sin(declination) - Math.sin(lat) * Math.cos(declination) * Math.cos(angle);
  const up = Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(angle);
  return {
    east,
    north,
    up,
    azimuth: (Math.atan2(east, north) / rad + 360) % 360,
    altitude: Math.asin(up) / rad,
  };
}
export { humidityRatio, sunData, solarPosition };
