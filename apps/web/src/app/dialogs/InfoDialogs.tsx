import { useRef, useState, type FormEvent } from 'react';
import { Blinds, MapPin } from 'lucide-react';
import { House, Planning, Thermal } from '@riwaq/model';
import type { Room } from '@riwaq/shared';
import { Action } from '../Action';
import { closeDialog } from '../dialog';
import { Numeric, Select } from '../fields';
import { clock, digits, fmt, periodView } from '../format';
import { city, evaluate, project, room, studio, target, type SceneObject } from '../store';

type HouseEntries = Parameters<typeof House.evaluate>[0];

export function HelpDialog(props: { editLocation: () => void }) {
  const tab = studio().tab;
  const place = city();
  const r: Room = tab === 'design' ? (project.lab.plan as Room) : room();
  const rooms = project.rooms as unknown as HouseEntries;
  const now = tab === 'rooms' ? House.evaluate(rooms, 'plan', place).total : evaluate(r, place);
  const base =
    tab === 'rooms'
      ? House.evaluate(rooms, 'base', place).total
      : evaluate({ ...(target().base as Room), future: r.future }, place);
  const use = periodView(now).energy,
    change = periodView(base).energy - use;
  const period = { year: 'yearly', month: 'monthly', day: 'daily' }[project.period];
  const carbon = project.carbon!;
  return (
    <div className="modal-body advice">
      <p>{`We estimate cooling for ${place.name} using all 8,784 hours of 2024 weather. This is a simulation. Your meter and current weather may differ.`}</p>
      <div className="impact-math">
        <strong>{`Your ${period} estimate`}</strong>
        <p>
          {'Starting design '}
          <b>{`${digits(periodView(base).energy)} kWh`}</b>
          {' → current plan '}
          <b>{`${digits(use)} kWh`}</b>
        </p>
        <p>
          {`CO₂ = ${digits(use)} kWh × ${fmt(carbon, 4)} kg/kWh ≈ `}
          <b>{`${digits(use * carbon)} kg`}</b>
        </p>
        <p>
          {`Cooling cost · ${Planning.tariffs[project.rate || 'flat'][0]} ≈ `}
          <b>{`${digits(periodView(now).cost)} AED`}</b>
        </p>
        <p>{`${digits(Math.abs(change))} kWh ${change < 0 ? 'extra' : 'saved'} means ${digits(Math.abs(change * carbon))} kg ${change < 0 ? 'more' : 'less'} CO₂ from electricity.`}</p>
      </div>
      <p>
        Grid emissions and electricity prices are example rates shared by both pages. Change them for your
        local utility. Months use actual simulated hours. Daily values average the year. For scale only, we
        assume 22 kg CO₂ per tree per year and 100 L per date palm per day. These examples are not offsets or
        irrigation advice. Numbers are rounded for display.
      </p>
      <h3>Where the electricity number comes from</h3>
      <p>
        For each hour the AC is on, we add heat from sunlight, walls, roof, outdoor air, people and devices.
        We include moisture removal for a 55% humidity target. Divide the cooling needed by the AC efficiency
        (COP) and add any fan electricity. Then add up the hours.
      </p>
      <p>{`Each kWh of AC electricity provides an assumed ${fmt(r.inverter ? Math.max(3.9, r.cop) : r.cop, 2)} kWh of cooling. Exterior shades cut sunlight through glass by 64% in this model. Low-E glass reduces solar heat and insulation slows heat through the building. The inverter setting assumes a COP of at least 3.9.`}</p>
      <h3>What about water?</h3>
      <p>
        AC condensate is water that could drip from the AC as it dries the air. We divide the energy used to
        remove moisture by the energy per litre of condensation. Actual collection depends on drainage. This
        number does not count as water saved.
      </p>
      <h3>How accurate is a scan?</h3>
      <p>
        On-device vision identifies objects, roughly estimates their proportions and colours, and aligns
        overlapping views. The Captured walls view projects real photos onto the editable rectangular room
        using an assumed camera height and field of view. Blank areas are unobserved. Object depth, dimensions
        and placement remain approximate, especially with camera translation or unaligned footage. A heat
        overlay illustrates sunlight, without measuring surface temperature.
      </p>
      <p>
        The design lab models one rectangular building with four exposed sides, repeated floors and a single
        cooling schedule. Shade from nearby objects is an editable guess. Thermal mass represents walls and
        furnishings. The model omits detailed shadow geometry, duct losses and construction emissions. Check
        sizing with a professional.
      </p>
      <p className="sub">
        {'Weather by '}
        <a href="https://open-meteo.com/" target="_blank" rel="noopener">
          Open-Meteo
        </a>
        {' under CC BY 4.0. Vision uses PP-MobileSeg Base.'}
      </p>
      <div className="modal-actions">
        <Action
          id="location"
          label="Edit location & rates"
          icon={MapPin}
          className="btn primary"
          onClick={props.editLocation}
        />
      </div>
    </div>
  );
}

