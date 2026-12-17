import { useEffect, useRef, useState, type FormEvent } from 'react';
import { arabic, save, type Stats } from '../../app/store';
import { energy, tr, type ToolContext, type ToolEntry } from '../../features/impact/shared';

type Bridge = { url: string; key: string };
type BridgeStatus = { coach?: boolean; scheduled?: boolean; vapid?: string };
type Meter = NonNullable<ToolEntry['meter']>;

async function call(
  bridge: Bridge,
  path: string,
  method = 'GET',
  data?: unknown,
  signal?: AbortSignal,
): Promise<unknown> {
  const timeout = AbortSignal.timeout(15000);
  const res = await fetch(bridge.url + path, {
    method,
    headers: { Authorization: 'Bearer ' + bridge.key, 'Content-Type': 'application/json' },
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    body: data ? JSON.stringify(data) : undefined,
    signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
  });
  if (!res.ok) throw Error('Bridge request failed');
  return res.json();
}

function measuredUsage(stats: Stats, reference: Meter, current: Meter, offset: number) {
  let sum = 0;
  for (let time = reference.at; time < current.at;) {
    const date = new Date(time + offset * 3600000);
    const i =
      (Date.UTC(2024, date.getUTCMonth(), date.getUTCDate(), date.getUTCHours()) - Date.UTC(2024, 0, 1)) /
      3600000;
    const span = Math.min(current.at - time, 3600000 - (date.getTime() % 3600000));
    sum += (stats.power[i] * span) / 3600000;
    time += span;
  }
  return sum;
}

