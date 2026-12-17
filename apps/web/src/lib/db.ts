import Dexie, { type Table } from 'dexie';
import type { Change, Room, Settings, Workspace } from '@riwaq/shared';
export type LocalRoom = {
  id?: string;
  plan: Room;
  base: Room;
  side?: number;
  scanned?: boolean;
  confirmed?: boolean | null;
  reconstruction?: unknown;
  image?: string;
  readings?: NonNullable<Workspace['readings']>[string];
};
export type LocalProject = Settings & {
  rooms: LocalRoom[];
  active: number;
  place: string;
  period: Workspace['period'];
  lab?: Omit<NonNullable<Workspace['lab']>, 'place'> & { place: string };
};
export type Binding = { owner: string; id: string; version: number; name: string; lastSnapshot?: string };
export type Pending = Change & { owner: string; stamp: string };
export const db = new Dexie('riwaq');
db.version(1).stores({ projects: '', weather: '', queue: 'id', preferences: '' });
export const queue: Table<Pending, string> = db.table('queue');
export const preferences: Table<Binding, string> = db.table('preferences');
