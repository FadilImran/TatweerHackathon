import { Thermal } from '@riwaq/model';
import type { Room } from '@riwaq/shared';
import { fmt } from '../../app/format';
import { city, evaluate } from '../../app/store';

/** Room floor plan with window, shading and suggested AC zones. */
export function FloorPlan({ r }: { r: Room }) {
  const unit = Thermal.equipment(evaluate(r, city()).peak);
  const scale = Math.min(390 / Math.max(r.width, r.depth), 245 / Math.min(r.width, r.depth));
  const w = r.width * scale,
    h = r.depth * scale;
  const rotation = r.facing * 90;
  const length = (r.glass / (r.height * r.width)) * w;
  const edge = Math.min(285 / Math.max(r.width, r.depth) / scale, 1);
  const wallCount = Math.min(6, unit.count);
  return (
    <svg
      viewBox="0 0 600 404"
      role="img"
      aria-label={`Plan, ${r.width} by ${r.depth} metres, main wall facing ${Thermal.directions[r.facing]}`}
    >
      <g transform={`translate(300,204) scale(${edge}) rotate(${rotation})`}>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} stroke="#42615d" strokeWidth="7" fill="#fffefa" />
        {length ? (
          <>
            <path d={`M${-length / 2},${-h / 2}h${length}`} stroke="#e6934f" strokeWidth="8" />
            <path d={`M${-length / 2},${-h / 2 + 6}h${length}`} stroke="#e6934f" strokeWidth="2" />
          </>
        ) : null}
        {length && r.shade ? (
          <path
            d={`M${-length / 2},${-h / 2 - 13}h${length}`}
            stroke="#9c754f"
            strokeDasharray="5,2"
            strokeWidth="5"
          />
        ) : null}
        {Array.from({ length: wallCount }, (_, i) => {
          const x = ((i + 1) * w) / (wallCount + 1) - w / 2;
          const width = Math.min(48, (w / (wallCount + 1)) * 0.75);
          return (
            <g key={i} transform={`translate(${x} ${h / 2 - 9})`}>
              <rect x={-width / 2} y="-6" rx="3" width={width} height="11" fill="#228c7e" />
              <path
                d={`M0 -10v-${Math.min(h * 0.33, 55)}m-5 6 5-6 5 6`}
                stroke="#228c7e"
                strokeWidth="2"
                fill="none"
              />
            </g>
          );
        })}
        <g fill="#40635e" fontSize="16" textAnchor="middle">
          <text x="0" y={-h / 2 - 24} transform={`rotate(${rotation === 180 ? 180 : 0} 0 ${-h / 2 - 24})`}>
            {`${r.width} m`}
          </text>
          <text transform={`translate(${-w / 2 - 19},0) rotate(${rotation === 270 ? 90 : -90})`}>
            {`${r.depth} m`}
          </text>
        </g>
      </g>
      <text x="300" y="209" fontSize="18" textAnchor="middle" fontWeight="650" fill="#274d47">
        {`${fmt(r.width * r.depth, 1)} m²`}
      </text>
      <g fontSize="13" fill="#54706b">
        <rect x="197" y="379" width="16" height="6" fill="#e6934f" />
        <text x="220" y="387">
          Window
        </text>
        <rect x="310" y="379" width="16" height="6" fill="#228c7e" />
        <text x="333" y="387">
          AC zone
        </text>
      </g>
    </svg>
  );
}
