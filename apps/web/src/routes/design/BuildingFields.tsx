import { useState, type CSSProperties } from 'react';
import { Thermal } from '@riwaq/model';
import { Checkbox, Numeric, Select } from '../../app/fields';
import { hours } from '../../app/format';
import type { Design } from './designModel';

export const sections = ['Layout', 'Windows', 'Shell', 'Cooling'] as const;
export const sides = ['Front', 'Right', 'Back', 'Left'];

function Range({
  name,
  label,
  initial,
  max = 90,
}: {
  name: string;
  label: string;
  initial: number;
  max?: number;
}) {
  const [value, setValue] = useState(initial);
  return (
    <label className="lab-slide">
      {label}
      <output>{value}%</output>
      <input
        name={name}
        type="range"
        min="0"
        max={max}
        value={value}
        onChange={(event) => setValue(event.currentTarget.valueAsNumber)}
        style={{ '--fill': (100 * value) / max + '%' } as CSSProperties}
      />
    </label>
  );
}

export function BuildingFields({ section, plan }: { section: number; plan: Design }) {
  const { directions, glazing, wallTypes } = Thermal;
  const n = (name: keyof Design, label: string, min: number, max: number, step: number | 'any' = 'any') => (
    <Numeric name={name} label={label} range={[min, max]} step={step} value={Number(plan[name])} />
  );
  const check = (name: keyof Design, label: string, hint: string) => (
    <div className="full">
      <Checkbox name={name} label={label} value={plan[name]} />
      <small>{hint}</small>
    </div>
  );

  switch (section) {
    case 0:
      return (
        <>
          <Select name="facing" label="Front faces" options={directions} value={plan.facing} />
          {n('floors', 'Floors', 1, 12, 1)}
          {n('width', 'Front width (m)', 3, 100)}
          {n('depth', 'Depth (m)', 3, 100)}
          {n('height', 'Floor height (m)', 2, 8)}
          {n('people', 'Total people', 0, 1000, 1)}
          <small className="full">
            The model uses a rectangular footprint with four exposed sides. Change “Front faces” to compare
            directions. Drag the model to look around.
          </small>
        </>
      );
    case 1:
      return (
        <>
          <small className="full">
            Slide to set how much of each wall is glass, including all floors. Sides run clockwise from the
            front.
          </small>
          {plan.ratios.map((value, side) => (
            <Range
              key={side}
              name={'side' + side}
              label={sides[side] + ' · ' + directions[(plan.facing + side) % 4]}
              initial={value}
            />
          ))}
          <Select name="glazing" label="Window glass" options={glazing} value={plan.glazing} />
          <Range name="obstruction" label="Existing shade" initial={plan.obstruction} />
          {check(
            'shade',
            'Add exterior shades',
            'Screens or overhangs block sun before it reaches the glass. Existing shade is the share already blocked by trees or nearby buildings.',
          )}
        </>
      );
    case 2:
      return (
        <>
          <Select name="wall" label="Walls and roof" options={wallTypes} value={plan.wall} />
          {n('ach', 'Air changes / h', 0, 5)}
          <small className="full">
            Insulation slows heat entering the building. Air changes measure how much outdoor air enters each
            hour, including leaks.
          </small>
          {check(
            'coolRoof',
            'Reflective roof',
            'A lighter finish absorbs less sunlight and reduces heat from the roof.',
          )}
          <Range name="vegetation" label="Visible greenery" initial={plan.vegetation} max={100} />
          <small>For the illustration only. Set the actual shade under Windows.</small>
        </>
      );
    case 3:
      return (
        <>
          {n('temp', 'Target (°C)', 18, 30, 0.5)}
          {n('equipment', 'Lights & devices (W)', 0, 100000)}
          <Select name="start" label="Cooling starts" options={hours} value={plan.start} />
          <Select name="end" label="Cooling ends" options={hours} value={plan.end} />
          {n('cop', 'AC efficiency (COP)', 1, 8)}
          <small>Higher COP means more cooling per unit of electricity. Equal times mean all day.</small>
          {check(
            'inverter',
            'High-efficiency inverter AC',
            'The compressor adapts to demand. We model a COP of at least 3.9. Enter the actual rating if you know it.',
          )}
        </>
      );
    default:
      return null;
  }
}
