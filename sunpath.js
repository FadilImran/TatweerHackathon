(function () {
  'use strict';
  window.RiwaqSun = ({ $, r, show, tr, city, fmt, metric, modal }) => {
    const place = city(),
      T = Thermal;
    const today = new Date(Date.now() + place.offset * 3600000);
    const day = (m, d) => 1 + (Date.UTC(2024, m, d) - Date.UTC(2024, 0, 1)) / 86400000;
    const current = day(today.getUTCMonth(), today.getUTCDate()),
      summer = day(place.lat < 0 ? 11 : 5, 21);
    const area = r.ratios ? (r.width * r.height * r.floors * r.ratios[0]) / 100 : r.glass;
    const factor =
      area *
      T.glazing[r.glazing].solar *
      (r.shade ? 0.36 : 1) *
      (r.screen ? 0.58 : 1) *
      (r.arcade ? 0.73 : 1) *
      (r.court ? 0.87 : 1) *
      (1 - (r.obstruction || 0) / 100);
    let heading = r.facing * 90,
      tilt = 15,
      stream,
      sensing = false,
      absolute = false;
    show(`<p>${tr('Point the back camera straight out of the window. Align the heading with a compass and tilt up to follow the sun. The guide assumes a 70° horizontal view.', 'وجّه الكاميرا الخلفية نحو الخارج واضبط الاتجاه بالبوصلة ثم ارفع الهاتف لمتابعة الشمس. زاوية الرؤية المفترضة ٧٠ درجة.')}</p>
     <div class="sky"><video id="sun-video" autoplay muted playsinline></video><svg id="arcs" viewBox="0 0 560 320" direction="ltr"></svg></div>
     <div class="storage-actions"><button class="btn primary" id="use-camera">${tr('Start camera', 'تشغيل الكاميرا')}</button><button class="btn" id="orientation">${tr('Follow phone', 'اتّبع الهاتف')}</button><span id="camera-status" role="status"></span></div>
     <div class="fields">${[
       ['bearing', tr('Heading', 'الاتجاه'), 0, 359, heading],
       ['tilt', tr('Tilt', 'الميل'), -60, 90, tilt],
     ]
       .map(
         ([id, n, a, b, v]) =>
           `<label class="field">${n} <output id="${id}-value"></output><input type="range" min="${a}" max="${b}" id="${id}" value="${v}" dir="ltr"></label>`,
       )
       .join('')}</div>
     <p>${tr('Gold · today / Blue · summer solstice. Use the sliders for manual alignment. Window heat uses the selected heading and hourly 2024 direct sunlight. Obstacles and camera calibration can change the result.', 'ذهبي · اليوم / أزرق · الانقلاب الصيفي. اضبط المحاذاة يدوياً. تعتمد حرارة النافذة على الاتجاه المختار والإشعاع المباشر في ٢٠٢٤. تؤثر العوائق ومعايرة الكاميرا على النتيجة.')}</p><div id="direct-heat"></div>`);
    const video = $('sun-video'),
      status = $('camera-status');
    function draw() {
      const rad = Math.PI / 180;
      for (const [id, value] of [
        ['bearing', heading],
        ['tilt', tilt],
      ]) {
        $(id).value = value;
        $(id + '-value').textContent = Math.round(value) + '°';
      }
      const arcs = [current, summer].map((date, j) => {
        let path = '',
          labels = '',
          visible = false;
        const color = j ? '#6adbf4' : '#ffd174';
        for (let i = 0; i < 289; i++) {
          const s = T.solarPosition(place, date, i / 12);
          const angle = (s.azimuth - heading) * rad;
          const forward = Math.cos(s.altitude * rad) * Math.cos(angle);
          const depth = forward * Math.cos(tilt * rad) + s.up * Math.sin(tilt * rad);
          if (depth < 0.1 || s.up <= 0) {
            visible = false;
            continue;
          }
          const x = 280 + (400 * Math.cos(s.altitude * rad) * Math.sin(angle)) / depth;
          const y = 160 - (400 * (s.up * Math.cos(tilt * rad) - forward * Math.sin(tilt * rad))) / depth;
          path += `${visible ? 'L' : 'M'}${x} ${y} `;
          visible = true;
          if (i % 12 === 0)
            labels += `<circle cx="${x}" cy="${y}" r="5"/><text x="${x}" y="${y + (j ? 22 : -12)}" text-anchor="middle" font-weight="700">${i / 12}h</text>`;
        }
        return `<g fill="${color}"><path d="${path}" fill="none" stroke="${color}" stroke-width="4" ${j ? 'stroke-dasharray="7 4"' : ''}/>${labels}</g>`;
      });
      $('arcs').innerHTML =
        `<path d="M270 160h20M280 150v20" stroke="white" stroke-width="2"/>${arcs.join('')}`;
      $('direct-heat').innerHTML = [current, summer]
        .map((date, j) => {
          let sum = 0,
            peak = 0;
          const windows = [];
          for (let h = 0; h < 24; h++) {
            const s = T.solarPosition(place, date, h + 0.5);
            const projection = Math.cos((s.azimuth - heading) * rad) * Math.cos(s.altitude * rad);
            if (s.up <= 0 || projection <= 0) continue;
            const watts = factor * projection * place.hours[2][(date - 1) * 24 + ((h + 1) % 24)];
            if (watts < 1) continue;
            if (windows.at(-1)?.[1] === h) windows.at(-1)[1]++;
            else windows.push([h, h + 1]);
            peak = Math.max(peak, watts);
            sum += watts;
          }
          return `<div class="metrics">${metric(j ? tr('Summer', 'الصيف') : tr('Today', 'اليوم'), windows.map(([a, b]) => `${a}:00–${b}:00`).join(', ') || '—')}${metric(tr('Direct heat', 'حرارة مباشرة'), fmt(sum / 1000, 2) + ' kWh')}${metric(tr('Peak', 'الذروة'), fmt(peak) + ' W')}${metric(tr('Glass', 'الزجاج'), fmt(area, 1) + ' m²')}</div>`;
        })
        .join('');
    }
    const stop = () => {
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      video.srcObject = null;
    };
    $('use-camera').onclick = async (e) => {
      const button = e.currentTarget;
      if (stream) {
        stop();
        button.textContent = tr('Start camera', 'تشغيل الكاميرا');
        return;
      }
      button.disabled = true;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (!video.isConnected) return stop();
        video.srcObject = stream;
        button.textContent = tr('Stop camera', 'إيقاف الكاميرا');
      } catch {
        status.textContent = tr(
          'Camera unavailable. Use the preview.',
          'الكاميرا غير متاحة. استخدم المعاينة.',
        );
      } finally {
        button.disabled = false;
      }
    };
    function orientation(e) {
      if (!sensing || !video.isConnected || e.alpha == null) return;
      if (absolute && e.type !== 'deviceorientationabsolute') return;
      absolute = e.type === 'deviceorientationabsolute';
      heading = Math.round(e.webkitCompassHeading ?? (360 - e.alpha) % 360);
      tilt = Math.min(90, Math.max(-60, Math.round(Math.abs(e.beta) - 90)));
      status.textContent = tr('Check alignment against a compass.', 'تحقق من المحاذاة بالبوصلة.');
      draw();
    }
    $('orientation').onclick = async () => {
      try {
        if (!window.DeviceOrientationEvent) throw Error();
        if (
          DeviceOrientationEvent.requestPermission &&
          (await DeviceOrientationEvent.requestPermission()) !== 'granted'
        )
          throw Error();
        if (!video.isConnected) return;
        sensing = true;
        window.addEventListener('deviceorientation', orientation);
        window.addEventListener('deviceorientationabsolute', orientation);
        status.textContent = tr(
          'Waiting for sensors. Sliders override tracking.',
          'بانتظار المستشعرات. حرّك المؤشر للتحكم اليدوي.',
        );
      } catch {
        status.textContent = tr('Use manual controls.', 'استخدم التحكم اليدوي.');
      }
    };
    $('bearing').oninput = $('tilt').oninput = () => {
      sensing = false;
      status.textContent = '';
      heading = +$('bearing').value;
      tilt = +$('tilt').value;
      draw();
    };
    const clean = () => {
      stop();
      window.removeEventListener('deviceorientation', orientation);
      window.removeEventListener('deviceorientationabsolute', orientation);
      window.removeEventListener('pagehide', clean);
    };
    modal.addEventListener('replaceview', clean, { once: true });
    window.addEventListener('pagehide', clean);
    draw();
  };
})();
