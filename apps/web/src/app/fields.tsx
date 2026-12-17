import type { ChangeEventHandler, FocusEventHandler, ReactNode } from 'react';
import { Thermal } from '@riwaq/model';
import type { Room } from '@riwaq/shared';
import * as Rooms from '../routes/rooms/data';
import { hours } from './format';

const ranges = Rooms.ranges as unknown as Record<string, [number, number]>;
type Options = Record<string | number, string | { name: string }> | string[];

export function Select(props: {
  name: string;
  label: ReactNode;
  options: Options;
  value: unknown;
  onChange?: ChangeEventHandler<HTMLSelectElement>;
}) {
  return (
    <label className="field">
      {props.label}
      <select
        name={props.name}
        {...(props.onChange
          ? { value: String(props.value), onChange: props.onChange }
          : { defaultValue: String(props.value) })}
      >
        {Object.entries(props.options).map(([k, v]) => (
          <option key={k} value={k}>
            {typeof v === 'string' ? v : v.name}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Numeric(props: {
  name: string;
  label: ReactNode;
  value: number | string;
  onChange?: ChangeEventHandler<HTMLInputElement>;
  onBlur?: FocusEventHandler<HTMLInputElement>;
  range?: [number, number];
  step?: number | 'any';
}) {
  const [min, max] = props.range ?? ranges[props.name];
  return (
    <label className="field">
      {props.label}
      <input
        name={props.name}
        type="number"
        min={min}
        max={max}
        step={props.step ?? 'any'}
        {...(props.onChange
          ? { value: props.value, onChange: props.onChange }
          : { defaultValue: props.value })}
        onBlur={props.onBlur}
        required
      />
    </label>
  );
}
export function Checkbox(props: { name: string; label: ReactNode; value: unknown; className?: string }) {
  return (
    <label className={props.className ?? 'check'}>
      <input type="checkbox" name={props.name} defaultChecked={Boolean(props.value)} />
      {props.label}
    </label>
  );
}

/**
 * The room form fields (the old `roomFields()`). `prefix` namespaces every field name,
 * as the scan review does with `0-width`, `1-width`…
 */
export function RoomFields({ room: r, prefix = '' }: { room: Room; prefix?: string }) {
  const n = (key: string) => prefix + key;
  const range = (key: string) => ranges[key];
  return (
    <>
      <div className="fields">
        <label className="field full">
          Room name
          <input required name={n('name')} maxLength={45} defaultValue={r.name} />
        </label>
        <Numeric name={n('width')} range={range('width')} label="Main wall width (m)" value={r.width} />
        <Numeric name={n('depth')} range={range('depth')} label="Depth (m)" value={r.depth} />
        <Numeric name={n('height')} range={range('height')} label="Ceiling height (m)" value={r.height} />
        <Numeric name={n('glass')} range={range('glass')} label="Window area (m²)" value={r.glass} />
        <Select name={n('facing')} label="Window faces" options={Thermal.directions} value={r.facing} />
        <Numeric name={n('people')} range={range('people')} label="People" value={r.people} step={1} />
        <Select name={n('start')} label="Cooling from" options={hours} value={r.start} />
        <Select name={n('end')} label="Cooling until" options={hours} value={r.end} />
        <Numeric name={n('temp')} range={range('temp')} label="Target (°C)" value={r.temp} step={0.5} />
        <Numeric
          name={n('existing')}
          range={range('existing')}
          label="Installed BTU/h (0 if unknown)"
          value={r.existing}
        />
      </div>
      <details>
        <summary>Materials, appliances &amp; AC</summary>
        <div className="fields">
          <Select name={n('glazing')} label="Glazing" options={Thermal.glazing} value={r.glazing} />
          <Select name={n('wall')} label="Wall & roof" options={Thermal.wallTypes} value={r.wall} />
          <Select
            name={n('exposed')}
            label="Exterior walls"
            options={{ 1: 'One', 2: 'Two', 3: 'Three', 4: 'Four' }}
            value={r.exposed}
          />
          <Numeric
            name={n('equipment')}
            range={range('equipment')}
            label="Lights & devices (W)"
            value={r.equipment}
          />
          <Numeric name={n('cop')} range={range('cop')} label="Rated cooling COP" value={r.cop} />
          <Checkbox name={n('top')} label="Exposed roof" value={r.top} />
          <Checkbox name={n('shade')} label="Exterior shading" value={r.shade} />
          <Checkbox name={n('inverter')} label="Inverter upgrade" value={r.inverter} />
          <Checkbox name={n('fan')} label="45 W fan in use" value={r.fan} />
        </div>
        <p className="sub">
          Equal times mean all day. An exposed roof sits directly above the room. Outside shades block sun
          before it hits the glass. COP measures cooling per unit of electricity. The inverter assumes at
          least 3.9. A fan adds 45 W and may let you raise the target temperature.
        </p>
      </details>
    </>
  );
}

/** Reads typed room values back from a form (the old `readFields()`), then validates them. */
export function readRoom<T extends object>(form: HTMLFormElement, original: T, prefix = ''): T {
  const result: Record<string, unknown> = { ...(original as Record<string, unknown>) };
  for (const [key, value] of Object.entries(original)) {
    const field = form.elements.namedItem(prefix + key) as HTMLInputElement | null;
    if (!field) continue;
    if (typeof value === 'boolean') result[key] = field.checked;
    else if (typeof value === 'number') result[key] = Number(field.value);
    else result[key] = field.value.trim();
  }
  Rooms.validateRoom(result);
  return result as T;
}
