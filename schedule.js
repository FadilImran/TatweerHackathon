'use strict';
window.createSchedule = function ({
  room,
  city,
  evaluate,
  $,
  esc,
  action,
  clock,
  fmt,
  directions,
  drawIcons,
  icon,
}) {
  const forecast = new Map();
  function dayPlan() {
    const r = room(),
      data = city(),
      live = forecast.get(data);
    const month = new Date().getMonth();
    const today = new Date();
    const date = new Date(Date.UTC(2024, month, today.getDate()));
    const firstDay = 1 + (date.getTime() - Date.UTC(2024, 0, 1)) / 86400000;
    const offset = (firstDay - 1) * 24;
    const day = live || { ...data, firstDay, hours: data.hours.map((arr) => arr.slice(offset, offset + 24)) };
    const stats = evaluate(r, day);
    const [temperature, humidity] = day.hours;
    const blocks = [];
    for (let h = 0; h < 24; h++) {
      let action = 'Away';
      if (Thermal.occupied(r, h)) {
        const dryEnough = humidity[h] < 65;
        const coolEnough = temperature[h] < r.temp - 1;
        if (coolEnough && dryEnough) action = 'Ventilation possible';
        else if (stats.hourly[h] > 0.001)
          action =
            'Cool to ' +
            (r.temp + (r.precool ? (h >= 11 && h < 14 ? -1.5 : h >= 14 && h < 18 ? 1 : 0) : 0)) +
            '°C';
        else action = 'Standby';
      }
      const last = blocks.at(-1);
      if (last?.action === action) last.end++;
      else blocks.push({ action, start: h, end: h + 1 });
    }
    const period = live
      ? `Forecast for ${live.date}`
      : date.toLocaleDateString(document.documentElement.lang === 'ar' ? 'ar-AE' : 'en-GB', {
          dateStyle: 'medium',
          timeZone: 'UTC',
        }) + ' · Historical day';
    const solar = stats.sunlight;
    const peak = Math.max(...solar);
    const high = solar.map((v, i) => (v >= 0.55 * peak ? i : -1)).filter((i) => i >= 0);
    $('schedule').innerHTML = `<div class="row"><div><h2>Cooling schedule</h2>
      <p class="sub">${esc(data.name)} · ${period}</p></div>
      ${action('forecast', live ? 'Refresh forecast' : 'Use today’s weather', 'cloud-sun', 'btn')}</div>
      <div class="day-grid">${blocks
        .map((block) => {
          const temps = temperature.slice(block.start, block.end);
          const weather =
            temps.length === 1
              ? `${fmt(temps[0], 1)}°C`
              : `${fmt(Math.min(...temps), 1)}–${fmt(Math.max(...temps), 1)}°C`;
          const symbol =
            block.action === 'Away' ? 'moon' : block.action.startsWith('Cool') ? 'snowflake' : 'wind';
          return `<div class="day-box"><span>${clock(block.start)} – ${block.end === 24 ? '24:00' : clock(block.end)}</span><strong>${icon(symbol)} ${block.action === 'Away' ? 'Outside schedule' : block.action}</strong><span>Outside ${weather}</span></div>`;
        })
        .join('')}</div>
      <p class="sub">${peak > 1 ? `Use shade on the ${directions[r.facing].toLowerCase()} window from ${clock(high[0])} to ${clock(high.at(-1) + 1)} to cover the strongest sunlight. ` : ''}Ventilation suggestions depend on outdoor temperature and humidity. Check dust and air quality before opening windows.</p>
      <div id="weather-status" role="status"></div>`;
  }
  async function requestForecast() {
    const place = city();
    const status = $('weather-status');
    status.textContent = 'Fetching today’s local forecast…';
    const params = new URLSearchParams({
      latitude: place.lat,
      longitude: place.lon,
      forecast_days: 1,
      timezone: 'auto',
      hourly: 'temperature_2m,relative_humidity_2m,direct_normal_irradiance,diffuse_radiation',
    });
    try {
      const response = await fetch('https://api.open-meteo.com/v1/forecast?' + params, {
        signal: AbortSignal.timeout(12000),
      });
      const data = await response.json();
      const fields = params
        .get('hourly')
        .split(',')
        .map((k) => data.hourly[k]);
      if (!fields.every((a) => a.length === 24 && a.every(Number.isFinite)))
        throw new Error('Incomplete weather');
      const date = data.hourly.time[0].slice(0, 10);
      const firstDay = 1 + (Date.parse(date) - Date.parse(date.slice(0, 4) + '-01-01')) / 86400000;
      forecast.set(place, {
        ...place,
        firstDay,
        date,
        hours: fields,
        offset: data.utc_offset_seconds / 3600,
      });
      if (place === city() && $('schedule')) {
        dayPlan();
        drawIcons();
      }
    } catch {
      if (place === city() && $('weather-status'))
        $('weather-status').textContent = 'Forecast unavailable. Showing the last available schedule.';
    }
  }
  return { dayPlan, requestForecast, forecast };
};
