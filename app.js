(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const { defaultScenario, allocate, validate, cropLimits } = window.Irrigation;
  const storageKey = 'falaj-scenario-v1';
  const number = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });
  const fmt = n => number.format(n);
  const ec = n => n === null ? '—' : n.toFixed(2);
  const escapeHTML = text => String(text).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  let scenario = defaultScenario();
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved) {
      validate(saved);
      // The original planner described all six plots as date palm plots.
      for (const plot of saved.plots) plot.crop ??= 'Date palms';
      scenario = saved;
    }
  } catch { /* The demo also works with browser storage disabled. */ }
  let method = 'tailored';
  let selected = 'P01';
  const paths = {
    pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
    sliders: '<path d="M3 7h7m4 0h7M3 17h12m4 0h2"/><circle cx="12" cy="7" r="2"/><circle cx="17" cy="17" r="2"/>',
    layers: '<path d="m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
    drop: '<path d="M12 2c-1 4-7 9-7 13a7 7 0 0 0 14 0c0-4-6-9-7-13Z"/><path d="M8 15c0 2 1 3 3 4"/>',
    waves: '<path d="M2 7q3-3 6 0t6 0 6 0M2 12q3-3 6 0t6 0 6 0M2 17q3-3 6 0t6 0 6 0"/>',
    field: '<path d="m2 17 10-13 10 13-10 4zM6 18l9-10m-4 12 8-8"/>',
    leaf: '<path d="M4 19c-1-10 6-14 16-14 0 9-5 15-13 13m-4 3L15 10"/>',
    bars: '<path d="M4 20V12h4v8m3 0V8h4v12m3 0V4h3v16"/>'
  };
  const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" fill="none" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${paths[name]}</svg>`;
  document.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });

  function renderFarms(plan) {
    const serving = plan.farms.filter(f => f.delivered > 0).sort((a,b) => b.share-a.share);
    let explanation;
    if (!serving.length) {
      explanation = 'No farm receives irrigation under these inputs. Check the available volumes and plot EC limits.';
    } else if (method === 'uniform') {
      const limiting = plan.rows.filter(r=>r.eligible && r.demand > 0).sort((a,b)=>a.limit-b.limit)[0];
      explanation = `The tightest eligible limit is ${ec(limiting.limit)} dS/m on ${limiting.farm}, where plot ${limiting.id} grows ${limiting.crop.toLowerCase()}. All irrigated farms receive the same blend under the uniform plan.`;
    } else if (serving.length === 1) {
      explanation = `${serving[0].name} is the only farm receiving water under these inputs.`;
    } else {
      const high = serving[0], low = serving[serving.length-1];
      if (high.share-low.share < 1e-8) {
        explanation = 'All irrigated farms receive the same brackish share with the current crop limits and supplies.';
      } else {
        const highCrop = high.plots.filter(p=>p.delivered>0).sort((a,b)=>b.limit-a.limit)[0];
        const lowCrop = low.plots.filter(p=>p.delivered>0).sort((a,b)=>a.limit-b.limit)[0];
        explanation = `${high.name} gets ${fmt(high.share*100)}% of its irrigation from brackish water, compared with ${fmt(low.share*100)}% for ${low.name}. ${high.name} can irrigate its ${highCrop.crop.toLowerCase()} at up to ${ec(highCrop.limit)} dS/m. On ${low.name}, the limit for ${lowCrop.crop.toLowerCase()} is ${ec(lowCrop.limit)} dS/m.`;
      }
    }
    $('farm-explanation').textContent=explanation;
    $('farm-cards').innerHTML=plan.farms.map(f=>{
      const percentage = f.share === null ? '—' : `${fmt(100*f.share)}%`;
      return `<article class="farm-card"><div class="farm-line"><h3>${f.name}</h3><span>${fmt(f.brackish)} m³ brackish</span></div>
        <p class="farm-share"><strong>${percentage}</strong> of delivered water</p>
        <div class="farm-track ${f.share===null?'unserved':''}" aria-hidden="true"><i style="width:${100*(f.share??0)}%"></i></div>
        <ul>${f.plots.map(p=>`<li><span>${p.crop}</span><span>${p.delivered ? `${fmt(100*p.brackish/p.delivered)}% brackish` : p.status}</span></li>`).join('')}</ul></article>`;
    }).join('');
  }

  function render() {
    const tailored = allocate(scenario,'tailored');
    const uniform = allocate(scenario,'uniform');
    const plan = method === 'tailored' ? tailored : uniform;
    renderFarms(plan);
    const equalVolume = Math.abs(tailored.delivered - uniform.delivered) < 1e-8;
    const saved = Math.max(0, uniform.fresh - tailored.fresh);
    const cards = [
      ['field','Daily demand',fmt(plan.demand),'m³','Across all six plots'],
      ['drop','Freshwater allocated',fmt(plan.fresh),'m³',`of ${fmt(scenario.freshSupply)} m³ available`],
      ['waves','Brackish allocated',fmt(plan.brackish),'m³',`of ${fmt(scenario.brackishSupply)} m³ available`],
      equalVolume ? ['leaf','Tailored plan savings',fmt(saved),'m³','Freshwater vs. uniform blend'] :
        ['bars','Extra demand met',fmt(tailored.delivered-uniform.delivered),'m³','Tailored vs. uniform blend']
    ];
    $('metrics').innerHTML = cards.map(([symbol,title,value,unit,caption],i) =>
      `<div class="metric tone-${i}"><div class="metric-top"><span>${title}</span><span class="metric-icon">${icon(symbol)}</span></div><div class="metric-value">${value}<small>${unit}</small></div><div class="metric-note">${caption}</div></div>`).join('');
    const row = plan.rows.find(r => r.id === selected);
    const reference = uniform.rows.find(r => r.id === selected);
    const individual = tailored.rows.find(r => r.id === selected);
    const compareVolumes = Math.abs(individual.delivered - reference.delivered) < 1e-8;
    const compared = compareVolumes ? 'fresh' : 'delivered';
    const comparisonScale = Math.max(individual[compared], reference[compared], 1);
    const share = row.delivered ? 100 * row.fresh / row.delivered : 0;
    const modeLabel = method === 'tailored' ? 'Tailored blend' : 'Uniform blend';
    $('details').innerHTML = `<div class="detail-top"><div class="overline">SELECTED PLOT</div><span class="plot-tag">${row.id}</span></div>
      <h2>${escapeHTML(row.name)}</h2><p class="farm-sub"><strong>${row.crop}</strong><span>·</span>${row.farm}<span>·</span>${modeLabel}</p>
      <div class="blend-label"><h3>Water blend</h3><span>${fmt(row.delivered)} m³</span></div>
      <div class="blend-bar ${row.delivered ? '' : 'empty'}"><i style="width:${share}%"></i></div>
      <div class="blend-legend"><span><i class="key fresh"></i>Freshwater <strong>${fmt(row.fresh)} m³</strong></span><span><i class="key brackish"></i>Brackish <strong>${fmt(row.brackish)} m³</strong></span></div>
      <dl><div><dt>Blend EC</dt><dd>${row.ec === null ? '—' : ec(row.ec)+' dS/m'}</dd></div><div><dt>${row.limit === cropLimits[row.crop] ? 'Crop EC reference' : 'Custom plot EC limit'}</dt><dd>${ec(row.limit)} dS/m</dd></div><div><dt>Daily demand</dt><dd>${fmt(row.demand)} m³</dd></div></dl>
      <div class="plot-compare"><h3>${compareVolumes ? 'Freshwater by method' : 'Water delivered by method'}</h3>
      ${[[individual,'Tailored'],[reference,'Uniform']].map(([r,label])=>`<div><span>${label}</span><i><b style="width:${100*r[compared]/comparisonScale}%"></b></i><strong>${fmt(r[compared])} m³</strong></div>`).join('')}</div>
      <div class="detail-status ${row.status==='Met'?'good':'muted'}"><i></i>${{'Met':'Demand met within EC limit','Shortfall':`${fmt(row.demand-row.delivered)} m³ unmet · limited supply`,'EC too high':'Withheld · both sources exceed limit','No demand':'No irrigation requested'}[row.status]}</div>`;
    window.drawFieldMap($('map'),plan.rows,selected,selectPlot);
    $('plot-rows').innerHTML = plan.rows.map(r => `<tr class="${r.id === selected?'chosen':''}"><td><button class="table-plot" data-select="${r.id}"><span class="id-label">${r.id}</span>${escapeHTML(r.name)}</button></td><td>${r.farm}</td><td class="crop-cell">${r.crop}</td><td>${fmt(r.demand)}</td><td>${fmt(r.fresh)}</td><td>${fmt(r.brackish)}</td><td>${ec(r.ec)}</td><td><span class="status ${r.status==='Met'?'good':'muted'}"><i></i>${r.status}</span></td></tr>`).join('');
    document.querySelectorAll('[data-method]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.method===method)));
  }

  function selectPlot(id) { selected = id; render(); }
  document.querySelectorAll('[data-method]').forEach(b=>b.addEventListener('click',()=>{
    method=b.dataset.method; render(); announce(`${b.textContent} applied to all plots.`);
  }));
  $('plot-rows').addEventListener('click',e=>{
    const b=e.target.closest('[data-select]');
    if(b) { selectPlot(b.dataset.select); $('details').scrollIntoView({block:'center'}); $('details').setAttribute('tabindex','-1'); $('details').focus({preventScroll:true}); }
  });
  function announce(message) {
    $('notification').textContent=message;
    clearTimeout(announce.timer);
    announce.timer=setTimeout(()=>{ $('notification').textContent=''; },3600);
  }

  const numeric = (name,value,label) => `<input type="number" name="${name}" aria-label="${escapeHTML(label)}" min="0" max="1000000" step="any" value="${value}" required>`;
  function fillEditor(s) {
    $('input-error').textContent='';
    $('source-inputs').innerHTML = [['fresh','Freshwater'],['brackish','Brackish water']].map(([key,label])=>
      `<div class="input-row"><b>${label}</b><label>Available (m³/day)${numeric(key+'Supply',s[key+'Supply'],label+' available volume')}</label><label>Source EC (dS/m)${numeric(key+'EC',s[key+'EC'],label+' salinity')}</label></div>`).join('');
    $('plot-inputs').innerHTML = s.plots.map(p=>`<div class="input-row crop-inputs">
      <label>${p.id} · ${p.farm}<input name="${p.id}-name" maxlength="40" value="${escapeHTML(p.name)}" required></label>
      <label>Crop<select name="${p.id}-crop" data-crop-for="${p.id}" aria-label="${p.id} crop">${Object.keys(cropLimits).map(c=>`<option${c===p.crop?' selected':''}>${c}</option>`).join('')}</select></label>
      <label>Demand (m³/day)${numeric(p.id+'-demand',p.demand,p.id+' demand')}</label><label>EC limit (dS/m)${numeric(p.id+'-limit',p.limit,p.id+' EC limit')}</label></div>`).join('');
  }
  $('plot-inputs').addEventListener('change', e=>{
    const id = e.target.dataset.cropFor;
    if (id) $('edit-form').elements.namedItem(id+'-limit').value = cropLimits[e.target.value];
  });
  $('edit').onclick=()=>{ fillEditor(scenario); $('editor').showModal(); };
  $('reset').onclick=()=>fillEditor(defaultScenario());
  $('model-open').onclick=()=>$('notes').showModal();
  document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$(b.dataset.close).close());
  $('edit-form').onsubmit=e=>{
    e.preventDefault();
    const form=new FormData(e.target);
    const next=defaultScenario();
    for(const k of ['freshSupply','brackishSupply','freshEC','brackishEC']) next[k]=Number(form.get(k));
    for(const p of next.plots) {
      p.name=form.get(p.id+'-name').trim();
      p.crop=form.get(p.id+'-crop');
      p.demand=Number(form.get(p.id+'-demand')); p.limit=Number(form.get(p.id+'-limit'));
    }
    try { validate(next); } catch(error) { $('input-error').textContent=error.message; return; }
    scenario=next;
    let message='Scenario saved and allocations updated.';
    try { localStorage.setItem(storageKey,JSON.stringify(next)); } catch { message='Changes applied for this session. Browser storage is unavailable.'; }
    $('editor').close(); render(); announce(message);
  };
  function csvCell(v) {
    const safe=typeof v==='string' && /^[\s]*[=+\-@]/.test(v) ? "'"+v : String(v);
    return '"'+safe.replace(/"/g,'""')+'"';
  }
  $('export').onclick=()=>{
    const plan=allocate(scenario,method);
    const header=['Method','Farm','Plot ID','Plot name','Crop','Demand (m3/day)','Freshwater (m3/day)','Brackish (m3/day)','Delivered (m3/day)','Brackish share (%)','Blend EC (dS/m)','Limit EC (dS/m)','Status'];
    const records=plan.rows.map(r=>[method,r.farm,r.id,r.name,r.crop,r.demand,r.fresh.toFixed(4),r.brackish.toFixed(4),r.delivered.toFixed(4),r.delivered?(100*r.brackish/r.delivered).toFixed(2):'',r.ec?.toFixed(4)??'',r.limit,r.status]);
    const data=[header,...records].map(line=>line.map(csvCell).join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob(['\uFEFF',data],{type:'text/csv;charset=utf-8'}));
    const link=document.createElement('a'); link.href=url; link.download=`falaj-${method}-allocation.csv`; link.click();
    setTimeout(()=>URL.revokeObjectURL(url),5000);
  };
  const navLinks=document.querySelectorAll('nav a');
  function updateNav() {
    const atTable = $('allocations').getBoundingClientRect().top < innerHeight * .6 && scrollY>30;
    navLinks.forEach((a,i)=>a.classList.toggle('active',i===Number(atTable)));
  }
  window.addEventListener('scroll',updateNav,{passive:true});
  render();
})();
