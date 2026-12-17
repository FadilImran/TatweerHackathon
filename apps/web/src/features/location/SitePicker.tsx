import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronDown, LocateFixed, MapPin, Search } from 'lucide-react';
import { z } from 'zod';
import { Action } from '../../app/Action';
import { Numeric, Select } from '../../app/fields';
import { Icon } from '../../app/Icon';
import { closeDialog, openDialog } from '../../app/dialog';
import { cities, project, studio, useProject, useStudio } from '../../app/store';
import { SiteMap } from './SiteMap';
import {
  applyLocation,
  closestStation,
  coordinatePair,
  coordinates,
  currentLocationLabel,
  loadWeather,
  position,
  prepareLocation,
  stationKeys,
  validPoint,
  weatherProxy,
  type Mode,
  type Point,
} from './weather';

const places = z.object({
  results: z
    .array(
      z.object({
        name: z.string(),
        latitude: z.number(),
        longitude: z.number(),
        admin1: z.string().optional(),
        country: z.string().optional(),
        country_code: z.string().optional(),
      }),
    )
    .default([]),
});
type Place = z.infer<typeof places>['results'][number];
const options = {
  point: 'Custom pin',
  ...Object.fromEntries(stationKeys.map((key) => [key, cities[key].name])),
};
const coordinateInputs = ([lat, lon]: Point): [string, string] => [
  String(+lat.toFixed(6)),
  String(+lon.toFixed(6)),
];
type Initial = ReturnType<typeof prepareLocation>;

export function openLocation() {
  showLocation();
}
export function openLocationAt(lat: number, lon: number) {
  if (validPoint([lat, lon])) showLocation([lat, lon]);
}
function showLocation(point?: Point) {
  const initial = prepareLocation(point);
  openDialog(
    studio().tab === 'design' ? 'Choose a building site' : 'Location & rates',
    <SitePicker initial={initial} />,
    'map-dialog',
  );
}

export function LocationButton() {
  useProject();
  useStudio((state) => state.tab);
  const { name, title } = currentLocationLabel();
  return (
    <button type="button" data-action="location" className="location" onClick={openLocation} title={title}>
      <Icon icon={MapPin} />
      <span id="city">{name}</span>
      <Icon icon={ChevronDown} />
    </button>
  );
}

