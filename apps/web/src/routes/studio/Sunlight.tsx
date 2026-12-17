import { useEffect } from 'react';
import { Sun } from 'lucide-react';
import { RiwaqScene } from '../../features/twin/scene';
import { Icon } from '../../app/Icon';
import { dayOfYear, hourText } from '../../app/format';
import { city, useStudio, type City } from '../../app/store';

/** "Sun & shadows": time and date for the daylight in the 3D view. */
export function Sunlight({ hidden }: { hidden: boolean }) {
  const shadowHour = useStudio((s) => s.shadowHour);
  const shadowDate = useStudio((s) => s.shadowDate);
  const version = useStudio((s) => s.version);
  const view = useStudio((s) => s.view);
  const place: City = city();
  useEffect(() => {
    // After the scene (re)builds its lights, like the old updateSun().
    const frame = requestAnimationFrame(() => RiwaqScene.daylight(place, dayOfYear(shadowDate), shadowHour));
    return () => cancelAnimationFrame(frame);
  }, [shadowHour, shadowDate, version, view, place]);
  return (
    <div className="daylight" hidden={hidden}>
      <label htmlFor="sun-time">
        <Icon icon={Sun} /> Sun &amp; shadows
      </label>
      <input
        id="sun-time"
        type="range"
        min="0"
        max="23.75"
        step=".25"
        value={shadowHour}
        onChange={(e) => useStudio.setState({ shadowHour: +e.currentTarget.value })}
      />
      <output id="sun-hour">{hourText(shadowHour)}</output>
      <input
        id="sun-date"
        type="date"
        aria-label="Shadow date"
        value={shadowDate}
        onChange={(e) => {
          const value = e.currentTarget.value;
          if (value) useStudio.setState({ shadowDate: value });
        }}
      />
    </div>
  );
}
