import { CloudSun, Moon, Snowflake, Wind } from 'lucide-react';
import { create } from 'zustand';
import { Thermal } from '@riwaq/model';
import type { Climate } from '@riwaq/shared';
import { Action } from '../../app/Action';
import { Icon } from '../../app/Icon';
import { clock, fmt } from '../../app/format';
import { arabic, city, room, useProject, useStudio, type City } from '../../app/store';
import { weatherData } from '../../lib/weather';

type Forecast = Climate & { date: string };
type Block = { action: string; start: number; end: number };

/**
 * Today's forecast for each site (keyed by the site object, as sites are shared), and the
 * status line. A status belongs to the project version it was written at, so any later change
 * to the room clears it, as the old full redraw did.
 */
const useForecast = create<{ byCity: Map<City, Forecast>; status: { text: string; version: number } }>(
  () => ({ byCity: new Map(), status: { text: '', version: -1 } }),
);
const setStatus = (text: string) =>
  useForecast.setState({ status: { text, version: useStudio.getState().version } });

/** Fetches today's local forecast for the current site and redraws the schedule. */
export async function requestForecast() {
  const place = city();
  setStatus('Fetching today’s local forecast…');
  try {
    const data = await weatherData('forecast', place.lat, place.lon, AbortSignal.timeout(12000));
    const fields = (
      ['temperature_2m', 'relative_humidity_2m', 'direct_normal_irradiance', 'diffuse_radiation'] as const
    ).map((k) => data.hourly[k]);
    if (!fields.every((a) => a.length === 24 && a.every(Number.isFinite)))
      throw new Error('Incomplete weather');
    const date = data.hourly.time[0].slice(0, 10);
    const firstDay = 1 + (Date.parse(date) - Date.parse(date.slice(0, 4) + '-01-01')) / 86400000;
    const byCity = new Map(useForecast.getState().byCity);
    byCity.set(place, { ...place, firstDay, date, hours: fields, offset: data.utc_offset_seconds / 3600 });
    useForecast.setState({ byCity });
    if (place === city()) setStatus('');
  } catch {
    if (place === city()) setStatus('Forecast unavailable. Showing the last available schedule.');
  }
}

/** The day plan below the studio: when to cool, ventilate or stay on standby, hour by hour. */
export function SchedulePanel() {
  useProject();
  const version = useStudio((s) => s.version);
  const byCity = useForecast((s) => s.byCity);
  const status = useForecast((s) => s.status);
  const r = room();
  const data = city();
  const live = byCity.get(data);
  const today = new Date();
  const date = new Date(Date.UTC(2024, today.getMonth(), today.getDate()));
  const firstDay = 1 + (date.getTime() - Date.UTC(2024, 0, 1)) / 86400000;
  const offset = (firstDay - 1) * 24;
  const day: Climate = live || {
    ...data,
    firstDay,
    hours: data.hours.map((arr) => arr.slice(offset, offset + 24)),
  };
  const stats = Thermal.evaluate(r, day);
  const [temperature, humidity] = day.hours;
  const blocks: Block[] = [];
  for (let h = 0; h < 24; h++) {
    let action = 'Away';
    if (Thermal.occupied(r, h)) {
      const dryEnough = humidity[h] < 65;
      const coolEnough = temperature[h] < r.temp - 1;
      if (coolEnough && dryEnough) action = 'Ventilation possible';
      else if (stats.hourly[h] > 0.001)
        action = `Cool to ${r.temp + (r.precool ? (h >= 11 && h < 14 ? -1.5 : h >= 14 && h < 18 ? 1 : 0) : 0)}°C`;
      else action = 'Standby';
    }
    const last = blocks.at(-1);
    if (last?.action === action) last.end++;
    else blocks.push({ action, start: h, end: h + 1 });
  }
  const period = live
    ? `Forecast for ${live.date}`
    : `${date.toLocaleDateString(arabic() ? 'ar-AE' : 'en-GB', { dateStyle: 'medium', timeZone: 'UTC' })} · Historical day`;
  const solar = stats.sunlight;
  const peak = Math.max(...solar);
  const high = solar.map((v, i) => (v >= 0.55 * peak ? i : -1)).filter((i) => i >= 0);
  return (
    <section id="schedule" className="panel below">
      <div className="row">
        <div>
          <h2>Cooling schedule</h2>
          <p className="sub">{`${data.name} · ${period}`}</p>
        </div>
        <Action
          id="forecast"
          label={live ? 'Refresh forecast' : 'Use today’s weather'}
          icon={CloudSun}
          onClick={() => void requestForecast()}
        />
      </div>
      <div className="day-grid">
        {blocks.map((block) => {
          const temps = temperature.slice(block.start, block.end);
          const weather =
            temps.length === 1
              ? `${fmt(temps[0], 1)}°C`
              : `${fmt(Math.min(...temps), 1)}–${fmt(Math.max(...temps), 1)}°C`;
          const symbol = block.action === 'Away' ? Moon : block.action.startsWith('Cool') ? Snowflake : Wind;
          return (
            <div className="day-box" key={block.start}>
              <span>{`${clock(block.start)} – ${block.end === 24 ? '24:00' : clock(block.end)}`}</span>
              <strong>
                <Icon icon={symbol} />
                {` ${block.action === 'Away' ? 'Outside schedule' : block.action}`}
              </strong>
              <span>{`Outside ${weather}`}</span>
            </div>
          );
        })}
      </div>
      <p className="sub">
        {`${peak > 1 ? `Use shade on the ${Thermal.directions[r.facing].toLowerCase()} window from ${clock(high[0])} to ${clock(high.at(-1)! + 1)} to cover the strongest sunlight. ` : ''}Ventilation suggestions depend on outdoor temperature and humidity. Check dust and air quality before opening windows.`}
      </p>
      <div id="weather-status" role="status">
        {status.version === version ? status.text : ''}
      </div>
    </section>
  );
}
