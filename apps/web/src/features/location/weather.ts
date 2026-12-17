import {
  commit,
  cities,
  city,
  notify,
  placeKey,
  project,
  render,
  save,
  studio,
  type City,
} from '../../app/store';
import { modal, onDialogClose } from '../../app/dialog';
import { weatherData } from '../../lib/weather';

export type Point = [number, number];
export type Mode = 'auto' | 'manual';
export const stationKeys = Object.keys(cities).filter((key) => !key.startsWith('city'));
export const coordinates = (place: City): Point => [
  place.requestedLat ?? place.lat,
  place.requestedLon ?? place.lon,
];
export const coordinatePair = ([lat, lon]: Point) => `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
export const locationOwner = () => (studio().tab === 'design' ? project.lab : project);
let generation = 0;
let request: AbortController | undefined;
let autoStatus = '';
let unavailable: Point | undefined;
let loading: Point | undefined;
let refreshOnClose = false;

export function validPoint([lat, lon]: Point) {
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
}

export function position() {
  return new Promise<Point>((resolve, reject) => {
    if (!navigator.geolocation) return reject(Error('No geolocation'));
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve([coords.latitude, coords.longitude]),
      reject,
      { maximumAge: 120000, timeout: 11000, enableHighAccuracy: true },
    );
  });
}

export function closestStation([lat, lon]: Point) {
  return stationKeys
    .map((key) => ({
      key,
      km:
        111.2 * Math.hypot(cities[key].lat - lat, (cities[key].lon - lon) * Math.cos((lat * Math.PI) / 180)),
    }))
    .sort((a, b) => a.km - b.km)[0];
}

export function weatherProxy(point: Point, station: ReturnType<typeof closestStation>): City {
  const place = cities[station.key];
  return {
    ...place,
    requestedLat: point[0],
    requestedLon: point[1],
    country: 'Site',
    name: coordinatePair(point),
    proxy: place.name,
    proxyKm: Math.round(station.km),
  };
}

export async function loadWeather([lat, lon]: Point, name: string, signal: AbortSignal): Promise<City> {
  const data = await weatherData('archive', lat, lon, signal);
  const { temperature_2m, relative_humidity_2m, direct_normal_irradiance, diffuse_radiation } = data.hourly;
  const hours = [temperature_2m, relative_humidity_2m, direct_normal_irradiance, diffuse_radiation];
  if (!hours.every((series) => series?.length === 8784 && series.every(Number.isFinite)))
    throw Error('Incomplete weather');
  return {
    name: name || coordinatePair([lat, lon]),
    country: 'Site',
    requestedLat: lat,
    requestedLon: lon,
    lat: data.latitude,
    lon: data.longitude,
    offset: data.utc_offset_seconds / 3600,
    hours,
  };
}

export function currentLocationLabel() {
  const place = city();
  const key = placeKey();
  const mode = locationOwner().locationMode;
  const point = coordinates(place);
  let name = key.startsWith('city') ? place.name : place.name + ', UAE';
  if (mode === 'auto') {
    const station = closestStation(point);
    name =
      station.km < 50 ? 'Near ' + cities[station.key].name : point.map((n) => n.toFixed(3) + '°').join(', ');
  }
  if (key === 'liwa' && !mode) name = autoStatus || 'Liwa · example';
  if (place.proxy && mode !== 'auto') name += ' · nearby weather';
  if (loading && mode !== 'manual') name = coordinatePair(loading) + ' · loading';
  if (unavailable && mode !== 'manual') name = 'GPS · weather unavailable';
  return { name, title: name + ' · ' + coordinatePair(point) + ' · Change location' };
}

export function prepareLocation(explicitPoint?: Point) {
  generation++;
  request?.abort();
  autoStatus = '';
  loading = undefined;
  const place = city();
  const target = locationOwner();
  return {
    target,
    point: explicitPoint ?? unavailable ?? coordinates(place),
    key: explicitPoint || unavailable ? '' : placeKey(),
    mode: (explicitPoint
      ? 'manual'
      : unavailable
        ? 'auto'
        : target.locationMode === 'auto'
          ? 'auto'
          : 'manual') as Mode,
    name: explicitPoint ? '' : place.name,
  };
}

export function applyLocation(
  target: ReturnType<typeof locationOwner>,
  key: string,
  mode: Mode,
  tariff: number,
  carbon: number,
) {
  project.tariff = tariff;
  project.carbon = carbon;
  if (target === project && !project.guide) project.guide = 1;
  target.place = key;
  target.locationMode = mode;
  if (target === project && project.lab.locationMode !== 'manual' && !project.lab.independent) {
    project.lab.place = key;
    project.lab.locationMode = mode;
  }
  if (target === project.lab) project.lab.independent = true;
  unavailable = undefined;
  save();
  render();
}

onDialogClose(() => {
  if (refreshOnClose) {
    refreshOnClose = false;
    render();
  }
});

export async function automaticLocation() {
  if (!project.locationMode && project.place !== 'liwa') project.locationMode = 'manual';
  if (!project.lab.locationMode && project.lab.place !== project.place && project.lab.place !== 'liwa')
    project.lab.locationMode = 'manual';
  if (project.locationMode === 'manual' && project.lab.locationMode !== 'auto') return;
  const id = ++generation;
  autoStatus = 'Locating…';
  commit();
  try {
    const point = await position();
    if (id !== generation) return;
    const station = closestStation(point);
    const targets = [project, project.lab].filter((target) => target.locationMode !== 'manual');
    const use = (place: City) => {
      if (id !== generation) return;
      loading = undefined;
      cities.cityDevice = place;
      for (const target of targets) {
        target.place = 'cityDevice';
        target.locationMode = 'auto';
      }
      save();
      if (modal().open) {
        refreshOnClose = true;
        commit();
      } else render();
    };
    if (station.km < 150) use(weatherProxy(point, station));
    else {
      loading = point;
      commit();
    }
    const job = (request = new AbortController());
    const timer = setTimeout(() => job.abort(), 22000);
    try {
      use(await loadWeather(point, '', job.signal));
    } catch {
      if (id !== generation) return;
      loading = undefined;
      if (station.km >= 150) {
        unavailable = point;
        commit();
        notify('Using ' + city().name + ' weather. Open the map to retry weather for your device location.');
      } else notify('Using nearby ' + cities[station.key].name + ' weather for your selected point.');
    } finally {
      clearTimeout(timer);
    }
  } catch {
    if (id !== generation) return;
    autoStatus = 'Liwa · example';
    commit();
    if (!project.locationMode && !modal().open)
      notify('Device location unavailable. Tap the location pin to select a site.');
  }
}
