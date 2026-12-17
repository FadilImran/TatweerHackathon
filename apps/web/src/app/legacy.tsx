/**
 * TEMPORARY BRIDGE to the feature modules that are not React yet (Phase 2 converts them,
 * Phase 3 deletes this file). Everything that still builds HTML strings, uses
 * `<i data-lucide>` icons, writes into the shared `<dialog id="modal">` or relies on the
 * global `data-action` click handler lives here and only here.
 *
 * Legacy modules created by `initLegacy()` and the `deps` they receive:
 *   createInsights   features/impact      → `legacy.insights`   (bar, open) — pulls in
 *                    routes/advisor, routes/bills, routes/connect, features/sunpath
 *   createAdvice     features/advice      → `legacy.advice`     (advice, acInfo)
 *   createSchedule   features/schedule    → `legacy.schedule`   (dayPlan, requestForecast)
 *   createSharing    features/sharing     → `legacy.sharing`    (share, previewImport)
 *   SitePicker       features/location    → `legacy.locations`  (open, automatic, label)
 *   RoomCamera       features/scan/capture→ `legacy.capture`    (recorder, largeCode, stop)
 *   roomsView        routes/rooms/render + features/house → rendered by <LegacyPage page="rooms">
 *   RiwaqInstall     lib/offline          → `legacy.install()`
 *
 * Bridge exports, who uses them, and what a converted (React) module should use instead:
 *   legacy                 commands, Layout, pages      → import the converted module directly
 *   initLegacy()           app/boot                     → nothing (delete with the bridge)
 *   dialog(title, html, cls)  all legacy modules        → openDialog(title, <Body/>, cls) from app/dialog
 *   modal (dep)            all legacy modules           → closeDialog(), onDialogClose() from app/dialog;
 *                                                          `replaceview` → a React effect cleanup
 *   $ (dep)                all legacy modules           → refs / React state
 *   action(id, label, icon, cls)  advice, schedule, sharing, location, capture, rooms
 *                                                        → <Action> (app/Action) with onClick
 *   icon(name), drawIcons()  all legacy modules         → <Icon icon={LucideIcon}/> (app/Icon)
 *   esc, fmt, clock, digits, hours  all                 → app/format (esc is unnecessary in JSX)
 *   select / numeric / checkbox (HTML strings)  impact, location
 *                                                        → <Select>/<Numeric>/<Checkbox> in app/fields
 *   impactPanel() (HTML)   rooms                        → <ImpactPanel> (routes/studio/ImpactPanel)
 *   figures(now, base) (HTML, also fills #equiv)  rooms → <ImpactPanel now base> (renders figures)
 *   floorPlan(r) (HTML)    rooms (RoomList thumbnails)  → <FloorPlan r> (routes/studio/FloorPlan)
 *   confirmAction, addRooms, scan, startScan, remember, save, render, notify, current, room,
 *   target, city, cities, placeKey, state (=project), tab
 *                                                        → import from app/commands and app/store
 *   getSummary, how, toggles, toggleOn, setToggle, unitText, unitType (advice)
 *                                                        → app/format + store.evaluate
 *   LegacyHtml             StudioPage tool strip        → render the converted <ToolStrip/>
 *   LegacyPage             RoomsPage        → render the converted page body
 *   data-action / data-tool / data-period / data-turn / data-room / data-delete clicks and the
 *   [data-room-side] inputs are dispatched ONLY inside elements marked
 *   `data-legacy` (legacy dialogs, legacy pages, the schedule and tool strip hosts).
 *                                                        → onClick / onChange handlers
 */
