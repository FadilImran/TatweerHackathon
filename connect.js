(function () {
  'use strict';
  window.RiwaqConnect = ({ r, entry, city, show, tr, now, base, energy, save, arabic, $, modal, fmt }) => {
    const c = city();
    show(`<p>${tr('Pair with your own Riwaq bridge. It uses Home Assistant for one AC and one cumulative cooling meter. Only enable a schedule for a unit you control.', 'اربط رواق بالخادم الخاص بك عبر Home Assistant للتحكم بمكيف واحد وقراءة عداد تكييف تراكمي واحد. فعّل الجدول فقط لمكيف تملك صلاحية التحكم به.')}</p>
     <form id="pair"><div class="fields">
     <label class="field">${tr('Bridge URL', 'رابط الخادم')}<input type="url" id="bridge-url" dir="ltr" required placeholder="https://…"></label>
     <label class="field">${tr('Pairing key', 'مفتاح الربط')}<input type="password" autocomplete="off" id="pair-code" required></label></div>
     <div class="storage-actions"><button class="btn primary">${tr('Connect', 'اتصال')}</button><a href="https://github.com/FadilImran/TatweerHackathon/tree/master/bridge" target="_blank" rel="noopener">${tr('Setup instructions', 'تعليمات الإعداد')}</a></div></form>
     <p class="notice" id="connection-status" role="status">${tr('Disconnected. Your pairing key stays in memory only.', 'غير متصل. يبقى مفتاح الربط مؤقتاً في الذاكرة.')}</p>
     <fieldset disabled id="connection-settings">
       <h3>${tr('Daily cooling coach', 'نصيحة التبريد اليومية')}</h3>
       <p>${tr('Sends your coordinates, window direction and target to your bridge. It checks Open-Meteo each morning and delivers a browser notification.', 'ترسل الإحداثيات واتجاه النافذة والحرارة المطلوبة للخادم. يراجع توقعات الطقس كل صباح ويرسل إشعاراً للمتصفح.')}</p>
       <div class="storage-actions"><input aria-label="${tr('Notification hour', 'ساعة التنبيه')}" type="time" step="3600" id="coach-hour" value="07:00"><button class="btn" id="coach-on">${tr('Enable daily push', 'تفعيل الإشعارات')}</button><button class="btn" id="coach-off">${tr('Unsubscribe', 'إلغاء الاشتراك')}</button></div>
       <h3>${tr('Automatic cooling', 'التبريد التلقائي')}</h3>
       <p>${r.start}:00–${r.end}:00 · ${r.temp}°C · ${r.precool ? tr('Pre-cooling enabled', 'تبريد مسبق') : ''} UTC${c.offset >= 0 ? '+' : ''}${c.offset}</p>
       <p>${tr('The AC turns off outside those hours. Equal times mean all day. This replaces the active schedule. Stopping automation leaves the last AC setting in place.', 'يتوقف المكيف خارج هذه الساعات. تساوي الوقتين يعني التشغيل طوال اليوم. سيستبدل الجدول النشط. إيقاف الأتمتة يبقي آخر إعداد للمكيف.')}</p>
       <div class="storage-actions"><button class="btn" id="schedule-on">${tr('Run on my AC', 'تشغيل على مكيفي')}</button><button class="btn" id="schedule-off">${tr('Stop automation', 'إيقاف الأتمتة')}</button></div>
       <h3>${tr('Cooling meter', 'عداد التكييف')}</h3><p>${tr('Take two readings at least an hour apart. Compare the metered interval with the same hours in the model.', 'سجّل قراءتين بفارق ساعة على الأقل وقارن الاستهلاك المقاس بمحاكاة الفترة نفسها.')}</p>
       <div id="meter-detail"></div><div class="storage-actions"><button class="btn" id="meter">${tr('Read meter', 'قراءة العداد')}</button><button class="btn" id="meter-reset">${tr('Clear reference', 'مسح المرجع')}</button></div>
     </fieldset>`);
    const form = $('pair'),
      box = $('connection-settings'),
      status = $('connection-status');
    let server, code, info;
    form.oninput = () => {
      box.disabled = true;
      code = null;
    };
    async function call(path, method = 'GET', data) {
      const res = await fetch(server + path, {
        method,
        headers: { Authorization: `Bearer ${code}`, 'Content-Type': 'application/json' },
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        body: data ? JSON.stringify(data) : undefined,
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) throw Error('Bridge');
      return res.json();
    }
    function run(id, fn) {
      $(id).onclick = async (e) => {
        const b = e.currentTarget;
        b.disabled = true;
        try {
          await fn();
        } catch {
          status.textContent = tr(
            'Action failed. Check permissions, bridge settings and device availability.',
            'تعذر التنفيذ. تحقق من الأذونات وإعدادات الخادم واتصال الجهاز.',
          );
        } finally {
          b.disabled = false;
        }
      };
    }
    form.onsubmit = async (e) => {
      e.preventDefault();
      try {
        const url = new URL($('bridge-url').value);
        if (
          url.protocol !== 'https:' &&
          !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))
        )
          throw Error();
        server = url.origin + url.pathname.replace(/\/$/, '');
        code = $('pair-code').value.trim();
        info = await call('/status');
        box.disabled = false;
        status.textContent =
          tr('Paired', 'متصل') +
          ' · ' +
          tr('Coach', 'النصائح') +
          ' ' +
          (info.coach ? '✓' : '—') +
          ' · ' +
          tr('Schedule', 'الجدول') +
          ' ' +
          (info.scheduled ? '✓' : '—');
      } catch {
        status.textContent = tr(
          'Could not connect. Check HTTPS, the key and allowed origins.',
          'تعذر الاتصال. تحقق من الرابط والمفتاح والمواقع المسموح بها.',
        );
      }
    };
    const config = { offset: c.offset, temp: r.temp };
    run('coach-on', async () => {
      if (!info.vapid || !$('coach-hour').value || (await Notification.requestPermission()) !== 'granted')
        throw Error();
      const reg = await navigator.serviceWorker.getRegistration();
      const subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: info.vapid,
      });
      await call('/coach', 'POST', {
        ...config,
        facing: r.facing,
        lat: c.lat,
        lon: c.lon,
        hour: +$('coach-hour').value.slice(0, 2),
        ar: arabic(),
        subscription,
      });
      status.textContent = tr('Daily alerts enabled.', 'تم تفعيل التنبيهات اليومية.');
    });
    run('coach-off', async () => {
      await call('/coach', 'DELETE');
      const reg = await navigator.serviceWorker?.getRegistration();
      const subscription = await reg?.pushManager.getSubscription();
      await subscription?.unsubscribe();
      status.textContent = tr('Daily alerts stopped.', 'تم إيقاف التنبيهات.');
    });
    run('schedule-on', async () => {
      if (
        !confirm(
          tr(
            'Replace your AC schedule and start controlling the unit?',
            'استبدال جدول التبريد وبدء التحكم بالمكيف؟',
          ),
        )
      )
        return;
      await call('/schedule', 'POST', { ...config, precool: r.precool, start: r.start, end: r.end });
      status.textContent = tr(
        'Schedule saved to the bridge. Check your controller.',
        'تم حفظ الجدول. تحقق من جهاز التحكم.',
      );
    });
    run('schedule-off', async () => {
      await call('/schedule', 'DELETE');
      status.textContent = tr('Automation stopped.', 'توقفت الأتمتة.');
    });
    const detail = $('meter-detail');
    function showReading(v) {
      const ref = entry.meter;
      detail.textContent = ref ? `${energy(ref.kwh)} · ${new Date(ref.at).toLocaleString()}` : '';
      if (!v) return;
      const delta = v.kwh - ref.kwh;
      if (v.at - ref.at < 3600000 || delta < 0) {
        detail.textContent += ' · ' + tr('Too soon or meter reset.', 'لم تمر ساعة أو تم تصفير العداد.');
        return;
      }
      function usage(stats) {
        let sum = 0;
        for (let t = ref.at; t < v.at; ) {
          const d = new Date(t + c.offset * 3600000);
          const i =
            (Date.UTC(2024, d.getUTCMonth(), d.getUTCDate(), d.getUTCHours()) - Date.UTC(2024, 0, 1)) /
            3600000;
          const span = Math.min(v.at - t, 3600000 - (d.getTime() % 3600000));
          sum += (stats.power[i] * span) / 3600000;
          t += span;
        }
        return sum;
      }
      const start = usage(base);
      detail.textContent += ` → ${energy(v.kwh)} · ${tr('Measured use', 'استهلاك مقاس')} ${energy(delta)} · ${tr('Expected saving', 'التوفير المتوقع')} ${energy(start - usage(now))} · ${tr('Measured saving vs modeled baseline', 'التوفير المقاس مقابل الأساس المقدر')} ${energy(start - delta)}`;
    }
    showReading();
    run('meter', async () => {
      const v = await call('/meter');
      if (!Number.isFinite(v.kwh) || !Number.isFinite(v.at) || Math.abs(v.at - Date.now()) > 86400000)
        throw Error();
      if (!entry.meter) {
        entry.meter = v;
        save();
        showReading();
      } else showReading(v);
    });
    run('meter-reset', () => {
      delete entry.meter;
      save();
      showReading();
    });
    modal.addEventListener(
      'replaceview',
      () => {
        code = null;
      },
      { once: true },
    );
  };
})();
