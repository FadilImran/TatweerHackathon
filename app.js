(function () {
  'use strict';
  const { baseRoom, evaluate, equipment, directions, glazing, wallTypes } = Thermal;
  const $ = (id) => document.getElementById(id);
  const modal = $('modal');
  const cities = window.climateData;
  const icon = (name) => `<i data-lucide="${name}"></i>`;
  const drawIcons = () => lucide.createIcons({ attrs: { 'stroke-width': 1.8, 'aria-hidden': 'true' } });
  const fmt = (n, digits = 0) => n.toLocaleString('en-US', { maximumFractionDigits: digits });
  const esc = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const clock = (h) => `${String(h % 24).padStart(2, '0')}:00`;
  const storageKey = 'riwaq-project-1';
  // One-time migration for projects and cached weather saved before the rename.
  try {
    for (const key of Object.keys(localStorage)) {
      if (key === 'zill-project-1' || key.startsWith('zill-city-')) {
        const next = 'riwaq-' + key.slice(5);
        if (localStorage.getItem(next) === null) localStorage.setItem(next, localStorage.getItem(key));
        localStorage.removeItem(key);
      }
    }
  } catch {}
  const starter = baseRoom();
  const project = {
    rooms: [{ base: starter, plan: { ...starter, temp: 24, shade: true, inverter: true }, sample: true }],
    active: 0,
    place: 'liwa',
    tariff: 0.27,
    carbon: 0.3,
    period: 'year',
  };
  const initialRooms = structuredClone(project.rooms);
  let state = project;
  const { ranges, validateRoom } = Rooms;
  const withoutRoomScans = (state) => Rooms.withoutRoomScans(state, initialRooms);

  try {
    const raw = JSON.parse(localStorage.getItem(storageKey));
    const stored = raw && withoutRoomScans(raw);
    if (stored?.place?.startsWith('city')) {
      const cached = JSON.parse(localStorage.getItem('riwaq-city-' + stored.place));
      if (cached) cities[stored.place] = cached;
      else stored.place = 'liwa';
    }
    if (stored && !Object.hasOwn(cities, stored.place)) stored.place = 'liwa';
    if (stored?.rooms?.[stored.active]) {
      stored.rooms.forEach((r) => {
        validateRoom(r.base);
        validateRoom(r.plan);
      });
      state = stored;
      if (state.lab?.place?.startsWith('city')) {
        const key = state.lab.place;
        const cached = JSON.parse(localStorage.getItem('riwaq-city-' + key));
        if (cached) cities[key] = cached;
        else state.lab.place = 'liwa';
      }
    }
  } catch {
    /* Use the bundled scenario on first visit or after a corrupt save. */
  }
  let tab = 'studio',
    view = 'room',
    summary,
    baseSummary,
    scanJob,
    staged = [],
    scanBoundaries = [];
  const current = () => state.rooms[state.active];
  const room = () => current().plan;
  const placeKey = () => (tab === 'design' ? state.lab.place : state.place);
  const city = () => cities[placeKey()] || cities.liwa;
  function notify(message) {
    $('toast').textContent = message;
    clearTimeout(notify.timer);
    notify.timer = setTimeout(() => ($('toast').textContent = ''), 4000);
  }
  function save() {
    if (ScanVault.enabled)
      ScanVault.queue(
        state.rooms.filter((e) => e.kept),
        notify,
      );
    try {
      localStorage.setItem(storageKey, JSON.stringify(withoutRoomScans(state)));
    } catch {
      try {
        localStorage.setItem(
          storageKey,
          JSON.stringify(withoutRoomScans(state), (k, v) => (k === 'image' ? undefined : v)),
        );
        notify('Saved preferences. Design lab previews only fit in this session.');
      } catch {
        notify('This browser could not save the project. Keep this page open.');
      }
    }
  }
  function dialog(title, body, extra = '') {
    modal.dispatchEvent(new Event('replaceview'));
    modal.className = extra;
    modal.innerHTML = `<div class="modal-head"><h2 id="dialog-title">${esc(title)}</h2>
      <button class="icon" aria-label="Close dialog" data-action="close">${icon('x')}</button></div>${body}`;
    drawIcons();
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0;
  }
  modal.addEventListener('close', () => {
    if (modal.open) return;
    modal.dispatchEvent(new Event('replaceview'));
    scanJob?.abort();

    staged = [];
    scanBoundaries = [];
    modal.innerHTML = '';
  });
  modal.addEventListener('click', (e) => {
    if (e.target !== modal) return;
    const rect = modal.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)
      modal.close();
  });
  function action(id, label, symbol, cls = 'btn') {
    return `<button type="button" class="${cls}" data-action="${id}">${symbol ? icon(symbol) : ''}${label}</button>`;
  }
  const toggles = [
    ['shade', 'Exterior shading', 'blinds'],
    ['glazing', 'Low-E windows', 'panels-top-left'],
    ['wall', 'Improved insulation', 'brick-wall'],
    ['inverter', 'Inverter AC', 'air-vent'],
  ];
  const toggleOn = (r, k) =>
    k === 'glazing' ? r.glazing === 'lowe' : k === 'wall' ? r.wall === 'insulated' : r[k];
  function setToggle(r, k, on) {
    if (k === 'glazing') r.glazing = on ? 'lowe' : current().base.glazing === 'double' ? 'double' : 'single';
    else if (k === 'wall') r.wall = on ? 'insulated' : current().base.wall === 'block' ? 'block' : 'standard';
    else r[k] = on;
  }
  function controls() {
    return `<aside class="panel controls">
      <div class="row"><h2>Cooling settings</h2>${action('reset', 'Reset', 'rotate-ccw', 'textbtn')}</div>
      <div class="temp-header"><label for="temp">Target temperature</label>
        <div class="step"><button aria-label="Decrease temperature" data-action="minus">${icon('minus')}</button>
        <output id="degree" for="temp"></output><button aria-label="Increase temperature" data-action="plus">${icon('plus')}</button></div>
      </div>
      <input type="range" id="temp" aria-label="Target temperature" min="18" max="30" step=".5" value="${room().temp}">
      <div class="ticks"><span>18°C</span><span>24°C</span><span>30°C</span></div>
      <div class="toggle-group">${toggles
        .map(
          ([key, label, symbol]) => `<label class="setting">
        ${icon(symbol)}<span>${label}<small>${how[key]}</small></span><input type="checkbox" role="switch" data-upgrade="${key}" ${toggleOn(room(), key) ? 'checked' : ''}><b></b></label>`,
        )
        .join('')}</div>
      ${action('recommend', 'Explore cooling recommendations', 'sparkles', 'btn rec-button') + ''}
    </aside>`;
  }

  const capture = RoomCamera({ modal, $, dialog, icon, action, scan, startScan });
  function titleBar() {
    const entry = current();
    return `<div class="room-banner">
      <div class="room-info">
        <div class="eyebrow">${entry.sample ? 'Explore an example' : entry.reconstruction ? (entry.kept ? 'Your room scan · saved on device' : 'Your room scan · clears on reload') : 'Your cooling plan'}</div>
        <button class="room-title" data-action="choose"><h1>${esc(room().name)}</h1>${icon('chevron-down')}</button>
        <div id="metadata"></div>
        <div class="room-actions">${action('scan', 'Scan my room', 'scan-line', 'btn primary desktop-scan')}${action('recorder', 'Record room', 'video', 'btn primary phone-record')}${action('scan', 'Upload', 'upload', 'btn phone-record')}${action('edit', entry.reconstruction && !entry.edited ? 'Check estimates' : 'Edit room', 'sliders-horizontal', 'btn')}${entry.reconstruction ? action('refine', 'Refine 3D', 'box', 'btn') : ''}</div>
      </div>
      <button class="phone-pass" data-action="phoneqr" aria-label="Enlarge the QR code to record on a phone">
        <span class="code-image">${capture.code}</span>
        <span><b>${icon('smartphone')}Scan with your phone</b><small>Record a walkthrough and see your 3D room on your phone.</small><em>Enlarge code ${icon('expand')}</em></span>
      </button></div>`;
  }
  const demoObjects = [
    { label: 'Window', angle: 0, size: 0.2 },
    { label: 'Sofa', angle: 270, size: 0.17, color: 0xc5ab88 },
    { label: 'Chair', angle: 128, size: 0.07, color: 0xb58b59 },
    { label: 'Table', angle: 235, size: 0.06, color: 0x956542 },
    { label: 'Plant', angle: 322, size: 0.045 },
    { label: 'AC', angle: 90, size: 0.025 },
  ];
  function scanVisual(entry) {
    const { strips = [], count = 0, views = [] } = entry.reconstruction || {};
    const available = strips.filter((s) => s.image);
    const walk = view === 'walk' && available.length;
    const demo = view === 'demo';
    const model = !demo && !walk && !['plan', 'inside'].includes(view);
    const tools = model
      ? `<div class="scene-tools"><button type="button" aria-label="Toggle cooling suggestions" title="Show or hide upgrades" data-layer aria-pressed="true">${icon('layers')}</button>${entry.reconstruction && view === 'room' ? `<button title="Move furniture" aria-label="Move furniture" data-move aria-pressed="false">${icon('move')}</button>` : ''}<button data-zoom="1.18" aria-label="Zoom in">${icon('plus')}</button><button data-zoom="0.847" aria-label="Zoom out">${icon('minus')}</button></div>`
      : '';
    const plan = view === 'plan';
    const panes = [
      ['room', '3D twin', 'box'],
      ...(views.some((v) => v.image)
        ? [
            ['inside', 'Inside', 'view'],
            ['photo', 'Walls', 'image'],
          ]
        : []),
      ...(entry.sample ? [['demo', 'Illustration', 'image']] : []),
      ...(available.length ? [['walk', count > 1 ? 'Panorama' : 'Photo', 'images']] : []),
      ['plan', 'Plan', 'scan'],
    ];
    return `<section id="visual" class="visual model-view ${plan ? 'blueprint' : ''}">
 <div class="vis-bar"><div class="segments glass">${panes.map(([key, name, symbol]) => `<button data-view="${key}" aria-pressed="${view === key}">${icon(symbol)}${name}</button>`).join('')}</div><button class="expand icon" aria-label="Expand room" data-action="expand">${icon('expand')}</button></div>
 ${demo ? '<div class="stage"><div class="model"><img src="assets/living.png" alt="Example room illustration"></div></div>' : plan ? '<div class="stage"><div class="drawing" id="drawing"></div></div>' : walk ? `<div class="panorama" tabindex="0">${available.map((p, i) => `<img src="${p.image}" alt="Room view ${i + 1} from ${p.count} frames">`).join('')}</div>` : '<div class="canvas-viewport" id="room-canvas"></div>'}
 ${tools}<div class="vis-foot">${view === 'inside' ? '<span>Drag to look around · estimated angles</span>' : demo ? '<span>Example illustration</span>' : plan ? `<span>North up</span>${action('rotate', 'Rotate 90°', 'rotate-cw', 'textbtn')}` : walk ? `<span>${count} ${count === 1 ? 'photo' : 'frames'} · ${available.length === 1 ? (count > 1 ? 'Aligned panorama' : 'Original view') : available.length + ' separate views'}</span><span>Scroll to explore</span>` : `<span>${icon('info')} ${entry.sample ? 'Example model' : view === 'photo' ? 'Projected photos · unobserved areas blank' : 'Estimated layout · ' + count + ' views'}</span><button class="textbtn" data-turn="1">${icon('rotate-cw')} Rotate view</button>`}</div></section>`;
  }
  function showImpact(now, base) {
    summary = now;
    baseSummary = base;
    requestAnimationFrame(updateSun);
    $('figures').innerHTML = figures(now, base);
    $('mobile-impact').innerHTML =
      `<div><strong>${digits(periodView(now).energy)}</strong> kWh</div><div><strong>${digits(periodView(now).energy * state.carbon)}</strong> kg CO₂</div><a href="#impact" data-action="impact">${state.period === 'year' ? 'Yearly' : state.period === 'month' ? 'Monthly' : 'Daily'} ${icon('chevron-down')}</a>`;
  }
  const how = {
    shade: 'Block sunlight outside before it heats the glass.',
    glazing: 'A coating lets light in and keeps more heat out.',
    wall: 'Slow heat entering through the walls and roof.',
    inverter: 'Use an AC that adjusts its speed to save power.',
    warmer: 'One degree warmer means the AC has less work to do.',
  };

  function visual() {
    const entry = current();
    if (entry.reconstruction || entry.sample || !entry.image) return scanVisual(entry);
    const scanned = Boolean(entry.image);
    const planMode = view === 'plan' || (!scanned && !entry.sample);
    const heat = view === 'heat' && !planMode;
    const picture = scanned ? entry.image : 'assets/living.png';
    const point = entry.point || [0.327, 0.425];
    const windowSpot = `left:${point[0] * 100}%;top:${point[1] * 100}%`;
    const placeholder = entry.sample ? 'Illustrative room' : 'Room photo';
    return `<section class="visual ${planMode ? 'blueprint' : ''}" id="visual">
      <div class="vis-bar">
        ${`<div class="segments glass">${scanned || entry.sample ? `<button data-view="room" aria-pressed="${!planMode && !heat}">${icon(scanned ? 'image' : 'box')}${scanned ? 'Photo' : 'Room view'}</button>` : ''}
          <button data-view="plan" aria-pressed="${planMode}">${icon('scan')}Floor plan</button>
          ${entry.sample || (entry.point && scanned) ? `<button data-view="heat" aria-pressed="${heat}">${icon('thermometer-sun')}Heat map</button>` : ''}</div>`}
        <button class="expand icon" aria-label="Expand room view" data-action="expand">${icon('expand')}</button>
      </div>
      <div class="stage">${
        planMode
          ? '<div class="drawing" id="drawing"></div>'
          : `<div class="model ${scanned ? 'photo' : ''}" ${scanned ? `style="--aspect:${entry.aspect || 1.5}"` : ''}>
        <img src="${picture}" alt="${scanned ? 'Selected room scan' : 'Isometric cutaway of a sunlit living room with a split AC and large window'}">
        ${heat ? `<div id="thermal-layer" style="--wx:${point[0] * 100}%;--wy:${point[1] * 100}%"></div>` : ''}
        ${entry.sample || entry.point ? `<button class="spot solar" data-action="window" style="${windowSpot}" aria-label="Inspect window heat gain"><b></b></button>` : ''}
        ${entry.sample || entry.acPoint ? `<button class="spot cool" data-action="equipment" aria-label="Inspect air conditioner" style="${entry.acPoint ? `left:${100 * entry.acPoint[0]}%;top:${100 * entry.acPoint[1]}%` : ''}"><b></b></button>` : ''}
      </div>`
      }</div>
      <div class="vis-foot">${
        planMode
          ? `<span>${icon('move-up')} North up</span>${action('rotate', 'Rotate 90°', 'rotate-cw', 'textbtn')}`
          : heat
            ? '<span class="scale-label">Lower gain <b></b> Higher gain</span><span>Illustrative</span>'
            : `<span>${icon('info')}${placeholder}</span><span class="dot-key"><i></i>Window <i></i>${entry.sample ? 'Cooling' : ''}</span>`
      }</div>
    </section>`;
  }
  const periodOptions = () =>
    `<div class="segments">${[
      ['day', 'Daily'],
      ['month', state.period === 'month' ? monthName() : 'Monthly'],
      ['year', 'Yearly'],
    ]
      .map(
        ([key, label]) =>
          `<button data-period="${key}" aria-pressed="${state.period === key}">${label}</button>`,
      )
      .join('')}</div>`;
  function impactPanel() {
    return `<section class="impact panel" id="impact">
      <div class="row"><h2>Estimated impact <button class="inline-icon" data-action="help" aria-label="Impact assumptions">${icon('info')}</button></h2>${periodOptions()}</div>
      <div class="figures" id="figures" aria-live="polite"></div><button class="equiv" id="equiv" data-action="help"></button><div class="impact-note"><span>Compared with your starting ${tab === 'design' ? 'design' : 'room settings'} at this location.</span>${action('help', 'How is this calculated?', 'calculator', 'textbtn')}</div></section>`;
  }
  const arabic = () => document.documentElement.lang === 'ar';
  const target = () => (tab === 'design' ? state.lab : current());
  let undoState = [],
    releaseHouse,
    shadowHour = 16,
    shadowDate = new Date(Date.now() + city().offset * 3600000).toISOString().slice(0, 10);
  function remember(entries = [target()]) {
    undoState = entries.map((e) => [e, structuredClone(e.plan), structuredClone(e.base)]);
    $('undo').hidden = false;
  }
  function undo() {
    if (!undoState.length) return notify('No recent change to undo.');
    for (const [entry, plan, base] of undoState) {
      entry.plan = plan;
      entry.base = base;
    }
    undoState = [];
    $('undo').hidden = true;
    modal.close();
    save();
    render();
    notify('Last change undone.');
  }
  function sunlight() {
    return `<div class="daylight"><label for="sun-time">${icon('sun')} Sun & shadows</label><input id="sun-time" type="range" min="0" max="23.75" value="${shadowHour}" step=".25"><output id="sun-hour"></output><input id="sun-date" type="date" aria-label="Shadow date" value="${shadowDate}"></div>`;
  }
  function updateSun() {
    if (!$('sun-time')) return;
    $('sun-time').closest('.daylight').hidden =
      tab === 'studio' && (!['room', 'photo'].includes(view) || !$('room-canvas'));
    const day = (Date.parse(shadowDate) - Date.parse(shadowDate.slice(0, 4) + '-01-01')) / 86400000 + 1;
    $('sun-hour').textContent =
      clock(Math.floor(shadowHour)).slice(0, 3) + String((shadowHour * 60) % 60).padStart(2, '0');
    RiwaqScene.daylight(city(), day, shadowHour);
  }
  function guide() {
    if (state.guide === 3) return '';
    const step = state.guide || 0;
    return `<div class="guide"><b>${step + 1} / 3</b><strong>${['Confirm your location', 'Add or scan a room', 'Compare your savings'][step]}</strong>
      ${action(['location', 'scan', 'package'][step], ['Choose site', 'Scan room', 'See upgrades'][step], ['map-pin', 'camera', 'layers'][step], 'textbtn')}
      ${step === 1 ? action('new', 'Add manually', null, 'textbtn') : ''}
      ${action('nextStep', step === 2 ? 'Finish' : 'Next', 'arrow-right', 'btn primary')}
      <button data-action="skipGuide" class="icon" aria-label="Skip guide">${icon('x')}</button></div>`;
  }
  function periodView(stats) {
    const month = state.period === 'month' ? (state.month ?? new Date().getMonth()) : -1;
    const scale = state.period === 'day' ? 1 / 366 : 1;
    const source = month < 0 ? stats : stats.months[month];
    return {
      energy: source.energy * scale,
      litres: source.litres * scale,
      cost: Planning.bill(stats, state, month) * scale,
    };
  }
  function monthName() {
    return new Date(2024, state.month ?? new Date().getMonth(), 1).toLocaleDateString(
      arabic() ? 'ar-AE' : 'en-GB',
      { month: 'short' },
    );
  }
  async function vaultSave() {
    try {
      const items = state.rooms.filter((e) => e.scanned);
      await ScanVault.write(items);
      items.forEach((e) => (e.kept = true));
      notify('Scans saved on this device.');
      render();
    } catch {
      notify('Unable to save scans. Check available browser storage.');
    }
  }
  async function vaultClear() {
    try {
      await ScanVault.write([]);
      state.rooms.forEach((e) => delete e.kept);
      notify('Stored scans deleted. Open scans will clear on reload.');
      render();
    } catch {
      notify('Unable to delete stored scans. Check browser permissions.');
    }
  }
  function homePlan() {
    const entries = state.rooms.map((e) => ({ ...e, plan: Planning.packageFor(e.plan, city(), state).plan }));
    const after = House.evaluate(entries, 'plan', city()).total,
      now = House.evaluate(state.rooms, 'plan', city()).total;
    dialog(
      'Whole-home cooling plan',
      `<div class="modal-body analysis-page">${entries
        .map(
          (e, i) =>
            `<p><b>${esc(e.plan.name)}</b> · ${
              Planning.options(state.rooms[i].plan, city(), state)
                .map((o) => o.label)
                .join(' · ') || 'No additional upgrades'
            }</p>`,
        )
        .join('')}
    <div class="notice">Combined savings · ${fmt(now.energy - after.energy)} kWh/year · ${fmt(Planning.bill(now, state) - Planning.bill(after, state))} AED/year</div>
    <div class="modal-actions"><button id="accept-home" class="btn primary">Apply home plan</button></div></div>`,
    );
    $('accept-home').onclick = () => {
      remember(state.rooms);
      entries.forEach((e, i) => (state.rooms[i].plan = e.plan));
      modal.close();
      save();
      render();
    };
  }
  function digits(value) {
    return fmt(value, Math.abs(value) < 10 ? 2 : 1);
  }
  function figures(now, base) {
    const f = 1;
    now = periodView(now);
    base = periodView(base);
    const change = base.energy - now.energy;
    const stats = [
      ['zap', 'Electricity', now.energy, 'kWh', change, 'electric'],
      ['leaf', 'CO₂ emissions', now.energy * state.carbon, 'kg', change * state.carbon, 'co2'],
      ['wallet', 'Cooling cost', now.cost, 'AED', base.cost - now.cost, 'cost'],
      ['droplets', 'AC condensate', now.litres, 'L', null, 'water'],
    ];
    $('equiv').innerHTML = arabic()
      ? `يعادل الأثر الكربوني ${fmt((Math.abs(change) * state.carbon) / 22, 1)} شجرة لمدة سنة · مياه التكثيف تكفي لري نخلة ${fmt(now.litres / 100, 1)} يوم تقريباً`
      : `CO₂ ${change < 0 ? 'increase' : 'avoided'} ≈ ${fmt((Math.abs(change) * state.carbon) / 22, 1)} tree-years · Condensate ≈ ${fmt(now.litres / 100, 1)} days of watering one date palm`;
    return stats
      .map(
        ([symbol, label, value, unit, diff, cls]) => `<div class="stat ${cls}">
      <div class="stat-label"><span>${icon(symbol)}</span>${label}</div>
      <div class="value">${digits(value * f)} <small>${unit}</small></div>
      ${
        diff === null
          ? '<div class="caption">Potential recovery</div>'
          : Math.abs(diff * f) < 0.005
            ? '<div class="caption">Same as baseline</div>'
            : `<div class="delta ${diff < 0 ? 'worse' : ''}">${icon(diff > 0 ? 'arrow-down-right' : 'arrow-up-right')}${digits(Math.abs(diff) * f)} ${unit} ${diff > 0 ? 'saved' : 'extra'}<span> vs. baseline</span></div>`
      }
      </div>`,
      )
      .join('');
  }
  function render() {
    tab = ['design', 'rooms'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'studio';
    document.querySelectorAll('nav a').forEach((a) => a.classList.toggle('active', a.hash === '#' + tab));
    locations.label();
    document.body.classList.toggle('room-list', tab === 'rooms');
    document.querySelector('.utilities [data-action="share"]').style.display = tab === 'design' ? 'none' : '';
    releaseHouse?.();
    releaseHouse = null;
    RiwaqScene.release();
    if (tab === 'design') {
      designer.render();
      return;
    }
    if (tab === 'rooms') {
      renderRooms();
      drawIcons();
      return;
    }
    $('main').innerHTML =
      guide() +
      titleBar() +
      `<div class="workspace">${visual()}${sunlight()}${controls()}</div>` +
      insights.bar() +
      impactPanel() +
      `
      <div class="bottom-grid">
      <section class="panel below chart"><div class="row"><h2>Hourly electricity use</h2><div class="legend"><span>Baseline</span><span>Plan</span></div></div><div id="curve"></div></section>
      <section class="panel below" id="advice"></section></div>
      <section id="schedule" class="panel below"></section>
      <div class="method-row"><span id="reference"></span>${action('baseline', 'Set plan as baseline', 'flag', 'textbtn')}</div>`;
    refresh();
  }
  function refresh() {
    const r = room(),
      place = city();
    summary = evaluate(r, place);
    baseSummary = evaluate(current().base, place);
    $('metadata').innerHTML =
      `<span>${icon('maximize')}${fmt(r.width * r.depth, 2)} m²</span><b>·</b><span>${icon('compass')}${directions[r.facing]} facing</span><b>·</b><span>${icon('users')}${r.people} ${r.people === 1 ? 'person' : 'people'}</span>`;
    if ($('temp')) {
      $('temp').value = r.temp;
      $('degree').innerHTML = `${r.temp}<small>°C</small>`;
      $('temp').style.setProperty('--fill', ((r.temp - 18) / 12) * 100 + '%');
      $('temp').setAttribute('aria-valuetext', r.temp + ' degrees Celsius');
      document
        .querySelectorAll('[data-upgrade]')
        .forEach((i) => (i.checked = toggleOn(r, i.dataset.upgrade)));
    }
    showImpact(summary, baseSummary);

    $('reference').textContent =
      `Baseline · ${current().base.temp}°C · ${current().base.inverter ? 'Inverter AC' : 'Standard AC'} · ${current().base.shade ? 'Shaded' : 'Unshaded'} windows`;
    refreshVisual();
    $('curve').innerHTML = curve();
    $('advice').innerHTML = brief();
    dayPlan();

    drawIcons();
  }
  function refreshVisual() {
    const target = $('room-canvas'),
      r = room(),
      entry = current();
    const sizing = equipment(summary.peak);
    const modelKey = JSON.stringify([
      r.width,
      r.depth,
      r.height,
      r.glass,
      r.shade,
      r.wall,
      sizing.count,
      view,
      entry.reconstruction?.objects?.map(({ image, ...rest }) => rest),
    ]);
    if (target && target.dataset.model !== modelKey) {
      target.dataset.model = modelKey;
      RiwaqScene.show(
        target,
        {
          ...r,
          sizing,
          photoMode: view === 'photo',
          inside: view === 'inside',
          sample: entry.sample,
          finishes: entry.reconstruction?.finishes,
          onChange: () => {
            save();
            notify('Furniture position updated for this session.');
          },
          captureViews: (entry.reconstruction?.views || []).filter((v) => v.image),
        },
        entry.sample
          ? demoObjects
          : (entry.reconstruction?.objects || []).filter((o) => o.label !== 'AC' || entry.confirmed),
      );
      const move = $('visual').querySelector('[data-move]');
      if (move) move.setAttribute('aria-pressed', 'false');
      const layer = $('visual').querySelector('[data-layer]');
      if (layer && layer.getAttribute('aria-pressed') === 'false') RiwaqScene.overlay(false);
    }
    if ($('drawing')) $('drawing').innerHTML = floorPlan(room());
    if ($('thermal-layer')) {
      const fraction = summary.components[0] / (summary.components.reduce((a, b) => a + b, 0) || 1);
      $('thermal-layer').style.setProperty('--gain', Math.min(1, fraction * 2));
    }
    if ($('visual')) $('visual').classList.toggle('no-window', room().glass === 0);
  }

  function curve() {
    const max = Math.max(0.1, ...summary.hourly, ...baseSummary.hourly) * 1.12;
    const path = (values) =>
      values.map((v, i) => `${i ? 'L' : 'M'}${44 + i * 23.7},${152 - (133 * v) / max}`).join(' ');
    const plan = path(summary.hourly);
    const axes = [0, 0.5, 1]
      .map(
        (t) =>
          `<text x="32" y="${156 - t * 133}" text-anchor="end">${fmt(max * t, 2)}</text><path stroke="#e5e9e6" d="M41 ${152 - t * 133}H594"/>`,
      )
      .join('');
    return `<svg viewBox="0 0 612 186" role="img" aria-label="Average daily cooling electricity per hour in kWh. Peak load at ${clock(summary.peakHour)}.">
      <defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#9adccd" stop-opacity=".65"/><stop offset="1" stop-color="#9adccd" stop-opacity=".04"/></linearGradient></defs>
      ${axes}<path fill="url(#fill)" d="${plan} L589 152H44Z"/>
      <path fill="none" stroke="#a5a69d" stroke-width="2" stroke-dasharray="5,5" d="${path(baseSummary.hourly)}"/>
      <path fill="none" stroke="#0f8070" stroke-linejoin="round" stroke-width="3" d="${plan}"/>
      ${[0, 4, 8, 12, 16, 20, 23].map((h) => `<text x="${h * 23.7 + 44}" y="177" text-anchor="middle">${clock(h)}</text>`).join('')}
      ${summary.hourly.map((v, i) => `<rect x="${32 + i * 23.7}" y="15" width="23.7" height="140" fill="transparent"><title>${clock(i)} · ${digits(v)} kWh plan · ${digits(baseSummary.hourly[i])} kWh baseline</title></rect>`).join('')}</svg>
      <p class="sub">Mean kWh per hour across 2024 · ${esc(city().name)} local time</p>`;
  }
  function unitText(stats) {
    const spec = equipment(stats.peak);
    if (!spec.count) return 'No cooling load in this scenario';
    return `${spec.count} × ${fmt(spec.size)} BTU/h`;
  }
  function unitType() {
    const r = room(),
      spec = equipment(summary.peak);
    return spec.count > 1
      ? 'Zoned split units'
      : r.width * r.depth > 55
        ? 'Ceiling cassette'
        : 'Wall-mounted split';
  }
  function brief() {
    const r = room();
    return `<div class="row"><h2>AC sizing estimate</h2>${icon('air-vent')}</div>
      <strong class="unit-title">${unitText(summary)}</strong>
      <p>${summary.peak > 0 ? unitType() + ` · ${r.inverter ? 'Inverter' : 'Fixed speed'}` : 'Check the occupancy schedule and room inputs.'}</p>
      <p class="sub">Estimated peak ${digits(summary.peak / 1000)} kW thermal at ${clock(summary.peakHour)}.</p>
      ${action('equipment', 'Placement & sizing', 'arrow-up-right', 'textbtn')}`;
  }
  function floorPlan(r) {
    const unit = equipment(evaluate(r, city()).peak);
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
    return `<svg viewBox="0 0 600 404" role="img" aria-label="Plan, ${r.width} by ${r.depth} metres, main wall facing ${directions[r.facing]}">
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
  const select = (name, label, options, value) =>
    `<label class="field">${label}<select name="${name}">${Object.entries(options)
      .map(
        ([k, v]) =>
          `<option value="${esc(k)}" ${String(value) === k ? 'selected' : ''}>${esc(v.name ?? v)}</option>`,
      )
      .join('')}</select></label>`;
  const numeric = (key, label, value, range = ranges[key], step = 'any') =>
    `<label class="field">${label}<input name="${key}" type="number" min="${range[0]}" max="${range[1]}" step="${step}" value="${value}" required></label>`;
  const checkbox = (key, label, value) =>
    `<label class="check"><input type="checkbox" name="${key}" ${value ? 'checked' : ''}>${label}</label>`;
  const hours = Object.fromEntries(Array.from({ length: 24 }, (_, i) => [i, clock(i)]));
  const designer = createDesigner({
    $,
    state,
    city,
    icon,
    action,
    select,
    numeric,
    checkbox,
    hours,
    esc,
    fmt,
    dialog,
    modal,
    save,
    notify,
    confirmAction,
    impactPanel,
    remember,
    sunlight,
    tools: () => insights.bar(),
    arabic,
    showImpact,
    drawIcons,
  });

  function renderRooms() {
    releaseHouse?.();
    releaseHouse = null;
    const model = House.evaluate(state.rooms, 'plan', city());
    const { plans, total } = model;
    const base = House.evaluate(state.rooms, 'base', city()).total;
    $('main').innerHTML =
      `<div class="titlebar"><div><h1>My rooms</h1><p class="sub">${plans.length} ${plans.length === 1 ? 'room' : 'rooms'} in ${esc(city().name)} · Whole-home totals below</p></div>
      <div class="actions">${action('new', 'Add manually', 'plus')}${action('scan', 'Scan room', 'scan-line', 'btn primary')}</div></div>
      <div class="storage-actions">${state.rooms.some((e) => e.scanned && !e.kept) ? action('vaultSave', 'Save scans on device', 'hard-drive') : ''}${state.rooms.some((e) => e.kept) ? action('vaultClear', 'Delete saved scans', 'trash-2') : ''}${state.rooms.some((e) => e.scanned) ? '<span>Only explicitly saved scans survive reloads.</span>' : ''}
      ${action('homePlan', 'Whole-home cooling plan', 'layers', 'btn primary')}</div>
      ${plans.length > 1 ? '<section class="panel below" id="house"></section>' : ''}
      <div class="rooms-grid">${state.rooms
        .map(
          (e, i) => `<article class="panel room-card">
        <button data-room="${i}" class="room-thumb" aria-label="Open ${esc(e.plan.name)}">${e.image || e.sample ? `<img src="${e.image || 'assets/living.png'}" alt="">` : floorPlan(e.plan)}</button>
        <div class="room-info"><div class="row"><button data-room="${i}">${esc(e.plan.name)} ${icon('arrow-up-right')}</button>
        <button data-delete="${i}" class="icon" aria-label="Remove ${esc(e.plan.name)}">${icon('trash-2')}</button></div>
        <p>${fmt(e.plan.width * e.plan.depth, 2)} m² · ${e.plan.temp}°C · ${fmt(plans[i].energy)} kWh/yr</p></div></article>`,
        )
        .join('')}</div>
        ${impactPanel()}<div class="method-row">Total for the rooms shown above. Shared walls are included.</div>`;
    $('figures').innerHTML = figures(total, base);
    if ($('house')) releaseHouse = House.draw($('house'), model, state.rooms, fmt, esc);
  }

  function roomFields(r) {
    return `<div class="fields">
      <label class="field full">Room name<input required name="name" maxlength="45" value="${esc(r.name)}"></label>
      ${numeric('width', 'Main wall width (m)', r.width)}${numeric('depth', 'Depth (m)', r.depth)}
      ${numeric('height', 'Ceiling height (m)', r.height)}${numeric('glass', 'Window area (m²)', r.glass)}
      ${select('facing', 'Window faces', directions, r.facing)}${numeric('people', 'People', r.people, undefined, 1)}
      ${select('start', 'Cooling from', hours, r.start)}${select('end', 'Cooling until', hours, r.end)}
      ${numeric('temp', 'Target (°C)', r.temp, undefined, 0.5)}${numeric('existing', 'Installed BTU/h (0 if unknown)', r.existing)}
      </div><details><summary>Materials, appliances & AC</summary>
      <div class="fields">${select('glazing', 'Glazing', glazing, r.glazing)}${select('wall', 'Wall & roof', wallTypes, r.wall)}
      ${select('exposed', 'Exterior walls', { 1: 'One', 2: 'Two', 3: 'Three', 4: 'Four' }, r.exposed)}
      ${numeric('equipment', 'Lights & devices (W)', r.equipment)}
      ${numeric('cop', 'Rated cooling COP', r.cop)}
      ${checkbox('top', 'Exposed roof', r.top)}${checkbox('shade', 'Exterior shading', r.shade)}
      ${checkbox('inverter', 'Inverter upgrade', r.inverter)}${checkbox('fan', '45 W fan in use', r.fan)}</div>
      <p class="sub">Equal times mean all day. An exposed roof sits directly above the room. Outside shades block sun before it hits the glass. COP measures cooling per unit of electricity. The inverter assumes at least 3.9. A fan adds 45 W and may let you raise the target temperature.</p></details>`;
  }
  function readFields(form, original) {
    const raw = new FormData(form);
    const result = { ...original };
    for (const key of Object.keys(original)) {
      if (!form.elements.namedItem(key)) continue;
      if (typeof original[key] === 'boolean') result[key] = raw.has(key);
      else if (typeof original[key] === 'number') result[key] = Number(raw.get(key));
      else result[key] = raw.get(key).trim();
    }
    validateRoom(result);
    return result;
  }
  const formEnd = (label) =>
    `<div class="error" role="alert"></div><div class="modal-actions">${action('close', 'Cancel')}<button type="submit" class="btn primary">${label}</button></div>`;

  function bindForm(id, submit) {
    $(id).onsubmit = async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const btn = form.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      try {
        await submit(form);
      } catch (error) {
        form.querySelector('.error').textContent = error.message;
      } finally {
        if (btn) btn.disabled = false;
      }
    };
  }

  function openRoom(i) {
    state.active = i;
    view = 'room';
    save();
    modal.close();
    if (tab !== 'studio') location.hash = 'studio';
    else render();
    window.scrollTo(0, 0);
  }
  function addRooms(entries) {
    if (state.rooms.length === 1 && state.rooms[0].sample && !state.rooms[0].edited) state.rooms = [];
    const first = state.rooms.length;
    if (state.guide !== 3) state.guide = 2;
    state.rooms.push(...entries);
    if (entries.length > 1) {
      state.active = first;
      save();
      modal.close();
      if (tab === 'rooms') render();
      else location.hash = 'rooms';
    } else openRoom(first);
  }
  function editRoom(isNew = false) {
    const initial = isNew ? baseRoom('New room') : room();
    dialog(
      isNew ? 'Add a room' : 'Edit room',
      `<form class="modal-body" id="edit-form">
      <p class="sub">${isNew ? 'Set the starting conditions for this room.' : 'Changes update your plan. Keep your original baseline or replace it after editing.'}</p>
      ${roomFields(initial)}${formEnd(isNew ? 'Add room' : 'Save changes')}</form>`,
    );
    bindForm('edit-form', (form) => {
      const plan = readFields(form, initial);
      if (isNew) {
        addRooms([{ plan, base: { ...plan } }]);
        return;
      }
      if (state.guide !== 3) state.guide = 2;
      current().plan = plan;
      current().edited = true;
      save();
      modal.close();
      render();
    });
  }
  function choose() {
    dialog(
      'Choose a room',
      `<div class="modal-body">${state.rooms.map((e, i) => `<button class="option" data-room="${i}"><span>${esc(e.plan.name)} · ${fmt(e.plan.width * e.plan.depth, 1)} m²</span>${icon(i === state.active ? 'check' : 'chevron-right')}</button>`).join('')}
      <div class="modal-actions">${action('new', 'Add manually', 'plus')}${action('scan', 'Scan room', 'scan-line', 'btn primary')}</div></div>`,
    );
  }
  function scan() {
    dialog(
      'Scan your space',
      `<div class="modal-body"><p>Take a wide photo or turn slowly in a circle from the centre of the room. Keep the camera level so neighbouring views overlap. For a house tour, mark each new room after the scan.</p>
      <label class="drop" id="drop">${icon('scan-line')}<strong>Choose a photo or walkthrough</strong><span>JPG, PNG, WebP, MP4 or browser-supported video</span><input id="media" type="file" accept="image/*,video/*"></label>
      <div class="camera-options">${action('recorder', 'Record in app', 'video', 'btn primary')}<label class="btn">${icon('camera')}Take photo<input type="file" id="snap" accept="image/*" capture="environment"></label>
      </div>
      <p class="privacy">${icon('shield-check')} Your images are analysed on this device. Scans clear on reload unless you save them in My rooms.</p>
      <div class="modal-actions">${action('new', 'Enter details manually', 'pencil', 'textbtn')}</div></div>`,
    );
    for (const id of ['media', 'snap']) $(id).onchange = (e) => startScan(e.target.files[0]);
    $('drop').ondragover = (e) => {
      e.preventDefault();
    };
    $('drop').ondrop = (e) => {
      e.preventDefault();
      startScan(e.dataTransfer.files[0]);
    };
  }
  async function startScan(file) {
    if (!file) return;
    const job = (scanJob = new AbortController());
    dialog(
      'Analysing your space',
      `<div class="modal-body processing"><span class="spin"></span><h3 id="progress">Reading media…</h3><p>Scanning on this device. Video processing may take a moment.</p>${action('close', 'Cancel')}</div>`,
    );
    try {
      const frames = await RoomScan.scan(
        file,
        (text) => {
          if ($('progress') && !job.signal.aborted) $('progress').textContent = text;
        },
        job.signal,
      );
      if (job.signal.aborted || !modal.open) return;
      staged = frames;
      scanBoundaries = [];
      reviewScan();
    } catch (error) {
      if (job.signal.aborted || !modal.open) return;
      console.error(error);
      dialog(
        'Scan unavailable',
        `<div class="modal-body"><p>${esc(error.message).slice(0, 200)}</p><div class="modal-actions">${action('new', 'Enter manually')}${action('scan', 'Try again', 'scan-line', 'btn primary')}</div></div>`,
      );
    }
  }
  function reviewScan() {
    const starts = [0, ...scanBoundaries.sort((a, b) => a - b)];
    const groups = starts.map((start, i) => RoomScan.suggest(staged.slice(start, starts[i + 1])));
    dialog(
      'Review your scan',
      `<div class="modal-body">
      ${
        staged.length > 1
          ? `<p>${staged.length} frames · ${groups.length} ${groups.length === 1 ? 'room' : 'rooms'}. Tap a frame to start a new room there or merge it with the previous one.</p>
      <div class="frames">${staged.map((frame, i) => `<button data-frame="${i}" ${i === 0 ? 'disabled' : ''} aria-pressed="${starts.includes(i)}"><img src="${frame.image}" alt="">${fmt(frame.time, 1)}s ${starts.includes(i) ? '· Start' : ''}</button>`).join('')}</div>`
          : ''
      }
      <p class="notice">Room type and visible features are AI estimates. Dimensions, orientation, AC details and occupancy use editable starting values. Window area is approximate. Check them before sizing equipment.</p>
      <form id="review-form">${groups
        .map(
          (g, i) => `<fieldset class="review-block">
        <div class="scan-result"><img src="${g.image}" alt="Scan preview"><div><h3>${g.indoor ? esc(g.room.name) : 'Room unclear'}</h3><p>${g.visible.length ? 'Detected ' + g.visible.join(', ') : 'No clear features found. Check the starting values.'}</p>
        <p>${g.point ? 'Window area inferred from the image.' : 'Window area uses a default.'}</p></div></div>
        ${g.referenceWidth ? `<p class="sub">Width estimate uses the view at a door assumed to be 2.1 m tall. Check the actual wall width.</p>` : ''}
        ${g.possibleUnit ? `<label class="check ac-candidate"><input type="checkbox" class="ac-confirm">Possible wall AC spotted. Confirm if present.</label>` : ''}
        ${g.frames.length > 2 ? select('sweep', 'How did you film this room?', { 0: 'Automatic · partial pan or walkthrough', 1: 'Full 360° clockwise turn', '-1': 'Full 360° anticlockwise turn' }, 0) : ''}
        <details class="review-estimates"><summary>Check estimates for room ${i + 1} · ${g.room.width} × ${g.room.depth} m · ${g.room.temp}°C</summary>${roomFields(g.room)}</details>
      </fieldset>`,
        )
        .join(
          '',
        )}${formEnd(groups.length === 1 ? 'Create cooling plan' : 'Create ' + groups.length + ' plans')}</form></div>`,
    );
    const blocks = [...modal.querySelectorAll('fieldset')];
    blocks.forEach((block, i) => {
      for (const field of block.querySelectorAll('[name]')) field.name = i + '-' + field.name;
    });
    bindForm('review-form', async (form) => {
      const entries = await Promise.all(
        groups.map(async (g, i) => {
          const base = {};
          for (const [key, val] of Object.entries(g.room)) {
            const input = blocks[i].querySelector(`[name="${i}-${key}"]`);
            base[key] =
              typeof val === 'boolean'
                ? input.checked
                : typeof val === 'number'
                  ? Number(input.value)
                  : input.value.trim();
          }
          validateRoom(base);
          const img = blocks[i].querySelector('img');
          const confirmed = blocks[i].querySelector('.ac-confirm')?.checked;
          return {
            base,
            plan: { ...base },
            scanned: true,
            image: g.frames.length === 1 ? g.image : undefined,
            reconstruction: await Reconstruction.build(
              g.frames,
              Number(blocks[i].querySelector('[name$="-sweep"]')?.value || 0),
              base,
            ),
            point: g.point,
            acPoint: confirmed ? g.acPoint : null,
            confirmed,
            aspect: img.naturalWidth / img.naturalHeight || 1.5,
          };
        }),
      );
      if (form.isConnected && modal.open) addRooms(entries);
    });
    modal.querySelectorAll('[data-frame]').forEach(
      (b) =>
        (b.onclick = () => {
          const n = Number(b.dataset.frame);
          if (scanBoundaries.includes(n)) scanBoundaries = scanBoundaries.filter((i) => i !== n);
          else scanBoundaries.push(n);
          reviewScan();
        }),
    );
  }

  function help() {
    const r = tab === 'design' ? state.lab.plan : room();
    const now = tab === 'rooms' ? House.evaluate(state.rooms, 'plan', city()).total : evaluate(r, city()),
      base =
        tab === 'rooms'
          ? House.evaluate(state.rooms, 'base', city()).total
          : evaluate({ ...target().base, future: r.future }, city());
    const use = periodView(now).energy,
      change = periodView(base).energy - use;
    const period = { year: 'yearly', month: 'monthly', day: 'daily' }[state.period];
    dialog(
      'How we calculate impact',
      `<div class="modal-body advice">
 <p>We estimate cooling for ${esc(city().name)} using all 8,784 hours of 2024 weather. This is a simulation. Your meter and current weather may differ.</p>
 <div class="impact-math"><strong>Your ${period} estimate</strong>
 <p>Starting design <b>${digits(periodView(base).energy)} kWh</b> → current plan <b>${digits(use)} kWh</b></p>
 <p>CO₂ = ${digits(use)} kWh × ${fmt(state.carbon, 4)} kg/kWh ≈ <b>${digits(use * state.carbon)} kg</b></p>
 <p>Cooling cost · ${Planning.tariffs[state.rate || 'flat'][0]} ≈ <b>${digits(periodView(now).cost)} AED</b></p>
 <p>${digits(Math.abs(change))} kWh ${change < 0 ? 'extra' : 'saved'} means ${digits(Math.abs(change * state.carbon))} kg ${change < 0 ? 'more' : 'less'} CO₂ from electricity.</p></div>
 <p>Grid emissions and electricity prices are example rates shared by both pages. Change them for your local utility. Months use actual simulated hours. Daily values average the year. For scale only, we assume 22 kg CO₂ per tree per year and 100 L per date palm per day. These examples are not offsets or irrigation advice. Numbers are rounded for display.</p>
 <h3>Where the electricity number comes from</h3>
 <p>For each hour the AC is on, we add heat from sunlight, walls, roof, outdoor air, people and devices. We include moisture removal for a 55% humidity target. Divide the cooling needed by the AC efficiency (COP) and add any fan electricity. Then add up the hours.</p>
 <p>Each kWh of AC electricity provides an assumed ${fmt(r.inverter ? Math.max(3.9, r.cop) : r.cop, 2)} kWh of cooling. Exterior shades cut sunlight through glass by 64% in this model. Low-E glass reduces solar heat and insulation slows heat through the building. The inverter setting assumes a COP of at least 3.9.</p>
 <h3>What about water?</h3><p>AC condensate is water that could drip from the AC as it dries the air. We divide the energy used to remove moisture by the energy per litre of condensation. Actual collection depends on drainage. This number does not count as water saved.</p>
 <h3>How accurate is a scan?</h3><p>On-device vision identifies objects, roughly estimates their proportions and colours, and aligns overlapping views. The Captured walls view projects real photos onto the editable rectangular room using an assumed camera height and field of view. Blank areas are unobserved. Object depth, dimensions and placement remain approximate, especially with camera translation or unaligned footage. A heat overlay illustrates sunlight, without measuring surface temperature.</p>
 <p>The design lab models one rectangular building with four exposed sides, repeated floors and a single cooling schedule. Shade from nearby objects is an editable guess. Thermal mass represents walls and furnishings. The model omits detailed shadow geometry, duct losses and construction emissions. Check sizing with a professional.</p>
 <p class="sub">Weather by <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> under CC BY 4.0. Vision uses PP-MobileSeg Base.</p><div class="modal-actions">${action('location', 'Edit location & rates', 'map-pin', 'btn primary')}</div></div>`,
    );
  }

  function confirmAction(title, text, label, doIt) {
    dialog(
      title,
      `<div class="modal-body"><p>${esc(text)}</p><div class="modal-actions">${action('close', 'Cancel')}<button id="confirm" class="btn primary">${label}</button></div></div>`,
    );
    $('confirm').onclick = () => {
      doIt();
      save();
      modal.close();
      render();
    };
  }
  function updateTemp(value) {
    room().temp = Math.max(18, Math.min(30, value));
    save();
    refresh();
  }
  function orient(face) {
    room().facing = face;
    save();
    render();
  }
  function changeView(next) {
    RiwaqScene.release();
    view = next;
    const expanded = $('visual')?.classList.contains('expanded');
    $('visual').outerHTML = visual();
    if (expanded) $('visual').classList.add('expanded');
    refreshVisual();
    updateSun();
    drawIcons();
  }
  function toggleExpand() {
    const active = $('visual').classList.toggle('expanded');
    document.body.classList.toggle('expanded-view', active);
    const btn = $('visual').querySelector('.expand');
    btn.innerHTML = icon(active ? 'minimize' : 'expand');
    btn.setAttribute('aria-label', active ? 'Close expanded view' : 'Expand room view');
    drawIcons();
    btn.focus();
  }
  function refineTwin() {
    const rec = current().reconstruction;
    if (!rec) return;
    const list = structuredClone(rec.objects.filter((o) => o.label !== 'AC' || current().confirmed));
    const labels = [
      'Window',
      'Door',
      'Bed',
      'Sofa',
      'Chair',
      'Table',
      'Desk',
      'Wardrobe',
      'Fridge',
      'TV',
      'Plant',
      'AC',
    ];
    dialog(
      'Refine your 3D room',
      `<div class="modal-body"><p>Correct detected objects to match your room. Direction is relative to the main window (0°), clockwise. Distance is a fraction of the room footprint measured from its centre. Size scales the template. Wall-mounted items snap to their nearest wall.</p><form id="object-form"><div id="object-list"></div><button type="button" class="btn" id="object-add">Add object</button><p class="sub">These changes affect the visualization. Use Edit room to verify dimensions and thermal inputs.</p><div class="modal-actions">${action('close', 'Cancel')}<button class="btn primary">Save layout</button></div></form></div>`,
    );
    function read() {
      const rows = [...$('object-list').querySelectorAll('fieldset')];
      return rows.map((row, i) => ({
        ...list[i],
        label: row.querySelector('select').value,
        angle: +row.querySelector('[name=angle]').value,
        radius: +row.querySelector('[name=radius]').value,
        position:
          +row.querySelector('[name=angle]').value !== Math.round(list[i].angle) % 360 ||
          +row.querySelector('[name=radius]').value !==
            (list[i].radius ?? (list[i].label === 'Table' ? 0.1 : 0.34))
            ? undefined
            : list[i].position,
        scale: +row.querySelector('[name=scale]').value,
      }));
    }
    function draw() {
      $('object-list').innerHTML = list
        .map(
          (o, i) =>
            `<fieldset class="object-row"><div class="row"><strong>Object ${i + 1}</strong><button type="button" class="textbtn" data-remove-object="${i}">Remove</button></div><div class="fields">${select('label', 'Type', Object.fromEntries(labels.map((l) => [l, l])), o.label)}${numeric('angle', 'Direction (°)', Math.round(o.angle) % 360, [0, 359], 1)}${numeric('radius', 'Distance from centre', o.radius ?? (o.label === 'Table' ? 0.1 : 0.34), [0.04, 0.48], 0.01)}${numeric('scale', 'Size multiplier', o.scale ?? 1, [0.45, 1.65], 0.05)}</div></fieldset>`,
        )
        .join('');
      $('object-list')
        .querySelectorAll('[data-remove-object]')
        .forEach(
          (b) =>
            (b.onclick = () => {
              list.splice(0, list.length, ...read());
              list.splice(+b.dataset.removeObject, 1);
              draw();
            }),
        );
    }
    $('object-add').onclick = () => {
      list.splice(0, list.length, ...read());
      list.push({ label: 'Chair', angle: 180, size: 0.025, radius: 0.3, scale: 1 });
      draw();
    };
    $('object-form').onsubmit = (e) => {
      e.preventDefault();
      rec.objects = read();
      current().confirmed = rec.objects.some((o) => o.label === 'AC');
      save();
      modal.close();
      render();
      notify('Room layout updated.');
    };
    draw();
  }

  const { advice, acInfo } = createAdvice({
    getSummary: () => summary,
    how,
    remember,
    room,
    toggles,
    toggleOn,
    setToggle,
    evaluate,
    city,
    dialog,
    esc,
    digits,
    fmt,
    state,
    clock,
    directions,
    action,
    modal,
    current,
    save,
    render,
    equipment,
    unitText,
    unitType,
  });
  const { dayPlan, requestForecast, forecast } = createSchedule({
    room,
    city,
    evaluate,
    $,
    esc,
    action,
    clock,
    fmt,
    directions,
    drawIcons,
    icon,
  });
  const { share, previewImport } = createSharing({
    fmt,
    directions,
    current,
    state,
    room,
    dialog,
    action,
    $,
    modal,
    esc,
    cities,
    city,
    addRooms,
  });
  const insights = createInsights({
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
  });
  const commands = {
    undo,
    homePlan,
    vaultSave,
    vaultClear,
    package: () => insights.open('package'),
    nextStep: () => {
      state.guide = (state.guide || 0) + 1;
      save();
      render();
    },
    skipGuide: () => {
      state.guide = 3;
      save();
      render();
    },
    guide: () => {
      state.guide = 0;
      save();
      location.hash = 'studio';
      render();
      window.scrollTo(0, 0);
    },
    language: () => {
      RiwaqLanguage.toggle();
      render();
    },
    install: () => RiwaqInstall(dialog, arabic),
    refine: refineTwin,
    scan,
    choose,
    help,
    share,
    forecast: requestForecast,
    location: () => locations.open(),
    recorder: capture.recorder,
    phoneqr: capture.largeCode,
    new: () => editRoom(true),
    edit: () => editRoom(),
    close: () => modal.close(),
    minus: () => updateTemp(room().temp - 0.5),
    plus: () => updateTemp(room().temp + 0.5),
    reset: () => {
      remember();
      current().plan = structuredClone(current().base);
      save();
      render();
      notify('Baseline restored.');
    },
    baseline: () =>
      confirmAction(
        'Replace baseline?',
        'The current room settings will become the reference for future comparisons.',
        'Set baseline',
        () => {
          current().base = { ...room() };
        },
      ),
    recommend: advice,
    equipment: acInfo,
    expand: toggleExpand,
    plan: () => {
      modal.close();
      changeView('plan');
    },
    impact: () => $('impact').scrollIntoView({ behavior: 'smooth', block: 'center' }),

    rotate: () => orient((room().facing + 1) % 4),
    import: () => $('import-file').click(),
    window: () => {
      const r = room();
      const peak = summary.sunlight.indexOf(Math.max(...summary.sunlight));
      dialog(
        'Window heat gain',
        `<div class="modal-body advice"><h3>${directions[r.facing]} · ${fmt(r.glass, 2)} m² of glass</h3>
       <p>Average transmitted sunlight peaks around ${clock(peak)} at ${fmt(summary.sunlight[peak])} W. ${r.shade ? 'Exterior shading is active.' : 'Test exterior shading to reduce the heat entering this room.'}</p>
       <div class="modal-actions">${action('edit', 'Edit window')}${action('shade', r.shade ? 'Remove shading' : 'Apply shading', 'blinds', 'btn primary')}</div></div>`,
      );
    },
    shade: () => {
      remember();
      room().shade = !room().shade;
      save();
      modal.close();
      refresh();
    },
  };
  document.addEventListener('click', (e) => {
    const button = e.target.closest('button,[data-action]');
    if (!button) return;
    const d = button.dataset;
    if (d.tool) insights.open(d.tool);
    if (d.action && Object.hasOwn(commands, d.action)) {
      e.preventDefault();
      commands[d.action]();
    }
    if (d.zoom) RiwaqScene.zoom(+d.zoom);
    if (d.layer !== undefined) {
      const visible = button.getAttribute('aria-pressed') !== 'true';
      button.setAttribute('aria-pressed', visible);
      RiwaqScene.overlay(visible);
    }
    if (d.move !== undefined) {
      const on = RiwaqScene.arrange();
      button.setAttribute('aria-pressed', on);
      notify(on ? 'Drag a piece of furniture to reposition it.' : 'Layout updated. Drag to rotate.');
    }
    if (d.turn) RiwaqScene.rotate(Math.PI / 4);
    if (d.view) changeView(d.view);
    if (d.period) {
      state.period = d.period;
      save();
      render();
    }
    if (d.room !== undefined) openRoom(Number(d.room));
    if (d.orient !== undefined) orient(Number(d.orient));
    if (d.delete !== undefined) {
      const i = Number(d.delete);
      confirmAction('Remove room?', `Remove ${state.rooms[i].plan.name} and its preview?`, 'Remove', () => {
        state.rooms.splice(i, 1);
        if (i < state.active) state.active--;
        if (!state.rooms.length) state.rooms = structuredClone(initialRooms);
        state.active = Math.min(state.active, state.rooms.length - 1);
        view = 'room';
      });
    }
  });
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el.id === 'sun-time') {
      shadowHour = +el.value;
      updateSun();
    }
    if (el.id === 'sun-date' && el.value) {
      shadowDate = el.value;
      updateSun();
    }
    if (el.dataset.roomSide) {
      state.rooms[+el.dataset.roomSide].side = +el.value;
      save();
      render();
    }
    if (el.id === 'temp') updateTemp(Number(el.value));
    if (el.dataset.upgrade) {
      setToggle(room(), el.dataset.upgrade, el.checked);
      save();
      refresh();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.open && document.body.classList.contains('expanded-view'))
      toggleExpand();
  });
  function route() {
    if (modal.open) modal.close();
    document.body.classList.remove('expanded-view');
    render();
    window.scrollTo(0, 0);
    if (location.hash === '#record') {
      history.replaceState(null, '', '#studio');
      capture.recorder();
    }
    if (location.hash.startsWith('#share=')) {
      const raw = location.hash.slice(7);
      history.replaceState(null, '', '#studio');
      try {
        previewImport(JSON.parse(decodeURIComponent(raw)));
      } catch {
        notify('This room link is incomplete.');
      }
    }
  }
  const locations = SitePicker({
    $,
    cities,
    city,
    placeKey,
    tab: () => tab,
    state,
    dialog,
    modal,
    action,
    icon,
    numeric,
    select,
    save,
    render,
    notify,
  });
  window.addEventListener('hashchange', route);
  // Immediately migrate any legacy storage, even before the next edit.
  save();
  route();
  locations.automatic();
  ScanVault.read()
    .then((items) => {
      if (!items.length) return;
      if (state.rooms.length === 1 && state.rooms[0].sample && !state.rooms[0].edited) state.rooms = [];
      state.rooms.push(...items.map((e) => ({ ...e, kept: true })));
      if (!modal.open) render();
    })
    .catch(() => notify('Unable to restore saved scans.'));
})();