import { useEffect, useRef } from 'react';
import { createIcons, icons } from 'lucide';
import { Thermal } from '@riwaq/model';
import type { Room } from '@riwaq/shared';
import { createAdvice } from '../features/advice';
import { createSchedule } from '../features/schedule';
import { createSharing } from '../features/sharing';
import { createInsights } from '../features/impact';
import { RoomCamera } from '../features/scan/capture';
import { SitePicker } from '../features/location';
import { RiwaqScene } from '../features/twin/scene';
import { roomsView } from '../routes/rooms/render';
import { RiwaqInstall } from '../lib/offline';
import * as Rooms from '../routes/rooms/data';
import { addRooms, commands, openRoom, removeRoom, scan, setPeriod, startScan } from './commands';
import { modal } from './dialog';
import {
  clock,
  digits,
  esc,
  fmt,
  how,
  impactFigures,
  monthName,
  setToggle,
  toggleOn,
  toggles,
  unitText,
  unitType,
  type Toggle,
  type Totals,
} from './format';
import {
  arabic,
  cities,
  city,
  current,
  evaluate,
  notify,
  placeKey,
  project,
  remember,
  render,
  room,
  save,
  studio,
  target,
  useStudio,
} from './store';

/* eslint-disable @typescript-eslint/no-explicit-any -- legacy modules are untyped JavaScript */
type Legacy = {
  insights: { bar(): string; open(id: string): void };
  advice: { advice(): void; acInfo(): void };
  schedule: { dayPlan(): void; requestForecast(): void };
  sharing: { share(): void; previewImport(data: unknown): void };
  locations: { open(): void; automatic(): void; label(): void };
  capture: { recorder(): void; largeCode(): void; stop(): void };
  install(): void;
};
export const legacy = {} as Legacy;

const $ = (id: string) => document.getElementById(id);
export const icon = (name: string) => `<i data-lucide="${name}"></i>`;
export const drawIcons = () => createIcons({ icons, attrs: { 'stroke-width': 1.8, 'aria-hidden': 'true' } });
export function action(id: string, label: string, symbol?: string | null, cls = 'btn') {
  return `<button type="button" class="${cls}" data-action="${id}">${symbol ? icon(symbol) : ''}${label}</button>`;
}
const ranges = Rooms.ranges as Record<string, number[]>;
export const select = (name: string, label: string, options: Record<string, any>, value: unknown) =>
  `<label class="field">${label}<select name="${name}">${Object.entries(options)
    .map(
      ([k, v]) =>
        `<option value="${esc(k)}" ${String(value) === k ? 'selected' : ''}>${esc(v.name ?? v)}</option>`,
    )
    .join('')}</select></label>`;
export const numeric = (key: string, label: string, value: number, range = ranges[key], step = 'any') =>
  `<label class="field">${label}<input name="${key}" type="number" min="${range[0]}" max="${range[1]}" step="${step}" value="${value}" required></label>`;
export const checkbox = (key: string, label: string, value: unknown) =>
  `<label class="check"><input type="checkbox" name="${key}" ${value ? 'checked' : ''}>${label}</label>`;

/** Legacy dialog: writes HTML into the shared dialog (React dialogs use openDialog). */
export function dialog(title: string, body: string, extra = '') {
  const el = modal();
  el.dispatchEvent(new Event('replaceview'));
  el.className = extra;
  el.setAttribute('data-legacy', '');
  el.innerHTML = `<div class="modal-head"><h2 id="dialog-title">${esc(title)}</h2>
      <button class="icon" aria-label="Close dialog" data-action="close">${icon('x')}</button></div>${body}`;
  useStudio.setState({ dialog: null });
  drawIcons();
  if (!el.open) el.showModal();
  el.scrollTop = 0;
}

