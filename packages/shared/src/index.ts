import { z } from 'zod';
export * from './constants';

export const modelVersion = '2024.1';
export const hour = z.number().int().min(0).max(23);
const name = z.string().trim().min(1).max(45);
const flag = z.boolean().optional();
const percent = z.number().min(0).max(100);
const nonnegative = z.number().nonnegative().max(1e12);
export const roomFields = z.object({
  name,
  width: z.number().min(1).max(40),
  depth: z.number().min(1).max(40),
  height: z.number().min(2).max(8),
  glass: nonnegative.max(320),
  facing: z.number().int().min(0).max(3),
  people: z.number().int().min(0).max(200),
  exposed: z.number().int().min(1).max(4),
  top: z.boolean(),
  start: hour,
  end: hour,
  temp: z.number().min(18).max(30),
  glazing: z.enum(['single', 'double', 'lowe']),
  wall: z.enum(['block', 'standard', 'insulated']),
  shade: z.boolean(),
  fan: z.boolean(),
  inverter: z.boolean(),
  equipment: nonnegative.max(20000),
  existing: nonnegative.max(1e6),
  cop: z.number().min(1).max(6),
  filter: z.enum(['clean', 'dusty', 'blocked']).optional(),
  age: nonnegative.max(60).optional(),
  service: nonnegative.max(240).optional(),
  calibration: z.number().min(0.2).max(5).optional(),
  floors: z.number().int().min(1).max(100).optional(),
  ratios: z.array(percent).length(4).optional(),
  obstruction: percent.optional(),
  ach: nonnegative.max(20).optional(),
  screen: flag,
  arcade: flag,
  court: flag,
  thick: flag,
  future: flag,
  tower: flag,
  night: flag,
  precool: flag,
  coolRoof: flag,
});
export const Room = roomFields.refine((r) => r.glass <= r.width * r.height + 0.0001, {
  path: ['glass'],
  message: 'Window area exceeds the main wall.',
});
export type Room = z.infer<typeof Room> & { shared?: number[]; partitionWatts?: number };
export interface Climate {
  name: string;
  lat: number;
  lon: number;
  offset: number;
  hours: number[][];
  firstDay?: number;
}
export const preset = z.enum(['liwa', 'mirfa', 'dhanna', 'zayed', 'abu', 'alain', 'dubai', 'sharjah']);
export const Settings = z.object({
  tariff: nonnegative.max(100),
  carbon: nonnegative.max(100).optional(),
  rate: z.enum(['flat', 'nationalFlat', 'nationalVilla', 'expatFlat', 'expatVilla']).optional(),
  otherDaily: nonnegative.optional(),
  prices: z.record(z.string().max(30), nonnegative).optional(),
});
export type Settings = z.infer<typeof Settings>;
export const Home = z.object({
  name,
  place: preset.default('liwa'),
  settings: Settings.default({ tariff: 0.27, carbon: 0.3 }),
});
export type Home = z.infer<typeof Home>;
export const Scenario = z.object({ kind: z.enum(['baseline', 'plan', 'alternative']), settings: Room });
export type Scenario = z.infer<typeof Scenario>;
export const Bill = z
  .object({
    periodStart: z.iso.date(),
    periodEnd: z.iso.date(),
    kwh: nonnegative,
    amountAed: nonnegative,
    source: z.enum(['manual', 'ocr']),
  })
  .refine((b) => b.periodEnd >= b.periodStart);
export type Bill = z.infer<typeof Bill>;
export const MeterReading = z.object({ readAt: z.iso.datetime(), kwhTotal: nonnegative });
export type MeterReading = z.infer<typeof MeterReading>;
export const providerId = z.enum(['anthropic', 'openai', 'google']);
export const ChatMessage = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(1500),
});
export type ChatMessage = z.infer<typeof ChatMessage>;
export const chatRequest = z.object({
  roomId: z.uuid(),
  message: ChatMessage.shape.content,
  history: z.boolean().default(false),
  locale: z.enum(['en', 'ar']).default('en'),
});
export const accountEmail = z.object({ email: z.email().max(254).toLowerCase() });
export const passwordCredentials = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_][a-z0-9_.-]{2,31}$/),
  password: z.string().min(10).max(128),
});
export const profileUpdate = z.object({
  displayName: z
    .string()
    .trim()
    .max(40)
    .regex(/^[^\p{C}]*$/u)
    .nullable(),
});
export const verifyCode = accountEmail.extend({ code: z.string().regex(/^\d{6}$/) });
export const roomRecord = z.object({
  id: z.uuid(),
  base: Room,
  plan: Room,
  side: z.int().min(0).max(3).optional(),
});
const design = Room.and(z.object({ vegetation: z.number().min(0).max(100).optional() }));
const reading = z.object({
  month: z.int().min(0).max(11),
  year: z.int().min(1900).max(2200),
  energy: z.number().nonnegative(),
  stage: z.enum(['before', 'after']),
});
const colour = z.int().min(0).max(0xffffff);
/**
 * One detected object of a scanned room, as numbers and a label only. Unknown keys are
 * stripped, so image crops and other photo data can never reach the account.
 */
export const twinObject = z.object({
  label: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[\p{L}\p{N} ._-]+$/u),
  angle: z.number().min(-1080).max(1080),
  size: z.number().min(0).max(2),
  radius: z.number().min(0).max(1).optional(),
  scale: z.number().min(0.1).max(5).optional(),
  color: colour.optional(),
  bounds: z.tuple([z.number(), z.number(), z.number(), z.number()]).optional(),
  position: z.tuple([z.number().min(-1).max(2), z.number().min(-1).max(2)]).optional(),
});
/** The image-free 3D twin of a scanned room: layout, colours and scan metadata, never pixels. */
export const twin = z.object({
  objects: z.array(twinObject).max(80),
  finishes: z.object({ wall: colour.optional(), floor: colour.optional() }).optional(),
  turn: z.number().min(-1).max(1).optional(),
  count: z.int().min(0).max(1000).optional(),
  confirmed: z.boolean().optional(),
});
export type Twin = z.infer<typeof twin>;
export const workspace = z.object({
  active: z.int().min(0).max(99),
  period: z.enum(['year', 'month', 'day']),
  lab: z
    .object({
      base: design,
      plan: design,
      place: preset,
      saved: z.array(z.object({ name, plan: design })).max(100),
      checked: z.boolean().optional(),
    })
    .optional(),
  readings: z.record(z.uuid(), z.array(reading).max(120)).optional(),
  twins: z.record(z.uuid(), twin).optional(),
});
export type Workspace = z.infer<typeof workspace>;
export const project = Home.extend({
  rooms: z.array(roomRecord).min(1).max(100),
  workspace: workspace.optional(),
});
export type Project = z.infer<typeof project>;
export const change = z.object({ id: z.uuid(), version: z.int().min(0), data: project });
export type Change = z.infer<typeof change>;
export const syncRequest = z.object({ changes: z.array(change).max(20) });
export const schedule = z.object({
  start: hour,
  end: hour,
  temp: roomFields.shape.temp,
  precool: z.boolean(),
  offset: z.number().min(-12).max(14),
});
export type Schedule = z.infer<typeof schedule>;
export const providerSettings = z.object({
  key: z.string().trim().min(12).max(500),
  model: z.string().regex(/^[\w.:-]{1,100}$/),
});
export const coordinates = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) });
export function cell(lat: number, lon: number) {
  return lat.toFixed(2) + ',' + lon.toFixed(2);
}
export const jobQueue = 'riwaq';
