import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import {
  Box,
  Expand,
  Image,
  Images,
  Info,
  Layers,
  Minimize,
  Minus,
  Move,
  MoveUp,
  Plus,
  RotateCw,
  Scan,
  ThermometerSun,
  View,
  type LucideIcon,
} from 'lucide-react';
import { Thermal } from '@riwaq/model';
import type { Room } from '@riwaq/shared';
import { RiwaqScene } from '../../features/twin/scene';
import { Action } from '../../app/Action';
import { Icon } from '../../app/Icon';
import { changeView, rotate, toggleExpand, windowGain } from '../../app/commands';
import { openAdvice, openEquipment } from '../../features/advice';
import { notify, save, useStudio, type Entry, type Stats } from '../../app/store';
import { FloorPlan } from './FloorPlan';

const demoObjects = [
  { label: 'Window', angle: 0, size: 0.2 },
  { label: 'Sofa', angle: 270, size: 0.17, color: 0xc5ab88 },
  { label: 'Chair', angle: 128, size: 0.07, color: 0xb58b59 },
  { label: 'Table', angle: 235, size: 0.06, color: 0x956542 },
  { label: 'Plant', angle: 322, size: 0.045 },
  { label: 'AC', angle: 90, size: 0.025 },
];
const markerActions = {
  window: windowGain,
  equipment: () => openEquipment(),
  recommend: () => openAdvice(),
};
const cls = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

/** Does the current view show the live 3D canvas? (The sun slider is only shown with it.) */
export function hasCanvas(entry: Entry, view: string) {
  if (!(entry.reconstruction || entry.sample || !entry.image)) return false;
  const available = (entry.reconstruction?.strips || []).filter((s) => s.image);
  return !['demo', 'plan'].includes(view) && !(view === 'walk' && available.length);
}

function ExpandButton({ label }: { label: string }) {
  const expanded = useStudio((s) => s.expanded);
  const ref = useRef<HTMLButtonElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else ref.current?.focus();
  }, [expanded]);
  return (
    <button
      ref={ref}
      className="expand icon"
      aria-label={expanded ? 'Close expanded view' : label}
      data-action="expand"
      onClick={toggleExpand}
    >
      <Icon icon={expanded ? Minimize : Expand} />
    </button>
  );
}

/**
 * React wrapper around the imperative RiwaqScene (features/twin/scene). The scene owns the
 * children of this element (its canvas and marker buttons); React only owns the element.
 */
function TwinCanvas(props: {
  entry: Entry;
  r: Room;
  view: string;
  sizing: ReturnType<typeof Thermal.equipment>;
  layer: boolean;
  onShown: () => void;
}) {
  const { entry, r, view, sizing } = props;
  const ref = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const modelKey = JSON.stringify([
    r.width,
    r.depth,
    r.height,
    r.glass,
    r.shade,
    r.wall,
    sizing.count,
    view,
    entry.reconstruction?.objects?.map(({ image: _image, ...rest }) => rest),
  ]);
  useEffect(() => {
    RiwaqScene.show(
      ref.current,
      {
        ...r,
        sizing,
        photoMode: view === 'photo',
        inside: view === 'inside',
        sample: entry.sample,
        finishes: entry.reconstruction?.finishes,
        onChange: () => {
          save();
          notify('Furniture position updated for this session.');
        },
        captureViews: (entry.reconstruction?.views || []).filter((v) => v.image),
      },
      entry.sample
        ? demoObjects
        : (entry.reconstruction?.objects || []).filter((o) => o.label !== 'AC' || entry.confirmed),
    );
    if (!latest.current.layer) RiwaqScene.overlay(false);
    latest.current.onShown();
    return () => RiwaqScene.release();
    // Rebuild only when the model changes, like the old refreshVisual().
  }, [modelKey]);
  // The scene draws its own marker buttons; each names what it explains in `data-action`.
  function marker(e: MouseEvent) {
    const kind = (e.target as Element).closest<HTMLElement>('.twin-marker')?.dataset.action;
    if (kind && Object.hasOwn(markerActions, kind)) markerActions[kind as keyof typeof markerActions]();
  }
  return <div className="canvas-viewport" id="room-canvas" ref={ref} onClick={marker} />;
}

