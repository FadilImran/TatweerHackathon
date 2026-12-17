import { create } from 'zustand';
import type { ReactNode } from 'react';
import { Thermal } from '@riwaq/model';
import { cities as presets } from '@riwaq/climate';
import type { Climate, Room } from '@riwaq/shared';
import { persist, snapshot as accountSnapshot, useSync } from '../lib/sync';
import type { LocalProject, LocalRoom } from '../lib/db';
import type { Reconstruction as ScanReconstruction } from '../features/scan/types';
import type { SceneObject } from '../features/twin/scene';
import { defaultDesign, type Drawing, type Survey } from '../routes/design/designModel';

/**
 * Studio state.
 *
 * `project` is ONE long-lived mutable object: legacy feature modules (see app/legacy.tsx)
 * captured it at creation and mutate it in place, so its identity never changes. Every
 * change must go through `commit()` (re-render React) or `render()` (re-render and rebuild
 * the 3D view and legacy pages), usually after `save()` (persist for signed-in users).
 * `update(fn)` does mutate → save → commit in one call.
 */
export type Tab = 'studio' | 'rooms' | 'design';
export type City = Climate & {
  country?: string;
  requestedLat?: number;
  requestedLon?: number;
  proxy?: string;
  proxyKm?: number;
};
export type { SceneObject };
/** A scan reconstruction as kept on a room. Refine 3D can add objects that were never detected, so objects are scene objects. */
export type Reconstruction = Omit<ScanReconstruction, 'objects'> & { objects: SceneObject[] };
export type Entry = Omit<LocalRoom, 'reconstruction'> & {
  sample?: boolean;
  edited?: boolean;
  kept?: boolean;
  scanned?: boolean;
  reconstruction?: Reconstruction;
  image?: string;
  point?: number[] | null;
  acPoint?: number[] | null;
  confirmed?: boolean;
  aspect?: number;
  solar?: unknown;
};
export type Lab = NonNullable<LocalProject['lab']> & {
  locationMode?: string;
  site?: Survey | null;
  building?: Survey | null;
  drawing?: Drawing | null;
  independent?: boolean;
};
export type Project = Omit<LocalProject, 'rooms' | 'lab'> & {
  rooms: Entry[];
  lab: Lab;
  guide?: number;
  month?: number;
  locationMode?: string;
};
export type Stats = ReturnType<typeof Thermal.evaluate>;
export type DialogView = { key: number; title: string; body: ReactNode; container: HTMLElement };

type StudioState = {
  /** Bumped by commit(): every React view of the project re-renders. */
  version: number;
  /** Bumped by render(): the 3D view is rebuilt and legacy pages re-render. */
  renderSeq: number;
  tab: Tab;
  view: string;
  expanded: boolean;
  shadowHour: number;
  shadowDate: string;
  canUndo: boolean;
  toast: string;
  /** Latest Design Lab figures for the mobile impact bar. */
  impact?: { now: Stats; base: Stats };
  dialog: DialogView | null;
};

export const cities: Record<string, City> = { ...presets };
const starter = Thermal.baseRoom();
export const project: Project = {
  rooms: [{ base: starter, plan: { ...starter, temp: 24, shade: true, inverter: true }, sample: true }],
  active: 0,
  place: 'liwa',
  tariff: 0.27,
  carbon: 0.3,
  period: 'year',
  lab: { base: defaultDesign(), plan: defaultDesign(), place: 'liwa', site: null, building: null, saved: [] },
};
export const initialRooms: Entry[] = structuredClone(project.rooms);

export const useStudio = create<StudioState>(() => ({
  version: 0,
  renderSeq: 0,
  tab: 'studio',
  view: 'room',
  expanded: false,
  shadowHour: 16,
  shadowDate: new Date(Date.now() + (cities.liwa?.offset ?? 4) * 3600000).toISOString().slice(0, 10),
  canUndo: false,
  toast: '',
  dialog: null,
}));
const set = useStudio.setState;
export const studio = useStudio.getState;

export const current = () => project.rooms[project.active];
export const room = () => current().plan as Room;
export const placeKey = () => (studio().tab === 'design' ? project.lab.place : project.place);
export const city = (): City => cities[placeKey()] || cities.liwa;
export const target = () => (studio().tab === 'design' ? project.lab : current());
export const arabic = () => document.documentElement.lang === 'ar';

/** Re-render every React view of the project (the old `refresh()`). */
export function commit() {
  set((s) => ({ version: s.version + 1 }));
}
/** Re-render and rebuild the 3D view and the legacy pages (the old `render()`). */
export function render() {
  set((s) => ({ version: s.version + 1, renderSeq: s.renderSeq + 1 }));
}
/** Mutate the project, save it and re-render. */
export function update(change: (p: Project) => void, full = true) {
  change(project);
  save();
  if (full) render();
  else commit();
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function notify(message: string) {
  set({ toast: message });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => set({ toast: '' }), 4000);
}

export function presetFor(key: string | undefined) {
  if (key && Object.hasOwn(presets, key)) return key;
  const point = key ? cities[key] : undefined;
  if (!point) return 'liwa';
  return Object.entries(presets).sort(
    ([, a], [, b]) =>
      Math.hypot(a.lat - point.lat, a.lon - point.lon) - Math.hypot(b.lat - point.lat, b.lon - point.lon),
  )[0][0];
}
export function snapshot(name: string) {
  return accountSnapshot(
    project as unknown as LocalProject,
    name,
    presetFor(project.place),
    presetFor(project.lab?.place),
  );
}
export function save() {
  const { user, binding } = useSync.getState();
  if (!user || user.role === 'analyst') return;
  try {
    persist(snapshot(binding?.name ?? 'My home'));
  } catch {
    notify('Changes could not be saved. Check room and design settings.');
  }
}

type Undoable = { plan: unknown; base: unknown };
let undoState: [Undoable, unknown, unknown][] = [];
export function remember(entries: Undoable[] = [target() as Undoable]) {
  undoState = entries.map((e) => [e, structuredClone(e.plan), structuredClone(e.base)]);
  set({ canUndo: true });
}
export function clearUndo() {
  undoState = [];
  set({ canUndo: false });
}
/** Restores the last remembered entries. Returns false when there is nothing to undo. */
export function restoreUndo() {
  if (!undoState.length) return false;
  for (const [entry, plan, base] of undoState) {
    entry.plan = plan;
    entry.base = base;
  }
  clearUndo();
  return true;
}

const cache = new WeakMap<object, Map<string, Stats>>();
/** Thermal.evaluate with a small per-city cache, since rooms are mutated in place. */
export function evaluate(r: Room, place: Climate = city()): Stats {
  let byRoom = cache.get(place);
  if (!byRoom) cache.set(place, (byRoom = new Map()));
  const key = JSON.stringify(r);
  let stats = byRoom.get(key);
  if (!stats) {
    stats = Thermal.evaluate(r, place);
    if (byRoom.size > 40) byRoom.clear();
    byRoom.set(key, stats);
  }
  return stats;
}

/** Subscribe a component to project changes and return the project. */
export function useProject() {
  useStudio((s) => s.version);
  return project;
}
