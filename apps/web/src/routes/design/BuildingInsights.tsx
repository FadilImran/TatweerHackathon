import { Thermal, Planning } from '@riwaq/model';
import { ArrowUp, Scan, ScanEye, Plus } from 'lucide-react';
import { type City, evaluate, type Stats } from '../../app/store';
import { fmt, hours } from '../../app/format';
import { Icon } from '../../app/Icon';
import { sides } from './BuildingFields';
import type { Design, Drawing, Survey } from './designModel';

export function ClimateBrief({ plan, place }: { plan: Design; place: City }) {
  const [temps, rh, beam] = place.hours;
  const hot = temps.filter((t) => t >= 35).length;
  const peak = Math.max(...temps);
  const humid = temps.filter((t, i) => t >= 29 && rh[i] >= 65).length;
  const nights = temps.filter((t, i) => (i % 24 >= 20 || i % 24 < 6) && t < plan.temp - 2).length;
  const strong = beam.filter((v) => v >= 500).length;
  const single = {
    ...Thermal.baseRoom(),
    width: 6,
    depth: 6,
    glass: 10,
    exposed: 1,
    top: false,
    start: 0,
    end: 0,
    temp: plan.temp,
  };
  const exposure = Thermal.directions
    .map((name, facing) => ({ name, load: evaluate({ ...single, facing }, place).components[0] }))
    .sort((a, b) => b.load - a.load);
  return (
    <div id="climate-brief">
      <div className="climate-chips">
        <div>
          <small>Peak outdoor heat</small>
          <strong>{fmt(peak, 1)}°C</strong>
          <span>{fmt(hot)} hours ≥35°C</span>
        </div>
        <div>
          <small>Strong direct sun</small>
          <strong>{fmt(strong)} h</strong>
          <span>≥500 W/m² beam</span>
        </div>
        <div>
          <small>Hot &amp; humid</small>
          <strong>{fmt(humid)} h</strong>
          <span>≥29°C and ≥65% RH</span>
        </div>
        <div>
          <small>Cooler night hours</small>
          <strong>{fmt(nights)} h</strong>
          <span>2°C below target</span>
        </div>
      </div>
      <div className="climate-guides">
        <article>
          <b>Orient and shade</b>
          <p>
            {exposure[0].name} receives the most glazing solar gain in our test. Put more shaded openings on
            the {exposure[exposure.length - 1].name.toLowerCase()} side. Consider deep overhangs for high sun,
            vertical screens for low morning and afternoon sun.
          </p>
        </article>
        <article>
          <b>Shape and materials</b>
          <p>
            {hot > 1200
              ? 'Use compact forms, shaded courtyards, continuous insulation and a reflective roof. Avoid large exposed west glazing.'
              : 'Balance seasonal daylight with insulated walls and adjustable shading.'}{' '}
            Recessed windows and shaded entrances help protect occupied spaces.
          </p>
        </article>
        <article>
          <b>Cooling and ventilation</b>
          <p>
            {humid > 500
              ? 'Plan dehumidification and filtered outdoor air.'
              : 'Prioritize efficient cooling and controlled outdoor air.'}{' '}
            {nights > 300
              ? 'Consider night flushing only when the air is cooler, clean and suitably dry.'
              : 'Natural night cooling has limited opportunities at this target.'}{' '}
            Check wind, dust and actual ventilation requirements before implementation.
          </p>
        </article>
      </div>
      <small className="climate-source">
        2024 hourly weather · {place.name}
        {place.proxy
          ? ' · Nearby ' + place.proxy + ' weather (~' + place.proxyKm + ' km away)'
          : ' · Weather grid ' + fmt(place.lat, 3) + ', ' + fmt(place.lon, 3)}
        . Climate guidance is preliminary; add dimensions for building-specific estimates.
      </small>
    </div>
  );
}

export function compareOrientations(plan: Design, place: City) {
  return Thermal.directions.map((label, facing) => ({
    label,
    facing,
    value: evaluate({ ...plan, facing }, place).energy,
  }));
}
type Orientation = ReturnType<typeof compareOrientations>[number];
export function Rotation({
  options,
  selected,
  pick,
}: {
  options: Orientation[];
  selected: number;
  pick: (facing: number) => void;
}) {
  const best = Math.min(...options.map((o) => o.value));
  const worst = Math.max(...options.map((o) => o.value));
  return (
    <section id="rotation" className="panel below">
      <h2>Which direction should the front face?</h2>
      <p>Annual AC electricity with the same floor plan. Tap a direction to try it.</p>
      <div className="compass-grid">
        {options.map(({ label, facing, value }) => (
          <button
            key={facing}
            data-lab={'face' + facing}
            aria-pressed={facing === selected}
            onClick={() => pick(facing)}
          >
            <strong>
              <Icon icon={ArrowUp} />
              {label}
            </strong>
            <b>{fmt(value)} kWh</b>
            <i style={{ width: (100 * value) / (worst || 1) + '%' }} />
            <small>{value - best < 0.5 ? 'Lowest use' : '+' + fmt(value - best) + ' kWh'}</small>
          </button>
        ))}
      </div>
    </section>
  );
}

