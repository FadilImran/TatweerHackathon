window.RiwaqBills = ({
  state,
  entry,
  now,
  base,
  show,
  tr,
  months,
  energy,
  amount,
  save,
  render,
  city,
  select,
  numeric,
  esc,
  $,
  fmt,
  modal,
  remember,
}) => {
  const labels = months();
  const month = state.month ?? new Date().getMonth();
  const rateOptions = Object.fromEntries(Object.entries(Planning.tariffs).map(([k, [n]]) => [k, n]));
  show(`<form id="tariffs"><div class="fields">${select('rate', 'Electricity tariff', rateOptions, state.rate || 'flat')}${numeric('tariff', 'Flat rate (AED/kWh)', state.tariff, [0, 99])}${numeric('otherDaily', 'Other use (kWh/day)', state.otherDaily || 0, [0, 5000])}</div>
      <p id="rate-preview"></p><a href="https://www.addc.ae/en-US/residential/Pages/RatesAndTariffs2025.aspx" target="_blank" rel="noopener">${tr('TAQA / ADDC residential bands · published 2025', 'تعرفة أبوظبي السكنية · منشورة ٢٠٢٥')}</a>
      <p class="sub">${tr('Check your current bill. Other use consumes the allowance first. The model bills only the additional cooling load.', 'تحقق من فاتورتك الحالية. يُخصم الاستهلاك الآخر من الشريحة أولاً ثم تُحسب تكلفة التبريد الإضافية.')}</p><button class="btn">${tr('Save rates', 'حفظ التعرفة')}</button></form>
      <h3>${tr('Check a bill or meter reading', 'مراجعة الفاتورة أو قراءة العداد')}</h3>
      <label class="lab-upload">${tr('Choose a bill photo · processed locally', 'اختر صورة الفاتورة · معالجة محلية')}<input type="file" accept="image/*" id="bill-photo"></label><p id="ocr-status" role="status"></p>
      <form id="bill-log"><div class="fields">${select('month', 'Billing month', labels, month)}${numeric('year', 'Year', new Date().getFullYear(), [2000, 2100], 1)}${numeric('kwh', 'Billed or metered kWh', 0, [0, 1e8])}${select('kind', 'Reading type', { total: 'Whole bill', cooling: 'Cooling meter' }, 'total')}${select('stage', 'Stage', { before: 'Before upgrade', after: 'After upgrade' }, 'before')}</div>
      <p id="log-preview"></p><p class="sub">${tr('Check the kWh and set other daily use before calibrating. Use a cooling-only meter for this space where possible. The same correction applies to the baseline and plan.', 'راجع الاستهلاك وحدد الاستهلاك اليومي الآخر قبل المعايرة. استخدم عداد التكييف إن أمكن. يطبق التصحيح على الأساس والخطة.')}</p>
      <div class="modal-actions"><button class="btn" id="calibrate">${tr('Calibrate', 'معايرة')}</button><button class="btn primary">${tr('Log reading', 'تسجيل القراءة')}</button></div></form>
      <div id="bill-history"></div>`);
  const rates = $('tariffs'),
    form = $('bill-log');
  rates.oninput = () => {
    const [, a, b, limit] = Planning.tariffs[rates.elements.rate.value];
    $('rate-preview').textContent = limit
      ? `${limit} kWh/${tr('day', 'يوم')} × ${a} AED/kWh · ${tr('excess', 'الزيادة')} ${b} AED/kWh`
      : '';
  };
  rates.oninput();
  rates.onsubmit = (e) => {
    e.preventDefault();
    state.rate = rates.elements.rate.value;
    state.tariff = +rates.elements.tariff.value;
    state.otherDaily = +rates.elements.otherDaily.value;
    save();
    render();
    form.oninput();
    $('rate-preview').textContent =
      tr('Saved', 'تم الحفظ') + ' · ' + amount(Planning.bill(now, state)) + '/' + tr('year', 'سنة');
  };
  const readings = () => entry.readings || [];
  function history() {
    const el = $('bill-history');
    el.innerHTML = readings()
      .map((row, i) => {
        const ref = readings()
          .filter((x) => x.stage === 'before' && x.month === row.month && x.year <= row.year)
          .sort((a, b) => b.year - a.year)[0];
        const sim =
          Thermal.evaluate(entry.base, city()).months[row.month].energy -
          Thermal.evaluate(entry.plan, city()).months[row.month].energy;
        return `<div class="saved-item"><div><b>${labels[row.month]} ${row.year} · ${row.stage === 'before' ? tr('Before', 'قبل') : tr('After', 'بعد')} · ${energy(row.energy)}</b>${row.stage === 'after' ? `<small>${tr('Predicted saving', 'التوفير المتوقع')} ${energy(sim)} · ${ref ? tr('Measured', 'المقاس') + ' ' + energy(ref.energy - row.energy) : tr('Add a matching baseline month', 'أضف شهر أساس مطابقاً')}</small>` : ''}</div><button class="textbtn" data-reading="${i}">${tr('Remove', 'حذف')}</button></div>`;
      })
      .join('');
    el.querySelectorAll('button').forEach(
      (b) =>
        (b.onclick = () => {
          entry.readings.splice(+b.dataset.reading, 1);
          save();
          history();
        }),
    );
  }
  function reading() {
    const fields = form.elements,
      month = +fields.month.value,
      year = +fields.year.value,
      stage = fields.stage.value;
    const energy =
      +fields.kwh.value -
      (fields.kind.value === 'total' ? (state.otherDaily || 0) * Thermal.monthDays[month] : 0);
    return { month, year, energy, stage };
  }
  form.oninput = () => {
    const row = reading();
    $('log-preview').textContent = tr('Cooling portion', 'استهلاك التكييف') + ' · ' + energy(row.energy);
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const row = reading();
    if (row.energy < 0) {
      $('log-preview').textContent = tr('Other use exceeds this reading.', 'الاستهلاك الآخر يتجاوز القراءة.');
      return;
    }
    if (e.submitter?.id === 'calibrate') {
      const r = row.stage === 'before' ? entry.base : entry.plan;
      const predicted = Thermal.evaluate({ ...r, calibration: 1 }, city()).months[row.month].energy;
      const ratio = row.energy / predicted;
      if (!(ratio >= 0.2 && ratio <= 5)) {
        $('log-preview').textContent = tr(
          'Check your month and kWh. The factor must be 0.2–5.',
          'تحقق من الشهر والاستهلاك. يجب أن يكون المعامل بين ٠٫٢ و٥.',
        );
        return;
      }
      remember();
      entry.base.calibration = entry.plan.calibration = ratio;
      $('log-preview').textContent = tr('Calibrated', 'تمت المعايرة') + ' × ' + fmt(ratio, 2);
    } else {
      entry.readings = readings().filter(
        (x) => x.stage !== row.stage || x.month !== row.month || x.year !== row.year,
      );
      entry.readings.push(row);
    }
    save();
    render();
    history();
  };
  form.oninput();
  history();
  let worker;
  modal.addEventListener('close', () => worker?.terminate(), { once: true });
  $('bill-photo').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const output = $('ocr-status'),
      input = e.target;
    input.disabled = true;
    output.textContent = tr('Reading the bill…', 'جارٍ قراءة الفاتورة…');
    try {
      const root = new URL('vendor/', location.href).href;
      worker = await Tesseract.createWorker(['eng', 'ara'], 1, {
        workerPath: root + 'worker.min.js',
        corePath: root + 'tesseract-core-lstm.wasm.js',
        langPath: root.slice(0, -1),
        workerBlobURL: false,
        cacheMethod: 'none',
      });
      if (!output.isConnected) return;
      const result = await worker.recognize(file);
      const n = Planning.parseBill(result.data.text);
      if (n == null) throw Error('kWh');
      form.elements.kwh.value = n;
      form.oninput();
      output.textContent = tr(
        'Suggested kWh. Confirm against the bill.',
        'تحقق من الرقم المقترح بمقارنته بالفاتورة.',
      );
    } catch {
      output.textContent = tr(
        'Could not read kWh. Enter the meter value manually or try a clearer crop.',
        'تعذرت قراءة الاستهلاك. أدخل القيمة يدوياً أو استخدم صورة أوضح.',
      );
    } finally {
      worker?.terminate();
      worker = null;
      input.disabled = false;
      input.value = '';
    }
  };
};
