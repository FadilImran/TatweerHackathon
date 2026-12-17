import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { AirVent, Blinds, BrickWall, Minus, PanelsTopLeft, Plus, RotateCcw, Sparkles } from 'lucide-react';
import type { Room } from '@riwaq/shared';
const controls = [
  ['shade', 'Exterior shading', Blinds],
  ['glazing', 'Low-E windows', PanelsTopLeft],
  ['wall', 'Improved insulation', BrickWall],
  ['inverter', 'Inverter AC', AirVent],
] as const;
type Toggle = (typeof controls)[number][0];
interface Props {
  room: Room;
  how: Record<Toggle, string>;
  toggleOn: (room: Room, key: Toggle) => boolean;
  change: (key: Toggle, on: boolean) => void;
  updateTemp: (n: number) => void;
}
function CoolingSettings({ room, how, toggleOn, change, updateTemp }: Props) {
  return (
    <>
      <div className="row">
        <h2>Cooling settings</h2>
        <button data-action="reset" className="textbtn">
          <RotateCcw />
          Reset
        </button>
      </div>
      <div className="temp-header">
        <label htmlFor="temp">Target temperature</label>
        <div className="step">
          <button aria-label="Decrease temperature" data-action="minus">
            <Minus />
          </button>
          <output id="degree" htmlFor="temp">
            {room.temp}
            <small>°C</small>
          </output>
          <button aria-label="Increase temperature" data-action="plus">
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
        style={{ '--fill': ((room.temp - 18) / 12) * 100 + '%' } as React.CSSProperties}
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
              onChange={(e) => change(key, e.currentTarget.checked)}
            />
            <b />
          </label>
        ))}
      </div>
      <button data-action="recommend" className="btn rec-button">
        <Sparkles />
        Explore cooling recommendations
      </button>
    </>
  );
}
export function mountSettings(host: HTMLElement, props: Omit<Props, 'room'>) {
  const root = createRoot(host);
  return {
    update: (room: Room) => flushSync(() => root.render(<CoolingSettings room={room} {...props} />)),
    dispose: () => root.unmount(),
  };
}