type Strategy = { title: string; why: string; patch: Partial<Design> };
function strategies(plan: Design, place: City, now: Stats, options: Orientation[], site?: Survey | null) {
  const best = options.reduce((a, b) => (a.value < b.value ? a : b));
  const hot = plan.ratios
    .map((_, side) => {
      const ratios = plan.ratios.map((ratio, i) => (i === side ? Math.min(15, ratio) : ratio));
      return { ratios, side, gain: now.energy - evaluate({ ...plan, ratios }, place).energy };
    })
    .sort((a, b) => b.gain - a.gain)[0];
  const facing = Thermal.directions[(plan.facing + hot.side) % 4].toLowerCase();
  const proposed: Strategy[] = [
    {
      title: 'Turn the front ' + best.label.toLowerCase(),
      why: 'This angle puts less glass in strong sun during cooling hours in ' + place.name + '.',
      patch: { facing: best.facing },
    },
    {
      title: 'Shade the windows',
      why:
        (plan.obstruction
          ? 'Keep the existing shade and cover exposed glass.'
          : 'Add exterior screens or overhangs.') + ' Stop sunlight outside so it heats the room less.',
      patch: { shade: true },
    },
    {
      title: 'Insulate walls and roof',
      why: 'A thicker barrier slows heat flowing in from hot walls and the roof.',
      patch: { wall: 'insulated' },
    },
    {
      title: 'Reflect sunlight off the roof',
      why:
        ((site?.sky ?? 0) >= 20 ? 'The site scan shows open sky. ' : '') +
        'A reflective finish keeps the roof from absorbing as much heat.',
      patch: { coolRoof: true },
    },
    {
      title: 'Choose low-E glass',
      why: 'A coating lets daylight in while blocking some of the heat from the sun.',
      patch: { glazing: 'lowe' },
    },
    {
      title: 'Trim glass on the ' + facing + ' side',
      why:
        'Try 15% glass on the ' +
        sides[hot.side].toLowerCase() +
        ' wall. This side offers the biggest reduction from smaller windows. Check that there is still enough daylight.',
      patch: { ratios: hot.ratios },
    },
    {
      title: 'Try a higher-efficiency AC',
      why: 'A more efficient compressor delivers the same cooling using less electricity.',
      patch: { inverter: true },
    },
  ];
  if (plan.temp < 27)
    proposed.push({
      title: 'Set the AC to ' + (plan.temp + 1) + '°C',
      why: 'A smaller gap between indoor and outdoor temperatures means less heat enters.',
      patch: { temp: plan.temp + 1 },
    });
  return proposed
    .map((option) => ({ ...option, gain: now.energy - evaluate({ ...plan, ...option.patch }, place).energy }))
    .filter((option) => option.gain > 0.5)
    .sort((a, b) => b.gain - a.gain);
}