/** Visual for scanned, example and manual rooms: 3D twin, photos, panorama and plan views. */
export function ScanVisual({ entry, r, summary }: { entry: Entry; r: Room; summary: Stats }) {
  const view = useStudio((s) => s.view);
  const expanded = useStudio((s) => s.expanded);
  const [layer, setLayer] = useState(true);
  const [move, setMove] = useState(false);
  const { strips = [], count = 0, views = [] } = entry.reconstruction || {};
  const available = strips.filter((s) => s.image);
  const walk = view === 'walk' && available.length > 0;
  const demo = view === 'demo';
  const model = !demo && !walk && !['plan', 'inside'].includes(view);
  const plan = view === 'plan';
  const panes: [string, string, LucideIcon][] = [
    ['room', '3D twin', Box],
    ...(views.some((v) => v.image)
      ? ([
          ['inside', 'Inside', View],
          ['photo', 'Walls', Image],
        ] as [string, string, LucideIcon][])
      : []),
    ...(entry.sample ? ([['demo', 'Illustration', Image]] as [string, string, LucideIcon][]) : []),
    ...(available.length
      ? ([['walk', count > 1 ? 'Panorama' : 'Photo', Images]] as [string, string, LucideIcon][])
      : []),
    ['plan', 'Plan', Scan],
  ];
  return (
    <section
      id="visual"
      className={cls(
        'visual model-view',
        plan && 'blueprint',
        expanded && 'expanded',
        r.glass === 0 && 'no-window',
      )}
    >
      <div className="vis-bar">
        <div className="segments glass">
          {panes.map(([key, name, symbol]) => (
            <button key={key} data-view={key} aria-pressed={view === key} onClick={() => changeView(key)}>
              <Icon icon={symbol} />
              {name}
            </button>
          ))}
        </div>
        <ExpandButton label="Expand room" />
      </div>
      {demo ? (
        <div className="stage">
          <div className="model">
            <img src="assets/living.png" alt="Example room illustration" />
          </div>
        </div>
      ) : plan ? (
        <div className="stage">
          <div className="drawing" id="drawing">
            <FloorPlan r={r} />
          </div>
        </div>
      ) : walk ? (
        <div className="panorama" tabIndex={0}>
          {available.map((p, i) => (
            <img key={i} src={p.image} alt={`Room view ${i + 1} from ${p.count} frames`} />
          ))}
        </div>
      ) : (
        <TwinCanvas
          entry={entry}
          r={r}
          view={view}
          sizing={Thermal.equipment(summary.peak)}
          layer={layer}
          onShown={() => setMove(false)}
        />
      )}
      {model && (
        <div className="scene-tools">
          <button
            type="button"
            aria-label="Toggle cooling suggestions"
            title="Show or hide upgrades"
            data-layer=""
            aria-pressed={layer}
            onClick={() => {
              setLayer(!layer);
              RiwaqScene.overlay(!layer);
            }}
          >
            <Icon icon={Layers} />
          </button>
          {entry.reconstruction && view === 'room' && (
            <button
              title="Move furniture"
              aria-label="Move furniture"
              data-move=""
              aria-pressed={move}
              onClick={() => {
                const on = RiwaqScene.arrange();
                setMove(on);
                notify(
                  on ? 'Drag a piece of furniture to reposition it.' : 'Layout updated. Drag to rotate.',
                );
              }}
            >
              <Icon icon={Move} />
            </button>
          )}
          <button data-zoom="1.18" aria-label="Zoom in" onClick={() => RiwaqScene.zoom(1.18)}>
            <Icon icon={Plus} />
          </button>
          <button data-zoom="0.847" aria-label="Zoom out" onClick={() => RiwaqScene.zoom(0.847)}>
            <Icon icon={Minus} />
          </button>
        </div>
      )}
      <div className="vis-foot">
        {view === 'inside' ? (
          <span>Drag to look around · estimated angles</span>
        ) : demo ? (
          <span>Example illustration</span>
        ) : plan ? (
          <>
            <span>North up</span>
            <Action id="rotate" label="Rotate 90°" icon={RotateCw} className="textbtn" onClick={rotate} />
          </>
        ) : walk ? (
          <>
            <span>{`${count} ${count === 1 ? 'photo' : 'frames'} · ${available.length === 1 ? (count > 1 ? 'Aligned panorama' : 'Original view') : available.length + ' separate views'}`}</span>
            <span>Scroll to explore</span>
          </>
        ) : (
          <>
            <span>
              <Icon icon={Info} />
              {` ${entry.sample ? 'Example model' : view === 'photo' ? 'Projected photos · unobserved areas blank' : 'Estimated layout · ' + count + ' views'}`}
            </span>
            <button className="textbtn" data-turn="1" onClick={() => RiwaqScene.rotate(Math.PI / 4)}>
              <Icon icon={RotateCw} /> Rotate view
            </button>
          </>
        )}
      </div>
    </section>
  );
}

