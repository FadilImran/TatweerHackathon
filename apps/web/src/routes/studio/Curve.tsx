import { clock, digits, fmt } from '../../app/format';
import type { City, Stats } from '../../app/store';

/** Average daily cooling electricity per hour, plan against baseline. */
export function Curve({ summary, base, place }: { summary: Stats; base: Stats; place: City }) {
  const max = Math.max(0.1, ...summary.hourly, ...base.hourly) * 1.12;
  const path = (values: number[]) =>
    values.map((v, i) => `${i ? 'L' : 'M'}${44 + i * 23.7},${152 - (133 * v) / max}`).join(' ');
  const plan = path(summary.hourly);
  return (
    <div id="curve">
      <svg
        viewBox="0 0 612 186"
        role="img"
        aria-label={`Average daily cooling electricity per hour in kWh. Peak load at ${clock(summary.peakHour)}.`}
      >
        <defs>
          <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#9adccd" stopOpacity=".65" />
            <stop offset="1" stopColor="#9adccd" stopOpacity=".04" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <text x="32" y={156 - t * 133} textAnchor="end">
              {fmt(max * t, 2)}
            </text>
            <path stroke="#e5e9e6" d={`M41 ${152 - t * 133}H594`} />
          </g>
        ))}
        <path fill="url(#fill)" d={`${plan} L589 152H44Z`} />
        <path fill="none" stroke="#a5a69d" strokeWidth="2" strokeDasharray="5,5" d={path(base.hourly)} />
        <path fill="none" stroke="#0f8070" strokeLinejoin="round" strokeWidth="3" d={plan} />
        {[0, 4, 8, 12, 16, 20, 23].map((h) => (
          <text key={h} x={h * 23.7 + 44} y="177" textAnchor="middle">
            {clock(h)}
          </text>
        ))}
        {summary.hourly.map((v, i) => (
          <rect key={i} x={32 + i * 23.7} y="15" width="23.7" height="140" fill="transparent">
            <title>{`${clock(i)} · ${digits(v)} kWh plan · ${digits(base.hourly[i])} kWh baseline`}</title>
          </rect>
        ))}
      </svg>
      <p className="sub">{`Mean kWh per hour across 2024 · ${place.name} local time`}</p>
    </div>
  );
}
