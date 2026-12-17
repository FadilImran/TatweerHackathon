import { baseRoom, glazing, wallTypes } from '@riwaq/model';
import type { Room } from '@riwaq/shared';

type RangeKey =
  | 'width'
  | 'depth'
  | 'height'
  | 'glass'
  | 'people'
  | 'equipment'
  | 'exposed'
  | 'facing'
  | 'start'
  | 'end'
  | 'temp'
  | 'cop'
  | 'existing';
/** A room read from an untrusted source, before validation. */
type RoomInput = { readonly [key: string]: unknown };
/** Project-state fields that mark a room as holding scan imagery or positions. */
interface ScanFields {
  scanned?: unknown;
  reconstruction?: unknown;
  image?: unknown;
  point?: unknown;
  acPoint?: unknown;
  confirmed?: unknown;
}
/** A shared or imported room. Tariff and carbon are dropped (undefined) when outside their allowed range. */
export interface RoomTransfer {
  plan: Room;
  base: Room;
  place: string;
  tariff: number | undefined;
  carbon: number | undefined;
}
/** Accepted ranges for imported rates: AED per kWh and kg CO₂ per kWh. */
export const importLimits = { tariff: 99, carbon: 10 } as const;
function rate(value: unknown, max: number) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max
    ? value
    : undefined;
}
export interface ShareState {
  place: string;
  tariff: unknown;
  carbon?: unknown;
}

const ranges: Record<RangeKey, [number, number]> = {
  width: [1, 40],
  depth: [1, 40],
  height: [2, 8],
  glass: [0, 320],
  people: [0, 200],
  equipment: [0, 20000],
  exposed: [1, 4],
  facing: [0, 3],
  start: [0, 23],
  end: [0, 23],
  temp: [18, 30],
  cop: [1, 6],
  existing: [0, 1000000],
};
const labels: Record<RangeKey, string> = {
  width: 'Main wall width (m)',
  depth: 'Depth (m)',
  height: 'Ceiling height (m)',
  glass: 'Window area (m²)',
  people: 'People',
  equipment: 'Lights & devices (W)',
  exposed: 'Exterior walls',
  facing: 'Window faces',
  start: 'Cooling from',
  end: 'Cooling until',
  temp: 'Target (°C)',
  cop: 'Rated cooling COP',
  existing: 'Installed BTU/h',
};
function validateRoom(input: unknown): asserts input is Room {
  const r = input as RoomInput | null | undefined;
  if (!r || typeof r.name !== 'string' || !r.name.trim() || r.name.length > 45)
    throw new Error('Give the room a name of up to 45 characters.');
  for (const [key, [min, max]] of Object.entries(ranges) as [RangeKey, [number, number]][]) {
    // Number.isFinite rejects non-numbers, so the comparisons only see numbers.
    if (!Number.isFinite(r[key]) || (r[key] as number) < min || (r[key] as number) > max)
      throw new Error(`Check ${labels[key]} (${min}–${max}).`);
  }
  if (
    !['people', 'exposed', 'facing', 'start', 'end'].every((k) => Number.isInteger(r[k])) ||
    !['shade', 'inverter', 'fan', 'top'].every((k) => typeof r[k] === 'boolean') ||
    !Object.hasOwn(glazing, r.glazing as PropertyKey) ||
    !Object.hasOwn(wallTypes, r.wall as PropertyKey)
  ) {
    const field = (['people', 'exposed', 'facing', 'start', 'end'] as const).find(
      (k) => !Number.isInteger(r[k]),
    );
    throw new Error(
      field
        ? 'Enter a whole number for ' + labels[field]
        : !Object.hasOwn(glazing, r.glazing as PropertyKey)
          ? 'Check window glass.'
          : !Object.hasOwn(wallTypes, r.wall as PropertyKey)
            ? 'Check wall and roof type.'
            : 'Check the cooling switches.',
    );
  }
  const room = r as Pick<Room, 'glass' | 'width' | 'height'>;
  if (room.glass > room.width * room.height + 0.0001)
    throw new Error('Window area exceeds the width × height of the main wall.');
}
function withoutRoomScans<E extends ScanFields, S extends { rooms?: E[]; active: number }>(
  projectState: S,
  initialRooms: E[],
): Omit<S, 'rooms' | 'active'> & { rooms: E[]; active: number } {
  // Scans are never stored: not in localStorage, IndexedDB or the account (only the image-free twin syncs).
  const activeRoom = projectState.rooms?.[projectState.active];
  const rooms = (projectState.rooms || []).filter(
    (entry) =>
      !entry.scanned &&
      !entry.reconstruction &&
      !entry.image &&
      !entry.point &&
      !entry.acPoint &&
      !entry.confirmed,
  );
  return {
    ...projectState,
    rooms: rooms.length ? rooms : structuredClone(initialRooms),
    active: Math.max(0, rooms.indexOf(activeRoom as E)),
  };
}
function importData(input: unknown): RoomTransfer {
  const data = input as RoomInput;
  function clean(r: unknown): Room {
    validateRoom(r);
    const out = Object.fromEntries(Object.keys(baseRoom()).map((k) => [k, r[k as keyof Room]])) as Room;
    for (const k of ['age', 'service', 'calibration'] as const) {
      const value = r[k];
      if (
        value != null &&
        Number.isFinite(value) &&
        value >= (k === 'calibration' ? 0.2 : 0) &&
        value <= (k === 'calibration' ? 5 : k === 'age' ? 60 : 240)
      )
        out[k] = value;
    }
    if (['clean', 'dusty', 'blocked'].includes(r.filter as string)) out.filter = r.filter;
    for (const k of ['coolRoof', 'precool'] as const) if (typeof r[k] === 'boolean') out[k] = r[k];
    return out;
  }
  return {
    plan: clean(data.plan),
    base: clean(data.base),
    place: String(data.place),
    tariff: rate(data.tariff, importLimits.tariff),
    carbon: rate(data.carbon, importLimits.carbon),
  };
}
function shareData(entry: object, state: ShareState): RoomTransfer {
  const place = state.place.startsWith('city') ? 'local-site' : state.place;
  return importData({ ...entry, place, tariff: state.tariff, carbon: state.carbon });
}
export { validateRoom, ranges, withoutRoomScans, importData, shareData };
