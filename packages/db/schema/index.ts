import {
  pgTable,
  uuid,
  text,
  timestamp,
  integer,
  real,
  doublePrecision,
  boolean,
  date,
  jsonb,
  primaryKey,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type { Room, Home, Schedule, Workspace } from '@riwaq/shared';
const id = () => uuid().defaultRandom().primaryKey();
const at = () => timestamp({ withTimezone: true }).defaultNow().notNull();
const expires = () => timestamp({ withTimezone: true }).notNull();
export const users = pgTable('users', {
  id: id(),
  email: text().unique(),
  displayName: text(),
  authProvider: text().default('otp').notNull(),
  locale: text().default('en').notNull(),
  role: text().default('resident').notNull(),
  createdAt: at(),
});
const userId = () =>
  uuid()
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' });
export const passwords = pgTable('password_credentials', {
  username: text().primaryKey(),
  userId: userId().unique(),
  passwordHash: text().notNull(),
});
export const sessions = pgTable('sessions', {
  hash: text().primaryKey(),
  userId: userId(),
  expiresAt: expires(),
});
export const codes = pgTable('otp_codes', {
  email: text().primaryKey(),
  hash: text().notNull(),
  attempts: integer().default(0).notNull(),
  expiresAt: expires(),
});
export const tariffs = pgTable('tariffs', {
  id: text().primaryKey(),
  utility: text().notNull(),
  customerType: text().notNull(),
  tiers: jsonb().notNull(),
  validFrom: date().notNull(),
});
export const upgradeCosts = pgTable('upgrade_costs', {
  id: text().primaryKey(),
  unit: text().notNull(),
  costLow: real().notNull(),
  costHigh: real().notNull(),
  region: text().notNull(),
  validFrom: date().notNull(),
});
export const locations = pgTable('locations', {
  id: text().primaryKey(),
  name: text().notNull(),
  lat: doublePrecision().notNull(),
  lon: doublePrecision().notNull(),
});
export const homes = pgTable('homes', {
  id: id(),
  ownerId: userId(),
  name: text().notNull(),
  place: text().$type<Home['place']>().notNull(),
  settings: jsonb().$type<Home['settings']>().notNull(),
  workspace: jsonb().$type<Workspace>(),
  version: integer().default(1).notNull(),
  updatedAt: at(),
});
const homeId = () =>
  uuid()
    .notNull()
    .references(() => homes.id, { onDelete: 'cascade' });
export const rooms = pgTable('rooms', {
  id: id(),
  homeId: homeId(),
  plan: jsonb().$type<Room>().notNull(),
  base: jsonb().$type<Room>().notNull(),
  side: integer(),
  position: integer().default(0).notNull(),
});
const roomId = () =>
  uuid()
    .notNull()
    .references(() => rooms.id, { onDelete: 'cascade' });
export const scenarios = pgTable('scenarios', {
  id: id(),
  roomId: roomId(),
  kind: text().notNull(),
  settings: jsonb().$type<Room>().notNull(),
  results: jsonb(),
  modelVersion: text().notNull(),
});
export const designProjects = pgTable('design_projects', {
  id: id(),
  ownerId: userId(),
  place: text(),
  inputs: jsonb().notNull(),
  alternatives: jsonb(),
});
export const scans = pgTable('scans', {
  id: id(),
  roomId: roomId(),
  storageKey: text().unique().notNull(),
  frameCount: integer().notNull(),
  consentAt: at(),
  expiresAt: expires(),
});
export const bills = pgTable(
  'bills',
  {
    id: id(),
    homeId: homeId(),
    periodStart: date().notNull(),
    periodEnd: date().notNull(),
    kwh: doublePrecision().notNull(),
    amountAed: doublePrecision().notNull(),
    source: text().notNull(),
  },
  (t) => [uniqueIndex('home_period').on(t.homeId, t.periodStart, t.periodEnd)],
);
export const devices = pgTable('devices', {
  id: id(),
  homeId: homeId(),
  kind: text().default('bridge').notNull(),
  publicKey: text().unique(),
  pairHash: text().unique(),
  expiresAt: expires(),
  lastSeenAt: timestamp({ withTimezone: true }),
  capabilities: jsonb(),
});
const deviceId = () =>
  uuid()
    .notNull()
    .references(() => devices.id, { onDelete: 'cascade' });
export const schedules = pgTable('automation_schedules', {
  deviceId: deviceId().primaryKey(),
  config: jsonb().$type<Schedule>().notNull(),
  active: boolean().notNull(),
});
export const meterReadings = pgTable(
  'meter_readings',
  { deviceId: deviceId(), readAt: at(), kwhTotal: doublePrecision().notNull() },
  (t) => [primaryKey({ columns: [t.deviceId, t.readAt] })],
);
export const pushSubscriptions = pgTable('push_subscriptions', {
  id: id(),
  userId: userId().unique(),
  roomId: roomId(),
  encrypted: text().notNull(),
  coachHour: integer().notNull(),
  billDay: integer(),
  lastCoach: date(),
  lastBill: date(),
});
export const credentials = pgTable('ai_provider_credentials', {
  provider: text().primaryKey(),
  encryptedKey: text().notNull(),
  lastFour: text().notNull(),
  model: text().notNull(),
  createdBy: userId(),
  verifiedAt: at(),
});
export const conversations = pgTable('chat_conversations', {
  id: id(),
  userId: userId(),
  provider: text().notNull(),
  model: text().notNull(),
  tokensIn: integer().notNull(),
  tokensOut: integer().notNull(),
  latency: integer().notNull(),
  tools: jsonb().notNull(),
  createdAt: at(),
});
export const messages = pgTable('chat_messages', {
  id: id(),
  conversationId: uuid()
    .references(() => conversations.id, { onDelete: 'cascade' })
    .notNull(),
  role: text().notNull(),
  content: text().notNull(),
  createdAt: at(),
});
export const consents = pgTable('consents', {
  id: id(),
  userId: userId(),
  purpose: text().notNull(),
  grantedAt: at(),
  withdrawnAt: timestamp({ withTimezone: true }),
});
export const analytics = pgTable(
  'analytics_rollups',
  {
    cell: text().notNull(),
    period: date().notNull(),
    homes: integer().notNull(),
    kwhSaved: doublePrecision().notNull(),
    peakKwReduced: doublePrecision().notNull(),
    co2Avoided: doublePrecision().notNull(),
  },
  (t) => [primaryKey({ columns: [t.cell, t.period] })],
);
export const reports = pgTable('reports', {
  id: id(),
  homeId: homeId(),
  status: text().default('queued').notNull(),
  content: text(),
  storageKey: text(),
  expiresAt: expires(),
});
export const weatherArchive = pgTable('weather_archive', {
  cell: text().primaryKey(),
  data: jsonb().notNull(),
});