/** Visual for a single scanned photo without a reconstruction (photo, plan and heat map). */
export function PhotoVisual({ entry, r, summary }: { entry: Entry; r: Room; summary: Stats }) {
  const view = useStudio((s) => s.view);
  const expanded = useStudio((s) => s.expanded);
  const scanned = Boolean(entry.image);
  const planMode = view === 'plan' || (!scanned && !entry.sample);
  const heat = view === 'heat' && !planMode;
  const picture = scanned ? entry.image : 'assets/living.png';
  const point = entry.point || [0.327, 0.425];
  const gain = summary.components[0] / (summary.components.reduce((a, b) => a + b, 0) || 1);
  return (
    <section
      className={cls('visual', planMode && 'blueprint', expanded && 'expanded', r.glass === 0 && 'no-window')}
      id="visual"
    >
      <div className="vis-bar">
        <div className="segments glass">
          {(scanned || entry.sample) && (
            <button data-view="room" aria-pressed={!planMode && !heat} onClick={() => changeView('room')}>
              <Icon icon={scanned ? Image : Box} />
              {scanned ? 'Photo' : 'Room view'}
            </button>
          )}
          <button data-view="plan" aria-pressed={planMode} onClick={() => changeView('plan')}>
            <Icon icon={Scan} />
            Floor plan
          </button>
          {(entry.sample || (entry.point && scanned)) && (
            <button data-view="heat" aria-pressed={heat} onClick={() => changeView('heat')}>
              <Icon icon={ThermometerSun} />
              Heat map
            </button>
          )}
        </div>
        <ExpandButton label="Expand room view" />
      </div>
      <div className="stage">
        {planMode ? (
          <div className="drawing" id="drawing">
            <FloorPlan r={r} />
          </div>
        ) : (
          <div
            className={cls('model', scanned && 'photo')}
            style={scanned ? ({ '--aspect': entry.aspect || 1.5 } as CSSProperties) : undefined}
          >
            <img
              src={picture}
              alt={
                scanned
                  ? 'Selected room scan'
                  : 'Isometric cutaway of a sunlit living room with a split AC and large window'
              }
            />
            {heat && (
              <div
                id="thermal-layer"
                style={
                  {
                    '--wx': point[0] * 100 + '%',
                    '--wy': point[1] * 100 + '%',
                    '--gain': Math.min(1, gain * 2),
                  } as CSSProperties
                }
              />
            )}
            {(entry.sample || entry.point) && (
              <button
                className="spot solar"
                data-action="window"
                style={{ left: point[0] * 100 + '%', top: point[1] * 100 + '%' }}
                aria-label="Inspect window heat gain"
                onClick={windowGain}
              >
                <b></b>
              </button>
            )}
            {(entry.sample || entry.acPoint) && (
              <button
                className="spot cool"
                data-action="equipment"
                aria-label="Inspect air conditioner"
                style={
                  entry.acPoint
                    ? { left: 100 * entry.acPoint[0] + '%', top: 100 * entry.acPoint[1] + '%' }
                    : undefined
                }
                onClick={() => openEquipment()}
              >
                <b></b>
              </button>
            )}
          </div>
        )}
      </div>
      <div className="vis-foot">
        {planMode ? (
          <>
            <span>
              <Icon icon={MoveUp} /> North up
            </span>
            <Action id="rotate" label="Rotate 90°" icon={RotateCw} className="textbtn" onClick={rotate} />
          </>
        ) : heat ? (
          <>
            <span className="scale-label">
              Lower gain <b></b> Higher gain
            </span>
            <span>Illustrative</span>
          </>
        ) : (
          <>
            <span>
              <Icon icon={Info} />
              {entry.sample ? 'Illustrative room' : 'Room photo'}
            </span>
            <span className="dot-key">
              <i></i>Window <i></i>
              {entry.sample ? 'Cooling' : ''}
            </span>
          </>
        )}
      </div>
    </section>
  );
}
