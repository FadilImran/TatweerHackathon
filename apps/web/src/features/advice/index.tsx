import { AirVent, Layers, Pencil, Scan, Undo2 } from 'lucide-react';
import { Thermal } from '@riwaq/model';
import type { Room } from '@riwaq/shared';
import { Action } from '../../app/Action';
import { commands, editRoom } from '../../app/commands';
import { modal, openDialog } from '../../app/dialog';
import { clock, digits, fmt, how, setToggle, toggleOn, toggles, unitText, unitType } from '../../app/format';
import { city, current, evaluate, remember, render, room, save, useProject } from '../../app/store';

type Change = { label: string; test: Room; key: keyof typeof how };

/** "Your cooling plan": upgrades ranked by annual savings, daily operation and condensate. */
export function openAdvice() {
  openDialog('Your cooling plan', <AdviceDialog />);
}
/** "Equipment & placement": nominal AC sizing and placement guidance. */
export function openEquipment() {
  openDialog('Equipment & placement', <EquipmentDialog />);
}

function AdviceDialog() {
  const project = useProject();
  const r = room();
  const place = city();
  const summary = evaluate(r, place);
  const changes: Change[] = [];
  for (const [key, label] of toggles) {
    if (toggleOn(r, key)) continue;
    const test = { ...r };
    setToggle(test, key, true, current());
    changes.push({ label, test, key });
  }
  if (r.temp < 27)
    changes.push({
      label: `Raise the target to ${r.temp + 1}°C`,
      test: { ...r, temp: r.temp + 1 },
      key: 'warmer',
    });
  const actions = changes
    .map((c) => ({ ...c, saving: summary.energy - evaluate(c.test, place).energy }))
    .filter((c) => c.saving > 0.05)
    .sort((a, b) => b.saving - a.saving);
  const peakLight = summary.sunlight.indexOf(Math.max(...summary.sunlight));
  const cooler = summary.weather
    .map((v, h) => (v < r.temp - 1 && Thermal.occupied(r, h) ? h : null))
    .filter((v): v is number => v !== null);
  const carbon = project.carbon ?? 0.3;
  function apply(test: Room) {
    remember();
    current().plan = test;
    save();
    render();
    // The list recalculates in place; start again from the top as the old dialog did.
    modal().scrollTop = 0;
  }
  return (
    <div className="modal-body advice">
      <p className="sub">{`${r.name} · ${place.name} · ${r.temp}°C target`}</p>
      <h3>Ranked by annual electricity savings</h3>
      <p>Test each change against your current plan. Applying a change recalculates the remaining options.</p>
      {actions.length ? (
        actions.map((c, i) => (
          <div className="suggestion" key={c.key}>
            <div>
              <strong>{c.label}</strong>
              <p>{how[c.key]}</p>
              <small>{`${digits(c.saving)} kWh · ${digits(c.saving * carbon)} kg CO₂ saved per year`}</small>
            </div>
            <button type="button" data-suggestion={i} className="btn" onClick={() => apply(c.test)}>
              Apply
            </button>
          </div>
        ))
      ) : (
        <p className="notice">All modelled upgrades are active or offer no further savings.</p>
      )}
      <div className="modal-actions">
        <Action
          id="package"
          label="Costs & apply all"
          icon={Layers}
          className="btn primary"
          onClick={commands.package}
        />
        <Action id="undo" label="Undo" icon={Undo2} onClick={commands.undo} />
      </div>
      <h3>Daily operation</h3>
      <p>{`Schedule cooling ${r.start === r.end ? 'all day' : `from ${clock(r.start)} to ${clock(r.end)}`} at ${r.temp}°C. ${r.glass ? `Shade the ${Thermal.directions[r.facing].toLowerCase()} window before its average solar peak at ${clock(peakLight)}.` : 'This room has no window in the model.'}`}</p>
      <p>
        {cooler.length
          ? `Outdoor temperatures average below target during ${cooler.length} occupied hours, starting at ${clock(cooler[0])}. Check humidity, dust and current conditions before ventilating.`
          : 'Average outdoor temperatures offer little free cooling during these hours. Ventilate when outdoor air is cooler, dry and clean.'}
      </p>
      <h3>Condensate recovery</h3>
      <p>{`The estimated moisture load corresponds to up to ${fmt(summary.litres)} L/year of AC condensate. Check drain access and water quality before considering non-potable reuse.`}</p>
      <div className="modal-actions">
        <Action
          id="equipment"
          label="Equipment & placement"
          icon={AirVent}
          className="btn primary"
          onClick={openEquipment}
        />
      </div>
    </div>
  );
}

function EquipmentDialog() {
  useProject();
  const r = room();
  const summary = evaluate(r, city());
  const spec = Thermal.equipment(summary.peak);
  const type = unitType(r, summary);
  return (
    <div className="modal-body advice">
      <div className="notice">
        <h3>{unitText(summary)}</h3>
        {`Modelled peak ${fmt(spec.btu)} BTU/h · ${digits(summary.peak / 1000)} kW of cooling`}
      </div>
      {spec.count > 0 && (
        <>
          <h3>{`${type} · ${r.inverter ? 'inverter' : 'fixed speed'}`}</h3>
          <p>
            {spec.count > 1
              ? `Divide the occupied space into ${spec.count} zones. Space the indoor units across the wall opposite the main window for an initial layout.`
              : type === 'Ceiling cassette'
                ? 'Consider a central ceiling position with clear airflow in each direction.'
                : 'Try a high position facing the occupied space. The proposed markers account for visible obstructions in the scan. Keep airflow clear of tall furniture and direct drafts away from seats or beds.'}
          </p>
        </>
      )}
      {r.existing > 0 && (
        <p>{`Installed capacity is ${fmt(r.existing)} BTU/h, ${fmt(Math.abs(r.existing - spec.btu))} BTU/h ${r.existing >= spec.btu ? 'above' : 'below'} the estimated peak.`}</p>
      )}
      {current().confirmed && !r.existing && (
        <p>
          You confirmed a wall AC in the scan. Enter the capacity on its label under Edit room to compare it
          with the estimate.
        </p>
      )}
      <h3>Before buying</h3>
      <p>
        These are preliminary sizes rounded to common nominal capacities. Confirm high-temperature output,
        drainage, air distribution and final sizing with a qualified installer. The 3D markers prefer the
        opposite wall and avoid detected openings when possible. They show suggested mounting positions and
        airflow directions. Check actual clearances, pipe routes and obstacles before installation.
      </p>
      <div className="modal-actions">
        <Action id="edit" label="Edit details" icon={Pencil} onClick={() => editRoom()} />
        <Action
          id="plan"
          label="View floor plan"
          icon={Scan}
          className="btn primary"
          onClick={commands.plan}
        />
      </div>
    </div>
  );
}
