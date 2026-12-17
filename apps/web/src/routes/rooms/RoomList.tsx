import { ArrowUpRight, Trash2 } from 'lucide-react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { LocalRoom } from '../../lib/db';
import type { Room } from '@riwaq/shared';
interface Props {
  rooms: (LocalRoom & { sample?: boolean })[];
  plans: { energy: number }[];
  fmt: (n: number, digits?: number) => string;
  floorPlan: (r: Room) => string;
}
function RoomList({ rooms, plans, fmt, floorPlan }: Props) {
  return rooms.map(({ id, plan, image, sample }, i) => (
    <article key={id ?? i} className="panel room-card">
      <button data-room={i} className="room-thumb" aria-label={'Open ' + plan.name}>
        {image || sample ? (
          <img src={image || 'assets/living.png'} alt="" />
        ) : (
          <span style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: floorPlan(plan) }} />
        )}
      </button>
      <div className="room-info">
        <div className="row">
          <button data-room={i}>
            {plan.name} <ArrowUpRight />
          </button>
          <button data-delete={i} className="icon" aria-label={'Remove ' + plan.name}>
            <Trash2 />
          </button>
        </div>
        <p>
          {fmt(plan.width * plan.depth, 2)} m² · {plan.temp}°C · {fmt(plans[i].energy)} kWh/yr
        </p>
      </div>
    </article>
  ));
}
export function mountRooms(host: HTMLElement, props: Props) {
  const root = createRoot(host);
  flushSync(() => root.render(<RoomList {...props} />));
  return () => root.unmount();
}
