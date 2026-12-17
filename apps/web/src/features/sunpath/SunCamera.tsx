import { useEffect, useRef, useState } from 'react';
import { Thermal } from '@riwaq/model';
import { fmt } from '../../app/format';
import { Metric, tr, type ToolContext } from '../impact/shared';

const rad = Math.PI / 180;
type CompassEvent = DeviceOrientationEvent & { webkitCompassHeading?: number };
type CompassConstructor = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> };

export function SunCamera({ room: r, place }: ToolContext) {
  const today = new Date(Date.now() + place.offset * 3600000);
  const day = (m: number, d: number) => 1 + (Date.UTC(2024, m, d) - Date.UTC(2024, 0, 1)) / 86400000;
  const dates = [day(today.getUTCMonth(), today.getUTCDate()), day(place.lat < 0 ? 11 : 5, 21)];
  const area = r.ratios ? (r.width * r.height * (r.floors || 1) * r.ratios[0]) / 100 : r.glass;
  const factor =
    area *
    Thermal.glazing[r.glazing].solar *
    (r.shade ? 0.36 : 1) *
    (r.screen ? 0.58 : 1) *
    (r.arcade ? 0.73 : 1) *
    (r.court ? 0.87 : 1) *
    (1 - (r.obstruction || 0) / 100);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const mounted = useRef(false);
  const lifecycle = useRef(0);
  const [heading, setHeading] = useState(r.facing * 90);
  const [tilt, setTilt] = useState(15);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [sensing, setSensing] = useState(false);

  function stop() {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
  }
  useEffect(() => {
    mounted.current = true;
    const pageHidden = () => {
      lifecycle.current++;
      stop();
      setPlaying(false);
      setLoading(false);
      setSensing(false);
      setStatus('');
    };
    window.addEventListener('pagehide', pageHidden);
    return () => {
      mounted.current = false;
      lifecycle.current++;
      window.removeEventListener('pagehide', pageHidden);
      stop();
    };
  }, []);
  useEffect(() => {
    if (!sensing) return;
    let absolute = false;
    function orientation(event: CompassEvent) {
      if (event.alpha == null || (absolute && event.type !== 'deviceorientationabsolute')) return;
      absolute = event.type === 'deviceorientationabsolute';
      setHeading(Math.round(event.webkitCompassHeading ?? (360 - event.alpha) % 360));
      setTilt(Math.min(90, Math.max(-60, Math.round(Math.abs(event.beta ?? 0) - 90))));
      setStatus(tr('Check alignment against a compass.', 'تحقق من المحاذاة بالبوصلة.'));
    }
    window.addEventListener('deviceorientation', orientation);
    window.addEventListener('deviceorientationabsolute', orientation);
    function unsubscribe() {
      window.removeEventListener('deviceorientation', orientation);
      window.removeEventListener('deviceorientationabsolute', orientation);
    }
    window.addEventListener('pagehide', unsubscribe);
    return () => {
      window.removeEventListener('pagehide', unsubscribe);
      unsubscribe();
    };
  }, [sensing]);
  async function toggleCamera() {
    if (stream.current) {
      stop();
      setPlaying(false);
      return;
    }
    const generation = lifecycle.current;
    setLoading(true);
    try {
      const next = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      if (!mounted.current || generation !== lifecycle.current || !video.current) {
        next.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = next;
      video.current.srcObject = next;
      setPlaying(true);
    } catch {
      if (mounted.current && generation === lifecycle.current)
        setStatus(tr('Camera unavailable. Use the preview.', 'الكاميرا غير متاحة. استخدم المعاينة.'));
    } finally {
      if (mounted.current && generation === lifecycle.current) setLoading(false);
    }
  }
  async function followPhone() {
    const generation = lifecycle.current;
    try {
      const orientation = window.DeviceOrientationEvent as CompassConstructor | undefined;
      if (
        !orientation ||
        (orientation.requestPermission && (await orientation.requestPermission()) !== 'granted')
      )
        throw Error();
      if (!mounted.current || generation !== lifecycle.current) return;
      setSensing(true);
      setStatus(
        tr(
          'Waiting for sensors. Sliders override tracking.',
          'بانتظار المستشعرات. حرّك المؤشر للتحكم اليدوي.',
        ),
      );
    } catch {
      if (mounted.current && generation === lifecycle.current)
        setStatus(tr('Use manual controls.', 'استخدم التحكم اليدوي.'));
    }
  }
  function manual(set: (value: number) => void, value: number) {
    setSensing(false);
    setStatus('');
    set(value);
  }

  return (
    <>
      <p>
        {tr(
          'Point the back camera straight out of the window. Align the heading with a compass and tilt up to follow the sun. The guide assumes a 70° horizontal view.',
          'وجّه الكاميرا الخلفية نحو الخارج واضبط الاتجاه بالبوصلة ثم ارفع الهاتف لمتابعة الشمس. زاوية الرؤية المفترضة ٧٠ درجة.',
        )}
      </p>
      <div className="sky">
        <video id="sun-video" ref={video} autoPlay muted playsInline />
        <svg id="arcs" viewBox="0 0 560 320" direction="ltr">
          <path d="M270 160h20M280 150v20" stroke="white" strokeWidth="2" />
          {dates.map((date, j) => {
            const color = j ? '#6adbf4' : '#ffd174';
            const labels: { x: number; y: number; hour: number }[] = [];
            let path = '',
              visible = false;
            for (let i = 0; i < 289; i++) {
              const sun = Thermal.solarPosition(place, date, i / 12);
              const angle = (sun.azimuth - heading) * rad;
              const forward = Math.cos(sun.altitude * rad) * Math.cos(angle);
              const depth = forward * Math.cos(tilt * rad) + sun.up * Math.sin(tilt * rad);
              if (depth < 0.1 || sun.up <= 0) {
                visible = false;
                continue;
              }
              const x = 280 + (400 * Math.cos(sun.altitude * rad) * Math.sin(angle)) / depth;
              const y =
                160 - (400 * (sun.up * Math.cos(tilt * rad) - forward * Math.sin(tilt * rad))) / depth;
              path += (visible ? ' L' : ' M') + x + ' ' + y;
              visible = true;
              if (i % 12 === 0) labels.push({ x, y, hour: i / 12 });
            }
            return (
              <g fill={color} key={j}>
                <path
                  d={path}
                  fill="none"
                  stroke={color}
                  strokeWidth="4"
                  strokeDasharray={j ? '7 4' : undefined}
                />
                {labels.map(({ x, y, hour }) => (
                  <g key={hour}>
                    <circle cx={x} cy={y} r="5" />
                    <text x={x} y={y + (j ? 22 : -12)} textAnchor="middle" fontWeight="700">
                      {hour}h
                    </text>
                  </g>
                ))}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="storage-actions">
        <button
          className="btn primary"
          id="use-camera"
          disabled={loading}
          onClick={() => void toggleCamera()}
        >
          {playing ? tr('Stop camera', 'إيقاف الكاميرا') : tr('Start camera', 'تشغيل الكاميرا')}
        </button>
        <button className="btn" id="orientation" onClick={() => void followPhone()}>
          {tr('Follow phone', 'اتّبع الهاتف')}
        </button>
        <span id="camera-status" role="status">
          {status}
        </span>
      </div>
      <div className="fields">
        <label className="field">
          {tr('Heading', 'الاتجاه')} <output id="bearing-value">{Math.round(heading)}°</output>
          <input
            type="range"
            min={0}
            max={359}
            id="bearing"
            value={heading}
            dir="ltr"
            onChange={(e) => manual(setHeading, e.currentTarget.valueAsNumber)}
          />
        </label>
        <label className="field">
          {tr('Tilt', 'الميل')} <output id="tilt-value">{Math.round(tilt)}°</output>
          <input
            type="range"
            min={-60}
            max={90}
            id="tilt"
            value={tilt}
            dir="ltr"
            onChange={(e) => manual(setTilt, e.currentTarget.valueAsNumber)}
          />
        </label>
      </div>
      <p>
        {tr(
          'Gold · today / Blue · summer solstice. Use the sliders for manual alignment. Window heat uses the selected heading and hourly 2024 direct sunlight. Obstacles and camera calibration can change the result.',
          'ذهبي · اليوم / أزرق · الانقلاب الصيفي. اضبط المحاذاة يدوياً. تعتمد حرارة النافذة على الاتجاه المختار والإشعاع المباشر في ٢٠٢٤. تؤثر العوائق ومعايرة الكاميرا على النتيجة.',
        )}
      </p>
      <div id="direct-heat">
        {dates.map((date, j) => {
          let sum = 0,
            peak = 0;
          const windows: [number, number][] = [];
          for (let h = 0; h < 24; h++) {
            const sun = Thermal.solarPosition(place, date, h + 0.5);
            const projection = Math.cos((sun.azimuth - heading) * rad) * Math.cos(sun.altitude * rad);
            if (sun.up <= 0 || projection <= 0) continue;
            const watts = factor * projection * place.hours[2][(date - 1) * 24 + ((h + 1) % 24)];
            if (watts < 1) continue;
            const last = windows.at(-1);
            if (last?.[1] === h) last[1]++;
            else windows.push([h, h + 1]);
            peak = Math.max(peak, watts);
            sum += watts;
          }
          return (
            <div className="metrics" key={j}>
              <Metric
                label={j ? tr('Summer', 'الصيف') : tr('Today', 'اليوم')}
                value={windows.map(([from, until]) => from + ':00–' + until + ':00').join(', ') || '—'}
              />
              <Metric label={tr('Direct heat', 'حرارة مباشرة')} value={fmt(sum / 1000, 2) + ' kWh'} />
              <Metric label={tr('Peak', 'الذروة')} value={fmt(peak) + ' W'} />
              <Metric label={tr('Glass', 'الزجاج')} value={fmt(area, 1) + ' m²'} />
            </div>
          );
        })}
      </div>
    </>
  );
}
