import { useRef, useState } from 'react';
import { Thermal, Planning } from '@riwaq/model';
import type { Room } from '@riwaq/shared';
import { fmt } from '../../app/format';
import { Checkbox, Numeric, Select } from '../../app/fields';
import { closeDialog } from '../../app/dialog';
import { project, save, update } from '../../app/store';
import {
  amount,
  energy,
  fieldNumber,
  Metric,
  months,
  payback,
  PriceSummary,
  tr,
  type ToolContext,
} from './shared';

export function Annual({ now, base }: ToolContext) {
  const [index, setIndex] = useState(() =>
    now.months.reduce((best, m, i) => (m.energy > now.months[best].energy ? i : best), 0),
  );
  const high = Math.max(...[now, base].flatMap((s) => s.months.map((m) => m.energy)), 1);
  const labels = months();
  const month = now.months[index];
  return (
    <>
      <div className="legend">
        <span>{tr('Baseline', 'الأساس')}</span>
        <span>{tr('Plan', 'الخطة')}</span>
      </div>
      <div className="months-plot">
        {labels.map((label, i) => (
          <button
            type="button"
            data-month={i}
            aria-pressed={i === index}
            key={i}
            onClick={() => {
              setIndex(i);
              update((p) => {
                p.period = 'month';
                p.month = i;
              });
            }}
          >
            <div>
              <i style={{ height: (100 * base.months[i].energy) / high + '%' }} />
              <i style={{ height: (100 * now.months[i].energy) / high + '%' }} />
            </div>
            {label}
          </button>
        ))}
      </div>
      <div id="month-detail">
        <h3>{labels[index]}</h3>
        <div className="metrics">
          <Metric label={tr('Electricity', 'الكهرباء')} value={energy(month.energy)} />
          <Metric label={tr('Cost', 'التكلفة')} value={amount(Planning.bill(now, project, index))} />
          <Metric label={tr('Peak hour demand', 'طلب الذروة')} value={fmt(month.peak, 2) + ' kW'} />
          <Metric label="CO₂" value={fmt(month.energy * (project.carbon ?? 0.3), 1) + ' kg'} />
        </div>
      </div>
      <p>
        {tr(
          'Choose a month to inspect the hourly simulation. The main impact panel will use that month.',
          'اختر شهراً لعرض بيانات المحاكاة وتحديث لوحة الأثر.',
        )}
      </p>
    </>
  );
}

export function Bundle({ room, place, apply }: ToolContext) {
  const [rank, setRank] = useState(0);
  return <RankedBundle key={rank} room={room} place={place} apply={apply} rerank={() => setRank(rank + 1)} />;
}
function RankedBundle({
  room,
  place,
  apply,
  rerank,
}: Pick<ToolContext, 'room' | 'place' | 'apply'> & { rerank(): void }) {
  const form = useRef<HTMLFormElement>(null);
  const [choices] = useState(() => Planning.options(room, place, project));
  const [prices, setPrices] = useState<Record<string, number>>(() =>
    Object.fromEntries(choices.map((o) => [o.key, o.investment])),
  );
  function read(form: HTMLFormElement) {
    if (!form.checkValidity()) return;
    const data = new FormData(form);
    const costs = Object.fromEntries(choices.map(({ key }) => [key, fieldNumber(data, key)]));
    project.prices = { ...project.prices, ...costs };
    setPrices(costs);
    save();
  }
  const bundle = Planning.packageFor(
    room,
    place,
    project,
    choices.map((item) => ({ ...item, investment: prices[item.key] })),
  );
  return (
    <>
      <p>
        {tr(
          'Ranked by annual AED saved per AED invested. Edit the example installation costs. Combined savings use a fresh simulation.',
          'مرتبة حسب التوفير السنوي لكل درهم مستثمر. عدّل تكاليف التركيب التقديرية. نحسب أثر الحزمة بمحاكاة واحدة.',
        )}
      </p>
      <form
        id="cost-form"
        ref={form}
        onChange={(event) => read(event.currentTarget)}
        onSubmit={(event) => {
          event.preventDefault();
          read(event.currentTarget);
          const submitter = (event.nativeEvent as SubmitEvent).submitter;
          if (submitter?.id === 'apply-all') apply(bundle.plan);
          else rerank();
        }}
      >
        {choices.length
          ? choices.map((o, i) => {
              const price = prices[o.key];
              return (
                <div className="option-row" key={o.key}>
                  <div>
                    <b>{o.label}</b>
                    <small>
                      {amount(o.saved)} / {tr('year', 'سنة')} · {payback(price, o.saved)} ·{' '}
                      {price ? fmt(o.saved / price, 2) + ' AED/AED' : tr('Free', 'مجاني')}
                    </small>
                    <small data-net={i}>
                      {tr('10-year net', 'صافي ١٠ سنوات')} · {amount(o.saved * 10 - price)}
                    </small>
                  </div>
                  <Numeric name={o.key} label="AED" value={o.investment} range={[0, 10000000]} />
                  <button
                    type="button"
                    data-single={i}
                    className="btn"
                    onClick={() => {
                      if (form.current?.reportValidity()) apply(o.patch);
                    }}
                  >
                    {tr('Apply', 'تطبيق')}
                  </button>
                </div>
              );
            })
          : tr('No additional savings at these settings.', 'لا توجد وفورات إضافية بهذه الإعدادات.')}
        <div id="package-metrics">
          <PriceSummary {...bundle} />
        </div>
        {!!choices.length && (
          <div className="modal-actions">
            <button className="btn">{tr('Save costs & rank', 'حفظ التكاليف والترتيب')}</button>
            <button className="btn primary" id="apply-all">
              {tr('Apply all', 'تطبيق الكل')}
            </button>
          </div>
        )}
      </form>
    </>
  );
}

