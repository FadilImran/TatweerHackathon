import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Thermal, Planning } from '@riwaq/model';
import { Numeric, Select } from '../../app/fields';
import { fmt } from '../../app/format';
import { evaluate, project, remember, update, type Entry } from '../../app/store';
import { createBillWorker } from '../../workers/ocr.worker';
import { amount, energy, fieldNumber, months, tr, type ToolContext } from '../../features/impact/shared';

type Reading = NonNullable<Entry['readings']>[number];
const rateOptions = Object.fromEntries(Object.entries(Planning.tariffs).map(([k, [name]]) => [k, name]));

function getReading(form: HTMLFormElement): Reading {
  const data = new FormData(form);
  const month = fieldNumber(data, 'month');
  return {
    month,
    year: fieldNumber(data, 'year'),
    stage: data.get('stage') === 'after' ? 'after' : 'before',
    energy:
      fieldNumber(data, 'kwh') -
      (data.get('kind') === 'total' ? (project.otherDaily || 0) * Thermal.monthDays[month] : 0),
  };
}

export function Bills({ entry, now, place }: ToolContext) {
  const labels = months();
  const month = project.month ?? new Date().getMonth();
  const [readings, setReadings] = useState(entry.readings ?? []);
  const [ratePreview, setRatePreview] = useState(rateHint(project.rate || 'flat'));
  const [logPreview, setLogPreview] = useState(
    tr('Cooling portion', 'استهلاك التكييف') +
      ' · ' +
      energy(-(project.otherDaily || 0) * Thermal.monthDays[month]),
  );
  const [ocr, setOcr] = useState('');
  const [readingPhoto, setReadingPhoto] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const worker = useRef<Awaited<ReturnType<typeof createBillWorker>> | null>(null);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      void worker.current?.terminate();
      worker.current = null;
    };
  }, []);

  function rateHint(rate: string) {
    const [, low, high, limit] = Planning.tariffs[rate] ?? Planning.tariffs.flat;
    return limit
      ? [
          limit + ' kWh/' + tr('day', 'يوم'),
          '×',
          low + ' AED/kWh ·',
          tr('excess', 'الزيادة'),
          high + ' AED/kWh',
        ].join(' ')
      : '';
  }
  function preview() {
    if (form.current)
      setLogPreview(
        tr('Cooling portion', 'استهلاك التكييف') + ' · ' + energy(getReading(form.current).energy),
      );
  }
  function saveRates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const choice = data.get('rate');
    if (
      choice !== 'nationalFlat' &&
      choice !== 'nationalVilla' &&
      choice !== 'expatFlat' &&
      choice !== 'expatVilla' &&
      choice !== 'flat'
    )
      return;
    update((p) => {
      p.rate = choice;
      p.tariff = fieldNumber(data, 'tariff');
      p.otherDaily = fieldNumber(data, 'otherDaily');
    });
    preview();
    setRatePreview(
      tr('Saved', 'تم الحفظ') + ' · ' + amount(Planning.bill(now, project)) + '/' + tr('year', 'سنة'),
    );
  }
  function changeReadings(next: Reading[]) {
    update(() => {
      entry.readings = next;
    });
    setReadings(next);
  }
  function logReading(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const row = getReading(event.currentTarget);
    if (row.energy < 0) {
      setLogPreview(tr('Other use exceeds this reading.', 'الاستهلاك الآخر يتجاوز القراءة.'));
      return;
    }
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    if (submitter?.id !== 'calibrate') {
      changeReadings([
        ...readings.filter((r) => r.stage !== row.stage || r.month !== row.month || r.year !== row.year),
        row,
      ]);
      return;
    }
    const r = row.stage === 'before' ? entry.base : entry.plan;
    const predicted = evaluate({ ...r, calibration: 1 }, place).months[row.month].energy;
    const ratio = row.energy / predicted;
    if (!(ratio >= 0.2 && ratio <= 5)) {
      setLogPreview(
        tr(
          'Check your month and kWh. The factor must be 0.2–5.',
          'تحقق من الشهر والاستهلاك. يجب أن يكون المعامل بين ٠٫٢ و٥.',
        ),
      );
      return;
    }
    remember([entry]);
    update(() => {
      entry.base.calibration = entry.plan.calibration = ratio;
    });
    setLogPreview(tr('Calibrated', 'تمت المعايرة') + ' × ' + fmt(ratio, 2));
  }

  async function readPhoto(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    setReadingPhoto(true);
    setOcr(tr('Reading the bill…', 'جارٍ قراءة الفاتورة…'));
    let current: typeof worker.current = null;
    try {
      current = await createBillWorker();
      if (!mounted.current) {
        await current.terminate();
        current = null;
        return;
      }
      worker.current = current;
      const result = await current.recognize(file);
      if (!mounted.current) return;
      const value = Planning.parseBill(result.data.text);
      const field = form.current?.elements.namedItem('kwh');
      if (value == null || !(field instanceof HTMLInputElement)) throw Error('kWh');
      field.value = String(value);
      preview();
      setOcr(tr('Suggested kWh. Confirm against the bill.', 'تحقق من الرقم المقترح بمقارنته بالفاتورة.'));
    } catch {
      if (mounted.current)
        setOcr(
          tr(
            'Could not read kWh. Enter the meter value manually or try a clearer crop.',
            'تعذرت قراءة الاستهلاك. أدخل القيمة يدوياً أو استخدم صورة أوضح.',
          ),
        );
    } finally {
      if (worker.current && worker.current === current) {
        worker.current = null;
        await current.terminate();
      }
      if (mounted.current) {
        setReadingPhoto(false);
        input.value = '';
      }
    }
  }

  return (
    <>
      <form
        id="tariffs"
        onSubmit={saveRates}
        onChange={(event) => setRatePreview(rateHint(String(new FormData(event.currentTarget).get('rate'))))}
      >
        <div className="fields">
          <Select
            name="rate"
            label="Electricity tariff"
            options={rateOptions}
            value={project.rate || 'flat'}
          />
          <Numeric name="tariff" label="Flat rate (AED/kWh)" value={project.tariff} range={[0, 99]} />
          <Numeric
            name="otherDaily"
            label="Other use (kWh/day)"
            value={project.otherDaily || 0}
            range={[0, 5000]}
          />
        </div>
        <p id="rate-preview">{ratePreview}</p>
        <a
          href="https://www.addc.ae/en-US/residential/Pages/RatesAndTariffs2025.aspx"
          target="_blank"
          rel="noopener"
        >
          {tr('TAQA / ADDC residential bands · published 2025', 'تعرفة أبوظبي السكنية · منشورة ٢٠٢٥')}
        </a>
        <p className="sub">
          {tr(
            'Check your current bill. Other use consumes the allowance first. The model bills only the additional cooling load.',
            'تحقق من فاتورتك الحالية. يُخصم الاستهلاك الآخر من الشريحة أولاً ثم تُحسب تكلفة التبريد الإضافية.',
          )}
        </p>
        <button className="btn">{tr('Save rates', 'حفظ التعرفة')}</button>
      </form>
      <h3>{tr('Check a bill or meter reading', 'مراجعة الفاتورة أو قراءة العداد')}</h3>
      <label className="lab-upload">
        {tr('Choose a bill photo · processed locally', 'اختر صورة الفاتورة · معالجة محلية')}
        <input
          type="file"
          accept="image/*"
          id="bill-photo"
          disabled={readingPhoto}
          onChange={(event) => void readPhoto(event.currentTarget)}
        />
      </label>
      <p id="ocr-status" role="status">
        {ocr}
      </p>
      <form id="bill-log" ref={form} onChange={preview} onSubmit={logReading}>
        <div className="fields">
          <Select name="month" label="Billing month" options={labels} value={month} />
          <Numeric name="year" label="Year" value={new Date().getFullYear()} range={[2000, 2100]} step={1} />
          <Numeric name="kwh" label="Billed or metered kWh" value={0} range={[0, 1e8]} />
          <Select
            name="kind"
            label="Reading type"
            options={{ total: 'Whole bill', cooling: 'Cooling meter' }}
            value="total"
          />
          <Select
            name="stage"
            label="Stage"
            options={{ before: 'Before upgrade', after: 'After upgrade' }}
            value="before"
          />
        </div>
        <p id="log-preview">{logPreview}</p>
        <p className="sub">
          {tr(
            'Check the kWh and set other daily use before calibrating. Use a cooling-only meter for this space where possible. The same correction applies to the baseline and plan.',
            'راجع الاستهلاك وحدد الاستهلاك اليومي الآخر قبل المعايرة. استخدم عداد التكييف إن أمكن. يطبق التصحيح على الأساس والخطة.',
          )}
        </p>
        <div className="modal-actions">
          <button className="btn" id="calibrate">
            {tr('Calibrate', 'معايرة')}
          </button>
          <button className="btn primary">{tr('Log reading', 'تسجيل القراءة')}</button>
        </div>
      </form>
      <div id="bill-history">
        {readings.map((row, i) => {
          const ref = readings
            .filter((x) => x.stage === 'before' && x.month === row.month && x.year <= row.year)
            .sort((a, b) => b.year - a.year)[0];
          const sim =
            evaluate(entry.base, place).months[row.month].energy -
            evaluate(entry.plan, place).months[row.month].energy;
          return (
            <div className="saved-item" key={row.month + '-' + row.year + '-' + row.stage}>
              <div>
                <b>
                  {labels[row.month]} {row.year} ·{' '}
                  {row.stage === 'before' ? tr('Before', 'قبل') : tr('After', 'بعد')} · {energy(row.energy)}
                </b>
                {row.stage === 'after' && (
                  <small>
                    {tr('Predicted saving', 'التوفير المتوقع')} {energy(sim)} ·{' '}
                    {ref
                      ? tr('Measured', 'المقاس') + ' ' + energy(ref.energy - row.energy)
                      : tr('Add a matching baseline month', 'أضف شهر أساس مطابقاً')}
                  </small>
                )}
              </div>
              <button
                className="textbtn"
                data-reading={i}
                onClick={() => changeReadings(readings.filter((_, index) => index !== i))}
              >
                {tr('Remove', 'حذف')}
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}
