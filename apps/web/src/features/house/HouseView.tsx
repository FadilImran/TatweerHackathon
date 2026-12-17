import { useEffect, useRef, useState } from 'react';
import { Thermal } from '@riwaq/model';
import { fmt } from '../../app/format';
import { update, type Entry } from '../../app/store';
import { mountHouseScene, type HouseModel } from './scene';

// React's SVG typings omit the translate attribute used by the app translator.
const preserveRoomName = { translate: 'no' };

export function HouseView({ model, entries }: { model: HouseModel; entries: Entry[] }) {
  const view = useRef<HTMLDivElement>(null);
  const scene = useRef<ReturnType<typeof mountHouseScene>>(null);
  const [index, enter] = useState(-1);
  const [unavailable, setUnavailable] = useState(false);
  const { spaces, links } = model;
  const minX = Math.min(...spaces.map((room) => room.x - room.w / 2));
  const maxX = Math.max(...spaces.map((room) => room.x + room.w / 2));
  const minZ = Math.min(...spaces.map((room) => room.z - room.d / 2));
  const maxZ = Math.max(...spaces.map((room) => room.z + room.d / 2));

  useEffect(() => {
    if (!view.current) return;
    const renderer = mountHouseScene(view.current, model, entries);
    scene.current = renderer;
    setUnavailable(!renderer);
    return () => {
      renderer?.dispose();
      scene.current = null;
    };
  }, [model, entries]);

  useEffect(() => {
    scene.current?.enter(index);
  }, [model, index]);

  const current = spaces[index];
  const walk = (next: number) => {
    if (!scene.current) return;
    enter(next);
  };

  return (
    <section className="panel below" id="house">
      <div className="row">
        <h2>Whole-house twin</h2>
        <button type="button" className="btn" id="walk-home" onClick={() => walk(index < 0 ? 0 : -1)}>
          {index < 0 ? 'Walk inside' : 'Overview'}
        </button>
      </div>
      <p className="sub">
        Doorways and camera headings suggest room connections. Adjust each direction below. Shared walls
        exchange heat according to the temperature difference.
      </p>
      <div className="house-frame">
        <div id="home-view" ref={view}>
          {unavailable && '3D needs WebGL. Use the floor plan below.'}
        </div>
        <div id="walk-label">
          {current ? (
            <>
              <strong translate="no">{current.r.name}</strong>{' '}
              {current.openings.map(({ other }) => (
                <button type="button" key={other} data-enter={other} onClick={() => walk(other)}>
                  → <span translate="no">{spaces[other].r.name}</span>
                </button>
              ))}
            </>
          ) : (
            !unavailable && 'Drag to orbit'
          )}
        </div>
      </div>
      <div className="home-nav">
        {spaces.map(({ i, r }) => (
          <button type="button" key={i} className="btn" data-enter={i} onClick={() => walk(i)} translate="no">
            {r.name}
          </button>
        ))}
      </div>
      <div className="house-details">
        <svg
          viewBox={`${minX - 0.3} ${minZ - 0.3} ${maxX - minX + 0.6} ${maxZ - minZ + 0.6}`}
          role="img"
          aria-label="Connected floor plan"
        >
          {spaces.map(({ i, r, x, z, w, d }) => (
            <g key={i}>
              <rect
                x={x - w / 2}
                y={z - d / 2}
                width={w}
                height={d}
                fill="#f6e6c9"
                stroke="#234e43"
                strokeWidth=".065"
              />
              <text
                x={x}
                y={z}
                textAnchor="middle"
                fontSize={Math.min(0.5, w / (r.name.length * 0.62 + 2))}
                {...preserveRoomName}
              >
                {i + 1} {r.name}
              </text>
            </g>
          ))}
          {links.map(({ a, b, x, z, width, side }) => (
            <rect
              key={`${a}-${b}`}
              x={x - (side % 2 ? 0.09 : width / 2)}
              y={z - (side % 2 ? width / 2 : 0.09)}
              width={side % 2 ? 0.18 : width}
              height={side % 2 ? width : 0.18}
              fill="#dd9641"
            />
          ))}
        </svg>
        <div>
          {spaces.slice(1).map((space) => (
            <label className="field" key={space.i}>
              {space.i + 1}. <span translate="no">{space.r.name}</span> ←{' '}
              <span translate="no">{spaces[space.parent ?? 0].r.name}</span>{' '}
              {space.inferred ? '· scan' : '· layout'}
              <select
                data-room-side={space.i}
                value={space.side}
                onChange={(event) => {
                  const side = Number(event.currentTarget.value);
                  update((project) => {
                    project.rooms[space.i].side = side;
                  });
                }}
              >
                {Thermal.directions.map((name, i) => (
                  <option key={name} value={i}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </div>
      <p>
        {fmt(spaces.reduce((s, room) => s + room.shared.reduce((x, y) => x + y, 0), 0) / 2, 1)} m² shared
        walls · {fmt(model.total.energy)} kWh/year
      </p>
    </section>
  );
}