function Plot({ series, colors }: { series: number[][]; colors: string[] }) {
  const max = Math.max(0.1, ...series.flat());
  return (
    <svg className="mini-curve" viewBox="0 0 540 166" role="img" aria-label="Hourly profile">
      <g stroke="#dfd3be">
        {[12, 74, 136].map((y) => (
          <path key={y} d={'M42 ' + y + 'H522'} />
        ))}
      </g>
      {series.map((values, j) => (
        <polyline
          key={j}
          fill="none"
          stroke={colors[j]}
          strokeWidth="3"
          strokeLinejoin="round"
          points={values
            .map((v, i) => [42 + (i * 480) / (values.length - 1), 136 - (v * 124) / max].join(','))
            .join(' ')}
        />
      ))}
      <g fontSize="12" fill="currentColor" direction="ltr">
        <text x="1" y="17">
          {fmt(max, 1)}
        </text>
        <text x="20" y="137">
          0
        </text>
        {[0, 6, 12, 18, 23].map((h) => (
          <text key={h} x={30 + (h * 480) / 23} y="157">
            {h}:00
          </text>
        ))}
      </g>
    </svg>
  );
}

export function Solar({ now, room, place, entry }: ToolContext) {
  const [config, setConfig] = useState(
    () =>
      entry.solar ?? {
        roofArea: Math.round(room.width * room.depth * 0.75),
        battery: 0,
        perKW: 3200,
        perKWh: 950,
      },
  );
  const p = Planning.solar(now, place, project, config);
  return (
    <>
      <form
        id="solar-form"
        onChange={(event) => {
          if (!event.currentTarget.checkValidity()) return;
          const data = new FormData(event.currentTarget);
          const next = {
            roofArea: fieldNumber(data, 'roofArea'),
            battery: fieldNumber(data, 'battery'),
            perKW: fieldNumber(data, 'perKW'),
            perKWh: fieldNumber(data, 'perKWh'),
          };
          setConfig(next);
          entry.solar = next;
          save();
        }}
        onSubmit={(event) => event.preventDefault()}
      >
        <div className="fields">
          <Numeric name="roofArea" label="Usable roof (m²)" value={config.roofArea} range={[0, 1e5]} />
          <Numeric name="battery" label="Battery (kWh)" value={config.battery} range={[0, 1e4]} />
          <Numeric name="perKW" label="Solar (AED/kWp)" value={config.perKW} range={[0, 1e6]} />
          <Numeric name="perKWh" label="Battery (AED/kWh)" value={config.perKWh} range={[0, 1e6]} />
        </div>
      </form>
      <div id="solar-preview">
        <div className="metrics">
          <Metric label={tr('Panels that fit', 'الألواح المتاحة')} value={p.panels + ' × 450 W'} />
          <Metric label={tr('AC covered', 'تغطية التكييف')} value={fmt(p.coverage, 1) + '%'} />
          <Metric label={tr('Grid avoided / year', 'توفير الشبكة سنوياً')} value={energy(p.avoided)} />
          <Metric label={tr('Payback', 'فترة الاسترداد')} value={payback(p.investment, p.savings)} />
        </div>
        <p>
          {tr('Panels to match annual AC use', 'عدد الألواح لمعادلة الاستهلاك السنوي')} <b>{p.matched}</b> ·{' '}
          {fmt(p.capacity, 2)} kWp · {amount(p.investment)} · {amount(p.savings)}/{tr('year', 'سنة')}
        </p>
        <b style={{ color: '#186353' }}>{tr('AC demand', 'طلب التبريد')}</b> /{' '}
        <b style={{ color: '#a35d18' }}>{tr('Solar output', 'إنتاج الطاقة الشمسية')}</b> · kW
        <Plot series={[now.hourly, p.curve]} colors={['#186353', '#d89231']} />
        <p className="sub">
          {tr(
            'Average day from hourly weather. Each panel needs 2.2 m². Flat array, 80% system yield, 90% battery efficiency, no export credit. Costs are examples.',
            'متوسط يومي من بيانات الطقس بالساعة. مساحة اللوح ٢٫٢ م²، كفاءة النظام ٨٠٪ والبطارية ٩٠٪. التكاليف تقديرية دون احتساب بيع الفائض.',
          )}
        </p>
      </div>
    </>
  );
}