export function WindowDialog(props: { edit: () => void; toggleShade: () => void }) {
  const r = room();
  const summary = evaluate(r, city());
  const peak = summary.sunlight.indexOf(Math.max(...summary.sunlight));
  return (
    <div className="modal-body advice">
      <h3>{`${Thermal.directions[r.facing]} · ${fmt(r.glass, 2)} m² of glass`}</h3>
      <p>{`Average transmitted sunlight peaks around ${clock(peak)} at ${fmt(summary.sunlight[peak])} W. ${r.shade ? 'Exterior shading is active.' : 'Test exterior shading to reduce the heat entering this room.'}`}</p>
      <div className="modal-actions">
        <Action id="edit" label="Edit window" onClick={props.edit} />
        <Action
          id="shade"
          label={r.shade ? 'Remove shading' : 'Apply shading'}
          icon={Blinds}
          className="btn primary"
          onClick={props.toggleShade}
        />
      </div>
    </div>
  );
}

export function HomePlanDialog(props: { apply: (plans: Room[]) => void }) {
  const place = city();
  const entries = project.rooms.map((e) => ({
    ...e,
    plan: Planning.packageFor(e.plan, place, project).plan,
  }));
  const after = House.evaluate(entries as unknown as HouseEntries, 'plan', place).total,
    now = House.evaluate(project.rooms as unknown as HouseEntries, 'plan', place).total;
  return (
    <div className="modal-body analysis-page">
      {entries.map((e, i) => (
        <p key={i}>
          <b>{e.plan.name}</b>
          {` · ${
            Planning.options(project.rooms[i].plan, place, project)
              .map((o) => o.label)
              .join(' · ') || 'No additional upgrades'
          }`}
        </p>
      ))}
      <div className="notice">{`Combined savings · ${fmt(now.energy - after.energy)} kWh/year · ${fmt(Planning.bill(now, project) - Planning.bill(after, project))} AED/year`}</div>
      <div className="modal-actions">
        <button
          id="accept-home"
          className="btn primary"
          onClick={() => props.apply(entries.map((e) => e.plan))}
        >
          Apply home plan
        </button>
      </div>
    </div>
  );
}

const objectLabels = [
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
const defaultRadius = (o: SceneObject) => o.radius ?? (o.label === 'Table' ? 0.1 : 0.34);
type Row = SceneObject & { uid: number };
let uid = 0;

/** "Refine your 3D room": edit detected objects of the active scan. */
export function RefineDialog(props: { objects: SceneObject[]; save: (objects: SceneObject[]) => void }) {
  const [rows, setRows] = useState<Row[]>(() => props.objects.map((o) => ({ ...o, uid: ++uid })));
  const list = useRef<HTMLDivElement>(null);
  function read(): SceneObject[] {
    const sets = [...list.current!.querySelectorAll('fieldset')];
    return rows.map(({ uid: _uid, ...o }, i) => {
      const field = (name: string) => sets[i].querySelector<HTMLInputElement>(`[name=${name}]`)!.value;
      const angle = +field('angle'),
        radius = +field('radius');
      return {
        ...o,
        label: sets[i].querySelector('select')!.value,
        angle,
        radius,
        position: angle !== Math.round(o.angle) % 360 || radius !== defaultRadius(o) ? undefined : o.position,
        scale: +field('scale'),
      };
    });
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    props.save(read());
  }
  return (
    <div className="modal-body">
      <p>
        Correct detected objects to match your room. Direction is relative to the main window (0°), clockwise.
        Distance is a fraction of the room footprint measured from its centre. Size scales the template.
        Wall-mounted items snap to their nearest wall.
      </p>
      <form id="object-form" onSubmit={submit}>
        <div id="object-list" ref={list}>
          {rows.map((o, i) => (
            <fieldset className="object-row" key={o.uid}>
              <div className="row">
                <strong>{`Object ${i + 1}`}</strong>
                <button
                  type="button"
                  className="textbtn"
                  data-remove-object={i}
                  onClick={() => setRows(rows.filter((row) => row !== o))}
                >
                  Remove
                </button>
              </div>
              <div className="fields">
                <Select
                  name="label"
                  label="Type"
                  options={Object.fromEntries(objectLabels.map((l) => [l, l]))}
                  value={o.label}
                />
                <Numeric
                  name="angle"
                  label="Direction (°)"
                  value={Math.round(o.angle) % 360}
                  range={[0, 359]}
                  step={1}
                />
                <Numeric
                  name="radius"
                  label="Distance from centre"
                  value={defaultRadius(o)}
                  range={[0.04, 0.48]}
                  step={0.01}
                />
                <Numeric
                  name="scale"
                  label="Size multiplier"
                  value={o.scale ?? 1}
                  range={[0.45, 1.65]}
                  step={0.05}
                />
              </div>
            </fieldset>
          ))}
        </div>
        <button
          type="button"
          className="btn"
          id="object-add"
          onClick={() =>
            setRows([...rows, { label: 'Chair', angle: 180, size: 0.025, radius: 0.3, scale: 1, uid: ++uid }])
          }
        >
          Add object
        </button>
        <p className="sub">
          These changes affect the visualization. Use Edit room to verify dimensions and thermal inputs.
        </p>
        <div className="modal-actions">
          <Action id="close" label="Cancel" onClick={closeDialog} />
          <button className="btn primary">Save layout</button>
        </div>
      </form>
    </div>
  );
}