function SitePicker({ initial }: { initial: Initial }) {
  const [selection, setSelection] = useState({
    point: initial.point,
    key: initial.key,
    mode: initial.mode,
    name: initial.name,
    center: true,
  });
  const [input, setInput] = useState(() => coordinateInputs(initial.point));
  const query = useRef<HTMLInputElement>(null);
  const [matches, setMatches] = useState<Place[]>([]);
  const [matchStatus, setMatchStatus] = useState('');
  const [pinStatus, setPinStatus] = useState('');
  const [tileError, setTileError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fallback, setFallback] = useState<ReturnType<typeof closestStation>>();
  const sequence = useRef(0);
  const controller = useRef<AbortController | undefined>(undefined);
  const form = useRef<HTMLFormElement>(null);
  const { point, key, mode, name, center } = selection;
  const place = cities[key];
  const weatherNote = place?.proxy
    ? `Using ${place.proxy} weather about ${place.proxyKm} km from this site.`
    : place
      ? 'Weather grid · ' + coordinatePair([place.lat, place.lon])
      : 'Select Update location to load weather for this pin.';

  useEffect(
    () => () => {
      sequence.current++;
      controller.current?.abort();
    },
    [],
  );

  function nextRequest() {
    controller.current?.abort();
    return ++sequence.current;
  }

  function change(next: Point, nextKey = '', nextMode: Mode = 'manual', nextName = '', move = true) {
    if (!validPoint(next)) return;
    nextRequest();
    setSaving(false);
    setFallback(undefined);
    setPinStatus('');
    setMatchStatus('');
    setMatches([]);
    setInput(coordinateInputs(next));
    setSelection({ point: next, key: nextKey, mode: nextMode, name: nextName, center: move });
  }

  function typedPoint(): Point {
    return [input[0] === '' ? NaN : Number(input[0]), input[1] === '' ? NaN : Number(input[1])];
  }

  function finish(nextKey: string, nextMode: Mode) {
    if (!form.current || !form.current.reportValidity()) return;
    const data = new FormData(form.current);
    closeDialog();
    applyLocation(initial.target, nextKey, nextMode, Number(data.get('tariff')), Number(data.get('carbon')));
  }

  async function useDevice() {
    const id = nextRequest();
    setSaving(false);
    setPinStatus('Finding your location…');
    try {
      const current = await position();
      if (id === sequence.current) change(current, '', 'auto');
    } catch {
      if (id === sequence.current)
        setPinStatus('Location access unavailable. Use the map, search or coordinates.');
    }
  }

  async function search() {
    const text = query.current?.value.trim() ?? '';
    const numbers = text.split(/\s*,\s*|\s+/);
    if (numbers.length === 2 && numbers.every((n) => n !== '' && Number.isFinite(+n))) {
      const next: Point = [+numbers[0], +numbers[1]];
      if (validPoint(next)) change(next);
      else setMatchStatus('Check the latitude and longitude.');
      return;
    }
    if (text.length < 2) {
      setMatchStatus('Enter a city or coordinate pair.');
      return;
    }
    const id = nextRequest();
    const job = (controller.current = new AbortController());
    setSaving(false);
    setMatchStatus('Finding places…');
    setMatches([]);
    try {
      const response = await fetch(
        'https://geocoding-api.open-meteo.com/v1/search?count=5&name=' + encodeURIComponent(text),
        { signal: job.signal },
      );
      if (!response.ok) throw Error('Search unavailable');
      const { results } = places.parse(await response.json());
      if (id !== sequence.current) return;
      setMatches(results);
      setMatchStatus(results.length ? '' : 'No matching places.');
    } catch {
      if (id === sequence.current) setMatchStatus('Search is offline. Use a quick location or coordinates.');
    }
  }

  function installWeather(weather: Awaited<ReturnType<typeof loadWeather>>, nextMode: Mode) {
    const customKey = initial.target === project ? 'cityPinHome' : 'cityPinLab';
    cities[customKey] = weather;
    finish(customKey, nextMode);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const entered = typedPoint();
    if (!validPoint(entered)) return;
    const unchanged = input.every((value, index) => value === coordinateInputs(point)[index]);
    if (key && unchanged) {
      finish(key, mode);
      return;
    }
    const pending = unchanged ? point : entered;
    const nextMode = unchanged ? mode : 'manual';
    const id = nextRequest();
    const job = (controller.current = new AbortController());
    const timer = setTimeout(() => job.abort(), 22000);
    setSaving(true);
    setFallback(undefined);
    setPinStatus('Loading local hourly weather…');
    try {
      const weather = await loadWeather(pending, unchanged ? name : '', job.signal);
      if (id === sequence.current) installWeather(weather, nextMode);
    } catch {
      if (id !== sequence.current) return;
      setSaving(false);
      setPinStatus('Weather unavailable. Try again or use a quick location. ');
      const station = closestStation(pending);
      if (station.km < 180) setFallback(station);
    } finally {
      clearTimeout(timer);
    }
  }

  return (
    <form id="rates" className="modal-body" ref={form} onSubmit={(event) => void submit(event)}>
      <div id="point-name" className="point-name">
        {mode === 'auto' ? 'Device location' : name || 'Selected pin'} · {coordinatePair(point)}
      </div>
      <div className="searchline">
        <input
          type="search"
          id="query"
          aria-label="City or latitude, longitude"
          placeholder="Search a city or paste latitude, longitude"
          ref={query}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void search();
            }
          }}
        />
        <Action id="search" label="Find" icon={Search} onClick={() => void search()} />
      </div>
      <div id="matches" role="status">
        {matchStatus}
        {matches.map((match) => (
          <button
            type="button"
            className="option"
            key={`${match.name},${match.latitude},${match.longitude}`}
            onClick={() =>
              change(
                [match.latitude, match.longitude],
                '',
                'manual',
                [match.name, match.country_code].filter(Boolean).join(', '),
              )
            }
          >
            {[match.name, match.admin1, match.country].filter(Boolean).join(', ')}
          </button>
        ))}
      </div>
      <SiteMap
        point={point}
        center={center}
        onPick={(next) => change(next, '', 'manual', '', false)}
        onTileError={() => setTileError(true)}
      />
      <div className="map-row">
        <Action
          id="locate"
          label="Use my location"
          icon={LocateFixed}
          className="textbtn"
          onClick={() => void useDevice()}
        />
        <small id="map-label">
          {tileError ? 'Street tiles unavailable · coordinate grid' : 'Tap the map or drag the pin'}
        </small>
      </div>
      <div className="fields map-fields">
        {(['latitude', 'longitude'] as const).map((field, index) => (
          <Numeric
            key={field}
            name={field}
            label={index === 0 ? 'Latitude' : 'Longitude'}
            range={index === 0 ? [-90, 90] : [-180, 180]}
            value={input[index]}
            onChange={(event) => {
              const value = event.currentTarget.value;
              setInput(index === 0 ? [value, input[1]] : [input[0], value]);
            }}
            onBlur={() => {
              if (input.some((value, i) => value !== coordinateInputs(point)[i])) change(typedPoint());
            }}
          />
        ))}
      </div>
      <Select
        name="city"
        label="Quick locations"
        options={options}
        value={stationKeys.includes(key) ? key : 'point'}
        onChange={(event) => {
          const key = event.currentTarget.value;
          if (cities[key]) change(coordinates(cities[key]), key, 'manual', cities[key].name);
          else change(point);
        }}
      />
      <p id="pin-status" role="status">
        {pinStatus || weatherNote}
        {fallback && (
          <button
            type="button"
            className="textbtn"
            onClick={() => installWeather(weatherProxy(typedPoint(), fallback), mode)}
          >
            Use {cities[fallback.key].name} weather ({Math.round(fallback.km)} km away)
          </button>
        )}
      </p>
      <details>
        <summary>Electricity and emissions rates</summary>
        <div className="fields">
          <Numeric name="tariff" label="Electricity (AED/kWh)" value={project.tariff} range={[0, 99]} />
          <Numeric name="carbon" label="Grid CO₂ (kg/kWh)" value={project.carbon ?? 0.3} range={[0, 10]} />
        </div>
      </details>
      <p className="sub">
        The pin marks your selected site. Open-Meteo supplies weather for the surrounding grid. Map tiles come
        from OpenStreetMap. Location settings stay in this browser.
      </p>
      <div className="modal-actions">
        <Action id="close" label="Cancel" onClick={closeDialog} />
        <button className="btn primary" id="save-pin" disabled={saving}>
          Update location
        </button>
      </div>
    </form>
  );
}