function serviceValues(form: HTMLFormElement): {
  age: number;
  service: number;
  filter: NonNullable<Room['filter']>;
} {
  const data = new FormData(form);
  const filter = String(data.get('filter'));
  return {
    age: fieldNumber(data, 'age'),
    service: fieldNumber(data, 'service'),
    filter: filter === 'dusty' || filter === 'blocked' ? filter : 'clean',
  };
}

export function Service({ room, apply }: ToolContext) {
  const [condition, setCondition] = useState({
    age: room.age || 0,
    service: room.service || 0,
    filter: room.filter || 'clean',
  });
  return (
    <form
      id="service-form"
      onChange={(event) => setCondition(serviceValues(event.currentTarget))}
      onSubmit={(event) => {
        event.preventDefault();
        apply(serviceValues(event.currentTarget), new FormData(event.currentTarget).has('baseline'));
      }}
    >
      <div className="fields">
        <Numeric name="age" label="AC age (years)" value={room.age || 0} range={[0, 60]} step={1} />
        <Numeric
          name="service"
          label="Months since service"
          value={room.service || 0}
          range={[0, 240]}
          step={1}
        />
        <Select
          name="filter"
          label="Filter condition"
          options={{ clean: 'Clean', dusty: 'Dusty', blocked: 'Blocked' }}
          value={room.filter || 'clean'}
        />
      </div>
      <div id="efficiency">
        <div className="notice">
          COP ≈ {fmt(Thermal.efficiency({ ...room, ...condition }), 2)} ·{' '}
          {condition.service > 6 || condition.filter !== 'clean'
            ? tr('Arrange service and check the filter.', 'احجز صيانة وافحص المرشح.')
            : tr('Follow the service schedule on your unit.', 'اتبع جدول الصيانة الخاص بمكيفك.')}
        </div>
        <small>
          {tr(
            'Illustrative losses for age, missed service and dust.',
            'تقدير لانخفاض الكفاءة بسبب العمر وتأخر الصيانة والغبار.',
          )}
        </small>
      </div>
      <div className="modal-actions">
        <Checkbox name="baseline" label="Also update the baseline" value />
        <button className="btn primary">{tr('Save condition', 'حفظ الحالة')}</button>
      </div>
    </form>
  );
}

