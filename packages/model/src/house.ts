import * as T from './thermal';
import type { Climate, Room } from '@riwaq/shared';
import * as P from './planning';
type Entry = {
  plan: Room;
  base?: Room;
  side?: number;
  reconstruction?: {
    // Detected objects keep the frame they came from. A suggested AC has no source frame.
    objects: { label: string; source?: number; angle?: number; x?: number }[];
    views?: { angle: number }[];
  };
};
interface Link {
  a: number;
  b: number;
  x: number;
  z: number;
  width: number;
  side: number;
}
interface Space {
  i: number;
  r: Room;
  w: number;
  d: number;
  x: number;
  z: number;
  shared: number[];
  partitionWatts: number;
  openings: (Link & { other: number })[];
  side?: number;
  parent?: number;
  inferred?: boolean;
}
const directions = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];
function layout(entries: Entry[], field: 'plan' | 'base' = 'plan') {
  const spaces: Space[] = [],
    links: Link[] = [];
  for (const [index, entry] of entries.entries()) {
    const r = entry[field] ?? entry.plan,
      odd = r.facing % 2;
    const room: Space = {
      i: index,
      r,
      w: odd ? r.depth : r.width,
      d: odd ? r.width : r.depth,
      x: 0,
      z: 0,
      shared: [0, 0, 0, 0],
      partitionWatts: 0,
      openings: [],
    };
    if (index) {
      const prev = entries[index - 1],
        prior = spaces[index - 1];
      const exit = prev.reconstruction?.objects
        .filter((o) => o.label === 'Door')
        .sort((a, b) => (b.source ?? -1) - (a.source ?? -1))[0];
      const heading = exit?.angle ?? prev.reconstruction?.views?.at(-1)?.angle;
      const preferred = entry.side ?? (heading == null ? 1 : (Math.round(heading / 90) + prior.r.facing) % 4);
      let placed = false;
      for (const from of [...spaces].reverse()) {
        for (const k of [0, 1, 3, 2]) {
          const side = (preferred + k) % 4,
            [dx, dz] = directions[side];
          const x = from.x + (dx * (from.w + room.w)) / 2,
            z = from.z + (dz * (from.d + room.d)) / 2;
          if (
            spaces.some(
              (a) =>
                Math.abs(x - a.x) < (a.w + room.w) / 2 - 0.001 &&
                Math.abs(z - a.z) < (a.d + room.d) / 2 - 0.001,
            )
          )
            continue;
          room.x = x;
          room.z = z;
          room.side = side;
          room.parent = from.i;
          room.inferred = entry.side === undefined && heading != null && k === 0 && from === prior;
          const span = dx ? Math.min(from.d, room.d) : Math.min(from.w, room.w);
          const offset =
            exit && room.inferred
              ? Math.max(-0.34, Math.min(0.34, (exit.x ?? 0.5) - 0.5)) * Math.max(0, span - 1)
              : 0;
          const door = {
            a: from.i,
            b: index,
            x: from.x + (dx * from.w) / 2 - dz * offset,
            z: from.z + (dz * from.d) / 2 + dx * offset,
            width: Math.min(1, span * 0.82),
            side,
          };
          links.push(door);
          from.openings.push({ ...door, other: index });
          room.openings.push({ ...door, side: (side + 2) % 4, other: from.i });
          placed = true;
          break;
        }
        if (placed) break;
      }
    }
    // Count every common wall once, including neighbours added later.
    for (const a of spaces) {
      const dx = room.x - a.x,
        dz = room.z - a.z;
      const overlapX =
        Math.min(room.x + room.w / 2, a.x + a.w / 2) - Math.max(room.x - room.w / 2, a.x - a.w / 2);
      const overlapZ =
        Math.min(room.z + room.d / 2, a.z + a.d / 2) - Math.max(room.z - room.d / 2, a.z - a.d / 2);
      const span = Math.abs(overlapX) < 0.001 ? overlapZ : Math.abs(overlapZ) < 0.001 ? overlapX : 0;
      if (span <= 0.001) continue;
      const side = overlapX < 0.001 ? (dx > 0 ? 1 : 3) : dz > 0 ? 2 : 0;
      const area = span * Math.min(r.height, a.r.height);
      a.shared[(side - a.r.facing + 4) % 4] += area;
      room.shared[(side + 2 - r.facing + 4) % 4] += area;
      const flow = 1.6 * area * (r.temp - a.r.temp);
      a.partitionWatts += flow;
      room.partitionWatts -= flow;
    }
    spaces.push(room);
  }
  return { spaces, links };
}
function evaluate(entries: Entry[], field: 'plan' | 'base', city: Climate) {
  const { spaces, links } = layout(entries, field);
  const plans = spaces.map(({ r, shared, partitionWatts }) =>
    T.evaluate({ ...r, shared, partitionWatts }, city),
  );
  return { spaces, links, plans, total: P.sumStats(plans) };
}
export { layout, evaluate, directions };