export function Strategies({
  plan,
  place,
  now,
  options,
  site,
  building,
  drawing,
  checked,
  apply,
  openDrawing,
  openPackage,
}: {
  plan: Design;
  place: City;
  now: Stats;
  options: Orientation[];
  site?: Survey | null;
  building?: Survey | null;
  drawing?: Drawing | null;
  checked?: boolean;
  apply: (patch: Partial<Design>) => void;
  openDrawing: () => void;
  openPackage: () => void;
}) {
  const proposed = strategies(plan, place, now, options, site);
  return (
    <section id="strategies" className="panel below">
      <div className="row">
        <h2>Best cooling strategies</h2>
        <span className="eyebrow">{place.name}</span>
      </div>
      <p>
        Ranked by annual electricity savings for{' '}
        {checked ? 'your reviewed design' : 'the current concept (check its assumptions)'}. Apply one to
        recalculate the rest.
      </p>
      {drawing && (
        <div className="plan-evidence">
          <img src={drawing.image} alt="Your uploaded concept floor plan" />
          <div>
            <strong>Planned footprint</strong>
            <p>
              {fmt(drawing.width, 1)} × {fmt(drawing.depth, 1)} m · scaled from your marked corners. Check the
              orientation, floors and individual windows.
            </p>
            <button type="button" className="textbtn" data-lab="drawing" onClick={openDrawing}>
              <Icon icon={Scan} />
              Review plan
            </button>
          </div>
        </div>
      )}
      {(site || building) && (
        <div className="scan-tip">
          <Icon icon={ScanEye} />
          <div>
            {site?.detail} {building?.detail}
          </div>
        </div>
      )}
      <div className="strategy-grid">
        {proposed.length ? (
          proposed.slice(0, 3).map((option, i) => (
            <article key={option.title}>
              <span>
                0{i + 1} &nbsp;·&nbsp; {fmt(option.gain)} kWh / year
              </span>
              <h3>{option.title}</h3>
              <p>{option.why}</p>
              <button
                type="button"
                className="textbtn"
                data-lab={'apply' + i}
                onClick={() => apply(option.patch)}
              >
                <Icon icon={Plus} />
                Apply change
              </button>
            </article>
          ))
        ) : (
          <p>No remaining changes in this comparison reduce annual electricity use.</p>
        )}
      </div>
      {proposed.length > 3 && (
        <details>
          <summary>Compare {proposed.length - 3} more options</summary>
          {proposed.slice(3).map((option, i) => (
            <div className="suggestion" key={option.title}>
              <div>
                <strong>
                  {option.title} · {fmt(option.gain)} kWh/year
                </strong>
                <p>{option.why}</p>
              </div>
              <button
                type="button"
                className="btn"
                data-lab={'apply' + (i + 3)}
                onClick={() => apply(option.patch)}
              >
                Apply
              </button>
            </div>
          ))}
        </details>
      )}
      <div className="storage-actions">
        <button className="btn primary" data-tool="package" onClick={openPackage}>
          Costs &amp; apply all
        </button>
      </div>
    </section>
  );
}

export function Passive({
  plan,
  place,
  now,
  set,
}: {
  plan: Design;
  place: City;
  now: Stats;
  set: (key: string, value: boolean) => void;
}) {
  const toggle = (key: string, label: string) => (
    <label key={key} className="check">
      <input
        type="checkbox"
        data-passive={key}
        checked={Boolean(plan[key as keyof Design])}
        onChange={(event) => set(key, event.currentTarget.checked)}
      />
      {label}
    </label>
  );
  return (
    <section className="panel below" id="passive">
      <div className="row">
        <h2>Emirati passive design</h2>
        {toggle('future', '2050 climate · +2°C')}
      </div>
      <p>
        Test one feature at a time against the current design. The warmer scenario adds 2°C to every outdoor
        hour for both plans. It is an illustrative stress test.
      </p>
      <div className="passive-grid">
        {Planning.passive.map(([key, name, detail]) => {
          const checked = Boolean(plan[key as keyof Design]);
          const other = evaluate({ ...plan, [key]: !checked }, place);
          const delta = (other.energy - now.energy) * (checked ? 1 : -1);
          return (
            <label key={key}>
              <input
                type="checkbox"
                data-passive={key}
                checked={checked}
                onChange={(event) => set(key, event.currentTarget.checked)}
              />
              <b>{name}</b>
              <strong>
                {delta > 0 ? '−' : '+'}
                {fmt(Math.abs(delta), 1)} kWh/yr
              </strong>
              <small>{detail}</small>
            </label>
          );
        })}
      </div>
      <div className="storage-actions">
        {toggle('neighbour', 'Neighbouring building')}
        {toggle('palms', 'Palm trees')}
        <span>Shadow preview only. Set external shade in the building inputs for energy estimates.</span>
      </div>
    </section>
  );
}

export function Loads({ now }: { now: Stats }) {
  const total = now.components.reduce((sum, value) => sum + value, 0) || 1;
  return (
    <section className="panel below" id="loads">
      <h2>Where heat comes from</h2>
      <p>Share of positive heat gains while cooling.</p>
      {['Sun through glass', 'Walls and roof', 'Outside air and moisture', 'People and devices'].map(
        (label, i) => {
          const share = (100 * now.components[i]) / total;
          return (
            <div className="load-line" key={label}>
              <span>{label}</span>
              <strong>{fmt(share)}%</strong>
              <div>
                <i style={{ width: share + '%' }} />
              </div>
            </div>
          );
        },
      )}
      <p>
        Peak cooling load of {fmt(now.peak / 1000, 1)} kW around {hours[now.peakHour]}.
      </p>
    </section>
  );
}
