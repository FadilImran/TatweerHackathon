import { Thermal, Planning } from '@riwaq/model';
import { RiwaqScene } from '../../features/twin/scene';
import { RoomScan } from '../../features/scan/vision';
export const createDesigner = function (api) {
  const {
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
    tools,
    showImpact,
    drawIcons,
  } = api;
  const { evaluate, baseRoom, directions, wallTypes, glazing } = Thermal;
  const copy = structuredClone;
  const initial = {
    ...baseRoom('Villa'),
    width: 14,
    depth: 10,
    height: 3.2,
    floors: 2,
    people: 6,
    temp: 24,
    exposed: 4,
    equipment: 1300,
    ratios: [38, 20, 18, 20],
    coolRoof: false,
    ach: 0.5,
    obstruction: 0,
    vegetation: 0,
  };
  const lab = (state.lab ??= {
    base: copy(initial),
    plan: copy(initial),
    place: state.place,
    site: null,
    building: null,
    saved: [],
  });
  let panel = 0,
    job,
    proposals = [],
    refreshId,
    latest,
    geometryKey = '';
  const sides = ['Front', 'Right', 'Back', 'Left'];
  const groups = ['Layout', 'Windows', 'Shell', 'Cooling'];
  const btn = (task, label, symbol, cls = 'btn') =>
    `<button type="button" data-lab="${task}" class="${cls}">${symbol ? icon(symbol) : ''}${label}</button>`;
  function fields(i, r) {
    const n = (k, title, a, b, step = 'any') => numeric(k, title, r[k], [a, b], step);
    const check = (k, title, why) =>
      `<div class="full">${checkbox(k, title, r[k])}<small>${why}</small></div>`;
    const slide = (key, label, v, max = 90) =>
      `<label class="lab-slide">${label}<output>${v}%</output><input name="${key}" type="range" min="0" max="${max}" value="${v}" style="--fill:${(v / max) * 100}%"></label>`;
    switch (i) {
      case 0:
        return `${select('facing', 'Front faces', directions, r.facing)}${n('floors', 'Floors', 1, 12, 1)}${n('width', 'Front width (m)', 3, 100)}${n('depth', 'Depth (m)', 3, 100)}${n('height', 'Floor height (m)', 2, 8)}${n('people', 'Total people', 0, 1000, 1)}<small class="full">The model uses a rectangular footprint with four exposed sides. Change “Front faces” to compare directions. Drag the model to look around.</small>`;
      case 1:
        return `<small class="full">Slide to set how much of each wall is glass, including all floors. Sides run clockwise from the front.</small>${r.ratios.map((v, j) => slide('side' + j, sides[j] + ' · ' + directions[(r.facing + j) % 4], v)).join('')}${select('glazing', 'Window glass', glazing, r.glazing)}${slide('obstruction', 'Existing shade', r.obstruction)}${check('shade', 'Add exterior shades', 'Screens or overhangs block sun before it reaches the glass. Existing shade is the share already blocked by trees or nearby buildings.')}`;
      case 2:
        return `${select('wall', 'Walls and roof', wallTypes, r.wall)}${n('ach', 'Air changes / h', 0, 5)}<small class="full">Insulation slows heat entering the building. Air changes measure how much outdoor air enters each hour, including leaks.</small>${check('coolRoof', 'Reflective roof', 'A lighter finish absorbs less sunlight and reduces heat from the roof.')}${slide('vegetation', 'Visible greenery', r.vegetation, 100)}<small>For the illustration only. Set the actual shade under Windows.</small>`;
      case 3:
        return `${n('temp', 'Target (°C)', 18, 30, 0.5)}${n('equipment', 'Lights & devices (W)', 0, 100000)}${select('start', 'Cooling starts', hours, r.start)}${select('end', 'Cooling ends', hours, r.end)}${n('cop', 'AC efficiency (COP)', 1, 8)}<small>Higher COP means more cooling per unit of electricity. Equal times mean all day.</small>${check('inverter', 'High-efficiency inverter AC', 'The compressor adapts to demand. We model a COP of at least 3.9. Enter the actual rating if you know it.')}`;
    }
  }
  function evidence(k) {
    const item = lab[k],
      isSite = k === 'site';
    return `<button class="evidence" data-lab="${k}">${item?.image ? `<img src="${item.image}" alt="">` : `<i>${icon(isSite ? 'trees' : 'building-2')}</i>`}<span><strong>${item ? 'Review' : 'Add'} ${k} ${item ? 'scan' : 'media'}</strong><small>${item ? `${item.count} views · ${item.note}` : isSite ? 'Photos or video of the plot' : 'Façade photos or walkthrough'}</small></span>${icon(item ? 'chevron-right' : 'plus')}</button>`;
  }
  function render() {
    cancelAnimationFrame(refreshId);
    geometryKey = '';
    const r = lab.plan;
    $('main').innerHTML =
      `<div class="titlebar lab-heading"><div><div class="eyebrow">For building designers</div><h1>Building design lab</h1><p>Design for the desert, starting with whatever you know.</p></div><div class="actions">${action('location', 'Site · ' + esc(city().name), 'map-pin', 'btn primary')}${btn('save', 'Save design', 'bookmark')}</div></div>
 <section class="site-intro"><div class="site-top"><div><span class="eyebrow">01 / Climate brief</span><h2>Start with your site</h2><p>Coordinates alone unlock climate-specific design guidance. Add a survey or a floor plan whenever you have one.</p></div><form id="site-coords"><label>Latitude<input name="lat" type="number" step="any" min="-90" max="90" required value="${city().requestedLat ?? city().lat}"></label><label>Longitude<input name="lon" type="number" step="any" min="-180" max="180" required value="${city().requestedLon ?? city().lon}"></label><button class="btn primary">${icon('map-pin')} Analyse site</button></form></div><div id="climate-brief"></div></section>
 <div class="section-kicker"><span>02 / Optional building information</span><span>${lab.checked ? 'Inputs reviewed' : lab.site || lab.building || lab.drawing ? 'Estimates need review' : 'Example dimensions used'}</span></div>
 <div class="inputs-strip">${evidence('site')}${evidence('building')}<button class="evidence" data-lab="drawing"><i>${icon('scan')}</i><span><strong>${lab.drawing ? 'Review floor plan' : 'Add planned design'}</strong><small>Floor plan image + scale</small></span>${icon('plus')}</button><button class="evidence ${lab.checked ? '' : 'uncertain'}" data-lab="review"><i>${icon(lab.checked ? 'list-checks' : 'scan-eye')}</i><span><strong>${lab.checked ? 'Edit all inputs' : 'Review assumptions'}</strong><small>${lab.checked ? 'Edit building & baseline' : lab.site || lab.building ? 'Check estimates and defaults' : 'Example villa · edit dimensions'}</small></span>${icon('chevron-right')}</button></div>
 <div class="section-kicker"><span>03 / Explore cooling options</span><span>Editable concept model</span></div><div class="workspace lab-space">
 <section id="visual" class="visual model-view"><div class="vis-bar"><span class="studio-tag">${icon('box')} Concept model</span><button class="icon expand" data-action="expand" aria-label="Expand building">${icon('expand')}</button></div>
 <div class="canvas-viewport" id="lab-canvas"></div>
 <div class="vis-foot"><span id="area"></span><button class="textbtn" data-turn="1">${icon('rotate-cw')} Rotate view</button></div></section>
 ${sunlight()}<section class="panel lab-controls"><div class="row"><h2>Building settings</h2>${btn('reset', 'Reset', 'rotate-ccw', 'textbtn')}</div>
 <div class="segments lab-tabs">${groups.map((label, i) => `<button data-lab="tab${i}" aria-pressed="${i === panel}">${label}</button>`).join('')}</div>
 <div class="fields" id="lab-fields">${fields(panel, r)}</div></section></div>
 ${tools()}<section class="panel below" id="passive"></section>${impactPanel()}
 <section class="panel below" id="strategies"></section>
 <div class="bottom-grid"><section id="rotation" class="panel below"></section><section class="panel below" id="loads"></section></div>
 <section id="saved" class="panel below"></section>
 <div class="method-row"><span>Compare with your starting design at the same location.</span>${btn('baseline', 'Use current design as baseline', 'flag', 'textbtn')}</div>`;
    $('site-coords').onsubmit = (e) => {
      e.preventDefault();
      const lat = e.currentTarget.elements.lat.value,
        lon = e.currentTarget.elements.lon.value;
      document.querySelector('.lab-heading [data-action="location"]').click();
      $('query').value = lat + ', ' + lon;
      modal.querySelector('[data-action="search"]').click();
    };
    update();
  }
  function climateBrief(r) {
    const c = city(),
      [temps, rh, beam] = c.hours;
    const hoursHot = temps.filter((t) => t >= 35).length;
    const peak = Math.max(...temps);
    const humid = temps.filter((t, i) => t >= 29 && rh[i] >= 65).length;
    const coolNights = temps.filter((t, i) => (i % 24 >= 20 || i % 24 < 6) && t < r.temp - 2).length;
    const strong = beam.filter((v) => v >= 500).length;
    // A unit window on each orientation isolates the effect of the sun
    // through glazing while keeping the rest of the test building identical.
    const single = {
      ...baseRoom(),
      width: 6,
      depth: 6,
      glass: 10,
      exposed: 1,
      top: false,
      start: 0,
      end: 0,
      temp: r.temp,
    };
    const exposures = directions
      .map((name, facing) => ({ name, load: evaluate({ ...single, facing }, c).components[0] }))
      .sort((a, b) => b.load - a.load);
    const f = exposures[0].name.toLowerCase(),
      least = exposures.at(-1).name.toLowerCase();
    $('climate-brief').innerHTML =
      `<div class="climate-chips"><div><small>Peak outdoor heat</small><strong>${fmt(peak, 1)}°C</strong><span>${fmt(hoursHot)} hours ≥35°C</span></div><div><small>Strong direct sun</small><strong>${fmt(strong)} h</strong><span>≥500 W/m² beam</span></div><div><small>Hot & humid</small><strong>${fmt(humid)} h</strong><span>≥29°C and ≥65% RH</span></div><div><small>Cooler night hours</small><strong>${fmt(coolNights)} h</strong><span>2°C below target</span></div></div>
      <div class="climate-guides"><article><b>Orient and shade</b><p>${f[0].toUpperCase() + f.slice(1)} receives the most glazing solar gain in our test. Put more shaded openings on the ${least} side. Consider deep overhangs for high sun, vertical screens for low morning and afternoon sun.</p></article><article><b>Shape and materials</b><p>${hoursHot > 1200 ? 'Use compact forms, shaded courtyards, continuous insulation and a reflective roof. Avoid large exposed west glazing.' : 'Balance seasonal daylight with insulated walls and adjustable shading.'} Recessed windows and shaded entrances help protect occupied spaces.</p></article><article><b>Cooling and ventilation</b><p>${humid > 500 ? 'Plan dehumidification and filtered outdoor air.' : 'Prioritize efficient cooling and controlled outdoor air.'} ${coolNights > 300 ? 'Consider night flushing only when the air is cooler, clean and suitably dry.' : 'Natural night cooling has limited opportunities at this target.'} Check wind, dust and actual ventilation requirements before implementation.</p></article></div><small class="climate-source">2024 hourly weather · ${esc(c.name)}${c.proxy ? ' · Nearby ' + esc(c.proxy) + ' weather (~' + c.proxyKm + ' km away)' : ' · Weather grid ' + fmt(c.lat, 3) + ', ' + fmt(c.lon, 3)}. Climate guidance is preliminary; add dimensions for building-specific estimates.</small>`;
  }
  function ranking(r, now) {
    const options = directions.map((label, i) => ({
      label,
      i,
      value: evaluate({ ...r, facing: i }, city()).energy,
    }));
    const best = options.reduce((a, b) => (a.value < b.value ? a : b));
    const worst = Math.max(...options.map((o) => o.value));
    $('rotation').innerHTML =
      `<h2>Which direction should the front face?</h2><p>Annual AC electricity with the same floor plan. Tap a direction to try it.</p><div class="compass-grid">${options.map((o) => `<button data-lab="face${o.i}" aria-pressed="${o.i === r.facing}"><strong>${icon('arrow-up')}${o.label}</strong><b>${fmt(o.value)} kWh</b><i style="width:${(100 * o.value) / (worst || 1)}%"></i><small>${o.value - best.value < 0.5 ? 'Lowest use' : '+' + fmt(o.value - best.value) + ' kWh'}</small></button>`).join('')}</div>`;
    const hotWalls = r.ratios
      .map((ratio, j) => {
        let ratios = r.ratios.slice();
        ratios[j] = Math.min(15, ratio);
        return { ratios, j, gain: now.energy - evaluate({ ...r, ratios }, city()).energy };
      })
      .sort((a, b) => b.gain - a.gain);
    const hot = hotWalls[0];
    const name = directions[(r.facing + hot.j) % 4].toLowerCase();
    const optionsToTest = [
      [
        'Turn the front ' + best.label.toLowerCase(),
        `This angle puts less glass in strong sun during cooling hours in ${esc(city().name)}.`,
        { facing: best.i },
      ],
      [
        'Shade the windows',
        `${r.obstruction ? 'Keep the existing shade and cover exposed glass.' : 'Add exterior screens or overhangs.'} Stop sunlight outside so it heats the room less.`,
        { shade: true },
      ],
      [
        'Insulate walls and roof',
        'A thicker barrier slows heat flowing in from hot walls and the roof.',
        { wall: 'insulated' },
      ],
      [
        'Reflect sunlight off the roof',
        `${lab.site?.sky >= 20 ? 'The site scan shows open sky. ' : ''}A reflective finish keeps the roof from absorbing as much heat.`,
        { coolRoof: true },
      ],
      [
        'Choose low-E glass',
        'A coating lets daylight in while blocking some of the heat from the sun.',
        { glazing: 'lowe' },
      ],
      [
        'Trim glass on the ' + name + ' side',
        `Try 15% glass on the ${sides[hot.j].toLowerCase()} wall. This side offers the biggest reduction from smaller windows. Check that there is still enough daylight.`,
        { ratios: hot.ratios },
      ],
      [
        'Try a higher-efficiency AC',
        'A more efficient compressor delivers the same cooling using less electricity.',
        { inverter: true },
      ],
      ...(r.temp < 27
        ? [
            [
              'Set the AC to ' + (r.temp + 1) + '°C',
              'A smaller gap between indoor and outdoor temperatures means less heat enters.',
              { temp: r.temp + 1 },
            ],
          ]
        : []),
    ];
    proposals = optionsToTest
      .map(([title, why, patch]) => ({
        title,
        why,
        patch,
        gain: now.energy - evaluate({ ...r, ...patch }, city()).energy,
      }))
      .filter((o) => o.gain > 0.5)
      .sort((a, b) => b.gain - a.gain);
    $('strategies').innerHTML =
      `<div class="row"><h2>Best cooling strategies</h2><span class="eyebrow">${esc(city().name)}</span></div><p>Ranked by annual electricity savings for ${lab.checked ? 'your reviewed design' : 'the current concept (check its assumptions)'}. Apply one to recalculate the rest.</p>
 ${lab.drawing ? `<div class="plan-evidence"><img src="${lab.drawing.image}" alt="Your uploaded concept floor plan"><div><strong>Planned footprint</strong><p>${fmt(lab.drawing.width, 1)} × ${fmt(lab.drawing.depth, 1)} m · scaled from your marked corners. Check the orientation, floors and individual windows.</p>${btn('drawing', 'Review plan', 'scan', 'textbtn')}</div></div>` : ''}
 ${lab.site || lab.building ? `<div class="scan-tip">${icon('scan-eye')}<div>${lab.site?.detail || ''} ${lab.building?.detail || ''}</div></div>` : ''}
 <div class="strategy-grid">${
   proposals
     .slice(0, 3)
     .map(
       (p, i) =>
         `<article><span>0${i + 1} &nbsp;·&nbsp; ${fmt(p.gain)} kWh / year</span><h3>${p.title}</h3><p>${p.why}</p>${btn('apply' + i, 'Apply change', 'plus', 'textbtn')}</article>`,
     )
     .join('') || '<p>No remaining changes in this comparison reduce annual electricity use.</p>'
 }</div>${
   proposals.length > 3
     ? `<details><summary>Compare ${proposals.length - 3} more options</summary>${proposals
         .slice(3)
         .map(
           (p, i) =>
             `<div class="suggestion"><div><strong>${p.title} · ${fmt(p.gain)} kWh/year</strong><p>${p.why}</p></div>${btn('apply' + (i + 3), 'Apply')}</div>`,
         )
         .join('')}</details>`
     : ''
 }`;
  }
  function update() {
    if (!$('lab-fields')) return;
    const r = lab.plan,
      now = (latest = evaluate(r, city()));
    showImpact(now, evaluate({ ...lab.base, future: r.future }, city()));
    $('passive').innerHTML =
      `<div class="row"><h2>Emirati passive design</h2><label class="check"><input type="checkbox" data-passive="future" ${r.future ? 'checked' : ''}>2050 climate · +2°C</label></div>
    <p>Test one feature at a time against the current design. The warmer scenario adds 2°C to every outdoor hour for both plans. It is an illustrative stress test.</p>
    <div class="passive-grid">${Planning.passive
      .map(([key, name, detail]) => {
        const other = evaluate({ ...r, [key]: !r[key] }, city());
        const delta = (other.energy - now.energy) * (r[key] ? 1 : -1);
        return `<label><input type="checkbox" data-passive="${key}" ${r[key] ? 'checked' : ''}><b>${name}</b><strong>${delta > 0 ? '−' : '+'}${fmt(Math.abs(delta), 1)} kWh/yr</strong><small>${detail}</small></label>`;
      })
      .join('')}</div><div class="storage-actions">${[
      ['neighbour', 'Neighbouring building'],
      ['palms', 'Palm trees'],
    ]
      .map(
        ([k, n]) =>
          `<label class="check"><input type="checkbox" data-passive="${k}" ${r[k] ? 'checked' : ''}>${n}</label>`,
      )
      .join(
        '',
      )}<span>Shadow preview only. Set external shade in the building inputs for energy estimates.</span></div>`;
    climateBrief(r);
    $('area').textContent =
      `${fmt(r.width * r.depth * r.floors, 1)} m² · ${r.floors} ${r.floors === 1 ? 'floor' : 'floors'} · ${directions[r.facing]} front`;
    const key = JSON.stringify([
      r.width,
      r.depth,
      r.height,
      r.facing,
      r.floors,
      r.ratios,
      r.shade,
      r.coolRoof,
      r.vegetation,
      r.glazing,
      r.wall,
      r.neighbour,
      r.palms,
      r.tower,
      r.screen,
      r.arcade,
      r.court,
      r.thick,
    ]);
    if (geometryKey !== key) {
      RiwaqScene.show($('lab-canvas'), r, [], true);
      geometryKey = key;
    }
    ranking(r, now);
    $('strategies').insertAdjacentHTML(
      'beforeend',
      '<div class="storage-actions"><button class="btn primary" data-tool="package">Costs & apply all</button></div>',
    );
    const sum = now.components.reduce((a, b) => a + b, 0) || 1;
    $('loads').innerHTML =
      `<h2>Where heat comes from</h2><p>Share of positive heat gains while cooling.</p>${now.components.map((c, i) => `<div class="load-line"><span>${['Sun through glass', 'Walls and roof', 'Outside air and moisture', 'People and devices'][i]}</span><strong>${fmt((100 * c) / sum)}%</strong><div><i style="width:${(100 * c) / sum}%"></i></div></div>`).join('')}<p>Peak cooling load of ${fmt(now.peak / 1000, 1)} kW around ${hours[now.peakHour]}.</p>`;
    $('saved').innerHTML =
      `<div class="row"><h2>Saved designs</h2>${btn('save', 'Save design', 'bookmark', 'textbtn')}</div><p>Compare alternatives using the current site weather and rates. Sign in to save designs to your account.</p>${lab.saved
        .map(({ name, plan }, i) => {
          const e = evaluate(plan, city()).energy;
          return `<div class="saved-item"><div><strong>${esc(name)}</strong><small>${fmt(e)} kWh/year · ${fmt(e * state.carbon)} kg CO₂ · ${fmt(plan.width * plan.depth * plan.floors)} m²</small></div>${btn('load' + i, 'Load')}${btn('remove' + i, 'Remove', null, 'textbtn')}</div>`;
        })
        .join('')}`;
    drawIcons();
  }

  function set(r, el) {
    const key = el.name;
    if (!key) return;
    if (key.startsWith('side')) r.ratios[Number(key.slice(-1))] = Number(el.value);
    else if (Object.hasOwn(r, key))
      r[key] = el.type === 'checkbox' ? el.checked : typeof r[key] === 'number' ? Number(el.value) : el.value;
  }
  function review() {
    dialog(
      'Check your building inputs',
      `<form id="check-lab" class="modal-body"><p class="notice">A camera can suggest visible shade or glass. Check dimensions, orientation, materials and use against the site plans.</p>${groups.map((g, i) => `<h3>${g}</h3><div class="fields">${fields(i, lab.plan)}</div>`).join('')}${checkbox('reference', 'Use these inputs as my starting design', !lab.checked)}<div class="modal-actions">${action('close', 'Cancel')}<button class="btn primary">Save inputs</button></div></form>`,
    );
    $('check-lab').onsubmit = (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      for (const el of form.elements) set(lab.plan, el);
      if (form.elements.reference.checked) lab.base = copy(lab.plan);
      lab.checked = true;
      modal.close();
      save();
      render();
    };
  }

  function drawing() {
    let image = lab.drawing?.image || null,
      points = lab.drawing?.points?.slice() || [],
      aspect = lab.drawing?.aspect || 1;
    dialog(
      'Add a planned floor plan',
      `<div class="modal-body"><p>Upload a floor plan, drawing or screenshot. Mark two opposite corners of the building footprint and enter the real width. We use the image aspect and your scale to estimate the depth. Irregular or multi-storey layouts need manual review.</p><label class="lab-upload">Choose floor plan image<input type="file" id="plan-file" accept="image/*"></label><div id="plan-trace" class="plan-trace"></div><form id="trace-form"><div class="fields">${numeric('width', 'Real marked width (m)', lab.drawing?.width || lab.plan.width, [3, 100])}${select('facing', 'Front faces', directions, lab.plan.facing)}</div><p id="trace-estimate" class="notice">Choose two corners.</p><div class="modal-actions">${action('close', 'Cancel')}<button id="trace-submit" class="btn primary" disabled>Use footprint</button></div></form></div>`,
    );
    const refresh = () => {
      const box = $('plan-trace');
      box.innerHTML = image
        ? `<img src="${image}" alt="Click two opposite footprint corners">${points.map((p) => `<i style="left:${p[0] * 100}%;top:${p[1] * 100}%"></i>`).join('')}${points.length === 2 ? `<b style="left:${Math.min(points[0][0], points[1][0]) * 100}%;top:${Math.min(points[0][1], points[1][1]) * 100}%;width:${Math.abs(points[0][0] - points[1][0]) * 100}%;height:${Math.abs(points[0][1] - points[1][1]) * 100}%"></b>` : ''}`
        : '';
      const dims = estimate();
      $('trace-submit').disabled = !dims;
      $('trace-estimate').textContent = dims
        ? `Estimated ${fmt(dims.width, 1)} × ${fmt(dims.depth, 1)} m. Check the drawing scale before continuing.`
        : 'Mark two opposite corners on the plan.';
    };
    function estimate() {
      if (points.length !== 2) return null;
      const dx = Math.abs(points[0][0] - points[1][0]),
        dy = Math.abs(points[0][1] - points[1][1]),
        width = Number($('trace-form').elements.width.value);
      const depth = (width * dy) / (dx * aspect);
      return dx > 0.025 && dy > 0.025 && width >= 3 && width <= 100 && depth >= 3 && depth <= 100
        ? { width, depth: Math.round(depth * 100) / 100 }
        : null;
    }
    $('plan-file').onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const url = URL.createObjectURL(f);
      try {
        const im = new Image();
        im.src = url;
        await im.decode();
        if (!$('plan-file')) return;
        aspect = im.width / im.height;
        const c = document.createElement('canvas'),
          s = Math.min(1, 1400 / Math.max(im.width, im.height));
        c.width = Math.round(im.width * s);
        c.height = Math.round(im.height * s);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        image = c.toDataURL('image/jpeg', 0.83);
        points = [];
        refresh();
      } catch {
        notify('Could not read this floor plan image.');
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    $('plan-trace').onclick = (e) => {
      const img = e.currentTarget.querySelector('img');
      if (!img) return;
      const b = img.getBoundingClientRect();
      if (points.length === 2) points = [];
      points.push([
        Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)),
        Math.max(0, Math.min(1, (e.clientY - b.top) / b.height)),
      ]);
      refresh();
    };
    $('trace-form').oninput = refresh;
    $('trace-form').onsubmit = (e) => {
      e.preventDefault();
      const dims = estimate();
      if (!dims) return;
      const facing = +e.currentTarget.elements.facing.value;
      lab.drawing = { image, points, aspect, ...dims };
      Object.assign(lab.plan, dims, { facing });
      Object.assign(lab.base, dims, { facing });
      lab.checked = false;
      save();
      modal.close();
      render();
      notify('Footprint updated. Review building assumptions.');
    };
    refresh();
  }

  function media(k) {
    const item = lab[k],
      site = k === 'site';
    dialog(
      site ? 'Site survey' : 'Building survey',
      `<div class="modal-body"><p>${site ? 'Show the plot, trees, and surrounding buildings.' : 'Show the outside of the front wall, including its windows. An interior window view can also suggest a starting value. Check which side it represents.'} Choose one or more photos or videos. Analysis stays on this device.</p>${item ? `<div class="scan-result">${item.image ? `<img src="${item.image}" alt="Scan preview">` : ''}<div><strong>${item.note}</strong><p>${item.detail}</p></div></div>` : ''}
 <label class="lab-upload">${icon('images')}<strong>${item ? 'Replace media' : 'Choose photos or video'}</strong><input type="file" accept="image/*,video/*" id="lab-files" multiple></label>
 <div class="modal-actions">${item ? btn('clear-' + k, 'Clear scan') : ''}${btn('review', 'Review inputs', 'sliders-horizontal', 'btn primary')}</div></div>`,
    );
    $('lab-files').onchange = (e) => {
      if (e.target.files.length) analyse(k, Array.from(e.target.files));
    };
  }
  async function analyse(k, files) {
    job?.abort();
    const { signal } = (job = new AbortController());
    dialog(
      'Reading ' + k + ' views',
      `<div class="modal-body processing"><span class="spin"></span><h3 id="lab-progress">Preparing scan…</h3>${action('close', 'Cancel')}</div>`,
    );
    try {
      const frames = [];
      for (const [i, file] of files.entries()) {
        const views = await RoomScan.scan(
          file,
          (t) => {
            if ($('lab-progress') && !signal.aborted)
              $('lab-progress').textContent = `File ${i + 1} of ${files.length} · ${t}`;
          },
          signal,
        );
        for (const v of views)
          frames.push({ ...v.surfaces, image: v.image, indoor: v.indoor, windowRatio: v.windowRatio });
      }
      if (signal.aborted || !modal.open) return;
      const outside = frames.filter(
        (f) => f.sky + f.building + f.green + f.paving > 0.12 && f.interior < 0.18,
      );
      const avg = (key) =>
        Math.round((100 * outside.reduce((s, f) => s + f[key], 0)) / (outside.length || 1));
      const sky = avg('sky'),
        green = avg('green'),
        paving = avg('paving'),
        building = avg('building'),
        glass = avg('glass');
      const data = {
        count: frames.length,
        image: (outside[0] || frames[0]).image,
        sky,
        green,
        glass,
        paving,
        building,
      };
      const site = k === 'site',
        patch = {};
      if (site && outside.length) {
        const shade = Math.min(60, Math.round(0.5 * green + avg('canopy') + 0.2 * building));
        Object.assign(patch, { obstruction: shade, vegetation: green });
        data.note = `${green}% greenery · ${sky}% sky`;
        data.detail = `The site views show about ${green}% greenery, ${sky}% sky and ${paving}% paving. ${paving > 15 ? 'Shade hard paving near windows to limit reflected heat. ' : ''}${green > 10 ? 'Check which windows the trees actually shade.' : 'Consider exterior screens where trees offer little cover.'} We suggest ${shade}% existing shade as a starting guess.`;
      } else if (!site && building >= 8 && glass >= 1) {
        const ratio = Math.min(90, Math.max(1, Math.round((100 * glass) / (glass + building))));
        patch.ratios = lab.plan.ratios.slice();
        patch.ratios[0] = ratio;
        data.note = `~${ratio}% front glass`;
        data.detail = `The building views suggest about ${ratio}% glass on the front. ${ratio > 28 ? 'Test smaller windows or a solar-control coating.' : 'Check windows on the other walls too.'} We assume these views show the front.`;
      } else if (!site && frames.some((f) => f.windowRatio)) {
        const ratio = Math.round(Math.max(...frames.map((f) => f.windowRatio || 0)) * 100);
        data.note = 'Interior glass · ~' + ratio + '%';
        data.detail =
          'In the clearest window view, glass covers roughly ' +
          ratio +
          '% of the visible wall. Check whether that wall faces the front before applying it to the whole building. The rest of the walls keep their own settings.';
        patch.ratios = lab.plan.ratios.slice();
        patch.ratios[0] = ratio;
      } else {
        data.note = 'Check manually';
        data.detail = site
          ? 'No clear outdoor view detected. Check existing shade under Windows.'
          : 'Not enough visible façade and glass to estimate coverage. Check glass on each side under Windows.';
      }
      const applicable = Object.keys(patch).length;
      dialog(
        'Review ' + k + ' scan',
        `<div class="modal-body"><div class="frames">${frames.map((f) => `<img width="110" height="77" style="object-fit:cover;border-radius:10px" src="${f.image}" alt="Sampled view">`).join('')}</div><p>${data.detail}</p><p class="notice">Low confidence · ${outside.length} of ${frames.length} views looked outdoors. Pixel coverage depends on the camera angle. ${applicable ? 'Using this estimate updates the design and its baseline.' : 'Your current parameters will stay unchanged.'}</p><div class="modal-actions">${btn('review-result', 'Check and edit', 'sliders-horizontal', 'btn warning')}<button class="btn primary" id="use-scan">${applicable ? 'Use estimate' : 'Keep current inputs'}</button></div></div>`,
      );
      const use = (edit) => {
        const old = copy(lab);
        lab[k] = data;
        for (const target of [lab.plan, lab.base]) Object.assign(target, copy(patch));
        lab.checked = false;
        save();
        render();
        if (edit) {
          review();
          modal.addEventListener(
            'close',
            () => {
              if (!lab.checked) {
                Object.assign(lab, old);
                save();
                if ($('lab-fields')) render();
              }
            },
            { once: true },
          );
        } else modal.close();
      };
      $('use-scan').onclick = () => use(false);
      modal.querySelector('[data-lab="review-result"]').onclick = () => use(true);
    } catch (error) {
      if (!signal.aborted && modal.open)
        dialog(
          'Could not read this media',
          `<div class="modal-body"><p>${esc(error.message)}</p>${btn(k, 'Try again')}</div>`,
        );
    }
  }
  function panelUI() {
    $('lab-fields').innerHTML = fields(panel, lab.plan);
    document
      .querySelectorAll('.lab-tabs button')
      .forEach((b, i) => b.setAttribute('aria-pressed', i === panel));
  }
  function handle(command) {
    if (command === 'review') review();
    if (command === 'drawing') drawing();
    if (command === 'site' || command === 'building') media(command);
    if (command.startsWith('clear-'))
      confirmAction(
        'Clear scan?',
        'Removes the preview and notes. You can still edit the current inputs.',
        'Clear',
        () => {
          lab[command.slice(6)] = null;
        },
      );
    if (command.startsWith('tab')) {
      panel = +command.slice(3);
      panelUI();
    }
    if (command.startsWith('face') || command.startsWith('apply')) {
      const patch = command.startsWith('face')
        ? { facing: +command.slice(4) }
        : proposals[+command.slice(5)].patch;
      remember();
      Object.assign(lab.plan, copy(patch));
      panelUI();
      save();
      update();
      notify(`Plan updated · ${fmt(latest.energy)} kWh/year`);
    }
    if (command === 'baseline')
      confirmAction(
        'Replace starting design?',
        'Use this design for all future comparisons.',
        'Use design',
        () => (lab.base = copy(lab.plan)),
      );
    if (command === 'reset')
      confirmAction(
        'Reset design?',
        'Return to the starting design. Saved designs stay available.',
        'Reset',
        () => {
          remember();
          lab.plan = copy(lab.base);
        },
      );
    if (command === 'save') {
      dialog(
        'Save design',
        `<form class="modal-body" id="name-design"><label class="field">Design name<input required maxlength="45" name="title" value="Option ${lab.saved.length + 1}"></label><div class="modal-actions"><button class="btn primary">Save design</button></div></form>`,
      );
      $('name-design').onsubmit = (e) => {
        e.preventDefault();
        lab.saved.push({
          name: e.currentTarget.elements.title.value.trim() || 'Design',
          plan: copy(lab.plan),
        });
        modal.close();
        save();
        update();
        notify('Design added to this project.');
      };
    }
    if (command.startsWith('load')) {
      lab.plan = copy(lab.saved[+command.slice(4)].plan);
      save();
      render();
      $('lab-fields').scrollIntoView({ block: 'center' });
    }
    if (command.startsWith('remove'))
      confirmAction('Remove saved design?', 'Your current plan will stay unchanged.', 'Remove', () =>
        lab.saved.splice(+command.slice(6), 1),
      );
  }
  document.addEventListener('click', (e) => {
    const c = e.target.closest('[data-lab]')?.dataset.lab;
    if (c) handle(c);
  });
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.passive) {
      remember();
      lab.plan[el.dataset.passive] = el.checked;
      save();
      update();
      return;
    }
    if (el.closest('.lab-slide')) {
      el.previousElementSibling.textContent = el.value + '%';
      el.style.setProperty('--fill', (100 * el.value) / el.max + '%');
    }
    if (!el.closest('#lab-fields') || !el.validity.valid) return;
    set(lab.plan, el);
    save();
    cancelAnimationFrame(refreshId);
    refreshId = requestAnimationFrame(update);
  });
  document.addEventListener('change', (e) => {
    if (e.target.closest('#lab-fields') && !e.target.validity.valid) {
      e.target.value = lab.plan[e.target.name];
      notify('Outside the supported range. Restored your last value.');
    }
  });
  modal.addEventListener('close', () => {
    if (!modal.open) job?.abort();
  });
  return { render, update };
};
