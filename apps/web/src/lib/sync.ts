import { create } from 'zustand';
import { project, preset, twin, twinObject, type Change, type Project, type Twin } from '@riwaq/shared';
import { api, type User } from './api';
import { preferences, queue, type LocalProject, type Binding } from './db';

export type SavedProject = { id: string; name: string; updatedAt: string };
type Studio = {
  snapshot: (name: string) => Project;
  reload: (data: Project) => void;
  reset: () => void;
};
type Status = {
  studio?: Studio;
  user?: User;
  binding?: Binding;
  conflict?: Change;
  status: string;
};
export const useSync = create<Status>(() => ({ status: '' }));
const set = useSync.setState;
const get = useSync.getState;
let work = Promise.resolve();
let sending: Promise<void> | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let switching = false;
let baseline: string | undefined;

type ScanParts = { objects?: unknown[]; finishes?: unknown; turn?: unknown; count?: unknown };
/**
 * The image-free 3D twin of a scanned room: detected objects as numbers and labels, wall and
 * floor colours and scan metadata. Photos, frames, crops and panoramas are never included;
 * the schema strips any other field, and objects that fail validation are skipped.
 */
export function twinOf(room: LocalProject['rooms'][number]): Twin | undefined {
  const rec = room.reconstruction as ScanParts | undefined;
  if (!rec) return undefined;
  const objects = (rec.objects ?? []).flatMap((o) => {
    const parsed = twinObject.safeParse(o);
    return parsed.success ? [parsed.data] : [];
  });
  const finishes = twin.shape.finishes.safeParse(rec.finishes);
  const parsed = twin.safeParse({
    objects,
    finishes: finishes.success ? finishes.data : undefined,
    turn: typeof rec.turn === 'number' ? rec.turn : undefined,
    count: typeof rec.count === 'number' ? rec.count : undefined,
    confirmed: room.confirmed,
  });
  return parsed.success ? parsed.data : undefined;
}

export function snapshot(state: LocalProject, name: string, place: string, designPlace: string) {
  const rooms = state.rooms.map((r) => {
    r.id ??= crypto.randomUUID();
    return { id: r.id, plan: r.plan, base: r.base, side: r.side };
  });
  return project.parse({
    name,
    place,
    settings: state,
    rooms,
    workspace: {
      active: state.active,
      period: state.period,
      lab: state.lab && { ...state.lab, place: preset.parse(designPlace) },
      readings: Object.fromEntries(
        state.rooms.filter((r) => r.readings?.length).map((r) => [r.id, r.readings]),
      ),
      twins: Object.fromEntries(
        state.rooms.flatMap((r) => {
          const t = twinOf(r);
          return t ? [[r.id, t]] : [];
        }),
      ),
    },
  });
}

export function persist(data: Project) {
  const { user, binding, studio } = get();
  if (!user || !studio || switching) return;
  const fingerprint = JSON.stringify(data);
  if (!binding && fingerprint === baseline) return;
  const next = binding ?? { owner: user.id, id: crypto.randomUUID(), name: data.name, version: 0 };
  if (!binding) set({ binding: next });
  work = work
    .then(async () => {
      const current = get().binding;
      if (current?.id !== next.id || get().user?.id !== next.owner) return;
      const existing = await queue.get(next.id);
      if (fingerprint === current.lastSnapshot && !existing) return;
      await queue.put({ ...current, data, stamp: crypto.randomUUID() });
      await preferences.put(current, user.id);
      set({ status: 'Saving…' });
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), 350);
    })
    .catch(() => set({ status: 'Could not queue changes. Keep this tab open and try saving again.' }));
}

export async function listProjects() {
  return api<SavedProject[]>('/homes');
}

export function flush() {
  if (sending) return sending;
  clearTimeout(timer);
  sending = (async () => {
    await work;
    const { user, binding, conflict } = get();
    if (!user || !binding || conflict || !navigator.onLine) return;
    try {
      const pending = await queue.get(binding.id);
      if (!pending || pending.owner !== user.id) return;
      const { id, data, version } = pending;
      const result = await api<{ saved: Change[]; conflicts: Change[] }>('/sync', 'POST', {
        changes: [{ id, data, version }],
      });
      if (get().binding?.id !== id || get().user?.id !== user.id) return;
      if (result.conflicts.length) {
        set({ conflict: result.conflicts[0], status: 'Changes on both devices' });
        return;
      }
      const updated = { ...binding, version: result.saved[0].version, lastSnapshot: JSON.stringify(data) };
      set({ binding: updated });
      await preferences.put(updated, user.id);
      await queue.db.transaction('rw', queue, async () => {
        const next = await queue.get(id);
        if (next?.stamp === pending.stamp) await queue.delete(id);
        else if (next) {
          await queue.update(id, { version: updated.version });
          timer = setTimeout(() => void flush(), 350);
        }
      });
      set({ status: 'Saved' });
    } catch {
      set({ status: 'Changes are queued on this device. Reconnect or sign in to save them.' });
    }
  })().finally(() => {
    sending = undefined;
  });
  return sending;
}