export function Comfort({ room, now, place, apply }: ToolContext) {
  const temperature = place.hours[0];
  const start = temperature.indexOf(Math.max(...temperature));
  const shifted = Thermal.evaluate({ ...room, precool: true }, place);
  const [settings, setSettings] = useState({
    threshold: 32,
    initial: room.temp,
    hour: start % 24,
    priority: false,
  });
  const assess = (r: Room) =>
    Planning.outage(
      r,
      place,
      Math.floor(start / 24) * 24 + settings.hour,
      settings.initial,
      settings.threshold,
    );
  const event = assess(room);
  const ranking = (room.floors ? [room] : project.rooms.map((r) => r.plan))
    .map((r) => ({ room: r, ...assess(r) }))
    .sort((a, b) => a.temps[3] - b.temps[3]);
  const improvements = Planning.upgrades
    .filter(([key]) => ['shade', 'glazing', 'wall', 'coolRoof'].includes(key))
    .map(([, label, , patch]) => ({ label, ...assess({ ...room, ...patch }) }))
    .sort((a, b) => b.cross - a.cross || a.peak - b.peak);
  const crossing = (value: { cross: number }) => (value.cross === 25 ? '>24 h' : value.cross + ' h');
  return (
    <>
      <h3>{tr('Peak window · 14:00–18:00', 'فترة الذروة · 14:00–18:00')}</h3>
      <div className="metrics">
        <Metric
          label={tr('Current peak', 'الذروة الحالية')}
          value={fmt(Planning.peakWindow(now), 2) + ' kW'}
        />
        <Metric
          label={tr('With pre-cooling', 'مع التبريد المسبق')}
          value={fmt(Planning.peakWindow(shifted), 2) + ' kW'}
        />
        <Metric
          label={tr('Peak reduction', 'خفض الذروة')}
          value={fmt(Planning.peakWindow(now) - Planning.peakWindow(shifted), 2) + ' kW'}
        />
        <Metric label={tr('Annual change', 'التغير السنوي')} value={energy(shifted.energy - now.energy)} />
      </div>
      <p>
        {tr(
          'During scheduled hours, cool 1.5°C more from 11:00 to 14:00 and allow 1°C warmer until 18:00.',
          'أثناء ساعات التشغيل، اخفض الحرارة ١٫٥ درجة من ١١ إلى ١٤ ثم ارفعها درجة حتى ١٨.',
        )}
      </p>
      <button className="btn" id="pre" type="button" onClick={() => apply({ precool: !room.precool })}>
        {room.precool
          ? tr('Disable pre-cooling', 'إلغاء التبريد المسبق')
          : tr('Try pre-cooling', 'تجربة التبريد المسبق')}
      </button>
      <h3>{tr('AC failure · hottest archived day', 'تعطّل التبريد · أشد أيام السنة حرارة')}</h3>
      <form
        className="fields"
        id="outage-config"
        onSubmit={(e) => e.preventDefault()}
        onChange={(e) => {
          if (!e.currentTarget.checkValidity()) return;
          const data = new FormData(e.currentTarget);
          setSettings({
            initial: fieldNumber(data, 'initial'),
            threshold: fieldNumber(data, 'threshold'),
            hour: fieldNumber(data, 'start'),
            priority: data.has('priority'),
          });
        }}
      >
        <Numeric name="initial" label="Indoor temperature (°C)" value={room.temp} range={[10, 55]} />
        <Numeric name="threshold" label="Alert temperature (°C)" value={32} range={[15, 55]} />
        <Numeric name="start" label="Outage hour" value={start % 24} range={[0, 23]} step={1} />
        <Checkbox name="priority" label="Older adults or young children" value={false} />
      </form>
      <div id="outage">
        <div className="notice" role="alert">
          <b>
            {tr('Modeled alert after', 'الوقت المقدر للتنبيه')} {crossing(event)} · {fmt(event.temps[3], 1)}°C{' '}
            {tr('after 3 h', 'بعد ٣ ساعات')}
          </b>
          <p>
            {tr(
              'A planning estimate only. In an actual outage, move to air conditioning and check on people at risk. Never wait for a simulated threshold.',
              'تقدير للتخطيط فقط. عند تعطل التبريد انتقل إلى مكان مكيّف واطمئن على الأشخاص الأكثر عرضة للخطر فوراً.',
            )}
          </p>
          <a
            href="https://www.cdc.gov/natural-disasters/psa-toolkit/prevent-heat-related-illnesses-during-a-power-outage.html"
            target="_blank"
            rel="noopener"
          >
            {tr('CDC heat guidance', 'إرشادات الوقاية من الحر')}
          </a>
        </div>
        {settings.priority && ranking.length > 0 && (
          <>
            <h3>
              {tr('Coolest modeled room after three hours', 'أبرد غرفة مقدرة بعد ثلاث ساعات')} ·{' '}
              <span translate="no">{ranking[0].room.name}</span>
            </h3>
            {ranking.map((r, i) => (
              <p key={i}>
                <span translate="no">{r.room.name}</span> · {fmt(r.temps[3], 1)}°C
              </p>
            ))}
          </>
        )}
        <div className="metrics">
          {[1, 3, 6, 12].map((h) => (
            <Metric key={h} label={'+' + h + ' h'} value={fmt(event.temps[h], 1) + '°C'} />
          ))}
        </div>
        <h3>{tr('Time to the chosen alert with each upgrade', 'وقت بلوغ التنبيه مع كل تحسين')}</h3>
        {improvements.map((o) => (
          <div className="row" key={o.label}>
            <span>{o.label}</span>
            <b>{crossing(o)}</b>
          </div>
        ))}
      </div>
    </>
  );
}

