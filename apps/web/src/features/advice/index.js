import { Thermal } from '@riwaq/model';

export const createAdvice = function ({
  getSummary,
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
}) {
  function advice() {
    const summary = getSummary();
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
      <div class="modal-actions">${action('package', 'Costs & apply all', 'layers', 'btn primary')}${action('undo', 'Undo', 'undo-2')}</div><h3>Daily operation</h3>
      <p>Schedule cooling ${r.start === r.end ? 'all day' : `from ${clock(r.start)} to ${clock(r.end)}`} at ${r.temp}°C. ${r.glass ? `Shade the ${directions[r.facing].toLowerCase()} window before its average solar peak at ${clock(peakLight)}.` : 'This room has no window in the model.'}</p>
      <p>${cooler.length ? 'Outdoor temperatures average below target during ' + cooler.length + ' occupied hours, starting at ' + clock(cooler[0]) + '. Check humidity, dust and current conditions before ventilating.' : 'Average outdoor temperatures offer little free cooling during these hours. Ventilate when outdoor air is cooler, dry and clean.'}</p>
      <h3>Condensate recovery</h3><p>The estimated moisture load corresponds to up to ${fmt(summary.litres)} L/year of AC condensate. Check drain access and water quality before considering non-potable reuse.</p>
      <div class="modal-actions">${action('equipment', 'Equipment & placement', 'air-vent', 'btn primary')}</div></div>`,
    );
    modal.querySelectorAll('[data-suggestion]').forEach(
      (b) =>
        (b.onclick = () => {
          remember();
          current().plan = actions[b.dataset.suggestion].test;
          save();
          render();
          advice();
        }),
    );
  }
  function acInfo() {
    const summary = getSummary();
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

  return { advice, acInfo };
};
