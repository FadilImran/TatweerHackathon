import { Thermal, Planning } from '@riwaq/model';
import { RiwaqSun } from '../sunpath';
import { RiwaqAdvisor } from '../../routes/advisor';
import { RiwaqConnect } from '../../routes/connect';
import { RiwaqBills } from '../../routes/bills';
export const createInsights = function (api) {
  const {
    $,
    state,
    city,
    target,
    save,
    render,
    dialog,
    modal,
    esc,
    fmt,
    icon,
    numeric,
    select,
    checkbox,
    notify,
    drawIcons,
    remember,
    arabic,
  } = api;
  const P = Planning,
    T = Thermal;
  const tr = (en, ar) => (arabic() ? ar : en);
  const months = () =>
    Array.from({ length: 12 }, (_, i) =>
      new Date(2024, i, 1).toLocaleDateString(arabic() ? 'ar-AE' : 'en-GB', { month: 'short' }),
    );
  const tools = [
    ['annual', 'Monthly use', 'الاستهلاك الشهري', 'chart-column'],
    ['package', 'Upgrade costs', 'تكاليف التحسينات', 'layers'],
    ['solar', 'Solar', 'الطاقة الشمسية', 'sun'],
    ['billing', 'Bills & rates', 'الفواتير والتعرفة', 'receipt'],
    ['comfort', 'Heat & peaks', 'الحرارة والذروة', 'thermometer-sun'],
    ['service', 'AC health', 'حالة المكيف', 'wrench'],
    ['sunpath', 'Sun camera', 'مسار الشمس', 'camera'],
    ['advisor', 'Ask Riwaq', 'اسأل رواق', 'messages-square'],
    ['connect', 'Smart home', 'المنزل الذكي', 'wifi'],
    ['report', 'PDF report', 'تقرير PDF', 'printer'],
  ];
  function bar() {
    return `<div class="tool-strip" aria-label="Cooling tools">${tools.map(([id, en, ar, i]) => `<button data-tool="${id}">${icon(i)}${tr(en, ar)}</button>`).join('')}</div>`;
  }
  const metric = (label, value) => `<div><small>${label}</small><strong>${value}</strong></div>`;
  const amount = (n) => `${fmt(n, 1)} ${tr('AED', 'درهم')}`;
  const energy = (n) => `${fmt(n, 1)} ${tr('kWh', 'ك.و.س')}`;
  const payback = (price, saved) => (saved > 0 ? `${fmt(price / saved, 1)} ${tr('years', 'سنة')}` : '—');
  const priceSummary = ({ investment, saved, delta }) =>
    `<div class="metrics">${metric(tr('Yearly saving', 'التوفير السنوي'), amount(saved))}${metric(tr('Electricity saved', 'الكهرباء الموفرة'), energy(delta))}${metric(tr('Payback', 'فترة الاسترداد'), payback(investment, saved))}${metric(tr('10-year net', 'الصافي خلال ١٠ سنوات'), amount(saved * 10 - investment))}</div>`;
  function open(id) {
    const item = tools.find((t) => t[0] === id);
    if (!item) return;
    const entry = target(),
      r = entry.plan;
    const now = T.evaluate(r, city()),
      base = T.evaluate({ ...entry.base, future: r.future }, city());
    const title = tr(item[1], item[2]);
    const show = (html) =>
      dialog(
        title,
        `<div class="modal-body analysis-page"><div class="analysis-place">${esc(r.name)} · ${esc(city().name)}</div>${html}</div>`,
        'wide-panel',
      );
    const apply = (patch, both = false) => {
      remember();
      if (both) Object.assign(entry.base, patch);
      Object.assign(r, patch);
      save();
      modal.close();
      render();
      notify(tr('Cooling plan updated.', 'تم تحديث خطة التبريد.'));
    };
    const ctx = { ...api, tr, show, entry, r, now, base, metric, amount, energy, apply, months };
    if (id === 'annual') annual(ctx);
    if (id === 'package') bundle(ctx);
    if (id === 'solar') solar(ctx);
    if (id === 'comfort') comfort(ctx);
    if (id === 'service') service(ctx);
    if (id === 'report') report(ctx);
    if (id === 'billing') RiwaqBills(ctx);
    if (id === 'advisor') RiwaqAdvisor(ctx);
    if (id === 'connect') RiwaqConnect(ctx);
    if (id === 'sunpath') RiwaqSun(ctx);
    drawIcons();
  }
  function annual({ show, now, base }) {
    const high = Math.max(...[now, base].flatMap((s) => s.months.map((m) => m.energy)), 1);
    show(`<div class="legend"><span>${tr('Baseline', 'الأساس')}</span><span>${tr('Plan', 'الخطة')}</span></div>
   <div class="months-plot">${months()
     .map(
       (label, i) =>
         `<button data-month="${i}"><div><i style="height:${(100 * base.months[i].energy) / high}%"></i><i style="height:${(100 * now.months[i].energy) / high}%"></i></div>${label}</button>`,
     )
     .join('')}</div>
   <div id="month-detail"></div><p>${tr('Choose a month to inspect the hourly simulation. The main impact panel will use that month.', 'اختر شهراً لعرض بيانات المحاكاة وتحديث لوحة الأثر.')}</p>`);
    function selectMonth(i) {
      const m = now.months[i];
      $('month-detail').innerHTML =
        `<h3>${months()[i]}</h3><div class="metrics">${metric(tr('Electricity', 'الكهرباء'), energy(m.energy))}${metric(tr('Cost', 'التكلفة'), amount(P.bill(now, state, i)))}${metric(tr('Peak hour demand', 'طلب الذروة'), fmt(m.peak, 2) + ' kW')}${metric('CO₂', fmt(m.energy * state.carbon, 1) + ' kg')}</div>`;
      modal
        .querySelectorAll('[data-month]')
        .forEach((b) => b.setAttribute('aria-pressed', +b.dataset.month === i));
    }
    selectMonth(now.months.reduce((best, m, i) => (m.energy > now.months[best].energy ? i : best), 0));
    for (const b of modal.querySelectorAll('[data-month]'))
      b.onclick = () => {
        state.period = 'month';
        state.month = +b.dataset.month;
        selectMonth(state.month);
        save();
        render();
      };
  }
  function bundle({ show, r, apply }) {
    const choices = P.options(r, city(), state);
    const bundle = P.packageFor(r, city(), state, choices);
    show(`<p>${tr('Ranked by annual AED saved per AED invested. Edit the example installation costs. Combined savings use a fresh simulation.', 'مرتبة حسب التوفير السنوي لكل درهم مستثمر. عدّل تكاليف التركيب التقديرية. نحسب أثر الحزمة بمحاكاة واحدة.')}</p>
   <form id="cost-form">${choices.map((o, i) => `<div class="option-row"><div><b>${o.label}</b><small>${amount(o.saved)} / ${tr('year', 'سنة')} · ${payback(o.investment, o.saved)} · ${o.investment ? fmt(o.roi, 2) + ' AED/AED' : tr('Free', 'مجاني')}</small><small data-net="${i}">${tr('10-year net', 'صافي ١٠ سنوات')} · ${amount(o.saved * 10 - o.investment)}</small></div>${numeric(o.key, 'AED', o.investment, [0, 10000000])}<button type="button" class="btn" data-single="${i}">${tr('Apply', 'تطبيق')}</button></div>`).join('') || tr('No additional savings at these settings.', 'لا توجد وفورات إضافية بهذه الإعدادات.')}
   <div id="package-metrics">${priceSummary(bundle)}</div>
   ${choices.length ? `<div class="modal-actions"><button class="btn">${tr('Save costs & rank', 'حفظ التكاليف والترتيب')}</button><button class="btn primary" id="apply-all">${tr('Apply all', 'تطبيق الكل')}</button></div>` : ''}</form>`);
    const form = $('cost-form');
    function update() {
      if (!form.checkValidity()) return;
      const costs = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, Number(v)]));
      state.prices = { ...state.prices, ...costs };
      choices.forEach((o, i) => {
        const net = form.querySelector('[data-net="' + i + '"]');
        net.textContent = tr('10-year net', 'صافي ١٠ سنوات') + ' · ' + amount(o.saved * 10 - costs[o.key]);
        net.previousElementSibling.textContent =
          amount(o.saved) +
          ' / ' +
          tr('year', 'سنة') +
          ' · ' +
          payback(costs[o.key], o.saved) +
          ' · ' +
          (costs[o.key] ? fmt(o.saved / costs[o.key], 2) + ' AED/AED' : tr('Free', 'مجاني'));
      });
      $('package-metrics').innerHTML = priceSummary(P.packageFor(r, city(), state));
      save();
    }
    form.oninput = update;
    form.onsubmit = (e) => {
      e.preventDefault();
      update();
      if (e.submitter?.id === 'apply-all') apply(bundle.plan);
      else open('package');
    };
    for (const b of form.querySelectorAll('[data-single]'))
      b.onclick = () => {
        if (form.reportValidity()) apply(choices[b.dataset.single].patch);
      };
  }
  function plot(series, colors) {
    const max = Math.max(0.1, ...series.flat());
    return `<svg class="mini-curve" viewBox="0 0 540 166" role="img" aria-label="Hourly profile"><g stroke="#dfd3be">${[12, 74, 136].map((y) => `<path d="M42 ${y}H522"/>`).join('')}</g>${series.map((s, j) => `<polyline fill="none" stroke="${colors[j]}" stroke-width="3" stroke-linejoin="round" points="${s.map((v, i) => `${42 + (i * 480) / (s.length - 1)},${136 - (v * 124) / max}`).join(' ')}"/>`).join('')}<g font-size="12" fill="currentColor" direction="ltr"><text x="1" y="17">${fmt(max, 1)}</text><text x="20" y="137">0</text>${[0, 6, 12, 18, 23].map((h) => `<text x="${30 + (h * 480) / 23}" y="157">${h}:00</text>`).join('')}</g></svg>`;
  }
  function solar({ show, r, now }) {
    const conf = target().solar || {
      roofArea: Math.round(r.width * r.depth * 0.75),
      battery: 0,
      perKW: 3200,
      perKWh: 950,
    };
    show(
      `<form id="solar-form"><div class="fields">${numeric('roofArea', 'Usable roof (m²)', conf.roofArea, [0, 1e5])}${numeric('battery', 'Battery (kWh)', conf.battery, [0, 1e4])}${numeric('perKW', 'Solar (AED/kWp)', conf.perKW, [0, 1e6])}${numeric('perKWh', 'Battery (AED/kWh)', conf.perKWh, [0, 1e6])}</div></form><div id="solar-preview"></div>`,
    );
    const form = $('solar-form');
    form.oninput = () => {
      if (!form.checkValidity()) return;
      const config = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, +v]));
      target().solar = config;
      save();
      const p = P.solar(now, city(), state, config);
      $('solar-preview').innerHTML =
        `<div class="metrics">${metric(tr('Panels that fit', 'الألواح المتاحة'), `${p.panels} × 450 W`)}${metric(tr('AC covered', 'تغطية التكييف'), fmt(p.coverage, 1) + '%')}${metric(tr('Grid avoided / year', 'توفير الشبكة سنوياً'), energy(p.avoided))}${metric(tr('Payback', 'فترة الاسترداد'), payback(p.investment, p.savings))}</div>
       <p>${tr('Panels to match annual AC use', 'عدد الألواح لمعادلة الاستهلاك السنوي')} <b>${p.matched}</b> · ${fmt(p.capacity, 2)} kWp · ${amount(p.investment)} · ${amount(p.savings)}/${tr('year', 'سنة')}</p>
       <b style="color:#186353">${tr('AC demand', 'طلب التبريد')}</b> / <b style="color:#a35d18">${tr('Solar output', 'إنتاج الطاقة الشمسية')}</b> · kW
       ${plot([now.hourly, p.curve], ['#186353', '#d89231'])}
       <p class="sub">${tr('Average day from hourly weather. Each panel needs 2.2 m². Flat array, 80% system yield, 90% battery efficiency, no export credit. Costs are examples.', 'متوسط يومي من بيانات الطقس بالساعة. مساحة اللوح ٢٫٢ م²، كفاءة النظام ٨٠٪ والبطارية ٩٠٪. التكاليف تقديرية دون احتساب بيع الفائض.')}</p>`;
    };
    form.oninput();
  }
  function service({ show, r, apply }) {
    show(`<form id="service-form"><div class="fields">${numeric('age', 'AC age (years)', r.age || 0, [0, 60], 1)}${numeric('service', 'Months since service', r.service || 0, [0, 240], 1)}${select('filter', 'Filter condition', { clean: 'Clean', dusty: 'Dusty', blocked: 'Blocked' }, r.filter || 'clean')}</div>
   <div id="efficiency"></div><div class="modal-actions">${checkbox('baseline', 'Also update the baseline', true)}<button class="btn primary">${tr('Save condition', 'حفظ الحالة')}</button></div></form>`);
    const form = $('service-form');
    const values = () => ({
      age: +form.elements.age.value,
      service: +form.elements.service.value,
      filter: form.elements.filter.value,
    });
    form.oninput = () => {
      const p = values();
      $('efficiency').innerHTML =
        `<div class="notice">COP ≈ ${fmt(T.efficiency({ ...r, ...p }), 2)} · ${p.service > 6 || p.filter !== 'clean' ? tr('Arrange service and check the filter.', 'احجز صيانة وافحص المرشح.') : tr('Follow the service schedule on your unit.', 'اتبع جدول الصيانة الخاص بمكيفك.')}</div><small>${tr('Illustrative losses for age, missed service and dust.', 'تقدير لانخفاض الكفاءة بسبب العمر وتأخر الصيانة والغبار.')}</small>`;
    };
    form.oninput();
    form.onsubmit = (e) => {
      e.preventDefault();
      apply(values(), form.elements.baseline.checked);
    };
  }
  function comfort({ show, r, now, apply }) {
    const cityData = city(),
      shifted = T.evaluate({ ...r, precool: true }, cityData);
    const start = cityData.hours[0].indexOf(Math.max(...cityData.hours[0]));
    const reduced = P.peakWindow(now) - P.peakWindow(shifted);
    show(`<h3>${tr('Peak window · 14:00–18:00', 'فترة الذروة · 14:00–18:00')}</h3>
    <div class="metrics">${metric(tr('Current peak', 'الذروة الحالية'), fmt(P.peakWindow(now), 2) + ' kW')}${metric(tr('With pre-cooling', 'مع التبريد المسبق'), fmt(P.peakWindow(shifted), 2) + ' kW')}${metric(tr('Peak reduction', 'خفض الذروة'), fmt(reduced, 2) + ' kW')}${metric(tr('Annual change', 'التغير السنوي'), energy(shifted.energy - now.energy))}</div>
    <p>${tr('During scheduled hours, cool 1.5°C more from 11:00 to 14:00 and allow 1°C warmer until 18:00.', 'أثناء ساعات التشغيل، اخفض الحرارة ١٫٥ درجة من ١١ إلى ١٤ ثم ارفعها درجة حتى ١٨.')}</p>
    <button class="btn" id="pre">${r.precool ? tr('Disable pre-cooling', 'إلغاء التبريد المسبق') : tr('Try pre-cooling', 'تجربة التبريد المسبق')}</button>
    <h3>${tr('AC failure · hottest archived day', 'تعطّل التبريد · أشد أيام السنة حرارة')}</h3>
    <div class="fields" id="outage-config">${numeric('initial', 'Indoor temperature (°C)', r.temp, [10, 55])}${numeric('threshold', 'Alert temperature (°C)', 32, [15, 55])}${numeric('start', 'Outage hour', start % 24, [0, 23], 1)}${checkbox('priority', 'Older adults or young children', false)}</div>
    <div id="outage"></div>`);
    $('pre').onclick = () => apply({ precool: !r.precool });
    const box = $('outage-config');
    box.oninput = () => {
      if (box.querySelector(':invalid')) return;
      const field = (name) => box.querySelector(`[name="${name}"]`);
      const startHour = Math.floor(start / 24) * 24 + Number(field('start').value);
      const initial = +field('initial').value,
        priority = field('priority').checked;
      const threshold = +field('threshold').value;
      const assess = (room) => P.outage(room, cityData, startHour, initial, threshold);
      const event = assess(r);
      const ranking = (r.floors ? [r] : state.rooms.map((e) => e.plan))
        .map((room) => ({ room, ...assess(room) }))
        .sort((a, b) => a.temps[3] - b.temps[3]);
      const improvements = P.upgrades
        .filter(([k]) => ['shade', 'glazing', 'wall', 'coolRoof'].includes(k))
        .map(([, label, , patch]) => ({ label, ...assess({ ...r, ...patch }) }))
        .sort((a, b) => b.cross - a.cross || a.peak - b.peak);
      const crossing = (x) => (x.cross === 25 ? '>24 h' : x.cross + ' h');
      $('outage').innerHTML =
        `<div class="notice" role="alert"><b>${tr('Modeled alert after', 'الوقت المقدر للتنبيه')} ${crossing(event)} · ${fmt(event.temps[3], 1)}°C ${tr('after 3 h', 'بعد ٣ ساعات')}</b>
       <p>${tr('A planning estimate only. In an actual outage, move to air conditioning and check on people at risk. Never wait for a simulated threshold.', 'تقدير للتخطيط فقط. عند تعطل التبريد انتقل إلى مكان مكيّف واطمئن على الأشخاص الأكثر عرضة للخطر فوراً.')}</p>
       <a href="https://www.cdc.gov/natural-disasters/psa-toolkit/prevent-heat-related-illnesses-during-a-power-outage.html" target="_blank" rel="noopener">${tr('CDC heat guidance', 'إرشادات الوقاية من الحر')}</a></div>
       ${priority ? `<h3>${tr('Coolest modeled room after three hours', 'أبرد غرفة مقدرة بعد ثلاث ساعات')} · ${esc(ranking[0].room.name)}</h3>${ranking.map((s) => `<p>${esc(s.room.name)} · ${fmt(s.temps[3], 1)}°C</p>`).join('')}` : ''}
       <div class="metrics">${[1, 3, 6, 12].map((h) => metric('+' + h + ' h', fmt(event.temps[h], 1) + '°C')).join('')}</div>
       <h3>${tr('Time to the chosen alert with each upgrade', 'وقت بلوغ التنبيه مع كل تحسين')}</h3>${improvements.map((o) => `<div class="row"><span>${o.label}</span><b>${crossing(o)}</b></div>`).join('')}`;
    };
    box.oninput();
  }
  function report({ show, r, now, base }) {
    const choices = P.options(r, city(), state),
      bundle = P.packageFor(r, city(), state, choices),
      units = T.equipment(now.peak);
    const active = [...P.upgrades, ...P.passive]
      .filter(([key]) =>
        key === 'glazing'
          ? r.glazing === 'lowe'
          : key === 'wall'
            ? r.wall === 'insulated'
            : key !== 'service' && r[key],
      )
      .map(([, label]) => label);
    show(`<article id="print-plan"><p class="eyebrow">Riwaq · رواق</p><h2>${esc(r.name)} · ${esc(city().name)}</h2>
    <p>${fmt(r.width, 2)} × ${fmt(r.depth, 2)} × ${r.height} m · ${r.floors || 1} ${tr('floors', 'طوابق')} · ${r.temp}°C · ${r.people} ${tr('people', 'أشخاص')} · ${T.directions[r.facing]}</p>
    <div class="metrics">${metric(tr('Suggested capacity', 'السعة المقترحة'), `${units.count} × ${units.size} BTU/h`)}${metric(tr('Peak cooling', 'ذروة الحمل'), fmt(now.peak / 1000, 1) + ' kW')}${metric(tr('Annual AC', 'التبريد السنوي'), energy(now.energy))}${metric(tr('Annual cost', 'التكلفة السنوية'), amount(P.bill(now, state)))}</div>
    <p>${tr('Annual savings against baseline', 'التوفير السنوي مقارنة بالأساس')} · ${energy(base.energy - now.energy)} · ${fmt((base.energy - now.energy) * state.carbon)} kg CO₂</p>
    <p>${tr('Current measures', 'التدابير الحالية')} · ${active.join(' · ') || '—'} · ${fmt(r.ratios ? r.ratios.reduce((s, v, i) => s + (v * (i % 2 ? r.depth : r.width) * r.height * r.floors) / 100, 0) : r.glass, 1)} m² ${tr('glass', 'زجاج')}</p>
    <h3>${tr('Additional upgrades', 'تحسينات إضافية')}</h3>${choices.map((o) => `<div class="row"><span>${o.label}</span><b>${amount(o.investment)} · ${payback(o.investment, o.saved)}</b></div>`).join('')}
    ${priceSummary(bundle)}
    <p>${tr('Assumptions', 'الافتراضات')} · COP ${fmt(now.cop, 2)} · ${state.carbon} kg CO₂/kWh · ${state.rate && state.rate !== 'flat' ? P.tariffs[state.rate][0] : state.tariff + ' AED/kWh'} · ${r.start}:00–${r.end}:00 · ${r.future ? '2050 (+2°C)' : '2024'}</p>
    <p>${tr('Hourly weather from Open-Meteo. Confirm capacity and air distribution with an installer. Payback assumes constant prices and excludes financing.', 'طقس بالساعة من Open-Meteo. أكّد السعة وتوزيع الهواء مع مختص. فترة الاسترداد تفترض ثبات الأسعار وتستبعد التمويل.')}</p></article><div class="modal-actions"><button class="btn primary" id="print-now">${tr('Print / Save PDF', 'طباعة أو حفظ PDF')}</button></div>`);
    $('print-now').onclick = () => {
      const copy = $('print-plan').cloneNode(true);
      copy.id = 'report-copy';
      document.body.append(copy);
      modal.close();
      window.addEventListener('afterprint', () => copy.remove(), { once: true });
      window.print();
    };
  }
  return { bar, open };
};