function showProject(remote: Change) {
  const { user, studio } = get();
  if (!user || !studio) return;
  const data = project.parse(remote.data);
  studio.reload(data);
  const binding = {
    owner: user.id,
    id: remote.id,
    version: remote.version,
    name: data.name,
    lastSnapshot: JSON.stringify(studio.snapshot(data.name)),
  };
  set({ binding, conflict: undefined, status: 'Saved' });
  return binding;
}

export async function activate(user: User) {
  const { studio } = get();
  if (!studio || get().user?.id === user.id) return;
  switching = true;
  try {
    const draft = studio.snapshot('My home');
    const changed = baseline !== undefined && baseline !== JSON.stringify(draft);
    set({ user, binding: undefined, conflict: undefined, status: '' });
    const remembered = await preferences.get(user.id);
    const pending = remembered && (await queue.get(remembered.id));
    if (pending?.owner === user.id) {
      studio.reload(pending.data);
      set({ binding: remembered, status: 'Changes queued' });
    } else {
      const homes = await listProjects();
      const current = homes.find((h) => h.id === remembered?.id) ?? homes[0];
      if (changed) {
        switching = false;
        persist(draft);
      } else if (current) {
        const binding = showProject(await api<Change>('/homes/' + current.id + '/snapshot'));
        if (binding) await preferences.put(binding, user.id);
      } else baseline = JSON.stringify(draft);
    }
  } catch {
    set({ status: 'Could not load saved projects. Try again in Account & sync.' });
  } finally {
    switching = false;
    // persist() skips edits while the account's projects load. Queue the current state now: it is
    // a no-op when nothing changed, or when it is the project that just loaded.
    persist(studio.snapshot(get().binding?.name ?? 'My home'));
    void flush();
  }
}

export function setStudio(studio: Studio) {
  baseline = JSON.stringify(studio.snapshot('My home'));
  set({ studio });
}

export async function openProject(id: string, useServer?: Change) {
  const { user, binding, studio } = get();
  if (!user || !studio || switching) return;
  switching = true;
  try {
    await flush();
    if (binding && (await queue.get(binding.id)) && !useServer)
      throw Error('Save or resolve current changes first.');
    const remote = useServer ?? (await api<Change>('/homes/' + id + '/snapshot'));
    const next = showProject(remote);
    if (useServer) await queue.delete(id);
    if (next) await preferences.put(next, user.id);
  } finally {
    switching = false;
  }
}

export async function keepMine() {
  const { binding, conflict, studio, user } = get();
  if (!binding || !conflict || !studio || !user) return;
  const rebased = { ...binding, version: conflict.version };
  set({ binding: rebased, conflict: undefined });
  persist(studio.snapshot(rebased.name));
  await flush();
}

export async function newProject(name: string) {
  const { studio, binding, user } = get();
  if (!studio || !user || switching) return;
  switching = true;
  try {
    await flush();
    if (binding && (await queue.get(binding.id))) throw Error('Save or resolve current changes first.');
    studio.reset();
    set({ binding: undefined, conflict: undefined, status: '' });
    baseline = undefined;
  } finally {
    switching = false;
  }
  persist(studio.snapshot(name));
  await flush();
}

export async function deleteProjects(ids?: string[]) {
  const { studio, binding, user } = get();
  if (!studio || !user || switching) return;
  switching = true;
  try {
    await flush();
    if (ids) {
      await api('/homes/delete-selected', 'POST', { ids });
      await queue.bulkDelete(ids);
    } else {
      await api('/homes', 'DELETE');
      await queue.filter((entry) => entry.owner === user.id).delete();
    }
    if (!ids || (binding && ids.includes(binding.id))) {
      await preferences.delete(user.id);
      studio.reset();
      baseline = JSON.stringify(studio.snapshot('My home'));
      set({ binding: undefined, conflict: undefined, status: '' });
    }
  } finally {
    switching = false;
  }
}

/**
 * Deletes the signed-in account and everything it owns on the server, clears this device's queued
 * edits and remembered project for it, and returns to the sign-in page.
 */
export async function deleteAccount(userId: string) {
  // Stop saving: queued edits must not recreate projects for the deleted account.
  switching = true;
  clearTimeout(timer);
  try {
    await api('/account', 'DELETE');
  } catch (error) {
    switching = false;
    throw error;
  }
  await queue.filter((entry) => entry.owner === userId).delete();
  await preferences.delete(userId);
  window.location.reload();
}

/** Saves any queued edits for this user, ends the server session and returns to the sign-in page. */
export async function signOut(userId: string) {
  if (get().user?.id === userId) await flush();
  await api('/auth/logout', 'POST');
  window.location.reload();
}

window.addEventListener('online', () => void flush());
window.addEventListener('focus', () => void flush());