export function SmartHome({ room: r, entry, place, now, base }: ToolContext) {
  const [status, setStatus] = useState(
    tr(
      'Disconnected. Your pairing key stays in memory only.',
      'غير متصل. يبقى مفتاح الربط مؤقتاً في الذاكرة.',
    ),
  );
  const [connected, setConnected] = useState<BridgeStatus | null>(null);
  const [inFlight, setInFlight] = useState<string | null>(null);
  const [hour, setHour] = useState('07:00');
  const [reference, setReference] = useState(entry.meter);
  const [current, setCurrent] = useState<Meter>();
  const credentials = useRef<Bridge | null>(null);
  const pending = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      pending.current?.abort();
      credentials.current = null;
    },
    [],
  );

  function disconnect() {
    pending.current?.abort();
    pending.current = null;
    credentials.current = null;
    setConnected(null);
    setInFlight(null);
  }

  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const ctrl = new AbortController();
    pending.current?.abort();
    pending.current = ctrl;
    setInFlight('pair');
    try {
      const url = new URL(String(fields.get('bridge-url')));
      if (
        url.protocol !== 'https:' &&
        !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))
      )
        throw Error();
      const bridge = {
        url: url.origin + url.pathname.replace(/\/$/, ''),
        key: String(fields.get('pair-code')).trim(),
      };
      const info = await call(bridge, '/status', 'GET', undefined, ctrl.signal);
      if (ctrl.signal.aborted || !info || typeof info !== 'object') return;
      const capabilities = info as BridgeStatus;
      credentials.current = bridge;
      setConnected(capabilities);
      setStatus(
        tr('Paired', 'متصل') +
          ' · ' +
          tr('Coach', 'النصائح') +
          ' ' +
          (capabilities.coach ? '✓' : '—') +
          ' · ' +
          tr('Schedule', 'الجدول') +
          ' ' +
          (capabilities.scheduled ? '✓' : '—'),
      );
    } catch {
      if (!ctrl.signal.aborted)
        setStatus(
          tr(
            'Could not connect. Check HTTPS, the key and allowed origins.',
            'تعذر الاتصال. تحقق من الرابط والمفتاح والمواقع المسموح بها.',
          ),
        );
    } finally {
      if (pending.current === ctrl) {
        pending.current = null;
        setInFlight(null);
      }
    }
  }

  async function run(
    id: string,
    action: (
      send: (path: string, method?: string, data?: unknown) => Promise<unknown>,
    ) => Promise<string | void>,
  ) {
    const bridge = credentials.current;
    if (!bridge || pending.current) return;
    const ctrl = new AbortController();
    pending.current = ctrl;
    setInFlight(id);
    try {
      const message = await action((path, method, data) => call(bridge, path, method, data, ctrl.signal));
      if (message && !ctrl.signal.aborted) setStatus(message);
    } catch {
      if (!ctrl.signal.aborted)
        setStatus(
          tr(
            'Action failed. Check permissions, bridge settings and device availability.',
            'تعذر التنفيذ. تحقق من الأذونات وإعدادات الخادم واتصال الجهاز.',
          ),
        );
    } finally {
      if (pending.current === ctrl) {
        pending.current = null;
        setInFlight(null);
      }
    }
  }

  const config = { offset: place.offset, temp: r.temp };
  const delta = reference && current ? current.kwh - reference.kwh : undefined;
  const interval = !!(
    reference &&
    current &&
    delta !== undefined &&
    current.at - reference.at >= 3600000 &&
    delta >= 0
  );
  return (
    <>
      <p>
        {tr(
          'Pair with your own Riwaq bridge. It uses Home Assistant for one AC and one cumulative cooling meter. Only enable a schedule for a unit you control.',
          'اربط رواق بالخادم الخاص بك عبر Home Assistant للتحكم بمكيف واحد وقراءة عداد تكييف تراكمي واحد. فعّل الجدول فقط لمكيف تملك صلاحية التحكم به.',
        )}
      </p>
      <form id="pair" onSubmit={(e) => void connect(e)} onChange={disconnect}>
        <div className="fields">
          <label className="field">
            {tr('Bridge URL', 'رابط الخادم')}
            <input type="url" id="bridge-url" name="bridge-url" dir="ltr" required placeholder="https://…" />
          </label>
          <label className="field">
            {tr('Pairing key', 'مفتاح الربط')}
            <input type="password" autoComplete="off" id="pair-code" name="pair-code" required />
          </label>
        </div>
        <div className="storage-actions">
          <button className="btn primary" disabled={inFlight === 'pair'}>
            {tr('Connect', 'اتصال')}
          </button>
          <a
            href="https://github.com/FadilImran/TatweerHackathon/tree/master/bridge"
            target="_blank"
            rel="noopener"
          >
            {tr('Setup instructions', 'تعليمات الإعداد')}
          </a>
        </div>
      </form>
      <p className="notice" id="connection-status" role="status">
        {status}
      </p>
      <fieldset disabled={!connected} id="connection-settings">
        <h3>{tr('Daily cooling coach', 'نصيحة التبريد اليومية')}</h3>
        <p>
          {tr(
            'Sends your coordinates, window direction and target to your bridge. It checks Open-Meteo each morning and delivers a browser notification.',
            'ترسل الإحداثيات واتجاه النافذة والحرارة المطلوبة للخادم. يراجع توقعات الطقس كل صباح ويرسل إشعاراً للمتصفح.',
          )}
        </p>
        <div className="storage-actions">
          <input
            aria-label={tr('Notification hour', 'ساعة التنبيه')}
            type="time"
            step={3600}
            id="coach-hour"
            value={hour}
            onChange={(e) => setHour(e.currentTarget.value)}
          />
          <button
            className="btn"
            id="coach-on"
            disabled={!!inFlight}
            onClick={() =>
              void run('coach-on', async (send) => {
                if (!connected?.vapid || !hour || (await Notification.requestPermission()) !== 'granted')
                  throw Error();
                const reg = await navigator.serviceWorker.getRegistration();
                if (!reg) throw Error();
                const subscription = await reg.pushManager.subscribe({
                  userVisibleOnly: true,
                  applicationServerKey: connected.vapid,
                });
                await send('/coach', 'POST', {
                  ...config,
                  facing: r.facing,
                  lat: place.lat,
                  lon: place.lon,
                  hour: Number(hour.slice(0, 2)),
                  ar: arabic(),
                  subscription,
                });
                return tr('Daily alerts enabled.', 'تم تفعيل التنبيهات اليومية.');
              })
            }
          >
            {tr('Enable daily push', 'تفعيل الإشعارات')}
          </button>
          <button
            className="btn"
            id="coach-off"
            disabled={!!inFlight}
            onClick={() =>
              void run('coach-off', async (send) => {
                await send('/coach', 'DELETE');
                const reg = await navigator.serviceWorker?.getRegistration();
                const sub = await reg?.pushManager.getSubscription();
                await sub?.unsubscribe();
                return tr('Daily alerts stopped.', 'تم إيقاف التنبيهات.');
              })
            }
          >
            {tr('Unsubscribe', 'إلغاء الاشتراك')}
          </button>
        </div>
        <h3>{tr('Automatic cooling', 'التبريد التلقائي')}</h3>
        <p>
          {r.start}:00–{r.end}:00 · {r.temp}°C · {r.precool ? tr('Pre-cooling enabled', 'تبريد مسبق') : ''}{' '}
          UTC{place.offset >= 0 ? '+' : ''}
          {place.offset}
        </p>
        <p>
          {tr(
            'The AC turns off outside those hours. Equal times mean all day. This replaces the active schedule. Stopping automation leaves the last AC setting in place.',
            'يتوقف المكيف خارج هذه الساعات. تساوي الوقتين يعني التشغيل طوال اليوم. سيستبدل الجدول النشط. إيقاف الأتمتة يبقي آخر إعداد للمكيف.',
          )}
        </p>
        <div className="storage-actions">
          <button
            className="btn"
            id="schedule-on"
            disabled={!!inFlight}
            onClick={() =>
              void run('schedule-on', async (send) => {
                if (
                  !window.confirm(
                    tr(
                      'Replace your AC schedule and start controlling the unit?',
                      'استبدال جدول التبريد وبدء التحكم بالمكيف؟',
                    ),
                  )
                )
                  return;
                await send('/schedule', 'POST', {
                  ...config,
                  precool: r.precool,
                  start: r.start,
                  end: r.end,
                });
                return tr(
                  'Schedule saved to the bridge. Check your controller.',
                  'تم حفظ الجدول. تحقق من جهاز التحكم.',
                );
              })
            }
          >
            {tr('Run on my AC', 'تشغيل على مكيفي')}
          </button>
          <button
            className="btn"
            id="schedule-off"
            disabled={!!inFlight}
            onClick={() =>
              void run('schedule-off', async (send) => {
                await send('/schedule', 'DELETE');
                return tr('Automation stopped.', 'توقفت الأتمتة.');
              })
            }
          >
            {tr('Stop automation', 'إيقاف الأتمتة')}
          </button>
        </div>
        <h3>{tr('Cooling meter', 'عداد التكييف')}</h3>
        <p>
          {tr(
            'Take two readings at least an hour apart. Compare the metered interval with the same hours in the model.',
            'سجّل قراءتين بفارق ساعة على الأقل وقارن الاستهلاك المقاس بمحاكاة الفترة نفسها.',
          )}
        </p>
        <div id="meter-detail">
          {reference && energy(reference.kwh) + ' · ' + new Date(reference.at).toLocaleString()}
          {reference &&
            current &&
            (interval
              ? ' → ' +
                energy(current.kwh) +
                ' · ' +
                tr('Measured use', 'استهلاك مقاس') +
                ' ' +
                energy(delta ?? 0) +
                ' · ' +
                tr('Expected saving', 'التوفير المتوقع') +
                ' ' +
                energy(
                  measuredUsage(base, reference, current, place.offset) -
                    measuredUsage(now, reference, current, place.offset),
                ) +
                ' · ' +
                tr('Measured saving vs modeled baseline', 'التوفير المقاس مقابل الأساس المقدر') +
                ' ' +
                energy(measuredUsage(base, reference, current, place.offset) - (delta ?? 0))
              : ' · ' + tr('Too soon or meter reset.', 'لم تمر ساعة أو تم تصفير العداد.'))}
        </div>
        <div className="storage-actions">
          <button
            className="btn"
            id="meter"
            disabled={!!inFlight}
            onClick={() =>
              void run('meter', async (send) => {
                const value = await send('/meter');
                if (
                  !value ||
                  typeof value !== 'object' ||
                  !('kwh' in value) ||
                  !('at' in value) ||
                  typeof value.kwh !== 'number' ||
                  typeof value.at !== 'number' ||
                  !Number.isFinite(value.kwh) ||
                  !Number.isFinite(value.at) ||
                  Math.abs(value.at - Date.now()) > 86400000
                )
                  throw Error();
                const reading = { kwh: value.kwh, at: value.at };
                if (reference) setCurrent(reading);
                else {
                  entry.meter = reading;
                  setReference(reading);
                  save();
                }
              })
            }
          >
            {tr('Read meter', 'قراءة العداد')}
          </button>
          <button
            className="btn"
            id="meter-reset"
            disabled={!!inFlight}
            onClick={() => {
              delete entry.meter;
              setReference(undefined);
              setCurrent(undefined);
              save();
            }}
          >
            {tr('Clear reference', 'مسح المرجع')}
          </button>
        </div>
      </fieldset>
    </>
  );
}
