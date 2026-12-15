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
  const storageKey = 'zill-project-1';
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
  const ranges = {
    width: [1, 40],
    depth: [1, 40],
    height: [2, 8],
    glass: [0, 320],
    people: [0, 200],
    equipment: [0, 20000],
    exposed: [1, 4],
    facing: [0, 3],
    start: [0, 23],
    end: [0, 23],
    temp: [18, 30],
    cop: [1, 6],
    existing: [0, 1000000],
  };
  function validateRoom(r) {
    if (!r || typeof r.name !== 'string' || !r.name.trim() || r.name.length > 45)
      throw new Error('Give the room a name of up to 45 characters.');
    for (const [key, [min, max]] of Object.entries(ranges)) {
      if (!Number.isFinite(r[key]) || r[key] < min || r[key] > max)
        throw new Error(`Check ${key} (${min}–${max}).`);
    }
    if (
      !['people', 'exposed', 'facing', 'start', 'end'].every((k) => Number.isInteger(r[k])) ||
      !['shade', 'inverter', 'fan', 'top'].every((k) => typeof r[k] === 'boolean') ||
      !Object.hasOwn(glazing, r.glazing) ||
      !Object.hasOwn(wallTypes, r.wall)
    )
      throw new Error('Check the room inputs.');
    if (r.glass > r.width * r.height + 0.0001)
      throw new Error('Window area exceeds the width × height of the main wall.');
  }
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey));
    if (stored?.place?.startsWith('city')) {
      const cached = JSON.parse(localStorage.getItem('zill-city-' + stored.place));
      if (cached) cities[stored.place] = cached;
      else stored.place = 'liwa';
    }
    if (stored?.rooms?.[stored.active] && cities[stored.place]) {
      stored.rooms.forEach((r) => {
        validateRoom(r.base);
        validateRoom(r.plan);
      });
      state = stored;
      if (state.lab?.place?.startsWith('city')) {
        const key = state.lab.place;
        const cached = JSON.parse(localStorage.getItem('zill-city-' + key));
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
    scanBoundaries = [],
    geoJob;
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
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      try {
        localStorage.setItem(
          storageKey,
          JSON.stringify(state, (k, v) => (k === 'image' ? undefined : v)),
        );
        notify('Saved room details. Photo previews only fit in this session.');
      } catch {
        notify('This browser could not save the project. Keep this page open.');
      }
    }
  }
  function dialog(title, body, extra = '') {
    modal.className = extra;
    modal.innerHTML = `<div class="modal-head"><h2 id="dialog-title">${esc(title)}</h2>
      <button class="icon" aria-label="Close dialog" data-action="close">${icon('x')}</button></div>${body}`;
    drawIcons();
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0;
  }
  modal.addEventListener('close', () => {
    if (modal.open) return;
    scanJob?.abort();
    geoJob?.abort();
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
  function titleBar() {
    const r = room();
    return `<div class="titlebar"><div>
       <div class="eyebrow">${current().sample ? 'Example room · try your own photo or video' : current().reconstruction ? 'Your scan · editable digital room model' : 'Your cooling plan'}</div>
<button class="room-title" data-action="choose"><h1>${esc(r.name)}</h1>${icon('chevron-down')}</button>
       <div id="metadata"></div>
    </div><div class="actions">${action('edit', current().reconstruction && !current().edited ? 'Check estimates' : 'Edit room', 'sliders-horizontal', current().reconstruction && !current().edited ? 'btn warning' : 'btn')}${current().reconstruction ? action('refine', 'Refine 3D', 'box') : ''}${action('scan', 'Scan my room', 'scan-line', 'btn primary')}</div></div>`;
  }

  const demoObjects = [
    { label: 'Window', angle: 0, size: 0.2 },
    { label: 'Sofa', angle: 90, size: 0.17, color: 0xc5ab88 },
    { label: 'Chair', angle: 240, size: 0.07, color: 0xb58b59 },
    { label: 'Table', angle: 155, size: 0.06, color: 0x956542 },
    { label: 'Plant', angle: 335, size: 0.045 },
    { label: 'AC', angle: 90, size: 0.025 },
  ];
  function scanVisual(entry) {
    const { strips = [], count = 0, views = [] } = entry.reconstruction || {};
    const available = strips.filter((s) => s.image);
    const walk = view === 'walk' && available.length;
    const demo = view === 'demo';
    const plan = view === 'plan';
    const panes = [
      ['room', '3D twin', 'box'],
      ...(views.some((v) => v.image) ? [['photo', 'Captured walls', 'image']] : []),
      ...(entry.sample ? [['demo', 'Illustration', 'image']] : []),
      ...(available.length ? [['walk', count > 1 ? 'Walkthrough' : 'Photo', 'images']] : []),
      ['plan', 'Floor plan', 'scan'],
    ];
    return `<section id="visual" class="visual model-view ${plan ? 'blueprint' : ''}">
 <div class="vis-bar"><div class="segments glass">${panes.map(([key, name, symbol]) => `<button data-view="${key}" aria-pressed="${view === key}">${icon(symbol)}${name}</button>`).join('')}</div><button class="expand icon" aria-label="Expand room" data-action="expand">${icon('expand')}</button></div>
 ${demo ? '<div class="stage"><div class="model"><img src="assets/living.png" alt="Example room illustration"></div></div>' : plan ? '<div class="stage"><div class="drawing" id="drawing"></div></div>' : walk ? `<div class="panorama" tabindex="0">${available.map((p, i) => `<img src="${p.image}" alt="Room view ${i + 1} from ${p.count} frames">`).join('')}</div>` : '<div class="canvas-viewport" id="room-canvas"></div>'}
 <div class="vis-foot">${plan ? `<span>North up</span>${action('rotate', 'Rotate 90°', 'rotate-cw', 'textbtn')}` : walk ? `<span>${count} ${count === 1 ? 'photo' : 'frames'} · ${available.length === 1 ? (count > 1 ? 'Aligned panorama' : 'Original view') : available.length + ' separate views'}</span><span>Scroll to explore</span>` : `<span>${icon('info')} ${entry.sample ? 'Example model' : view === 'photo' ? 'Projected photos · unobserved areas blank' : 'Estimated layout · ' + count + ' views'}</span><button class="textbtn" data-turn="1">${icon('rotate-cw')} Rotate view</button>`}</div></section>`;
  }
  function showImpact(now, base) {
    summary = now;
    baseSummary = base;
    $('figures').innerHTML = figures(now, base);
    $('mobile-impact').innerHTML =
      `<div><strong>${digits(now.energy * factor())}</strong> kWh</div><div><strong>${digits(now.energy * state.carbon * factor())}</strong> kg CO₂</div><a href="#impact" data-action="impact">${state.period === 'year' ? 'Yearly' : state.period === 'month' ? 'Monthly' : 'Daily'} ${icon('chevron-down')}</a>`;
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
      ['month', 'Monthly'],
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
      <div class="figures" id="figures" aria-live="polite"></div><div class="impact-note"><span>Compared with your starting ${tab === 'design' ? 'design' : 'room settings'} at this location.</span>${action('help', 'How is this calculated?', 'calculator', 'textbtn')}</div></section>`;
  }
  function factor() {
    return state.period === 'year' ? 1 : state.period === 'month' ? 1 / 12 : 1 / 366;
  }
  function digits(value) {
    return fmt(value, Math.abs(value) < 10 ? 2 : 1);
  }
  function figures(now, base) {
    const f = factor(),
      change = base.energy - now.energy;
    const stats = [
      ['zap', 'Electricity', now.energy, 'kWh', change, 'electric'],
      ['leaf', 'CO₂ emissions', now.energy * state.carbon, 'kg', change * state.carbon, 'co2'],
      ['wallet', 'Cooling cost', now.energy * state.tariff, 'AED', change * state.tariff, 'cost'],
      ['droplets', 'AC condensate', now.litres, 'L', null, 'water'],
    ];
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
    $('city').textContent = city().name + (city().country ? ', ' + city().country : ', UAE');
    document.body.classList.toggle('room-list', tab === 'rooms');
    document.querySelector('.utilities [data-action="share"]').style.display = tab === 'design' ? 'none' : '';
    ZillScene.release();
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
      titleBar() +
      `<div class="journey"><div><span class="journey-num">01</span><strong>Capture</strong><small>Scan your space</small></div><div><span class="journey-num">02</span><strong>Explore</strong><small>Tap markers in the 3D twin</small></div><div><span class="journey-num">03</span><strong>Save energy</strong><small>Compare changes live</small></div></div>` +
      `<div class="workspace">${visual()}${controls()}</div>` +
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
      entry.reconstruction?.objects,
    ]);
    if (target && target.dataset.model !== modelKey) {
      target.dataset.model = modelKey;
      ZillScene.show(
        target,
        {
          ...r,
          sizing,
          photoMode: view === 'photo',
          captureViews: (entry.reconstruction?.views || []).filter((v) => v.image),
        },
        entry.sample
          ? demoObjects
          : (entry.reconstruction?.objects || []).filter((o) => o.label !== 'AC' || entry.confirmed),
      );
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
    showImpact,
    drawIcons,
  });

  function renderRooms() {
    const plans = state.rooms.map((r) => evaluate(r.plan, city()));
    const sum = (key) => plans.reduce((total, p) => total + p[key], 0);
    const total = { energy: sum('energy'), litres: sum('litres') };
    const base = { energy: state.rooms.reduce((n, e) => n + evaluate(e.base, city()).energy, 0) };
    $('main').innerHTML =
      `<div class="titlebar"><div><h1>My rooms</h1><p class="sub">${plans.length} ${plans.length === 1 ? 'room' : 'rooms'} in ${esc(city().name)} · Whole-home totals below</p></div>
      <div class="actions">${action('new', 'Add manually', 'plus')}${action('scan', 'Scan room', 'scan-line', 'btn primary')}</div></div>
      <div class="rooms-grid">${state.rooms
        .map(
          (e, i) => `<article class="panel room-card">
        <button data-room="${i}" class="room-thumb" aria-label="Open ${esc(e.plan.name)}">${e.image || e.sample ? `<img src="${e.image || 'assets/living.png'}" alt="">` : floorPlan(e.plan)}</button>
        <div class="room-info"><div class="row"><button data-room="${i}">${esc(e.plan.name)} ${icon('arrow-up-right')}</button>
        <button data-delete="${i}" class="icon" aria-label="Remove ${esc(e.plan.name)}">${icon('trash-2')}</button></div>
        <p>${fmt(e.plan.width * e.plan.depth, 2)} m² · ${e.plan.temp}°C · ${fmt(plans[i].energy)} kWh/yr</p></div></article>`,
        )
        .join('')}</div>
        ${impactPanel()}<div class="method-row">Total for the rooms shown above. Rooms are modelled independently.</div>`;
    $('figures').innerHTML = figures(total, base);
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
    state.rooms.push(...entries);
    openRoom(first);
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
      <div class="camera-options"><label class="btn">${icon('camera')}Take photo<input type="file" id="snap" accept="image/*" capture="environment"></label>
      <label class="btn">${icon('video')}Record video<input type="file" id="record" accept="video/*" capture="environment"></label></div>
      <p class="privacy">${icon('shield-check')} Your images are analysed on this device. Room settings, the 3D layout and preview images stay in this browser.</p>
      <div class="modal-actions">${action('new', 'Enter details manually', 'pencil', 'textbtn')}</div></div>`,
    );
    for (const id of ['media', 'snap', 'record']) $(id).onchange = (e) => startScan(e.target.files[0]);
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
            image: g.frames.length === 1 ? g.image : undefined,
            reconstruction: await Reconstruction.build(g.frames),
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
  function advice() {
    const r = room();
    const changes = [];
    for (const [key, label] of toggles) {
      if (toggleOn(r, key)) continue;
      const test = { ...r };
      setToggle(test, key, true);
      changes.push({ label, test, key });
    }
    if (r.temp < 27)
      changes.push({
        label: `Raise the target to ${r.temp + 1}°C`,
        test: { ...r, temp: r.temp + 1 },
        key: 'warmer',
      });
    const actions = changes
      .map((c) => ({ ...c, saving: summary.energy - evaluate(c.test, city()).energy }))
      .filter((c) => c.saving > 0.05)
      .sort((a, b) => b.saving - a.saving);
    const peakLight = summary.sunlight.indexOf(Math.max(...summary.sunlight));
    const cooler = summary.weather
      .map((v, h) => (v < r.temp - 1 && Thermal.occupied(r, h) ? h : null))
      .filter((v) => v !== null);
    dialog(
      'Your cooling plan',
      `<div class="modal-body advice">
      <p class="sub">${esc(r.name)} · ${esc(city().name)} · ${r.temp}°C target</p>
      <h3>Ranked by annual electricity savings</h3>
      <p>Test each change against your current plan. Applying a change recalculates the remaining options.</p>
      ${actions.map((c, i) => `<div class="suggestion"><div><strong>${c.label}</strong><p>${how[c.key]}</p><small>${digits(c.saving)} kWh · ${digits(c.saving * state.carbon)} kg CO₂ saved per year</small></div><button data-suggestion="${i}" class="btn">Apply</button></div>`).join('') || '<p class="notice">All modelled upgrades are active or offer no further savings.</p>'}
      <h3>Daily operation</h3>
      <p>Schedule cooling ${r.start === r.end ? 'all day' : `from ${clock(r.start)} to ${clock(r.end)}`} at ${r.temp}°C. ${r.glass ? `Shade the ${directions[r.facing].toLowerCase()} window before its average solar peak at ${clock(peakLight)}.` : 'This room has no window in the model.'}</p>
      <p>${cooler.length ? 'Outdoor temperatures average below target during ' + cooler.length + ' occupied hours, starting at ' + clock(cooler[0]) + '. Check humidity, dust and current conditions before ventilating.' : 'Average outdoor temperatures offer little free cooling during these hours. Ventilate when outdoor air is cooler, dry and clean.'}</p>
      <h3>Condensate recovery</h3><p>The estimated moisture load corresponds to up to ${fmt(summary.litres)} L/year of AC condensate. Check drain access and water quality before considering non-potable reuse.</p>
      <div class="modal-actions">${action('equipment', 'Equipment & placement', 'air-vent', 'btn primary')}</div></div>`,
    );
    modal.querySelectorAll('[data-suggestion]').forEach(
      (b) =>
        (b.onclick = () => {
          current().plan = actions[b.dataset.suggestion].test;
          save();
          render();
          advice();
        }),
    );
  }
  function acInfo() {
    const r = room(),
      spec = equipment(summary.peak);
    dialog(
      'Equipment & placement',
      `<div class="modal-body advice">
    <div class="notice"><h3>${unitText(summary)}</h3>Modelled peak ${fmt(spec.btu)} BTU/h · ${digits(summary.peak / 1000)} kW of cooling</div>
    ${
      spec.count
        ? `<h3>${unitType()} · ${r.inverter ? 'inverter' : 'fixed speed'}</h3>
      <p>${spec.count > 1 ? 'Divide the occupied space into ' + spec.count + ' zones. Space the indoor units across the wall opposite the main window for an initial layout.' : unitType() === 'Ceiling cassette' ? 'Consider a central ceiling position with clear airflow in each direction.' : `Try a high position facing the occupied space. The proposed markers account for visible obstructions in the scan. Keep airflow clear of tall furniture and direct drafts away from seats or beds.`}</p>`
        : ''
    }
      ${r.existing ? `<p>Installed capacity is ${fmt(r.existing)} BTU/h, ${fmt(Math.abs(r.existing - spec.btu))} BTU/h ${r.existing >= spec.btu ? 'above' : 'below'} the estimated peak.</p>` : ''}
      ${current().confirmed && !r.existing ? '<p>You confirmed a wall AC in the scan. Enter the capacity on its label under Edit room to compare it with the estimate.</p>' : ''}
      <h3>Before buying</h3><p>These are preliminary sizes rounded to common nominal capacities. Confirm high-temperature output, drainage, air distribution and final sizing with a qualified installer. The 3D markers prefer the opposite wall and avoid detected openings when possible. They show suggested mounting positions and airflow directions. Check actual clearances, pipe routes and obstacles before installation.</p>
      <div class="modal-actions">${action('edit', 'Edit details', 'pencil')}${action('plan', 'View floor plan', 'scan', 'btn primary')}</div></div>`,
    );
  }

  const forecast = new Map();
  function dayPlan() {
    const r = room(),
      data = city(),
      live = forecast.get(data);
    const month = new Date().getMonth();
    const today = new Date();
    const date = new Date(Date.UTC(2024, month, today.getDate()));
    const firstDay = 1 + (date.getTime() - Date.UTC(2024, 0, 1)) / 86400000;
    const offset = (firstDay - 1) * 24;
    const day = live || { ...data, firstDay, hours: data.hours.map((arr) => arr.slice(offset, offset + 24)) };
    const stats = evaluate(r, day);
    const [temperature, humidity] = day.hours;
    const blocks = [];
    for (let h = 0; h < 24; h++) {
      let action = 'Away';
      if (Thermal.occupied(r, h)) {
        const dryEnough = humidity[h] < 65;
        const coolEnough = temperature[h] < r.temp - 1;
        if (coolEnough && dryEnough) action = 'Ventilation possible';
        else if (stats.hourly[h] > 0.001) action = 'Cool to ' + r.temp + '°C';
        else action = 'Standby';
      }
      const last = blocks.at(-1);
      if (last?.action === action) last.end++;
      else blocks.push({ action, start: h, end: h + 1 });
    }
    const period = live
      ? `Forecast for ${live.date}`
      : date.toLocaleDateString('en-GB', { dateStyle: 'medium', timeZone: 'UTC' }) + ' · Historical day';
    const solar = stats.sunlight;
    const peak = Math.max(...solar);
    const high = solar.map((v, i) => (v >= 0.55 * peak ? i : -1)).filter((i) => i >= 0);
    $('schedule').innerHTML = `<div class="row"><div><h2>Cooling schedule</h2>
      <p class="sub">${esc(data.name)} · ${period}</p></div>
      ${action('forecast', live ? 'Refresh forecast' : 'Use today’s weather', 'cloud-sun', 'btn')}</div>
      <div class="day-grid">${blocks
        .map((block) => {
          const temps = temperature.slice(block.start, block.end);
          const weather =
            temps.length === 1
              ? `${fmt(temps[0], 1)}°C`
              : `${fmt(Math.min(...temps), 1)}–${fmt(Math.max(...temps), 1)}°C`;
          const symbol =
            block.action === 'Away' ? 'moon' : block.action.startsWith('Cool') ? 'snowflake' : 'wind';
          return `<div class="day-box"><span>${clock(block.start)} – ${block.end === 24 ? '24:00' : clock(block.end)}</span><strong>${icon(symbol)} ${block.action === 'Away' ? 'Outside schedule' : block.action}</strong><span>Outside ${weather}</span></div>`;
        })
        .join('')}</div>
      <p class="sub">${peak > 1 ? `Use shade on the ${directions[r.facing].toLowerCase()} window from ${clock(high[0])} to ${clock(high.at(-1) + 1)} to cover the strongest sunlight. ` : ''}Ventilation suggestions depend on outdoor temperature and humidity. Check dust and air quality before opening windows.</p>
      <div id="weather-status" role="status"></div>`;
  }
  async function requestForecast() {
    const place = city();
    const status = $('weather-status');
    status.textContent = 'Fetching today’s local forecast…';
    const params = new URLSearchParams({
      latitude: place.lat,
      longitude: place.lon,
      forecast_days: 1,
      timezone: 'auto',
      hourly: 'temperature_2m,relative_humidity_2m,direct_normal_irradiance,diffuse_radiation',
    });
    try {
      const response = await fetch('https://api.open-meteo.com/v1/forecast?' + params, {
        signal: AbortSignal.timeout(12000),
      });
      const data = await response.json();
      const fields = params
        .get('hourly')
        .split(',')
        .map((k) => data.hourly[k]);
      if (!fields.every((a) => a.length === 24 && a.every(Number.isFinite)))
        throw new Error('Incomplete weather');
      const date = data.hourly.time[0].slice(0, 10);
      const firstDay = 1 + (Date.parse(date) - Date.parse(date.slice(0, 4) + '-01-01')) / 86400000;
      forecast.set(place, {
        ...place,
        firstDay,
        date,
        hours: fields,
        offset: data.utc_offset_seconds / 3600,
      });
      if (place === city() && $('schedule')) {
        dayPlan();
        drawIcons();
      }
    } catch {
      if (place === city() && $('weather-status'))
        $('weather-status').textContent = 'Forecast unavailable. Showing the last available schedule.';
    }
  }
  function locationDialog() {
    dialog(
      'Location & rates',
      `<form id="rates" class="modal-body">
      <p>Choose the weather for ${tab === 'design' ? 'this building site' : 'all your rooms'}. Estimates use a full year of hourly weather, including solar radiation and humidity.</p>
      ${select('city', 'Location', cities, placeKey())}
      <details open><summary>Find a city or enter coordinates</summary><div class="searchline"><input type="search" placeholder="City or 23.13, 53.78" aria-label="City or latitude, longitude" id="query">${action('search', 'Search')}</div><div id="matches" role="status"></div></details>
      <div class="fields">${numeric('tariff', 'Electricity (AED/kWh)', state.tariff, [0, 99])}${numeric('carbon', 'Grid CO₂ (kg/kWh)', state.carbon, [0, 10])}</div>
      <p class="sub">Tariff and grid intensity are example values. Enter your own rates for local estimates.</p>
      ${formEnd('Update location')}</form>`,
    );
    bindForm('rates', (form) => {
      const data = new FormData(form);
      state.tariff = Number(data.get('tariff'));
      state.carbon = Number(data.get('carbon'));
      if (tab === 'design') state.lab.place = data.get('city');
      else state.place = data.get('city');
      save();
      modal.close();
      render();
    });
    $('query').onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        searchCity();
      }
    };
  }
  async function searchCity() {
    const name = $('query').value.trim();
    if (name.length < 2) {
      $('matches').textContent = 'Type at least two letters.';
      return;
    }
    geoJob?.abort();
    const job = (geoJob = new AbortController());
    const output = $('matches');
    output.textContent = 'Searching…';
    try {
      const coordinates = name.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
      let results;
      if (coordinates) {
        const latitude = +coordinates[1],
          longitude = +coordinates[2];
        if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
          output.textContent = 'Check latitude and longitude.';
          return;
        }
        results = [
          {
            latitude,
            longitude,
            id: `site${latitude}_${longitude}`,
            name: `${latitude}, ${longitude}`,
            country_code: 'Site',
          },
        ];
      } else {
        const res = await fetch(
          'https://geocoding-api.open-meteo.com/v1/search?count=5&language=en&name=' +
            encodeURIComponent(name),
          { signal: job.signal },
        );
        results = (await res.json()).results || [];
      }

      output.textContent = results.length ? '' : 'No locations found.';
      results.forEach((c) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'option';
        b.textContent = [c.name, c.admin1, c.country].filter(Boolean).join(', ');
        b.onclick = async () => {
          output.textContent = 'Loading hourly weather…';
          const hourly = 'temperature_2m,relative_humidity_2m,direct_normal_irradiance,diffuse_radiation';
          const params = new URLSearchParams({
            latitude: c.latitude,
            longitude: c.longitude,
            start_date: '2024-01-01',
            end_date: '2024-12-31',
            hourly,
            timezone: 'auto',
          });
          try {
            const data = await (
              await fetch('https://archive-api.open-meteo.com/v1/archive?' + params, { signal: job.signal })
            ).json();
            const hours = hourly.split(',').map((k) => data.hourly[k]);
            if (!hours.every((arr) => arr.length === 8784 && arr.every(Number.isFinite)))
              throw new Error('Missing hours');
            const item = {
              requestedLat: c.latitude,
              requestedLon: c.longitude,
              name: c.name,
              country: c.country_code,
              lat: data.latitude,
              lon: data.longitude,
              offset: data.utc_offset_seconds / 3600,
              hours,
            };
            const key = 'city' + c.id;
            cities[key] = item;
            try {
              localStorage.setItem('zill-city-' + key, JSON.stringify(item));
            } catch {
              output.textContent = 'City available for this visit only.';
            }
            const list = $('rates').elements.city;
            if (!Array.from(list.options).some((o) => o.value === key))
              list.add(new Option(c.name + ', ' + c.country_code, key));
            list.value = key;
            output.textContent = 'Weather loaded. Select Update location to apply.';
          } catch {
            if (!job.signal.aborted) {
              output.textContent = 'Weather unavailable for this location.';
              const station = Object.entries(cities)
                .filter(([key]) => !key.startsWith('city'))
                .map(([key, s]) => ({
                  key,
                  s,
                  km:
                    111 *
                    Math.hypot(
                      s.lat - c.latitude,
                      (s.lon - c.longitude) * Math.cos((c.latitude * Math.PI) / 180),
                    ),
                }))
                .sort((a, b) => a.km - b.km)[0];
              if (station && station.km < 180) {
                const fallback = document.createElement('button');
                fallback.type = 'button';
                fallback.className = 'option';
                fallback.textContent =
                  'Use ' + station.s.name + ' weather (about ' + Math.round(station.km) + ' km away)';
                fallback.onclick = () => {
                  const key = 'city' + c.id;
                  cities[key] = {
                    ...station.s,
                    name: c.name,
                    country: c.country_code,
                    requestedLat: c.latitude,
                    requestedLon: c.longitude,
                    proxy: station.s.name,
                    proxyKm: Math.round(station.km),
                  };
                  try {
                    localStorage.setItem('zill-city-' + key, JSON.stringify(cities[key]));
                  } catch {}
                  const list = $('rates').elements.city;
                  if (![...list.options].some((o) => o.value === key))
                    list.add(new Option(c.name + ' (nearby station)', key));
                  list.value = key;
                  output.textContent = 'Nearby weather selected. Update location to apply.';
                };
                output.append(fallback);
              }
            }
          }
        };
        output.append(b);
        if (coordinates) b.click();
      });
    } catch {
      if (!job.signal.aborted)
        output.textContent =
          'Search needs an internet connection. The eight built-in locations work offline.';
    }
  }

  function help() {
    const r = tab === 'design' ? state.lab.plan : room();
    const now = evaluate(r, city()),
      base = evaluate(tab === 'design' ? state.lab.base : current().base, city());
    const use = now.energy * factor(),
      change = (base.energy - now.energy) * factor();
    const period = { year: 'yearly', month: 'monthly', day: 'daily' }[state.period];
    dialog(
      'How we calculate impact',
      `<div class="modal-body advice">
 <p>We estimate cooling for ${esc(city().name)} using all 8,784 hours of 2024 weather. This is a simulation. Your meter and current weather may differ.</p>
 <div class="impact-math"><strong>Your ${period} estimate</strong>
 <p>Starting design <b>${digits(base.energy * factor())} kWh</b> → current plan <b>${digits(use)} kWh</b></p>
 <p>CO₂ = ${digits(use)} kWh × ${fmt(state.carbon, 4)} kg/kWh ≈ <b>${digits(use * state.carbon)} kg</b></p>
 <p>Cost = ${digits(use)} kWh × ${fmt(state.tariff, 4)} AED/kWh ≈ <b>${digits(use * state.tariff)} AED</b></p>
 <p>${digits(Math.abs(change))} kWh ${change < 0 ? 'extra' : 'saved'} means ${digits(Math.abs(change * state.carbon))} kg ${change < 0 ? 'more' : 'less'} CO₂ from electricity.</p></div>
 <p>Grid emissions and electricity prices are example rates shared by both pages. Change them for your local utility. Monthly and daily values divide annual totals by 12 or 366. Numbers are rounded for display.</p>
 <h3>Where the electricity number comes from</h3>
 <p>For each hour the AC is on, we add heat from sunlight, walls, roof, outdoor air, people and devices. We include moisture removal for a 55% humidity target. Divide the cooling needed by the AC efficiency (COP) and add any fan electricity. Then add up the hours.</p>
 <p>Each kWh of AC electricity provides an assumed ${fmt(r.inverter ? Math.max(3.9, r.cop) : r.cop, 2)} kWh of cooling. Exterior shades cut sunlight through glass by 64% in this model. Low-E glass reduces solar heat and insulation slows heat through the building. The inverter setting assumes a COP of at least 3.9.</p>
 <h3>What about water?</h3><p>AC condensate is water that could drip from the AC as it dries the air. We divide the energy used to remove moisture by the energy per litre of condensation. Actual collection depends on drainage. This number does not count as water saved.</p>
 <h3>How accurate is a scan?</h3><p>On-device vision identifies objects, roughly estimates their proportions and colours, and aligns overlapping views. The Captured walls view projects real photos onto the editable rectangular room using an assumed camera height and field of view. Blank areas are unobserved. Object depth, dimensions and placement remain approximate, especially with camera translation or unaligned footage. A heat overlay illustrates sunlight, without measuring surface temperature.</p>
 <p>The design lab models one rectangular building with four exposed sides, repeated floors and a single cooling schedule. Shade from nearby objects is an editable guess. The model omits thermal storage, detailed shadows, duct losses and construction emissions. Check sizing with a professional.</p>
 <p class="sub">Weather by <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> under CC BY 4.0. Vision uses NVIDIA SegFormer for non-commercial evaluation.</p><div class="modal-actions">${action('location', 'Edit location & rates', 'map-pin', 'btn primary')}</div></div>`,
    );
  }

  function share() {
    const file = location.protocol === 'file:';
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    const payload = {
      base: current().base,
      plan: room(),
      place: state.place,
      tariff: state.tariff,
      carbon: state.carbon,
    };
    const page = location.href.split('#')[0];
    const url = page + '#share=' + encodeURIComponent(JSON.stringify(payload));
    dialog(
      'Share a room',
      `<div class="modal-body"><p>Share the current design and baseline. Photos and videos stay on this device.</p>
      ${
        file || local
          ? '<p class="notice">Use the project file to move a room between devices. When you open Riwaq at a network address, this panel also shows a QR code.</p>'
          : `<div id="qr"></div><p class="sub" id="qr-caption">Scan with your phone to open Riwaq. A local network link requires both devices on the same Wi-Fi.</p>
         <label class="check"><input id="transfer" type="checkbox">Include this room’s settings in the code</label>`
      }
      <div class="modal-actions">${action('import', 'Import file', 'upload')}${action('download', 'Save room', 'download', 'btn primary')}</div>
      <input type="file" id="import-file" accept=".json,application/json" hidden><p id="import-error" class="error"></p></div>`,
    );
    if ($('qr')) {
      const drawCode = () => {
        const qr = qrcode(0, 'L');
        qr.addData($('transfer').checked ? url : page);
        try {
          qr.make();
          $('qr').innerHTML = qr.createSvgTag({ scalable: true, margin: 12 });
        } catch {
          $('qr').textContent = 'Use Save room for this larger plan.';
        }
      };
      $('transfer').onchange = drawCode;
      drawCode();
    }
    modal.querySelector('[data-action="download"]').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
      );
      a.download = 'riwaq-room.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    };
    $('import-file').onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        if (file.size > 50000) throw new Error('Too large');
        previewImport(JSON.parse(await file.text()));
      } catch {
        $('import-error').textContent = 'Choose a valid Riwaq room file.';
      }
    };
  }
  function previewImport(data) {
    validateRoom(data.plan);
    validateRoom(data.base);
    const clean = (r) => Object.fromEntries(Object.keys(baseRoom()).map((k) => [k, r[k]]));
    const localWeather = Object.hasOwn(cities, data.place);
    dialog(
      'Import room',
      `<div class="modal-body"><h3>${esc(data.plan.name)}</h3>
      <p>${fmt(data.plan.width * data.plan.depth, 2)} m² · ${data.plan.temp}°C · ${directions[data.plan.facing]} facing</p>
      <p class="sub">Importing adds this room and uses ${esc(localWeather ? cities[data.place].name : city().name)} for the project. ${localWeather ? '' : 'The original custom location is unavailable here.'}</p>
      <div class="modal-actions">${action('close', 'Cancel')}<button class="btn primary" id="accept-room">Import room</button></div></div>`,
    );
    $('accept-room').onclick = () => {
      if (localWeather) state.place = data.place;
      if (Number.isFinite(data.tariff) && data.tariff >= 0 && data.tariff <= 99) state.tariff = data.tariff;
      if (Number.isFinite(data.carbon) && data.carbon >= 0 && data.carbon <= 10) state.carbon = data.carbon;
      addRooms([{ plan: clean(data.plan), base: clean(data.base) }]);
    };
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
    ZillScene.release();
    view = next;
    const expanded = $('visual')?.classList.contains('expanded');
    $('visual').outerHTML = visual();
    if (expanded) $('visual').classList.add('expanded');
    refreshVisual();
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
        scale: +row.querySelector('[name=scale]').value,
      }));
    }
    function draw() {
      $('object-list').innerHTML = list
        .map(
          (o, i) =>
            `<fieldset class="object-row"><div class="row"><strong>Object ${i + 1}</strong><button type="button" class="textbtn" data-remove-object="${i}">Remove</button></div><div class="fields">${select('label', 'Type', Object.fromEntries(labels.map((l) => [l, l])), o.label)}${numeric('angle', 'Direction (°)', Math.round(o.angle), [0, 359], 1)}${numeric('radius', 'Distance from centre', o.radius ?? (o.label === 'Table' ? 0.1 : 0.34), [0.04, 0.48], 0.01)}${numeric('scale', 'Size multiplier', o.scale ?? 1, [0.45, 1.65], 0.05)}</div></fieldset>`,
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

  const commands = {
    refine: refineTwin,
    scan,
    choose,
    help,
    share,
    forecast: requestForecast,
    location: locationDialog,
    search: searchCity,
    new: () => editRoom(true),
    edit: () => editRoom(),
    close: () => modal.close(),
    minus: () => updateTemp(room().temp - 0.5),
    plus: () => updateTemp(room().temp + 0.5),
    reset: () => {
      current().plan = { ...current().base };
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
    if (d.action && Object.hasOwn(commands, d.action)) {
      e.preventDefault();
      commands[d.action]();
    }
    if (d.turn) ZillScene.rotate(Math.PI / 4);
    if (d.view) changeView(d.view);
    if (d.period) {
      state.period = d.period;
      save();
      document
        .querySelectorAll('[data-period]')
        .forEach((b) => b.setAttribute('aria-pressed', b.dataset.period === d.period));
      if (tab === 'rooms') {
        renderRooms();
        drawIcons();
      } else if (tab === 'design') designer.update();
      else refresh();
    }
    if (d.room !== undefined) openRoom(Number(d.room));
    if (d.orient !== undefined) orient(Number(d.orient));
    if (d.delete !== undefined) {
      const i = Number(d.delete);
      confirmAction(
        'Remove room?',
        `Remove ${state.rooms[i].plan.name} and its saved preview from this browser?`,
        'Remove',
        () => {
          state.rooms.splice(i, 1);
          if (i < state.active) state.active--;
          if (!state.rooms.length) state.rooms = structuredClone(initialRooms);
          state.active = Math.min(state.active, state.rooms.length - 1);
          view = 'room';
        },
      );
    }
  });
  document.addEventListener('input', (e) => {
    const el = e.target;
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
  window.addEventListener('hashchange', route);
  route();
})();