/** HTML version of <ImpactPanel> for legacy pages; fill #figures with figures(). */
export function impactPanel() {
  const period = project.period;
  const options = [
    ['day', 'Daily'],
    ['month', period === 'month' ? monthName() : 'Monthly'],
    ['year', 'Yearly'],
  ]
    .map(([key, label]) => `<button data-period="${key}" aria-pressed="${period === key}">${label}</button>`)
    .join('');
  return `<section class="impact panel" id="impact">
      <div class="row"><h2>Estimated impact <button class="inline-icon" data-action="help" aria-label="Impact assumptions">${icon('info')}</button></h2><div class="segments">${options}</div></div>
      <div class="figures" id="figures" aria-live="polite"></div><button class="equiv" id="equiv" data-action="help"></button><div class="impact-note"><span>Compared with your starting ${studio().tab === 'design' ? 'design' : 'room settings'} at this location.</span>${action('help', 'How is this calculated?', 'calculator', 'textbtn')}</div></section>`;
}
/** HTML figures for #figures; also writes the equivalents line into #equiv. */
export function figures(now: Totals, base: Totals) {
  const { stats, equivalents } = impactFigures(now, base);
  const equiv = $('equiv');
  if (equiv) equiv.innerHTML = equivalents;
  return stats
    .map(
      ({ icon: symbol, label, value, unit, diff, cls }) => `<div class="stat ${cls}">
      <div class="stat-label"><span>${icon(symbol)}</span>${label}</div>
      <div class="value">${digits(value)} <small>${unit}</small></div>
      ${
        diff === null
          ? '<div class="caption">Potential recovery</div>'
          : Math.abs(diff) < 0.005
            ? '<div class="caption">Same as baseline</div>'
            : `<div class="delta ${diff < 0 ? 'worse' : ''}">${icon(diff > 0 ? 'arrow-down-right' : 'arrow-up-right')}${digits(Math.abs(diff))} ${unit} ${diff > 0 ? 'saved' : 'extra'}<span> vs. baseline</span></div>`
      }
      </div>`,
    )
    .join('');
}
/** HTML version of <FloorPlan> for the legacy room list thumbnails. */
export function floorPlan(r: Room) {
  const unit = Thermal.equipment(evaluate(r, city()).peak);
  const scale = Math.min(390 / Math.max(r.width, r.depth), 245 / Math.min(r.width, r.depth));
  const w = r.width * scale,
    h = r.depth * scale;
  const rotation = r.facing * 90;
  const length = (r.glass / (r.height * r.width)) * w;
  const edge = Math.min(285 / Math.max(r.width, r.depth) / scale, 1);
  const wallCount = Math.min(6, unit.count);
  const indoorUnits = Array.from({ length: wallCount }, (_, i) => {
    const x = ((i + 1) * w) / (wallCount + 1) - w / 2;
    const width = Math.min(48, (w / (wallCount + 1)) * 0.75);
    return `<g transform="translate(${x} ${h / 2 - 9})"><rect x="${-width / 2}" y="-6" rx="3" width="${width}" height="11" fill="#228c7e"/>
      <path d="M0 -10v-${Math.min(h * 0.33, 55)}m-5 6 5-6 5 6" stroke="#228c7e" stroke-width="2" fill="none"/></g>`;
  }).join('');
  return `<svg viewBox="0 0 600 404" role="img" aria-label="Plan, ${r.width} by ${r.depth} metres, main wall facing ${Thermal.directions[r.facing]}">
      <g transform="translate(300,204) scale(${edge}) rotate(${rotation})">
      <rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" stroke="#42615d" stroke-width="7" fill="#fffefa"/>
      ${
        length
          ? `<path d="M${-length / 2},${-h / 2}h${length}" stroke="#e6934f" stroke-width="8"/>
      <path d="M${-length / 2},${-h / 2 + 6}h${length}" stroke="#e6934f" stroke-width="2"/>`
          : ''
      }
      ${length && r.shade ? `<path d="M${-length / 2},${-h / 2 - 13}h${length}" stroke="#9c754f" stroke-dasharray="5,2" stroke-width="5"/>` : ''}
      ${indoorUnits}
      <g fill="#40635e" font-size="16" text-anchor="middle"><text x="0" y="${-h / 2 - 24}" transform="rotate(${rotation === 180 ? 180 : 0} 0 ${-h / 2 - 24})">${r.width} m</text>
      <text transform="translate(${-w / 2 - 19},0) rotate(${rotation === 270 ? 90 : -90})">${r.depth} m</text></g></g>
      <text x="300" y="209" font-size="18" text-anchor="middle" font-weight="650" fill="#274d47">${fmt(r.width * r.depth, 1)} m²</text>
      <g font-size="13" fill="#54706b"><rect x="197" y="379" width="16" height="6" fill="#e6934f"/><text x="220" y="387">Window</text>
      <rect x="310" y="379" width="16" height="6" fill="#228c7e"/><text x="333" y="387">AC zone</text></g></svg>`;
}
/** Dispatches clicks and inputs from legacy HTML only (inside `[data-legacy]`). */
function installDispatcher() {
  document.addEventListener('click', (e) => {
    const button = (e.target as Element).closest?.<HTMLElement>('button,[data-action]');
    if (!button?.closest('[data-legacy]')) return;
    const d = button.dataset;
    if (d.tool) legacy.insights.open(d.tool);
    if (d.action && Object.hasOwn(commands, d.action)) {
      e.preventDefault();
      commands[d.action]();
    }
    if (d.turn) RiwaqScene.rotate(Math.PI / 4);
    if (d.period) setPeriod(d.period);
    if (d.room !== undefined) openRoom(Number(d.room));
    if (d.delete !== undefined) removeRoom(Number(d.delete));
  });
  document.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    if (!el.closest?.('[data-legacy]')) return;
    if (el.dataset.roomSide) {
      project.rooms[+el.dataset.roomSide].side = +el.value;
      save();
      render();
    }
  });
}

