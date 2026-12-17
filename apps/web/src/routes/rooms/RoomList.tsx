import { ArrowUpRight, Trash2 } from 'lucide-react';
import { openRoom, removeRoom } from '../../app/commands';
import { fmt } from '../../app/format';
import { Icon } from '../../app/Icon';
import type { Entry } from '../../app/store';
import { FloorPlan } from '../studio/FloorPlan';

export function RoomList({ rooms, plans }: { rooms: Entry[]; plans: { energy: number }[] }) {
  return (
    <div className="rooms-grid" id="room-list">
      {rooms.map(({ id, plan, image, sample }, index) => (
        <article key={id ?? index} className="panel room-card">
          <button
            data-room={index}
            className="room-thumb"
            aria-label={'Open ' + plan.name}
            onClick={() => openRoom(index)}
          >
            {image || sample ? <img src={image || 'assets/living.png'} alt="" /> : <FloorPlan r={plan} />}
          </button>
          <div className="room-info">
            <div className="row">
              <button data-room={index} onClick={() => openRoom(index)}>
                <span translate="no">{plan.name}</span> <Icon icon={ArrowUpRight} />
              </button>
              <button
                data-delete={index}
                className="icon"
                aria-label={'Remove ' + plan.name}
                onClick={() => removeRoom(index)}
              >
                <Icon icon={Trash2} />
              </button>
            </div>
            <p>
              {fmt(plan.width * plan.depth, 2)} m² · {plan.temp}°C · {fmt(plans[index].energy)} kWh/yr
            </p>
          </div>
        </article>
      ))}
    </div>
  );
}
