import { Thermal } from '@riwaq/model';
import type { Project as Saved } from '@riwaq/shared';
import { openTool } from '../features/impact/ToolStrip';
import { RoomScan } from '../features/scan/vision';
import * as Reconstruction from '../features/scan/reconstruction';
import { installLanguage } from '../i18n';
import { closeDialog, modal, onDialogClose, openDialog } from './dialog';
import { ChooseRoomDialog, ConfirmDialog, EditRoomDialog } from './dialogs/RoomDialogs';
import {
  ReviewScanDialog,
  ScanErrorDialog,
  ScanPickerDialog,
  ScanProgressDialog,
  useScanProgress,
  type Frame,
  type ScanGroup,
} from './dialogs/ScanDialogs';
import { HelpDialog, HomePlanDialog, RefineDialog, WindowDialog } from './dialogs/InfoDialogs';
import { readRoom } from './fields';
import { openAdvice, openEquipment } from '../features/advice';
import { requestForecast } from '../features/schedule';
import { openLargeCode, openRecorder } from '../features/scan/capture';
import { openLocation } from '../features/location/SitePicker';
import { openShare, previewImport } from '../features/sharing/ShareDialog';
import { installApp } from '../lib/offline';
import {
  clearUndo,
  commit,
  current,
  initialRooms,
  notify,
  project,
  remember,
  render,
  restoreUndo,
  room,
  save,
  studio,
  useStudio,
  type Entry,
  type Lab,
  type Project,
  type Tab,
} from './store';

/**
 * Studio commands. React components call these directly. `commands` below also maps
 * them by name, for the 3D scene's markers and the first-run guide.
 */
let navigate: (tab: Tab) => void = () => {};
let language: { toggle: () => void } | undefined;
let initialLab: Lab | undefined;
export function configureCommands(go: (tab: Tab) => void) {
  navigate = go;
  language = installLanguage();
  initialLab = structuredClone(project.lab);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal().open && document.body.classList.contains('expanded-view'))
      toggleExpand();
  });
}

let scanJob: AbortController | undefined;
let staged: Frame[] = [];
let scanBoundaries: number[] = [];
onDialogClose(() => {
  scanJob?.abort();
  staged = [];
  scanBoundaries = [];
});

export function openRoom(i: number) {
  project.active = i;
  useStudio.setState({ view: 'room' });
  save();
  closeDialog();
  if (studio().tab !== 'studio') navigate('studio');
  else render();
  window.scrollTo(0, 0);
}
export function addRooms(entries: Entry[]) {
  if (project.rooms.length === 1 && project.rooms[0].sample && !project.rooms[0].edited) project.rooms = [];
  const first = project.rooms.length;
  if (project.guide !== 3) project.guide = 2;
  project.rooms.push(...entries);
  if (entries.length > 1) {
    project.active = first;
    save();
    closeDialog();
    if (studio().tab === 'rooms') render();
    else navigate('rooms');
  } else openRoom(first);
}
export function editRoom(isNew = false) {
  const initial = isNew ? Thermal.baseRoom('New room') : room();
  openDialog(
    isNew ? 'Add a room' : 'Edit room',
    <EditRoomDialog
      isNew={isNew}
      initial={initial}
      onSave={(plan) => {
        if (isNew) {
          addRooms([{ plan, base: { ...plan } }]);
          return;
        }
        if (project.guide !== 3) project.guide = 2;
        current().plan = plan;
        current().edited = true;
        save();
        closeDialog();
        render();
      }}
    />,
  );
}
export function choose() {
  openDialog('Choose a room', <ChooseRoomDialog open={openRoom} add={() => editRoom(true)} scan={scan} />);
}

