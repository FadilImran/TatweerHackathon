import * as Thermal from './thermal';
export function coachTip(
  place: { temp: number; facing: number; lat: number; lon: number; ar?: boolean },
  forecast: {
    utc_offset_seconds: number;
    hourly: {
      time: string[];
      temperature_2m: number[];
      relative_humidity_2m: number[];
      direct_normal_irradiance: number[];
    };
  },
) {
  const { temp, facing, ar } = place;
  const f = forecast.hourly,
    lat = place.lat,
    lon = place.lon,
    offset = forecast.utc_offset_seconds / 3600;
  const date = f.time[0].slice(0, 10),
    day = 1 + (Date.parse(date) - Date.parse(date.slice(0, 4) + '-01-01')) / 86400000;
  const hour = (i: number) => f.time[i].slice(11, 16);
  const night = f.temperature_2m.findIndex(
    (t, i) => i >= 19 && i <= 23 && t < temp - 1 && f.relative_humidity_2m[i] < 65,
  );
  const shade = f.direct_normal_irradiance.findIndex((dni, i) => {
    const s = Thermal.solarPosition({ lat, lon, offset }, day, i - 0.5);
    return s.up > 0 && dni * [s.north, s.east, -s.north, -s.east][facing] > 160;
  });
  const side = ar
    ? ['الشمالية', 'الشرقية', 'الجنوبية', 'الغربية'][facing]
    : Thermal.directions[facing].toLowerCase();
  return (
    [
      shade >= 0
        ? ar
          ? `أغلق الستائر ${side} بحلول ${hour(Math.max(shade - 1, 0))}.`
          : `Close the ${side} blinds by ${hour(Math.max(shade - 1, 0))}.`
        : '',
      night >= 0
        ? ar
          ? `إذا كان الهواء نقياً جرّب التهوية عند ${hour(night)}.`
          : `If the air is clean, try opening windows at ${hour(night)}.`
        : '',
    ]
      .filter(Boolean)
      .join(' ') ||
    (ar
      ? `أعلى حرارة متوقعة ${Math.max(...f.temperature_2m)}°م. اضبط المكيف على ${temp}°م أثناء الاستخدام.`
      : `High of ${Math.max(...f.temperature_2m)}°C. Aim for ${temp}°C when occupied.`)
  );
}
