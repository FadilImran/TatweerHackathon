import { fields, loadWeather, type Weather } from './index';
export async function fetchWeather(cell: string, archive = false) {
  const [lat, lon] = cell.split(',');
  const q = new URLSearchParams({
    latitude: lat,
    longitude: lon,
    timezone: 'auto',
    hourly: fields.join(','),
  });
  if (archive) {
    q.set('start_date', '2024-01-01');
    q.set('end_date', '2024-12-31');
  } else q.set('forecast_days', '1');
  const url = archive
    ? 'https://archive-api.open-meteo.com/v1/archive'
    : 'https://api.open-meteo.com/v1/forecast';
  const response = await fetch(url + '?' + q, { signal: AbortSignal.timeout(14000) });
  if (!response.ok) throw Error('Weather unavailable');
  const data = (await response.json()) as Weather;
  loadWeather(data, archive ? 366 : 1, cell);
  return data;
}
