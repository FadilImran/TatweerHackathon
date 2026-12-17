import { mountRooms } from './RoomList';
import * as House from '../../features/house';
export function roomsView({ state, city, $, esc, action, fmt, floorPlan, impactPanel, figures }) {
  const model = House.evaluate(state.rooms, 'plan', city());
  const { plans, total } = model;
  const base = House.evaluate(state.rooms, 'base', city()).total;
  $('main').innerHTML =
    `<div class="titlebar"><div><h1>My rooms</h1><p class="sub">${plans.length} ${plans.length === 1 ? 'room' : 'rooms'} in ${esc(city().name)} · Whole-home totals below</p></div>
      <div class="actions">${action('new', 'Add manually', 'plus')}${action('scan', 'Scan room', 'scan-line', 'btn primary')}</div></div>
      <div class="storage-actions">${state.rooms.some((e) => e.scanned) ? '<span>Captured images are available during this visit.</span>' : ''}
      ${action('homePlan', 'Whole-home cooling plan', 'layers', 'btn primary')}</div>
      ${plans.length > 1 ? '<section class="panel below" id="house"></section>' : ''}
      <div class="rooms-grid" id="room-list"></div>
        ${impactPanel()}<div class="method-row">Total for the rooms shown above. Shared walls are included.</div>`;
  $('figures').innerHTML = figures(total, base);
  const unmount = mountRooms($('room-list'), { rooms: state.rooms, plans, floorPlan, fmt });
  const dispose = $('house') ? House.draw($('house'), model, state.rooms, fmt, esc) : null;
  return () => {
    unmount();
    dispose?.();
  };
}