export function scan() {
  openDialog(
    'Scan your space',
    <ScanPickerDialog start={startScan} record={() => openRecorder()} manual={() => editRoom(true)} />,
  );
}
export async function startScan(file?: File) {
  if (!file) return;
  const job = (scanJob = new AbortController());
  useScanProgress.setState({ text: 'Reading media…' });
  openDialog('Analysing your space', <ScanProgressDialog />);
  try {
    const frames = await RoomScan.scan(
      file,
      (text: string) => {
        if (!job.signal.aborted) useScanProgress.setState({ text });
      },
      job.signal,
    );
    if (job.signal.aborted || !modal().open) return;
    staged = frames as unknown as Frame[];
    scanBoundaries = [];
    openDialog(
      'Review your scan',
      <ReviewScanDialog frames={staged} boundaries={scanBoundaries} submit={createScanned} />,
    );
  } catch (error) {
    if (job.signal.aborted || !modal().open) return;
    console.error(error);
    openDialog(
      'Scan unavailable',
      <ScanErrorDialog message={(error as Error).message} manual={() => editRoom(true)} retry={scan} />,
    );
  }
}
async function createScanned(form: HTMLFormElement, groups: ScanGroup[]) {
  const blocks = [...form.querySelectorAll('fieldset.review-block')];
  const entries = await Promise.all(
    groups.map(async (g, i): Promise<Entry> => {
      const base = readRoom(form, g.room, `${i}-`);
      const img = blocks[i].querySelector('img')!;
      const confirmed = blocks[i].querySelector<HTMLInputElement>('.ac-confirm')?.checked;
      const sweep = form.elements.namedItem(`${i}-sweep`) as HTMLSelectElement | null;
      return {
        base,
        plan: { ...base },
        scanned: true,
        image: g.frames.length === 1 ? g.image : undefined,
        reconstruction: await Reconstruction.build(g.frames, Number(sweep?.value || 0), base),
        point: g.point,
        acPoint: confirmed ? g.acPoint : null,
        confirmed,
        aspect: img.naturalWidth / img.naturalHeight || 1.5,
      };
    }),
  );
  if (form.isConnected && modal().open) addRooms(entries);
}

export function help() {
  openDialog('How we calculate impact', <HelpDialog editLocation={openLocation} />);
}
export function confirmAction(title: string, text: string, label: string, doIt: () => void) {
  openDialog(
    title,
    <ConfirmDialog
      text={text}
      label={label}
      confirm={() => {
        doIt();
        save();
        closeDialog();
        render();
      }}
    />,
  );
}
export function homePlan() {
  openDialog(
    'Whole-home cooling plan',
    <HomePlanDialog
      apply={(plans) => {
        remember(project.rooms);
        plans.forEach((plan, i) => (project.rooms[i].plan = plan));
        closeDialog();
        save();
        render();
      }}
    />,
  );
}
export function refineTwin() {
  const entry = current();
  const rec = entry.reconstruction;
  if (!rec) return;
  const objects = structuredClone(rec.objects.filter((o) => o.label !== 'AC' || entry.confirmed));
  openDialog(
    'Refine your 3D room',
    <RefineDialog
      objects={objects}
      save={(next) => {
        rec.objects = next;
        entry.confirmed = next.some((o) => o.label === 'AC');
        save();
        closeDialog();
        render();
        notify('Room layout updated.');
      }}
    />,
  );
}
export function windowGain() {
  openDialog('Window heat gain', <WindowDialog edit={() => editRoom()} toggleShade={toggleShade} />);
}
export function toggleShade() {
  remember();
  room().shade = !room().shade;
  save();
  closeDialog();
  commit();
}