/** Creates the legacy modules once, after the layout (header, dialog) is in the DOM. */
export function initLegacy() {
  const el = modal();
  const state = project as any;
  const getSummary = () => evaluate(room(), city());
  const shared = {
    $,
    state,
    city,
    esc,
    fmt,
    dialog,
    modal: el,
    save,
    notify,
    remember,
    arabic,
    drawIcons,
    icon,
  };
  const capture = RoomCamera({ modal: el, $, dialog, icon, action, scan, startScan });
  const insights = createInsights({
    ...shared,
    target,
    render,
    numeric,
    select,
    checkbox,
  });
  const advice = createAdvice({
    ...shared,
    getSummary,
    how,
    room,
    toggles,
    toggleOn: (r: Room, k: Toggle) => toggleOn(r, k),
    setToggle: (r: Room, k: Toggle, on: boolean) => setToggle(r, k, on, current()),
    evaluate: Thermal.evaluate,
    digits,
    clock,
    directions: Thermal.directions,
    action,
    current,
    render,
    equipment: Thermal.equipment,
    unitText,
    unitType: () => unitType(room(), getSummary()),
  });
  const schedule = createSchedule({
    room,
    city,
    evaluate: Thermal.evaluate,
    $,
    esc,
    action,
    clock,
    fmt,
    directions: Thermal.directions,
    drawIcons,
    icon,
  });
  const sharing = createSharing({
    ...shared,
    directions: Thermal.directions,
    current,
    action,
    cities,
    addRooms,
  });
  const locations = SitePicker({
    ...shared,
    cities,
    placeKey,
    tab: () => studio().tab,
    action,
    numeric,
    select,
    render,
  });
  Object.assign(legacy, {
    insights,
    advice,
    schedule,
    sharing,
    locations,
    capture,
    install: () => RiwaqInstall(dialog, arabic),
  } satisfies Legacy);
  installDispatcher();
}

/** Transfer the Design Lab coordinate form to the legacy site picker until Phase 2c. */
export function openLegacyDesignCoordinates(lat: string, lon: string) {
  commands.location();
  const query = modal().querySelector<HTMLInputElement>('#query');
  if (query) query.value = lat + ', ' + lon;
  modal().querySelector<HTMLButtonElement>('[data-action="search"]')?.click();
}

/** Hosts legacy HTML (e.g. the tool strip) without a layout box of its own. */
export function LegacyHtml({ html }: { html: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current!.innerHTML = html;
    drawIcons();
  }, [html]);
  return <div data-legacy="" style={{ display: 'contents' }} ref={ref} />;
}
/**
 * Page shell for a legacy page: React owns `<main id="main">`, the legacy module owns its
 * children. Re-rendered on every full `render()`. Runs in a microtask so legacy code that
 * calls `flushSync` (RoomList) runs outside React's commit phase.
 */
export function LegacyPage({ page }: { page: 'rooms' }) {
  const renderSeq = useStudio((s) => s.renderSeq);
  useEffect(() => {
    let live = true;
    let release: (() => void) | undefined;
    queueMicrotask(() => {
      if (!live) return;
      RiwaqScene.release();
      release = roomsView({ state: project, city, $, esc, action, fmt, floorPlan, impactPanel, figures });
      drawIcons();
    });
    return () => {
      live = false;
      release?.();
    };
  }, [renderSeq, page]);
  return <main className="wrap" id="main" data-legacy="" />;
}
