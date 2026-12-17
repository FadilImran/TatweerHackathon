import { useMemo } from 'react';
import qrcode from 'qrcode-generator';

/** The public camera route. Never include the project's hash, query, media or coordinates. */
export const recorderHref = () =>
  (location.protocol === 'https:'
    ? new URL(import.meta.env.BASE_URL, location.href).href
    : 'https://fadilimran.github.io/TatweerHackathon/') + '#record';

/** Same SVG as qrcode-generator's `createSvgTag({ scalable: true, margin, cellSize })`, as React. */
export function QrCode({
  text,
  margin = 8,
  cellSize = 2,
}: {
  text: string;
  margin?: number;
  cellSize?: number;
}) {
  const { size, d } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const count = qr.getModuleCount();
    const cell = `l${cellSize},0 0,${cellSize} -${cellSize},0 0,-${cellSize}z `;
    let path = '';
    for (let r = 0; r < count; r++)
      for (let c = 0; c < count; c++)
        if (qr.isDark(r, c)) path += `M${c * cellSize + margin},${r * cellSize + margin}${cell}`;
    return { size: count * cellSize + margin * 2, d: path };
  }, [text, margin, cellSize]);
  return (
    <svg
      version="1.1"
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${size} ${size}`}
      preserveAspectRatio="xMinYMin meet"
    >
      <rect width="100%" height="100%" fill="white" />
      <path d={d} stroke="transparent" fill="black" />
    </svg>
  );
}
