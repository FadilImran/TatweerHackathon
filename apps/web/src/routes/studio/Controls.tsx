import type { CSSProperties } from 'react';
import { AirVent, Blinds, BrickWall, Minus, PanelsTopLeft, Plus, RotateCcw, Sparkles } from 'lucide-react';
import type { Room } from '@riwaq/shared';
import { resetPlan, updateTemp } from '../../app/commands';
import { how, setToggle, toggleOn } from '../../app/format';
import { legacy } from '../../app/legacy';
import { commit, current, save } from '../../app/store';

const controls = [
  ['shade', 'Exterior shading', Blinds],
  ['glazing', 'Low-E windows', PanelsTopLeft],
  ['wall', 'Improved insulation', BrickWall],
  ['inverter', 'Inverter AC', AirVent],
] as const;

/** Cooling settings panel: target temperature and upgrade switches for the active room. */
export function CoolingSettings({ room }: { room: Room }) {
  return (
    <aside id="cooling-controls" className="panel controls">
      <div className="row">
        <h2>Cooling settings</h2>
        <button data-action="reset" className="textbtn" onClick={resetPlan}>
          <RotateCcw />
          Reset
        </button>
      </div>
      <div className="temp-header">
        <label htmlFor="temp">Target temperature</label>
        <div className="step">
          <button
            aria-label="Decrease temperature"
            data-action="minus"
            onClick={() => updateTemp(room.temp - 0.5)}
          >
            <Minus />
          </button>
          <output id="degree" htmlFor="temp">
            {room.temp}
            <small>°C</small>
          </output>
          <button
            aria-label="Increase temperature"
            data-action="plus"
            onClick={() => updateTemp(room.temp + 0.5)}
          >
            <Plus />
          </button>
        </div>
      </div>
      <input
        type="range"
        id="temp"
        aria-label="Target temperature"
        min={18}
        max={30}
        step={0.5}
        value={room.temp}
        aria-valuetext={room.temp + ' degrees Celsius'}
        style={{ '--fill': ((room.temp - 18) / 12) * 100 + '%' } as CSSProperties}
        onChange={(event) => updateTemp(event.currentTarget.valueAsNumber)}
      />
      <div className="ticks">
        <span>18°C</span>
        <span>24°C</span>
        <span>30°C</span>
      </div>
      <div className="toggle-group">
        {controls.map(([key, label, Icon]) => (
          <label key={key} className="setting">
            <Icon />
            <span>
              {label}
              <small>{how[key]}</small>
            </span>
            <input
              type="checkbox"
              role="switch"
              data-upgrade={key}
              checked={toggleOn(room, key)}
              onChange={(e) => {
                setToggle(room, key, e.currentTarget.checked, current());
                save();
                commit();
              }}
            />
            <b />
          </label>
        ))}
      </div>
      <button data-action="recommend" className="btn rec-button" onClick={() => legacy.advice.advice()}>
        <Sparkles />
        Explore cooling recommendations
      </button>
    </aside>
  );
}