export function Report({ room: r, now, base, place }: ToolContext) {
  const article = useRef<HTMLElement>(null);
  const choices = Planning.options(r, place, project);
  const units = Thermal.equipment(now.peak);
  const active = [...Planning.upgrades, ...Planning.passive]
    .filter(([key]) =>
      key === 'glazing'
        ? r.glazing === 'lowe'
        : key === 'wall'
          ? r.wall === 'insulated'
          : key !== 'service' && r[key as keyof Room],
    )
    .map(([, label]) => label);
  const glass = r.ratios
    ? r.ratios.reduce(
        (s, v, i) => s + (v * (i % 2 ? r.depth : r.width) * r.height * (r.floors || 1)) / 100,
        0,
      )
    : r.glass;
  function print() {
    if (!article.current) return;
    const copy = article.current.cloneNode(true) as HTMLElement;
    copy.id = 'report-copy';
    document.getElementById(copy.id)?.remove();
    document.body.append(copy);
    closeDialog();
    window.addEventListener('afterprint', () => copy.remove(), { once: true });
    window.print();
  }
  return (
    <>
      <article id="print-plan" ref={article}>
        <p className="eyebrow">Riwaq · رواق</p>
        <h2>
          <span translate="no">{r.name}</span> · {place.name}
        </h2>
        <p>
          {fmt(r.width, 2)} × {fmt(r.depth, 2)} × {r.height} m · {r.floors || 1} {tr('floors', 'طوابق')} ·{' '}
          {r.temp}°C · {r.people} {tr('people', 'أشخاص')} · {Thermal.directions[r.facing]}
        </p>
        <div className="metrics">
          <Metric
            label={tr('Suggested capacity', 'السعة المقترحة')}
            value={units.count + ' × ' + units.size + ' BTU/h'}
          />
          <Metric label={tr('Peak cooling', 'ذروة الحمل')} value={fmt(now.peak / 1000, 1) + ' kW'} />
          <Metric label={tr('Annual AC', 'التبريد السنوي')} value={energy(now.energy)} />
          <Metric label={tr('Annual cost', 'التكلفة السنوية')} value={amount(Planning.bill(now, project))} />
        </div>
        <p>
          {tr('Annual savings against baseline', 'التوفير السنوي مقارنة بالأساس')} ·{' '}
          {energy(base.energy - now.energy)} · {fmt((base.energy - now.energy) * (project.carbon ?? 0.3))} kg
          CO₂
        </p>
        <p>
          {tr('Current measures', 'التدابير الحالية')} · {active.join(' · ') || '—'} · {fmt(glass, 1)} m²{' '}
          {tr('glass', 'زجاج')}
        </p>
        <h3>{tr('Additional upgrades', 'تحسينات إضافية')}</h3>
        {choices.map((o) => (
          <div className="row" key={o.key}>
            <span>{o.label}</span>
            <b>
              {amount(o.investment)} · {payback(o.investment, o.saved)}
            </b>
          </div>
        ))}
        <PriceSummary {...Planning.packageFor(r, place, project, choices)} />
        <p>
          {tr('Assumptions', 'الافتراضات')} · COP {fmt(now.cop, 2)} · {project.carbon} kg CO₂/kWh ·{' '}
          {project.rate && project.rate !== 'flat'
            ? Planning.tariffs[project.rate][0]
            : project.tariff + ' AED/kWh'}{' '}
          · {r.start}:00–{r.end}:00 · {r.future ? '2050 (+2°C)' : '2024'}
        </p>
        <p>
          {tr(
            'Hourly weather from Open-Meteo. Confirm capacity and air distribution with an installer. Payback assumes constant prices and excludes financing.',
            'طقس بالساعة من Open-Meteo. أكّد السعة وتوزيع الهواء مع مختص. فترة الاسترداد تفترض ثبات الأسعار وتستبعد التمويل.',
          )}
        </p>
      </article>
      <div className="modal-actions">
        <button className="btn primary" id="print-now" onClick={print}>
          {tr('Print / Save PDF', 'طباعة أو حفظ PDF')}
        </button>
      </div>
    </>
  );
}