export function undo() {
  if (!restoreUndo()) return notify('No recent change to undo.');
  closeDialog();
  save();
  render();
  notify('Last change undone.');
}
export function updateTemp(value: number) {
  room().temp = Math.max(18, Math.min(30, value));
  save();
  commit();
}
export function resetPlan() {
  remember();
  current().plan = structuredClone(current().base);
  save();
  render();
  notify('Baseline restored.');
}
export function setBaseline() {
  confirmAction(
    'Replace baseline?',
    'The current room settings will become the reference for future comparisons.',
    'Set baseline',
    () => {
      current().base = { ...room() };
    },
  );
}
export function rotate() {
  room().facing = (room().facing + 1) % 4;
  save();
  render();
}
export function setPeriod(period: string) {
  project.period = period as Project['period'];
  save();
  render();
}
export function changeView(view: string) {
  useStudio.setState({ view });
}
export function toggleExpand() {
  const expanded = !studio().expanded;
  document.body.classList.toggle('expanded-view', expanded);
  useStudio.setState({ expanded });
}
export function nextStep() {
  project.guide = (project.guide || 0) + 1;
  save();
  render();
}
export function skipGuide() {
  project.guide = 3;
  save();
  render();
}
export function startGuide() {
  project.guide = 0;
  save();
  navigate('studio');
  render();
  window.scrollTo(0, 0);
}
export function toggleLanguage() {
  language?.toggle();
  render();
}
export function scrollToImpact() {
  document.getElementById('impact')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
export function removeRoom(i: number) {
  confirmAction('Remove room?', `Remove ${project.rooms[i].plan.name} and its preview?`, 'Remove', () => {
    project.rooms.splice(i, 1);
    if (i < project.active) project.active--;
    if (!project.rooms.length) project.rooms = structuredClone(initialRooms);
    project.active = Math.min(project.active, project.rooms.length - 1);
    useStudio.setState({ view: 'room' });
  });
}

/** Switch page (called when the router path changes). */
export function route(next: Tab) {
  useStudio.setState({ tab: next, expanded: false });
  if (modal().open) modal().close();
  document.body.classList.remove('expanded-view');
  render();
  window.scrollTo(0, 0);
  if (location.hash === '#record') {
    history.replaceState(history.state, '', location.pathname);
    openRecorder();
  }
  if (location.hash.startsWith('#share=')) {
    const raw = location.hash.slice(7);
    history.replaceState(history.state, '', location.pathname);
    try {
      previewImport(JSON.parse(decodeURIComponent(raw)));
    } catch {
      notify('This room link is incomplete.');
    }
  }
}

function resetLab(data?: object) {
  const lab = project.lab as unknown as Record<string, unknown>;
  for (const key of Object.keys(lab)) delete lab[key];
  Object.assign(lab, structuredClone(initialLab), data);
}
/** Load a saved account project (lib/sync → `studio.reload`). */
export function reload(data: Saved) {
  const saved = data.workspace;
  project.rooms = data.rooms.map((r) => {
    const twin = saved?.twins?.[r.id];
    return {
      ...r,
      readings: saved?.readings?.[r.id],
      // The image-free 3D twin returns without photos: no strips or views were ever saved.
      ...(twin && {
        scanned: true,
        confirmed: twin.confirmed,
        reconstruction: {
          objects: twin.objects,
          finishes: twin.finishes ?? {},
          turn: twin.turn ?? 0,
          count: twin.count ?? 0,
          strips: [],
          views: [],
          alignedSections: 0,
        },
      }),
    };
  });
  project.active = Math.min(saved?.active ?? 0, project.rooms.length - 1);
  project.period = saved?.period ?? 'year';
  project.place = data.place;
  project.locationMode = 'manual';
  useStudio.setState({ view: 'room' });
  Object.assign(
    project,
    { tariff: 0.27, otherDaily: 0, rate: 'flat', prices: {}, carbon: 0.3 },
    data.settings,
  );
  resetLab(saved?.lab ?? { place: data.place });
  clearUndo();
  if (modal().open) modal().close();
  render();
}
/** Return to the example project (sign-out, project switch or deletion). */
export function reset() {
  project.rooms = structuredClone(initialRooms);
  project.active = 0;
  project.place = 'liwa';
  project.period = 'year';
  project.locationMode = 'manual';
  useStudio.setState({ view: 'room' });
  Object.assign(project, { tariff: 0.27, otherDaily: 0, rate: 'flat', prices: {}, carbon: 0.3 });
  resetLab();
  clearUndo();
  if (modal().open) modal().close();
  render();
}

/** Commands by name, matching each button's `data-action` selector (guide steps and 3D markers). */
export const commands: Record<string, () => void> = {
  undo,
  homePlan,
  package: () => openTool('package'),
  nextStep,
  skipGuide,
  guide: startGuide,
  language: toggleLanguage,
  install: installApp,
  refine: refineTwin,
  scan,
  choose,
  help,
  share: openShare,
  forecast: () => void requestForecast(),
  location: openLocation,
  recorder: () => openRecorder(),
  phoneqr: () => openLargeCode(),
  new: () => editRoom(true),
  edit: () => editRoom(),
  close: closeDialog,
  minus: () => updateTemp(room().temp - 0.5),
  plus: () => updateTemp(room().temp + 0.5),
  reset: resetPlan,
  baseline: setBaseline,
  recommend: () => openAdvice(),
  equipment: () => openEquipment(),
  expand: toggleExpand,
  plan: () => {
    closeDialog();
    changeView('plan');
  },
  impact: scrollToImpact,
  rotate,
  import: () => document.getElementById('import-file')?.click(),
  window: windowGain,
  shade: toggleShade,
};
