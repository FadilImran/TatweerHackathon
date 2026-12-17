import type { ReactNode } from 'react';
import {
  Camera,
  ChartColumn,
  Layers,
  MessagesSquare,
  Printer,
  Receipt,
  Sun,
  ThermometerSun,
  Wifi,
  Wrench,
} from 'lucide-react';
import { Icon } from '../../app/Icon';
import { closeDialog, openDialog } from '../../app/dialog';
import { city, evaluate, notify, remember, render, save, target, useStudio } from '../../app/store';
import { type ToolContext, type ToolEntry, tr } from './shared';
import { Annual, Bundle, Comfort, Report, Service, Solar } from './CoolingTools';
import { SunCamera } from '../sunpath/SunCamera';
import { Advisor } from '../../routes/advisor/Advisor';
import { Bills } from '../../routes/bills/Bills';
import { SmartHome } from '../../routes/connect/SmartHome';

const tools = {
  annual: ['Monthly use', 'الاستهلاك الشهري', ChartColumn, Annual],
  package: ['Upgrade costs', 'تكاليف التحسينات', Layers, Bundle],
  solar: ['Solar', 'الطاقة الشمسية', Sun, Solar],
  billing: ['Bills & rates', 'الفواتير والتعرفة', Receipt, Bills],
  comfort: ['Heat & peaks', 'الحرارة والذروة', ThermometerSun, Comfort],
  service: ['AC health', 'حالة المكيف', Wrench, Service],
  sunpath: ['Sun camera', 'مسار الشمس', Camera, SunCamera],
  advisor: ['Ask Riwaq', 'اسأل رواق', MessagesSquare, Advisor],
  connect: ['Smart home', 'المنزل الذكي', Wifi, SmartHome],
  report: ['PDF report', 'تقرير PDF', Printer, Report],
} as const;

export const toolLabels = Object.entries(tools).map(([id, [en, ar]]) => [id, en, ar] as const);

export function openTool(id: string) {
  if (!Object.hasOwn(tools, id)) return;
  const [en, ar, , Body] = tools[id as keyof typeof tools];
  const entry = target() as ToolEntry;
  const room = entry.plan;
  const place = city();
  const ctx: ToolContext = {
    room,
    entry,
    place,
    now: evaluate(room, place),
    base: evaluate({ ...entry.base, future: room.future }, place),
    apply(patch, both = false) {
      remember([entry]);
      if (both) Object.assign(entry.base, patch);
      Object.assign(room, patch);
      save();
      closeDialog();
      render();
      notify(tr('Cooling plan updated.', 'تم تحديث خطة التبريد.'));
    },
  };
  const content: ReactNode = <Body {...ctx} />;
  openDialog(
    tr(en, ar),
    <div className="modal-body analysis-page">
      <div className="analysis-place">
        <span translate="no">{room.name}</span>
        {' · '}
        {place.name}
      </div>
      {content}
    </div>,
    'wide-panel',
  );
}

export function ToolStrip() {
  useStudio((s) => s.version);
  return (
    <div className="tool-strip" aria-label="Cooling tools">
      {Object.entries(tools).map(([id, [en, ar, icon]]) => (
        <button key={id} type="button" data-tool={id} onClick={() => openTool(id)}>
          <Icon icon={icon} />
          {tr(en, ar)}
        </button>
      ))}
    </div>
  );
}
