import { House } from '@riwaq/model';
import { Layers, Plus, ScanLine } from 'lucide-react';
import { Action } from '../../app/Action';
import { editRoom, homePlan, scan } from '../../app/commands';
import { city, useProject, useStudio } from '../../app/store';
import { HouseView } from '../../features/house/HouseView';
import { ImpactPanel } from '../studio/ImpactPanel';
import { RoomList } from './RoomList';

export function RoomsPage() {
  const { rooms } = useProject();
  const renderSeq = useStudio((state) => state.renderSeq);
  const place = city();
  const model = House.evaluate(rooms, 'plan', place);
  const base = House.evaluate(rooms, 'base', place).total;

  return (
    <main className="wrap" id="main">
      <div className="titlebar">
        <div>
          <h1>My rooms</h1>
          <p className="sub">
            {rooms.length} {rooms.length === 1 ? 'room' : 'rooms'} in {place.name} · Whole-home totals below
          </p>
        </div>
        <div className="actions">
          <Action id="new" label="Add manually" icon={Plus} onClick={() => editRoom(true)} />
          <Action id="scan" label="Scan room" icon={ScanLine} className="btn primary" onClick={scan} />
        </div>
      </div>
      <div className="storage-actions">
        {rooms.some((room) => room.scanned) && <span>Captured images are available during this visit.</span>}
        <Action
          id="homePlan"
          label="Whole-home cooling plan"
          icon={Layers}
          className="btn primary"
          onClick={homePlan}
        />
      </div>
      {rooms.length > 1 && <HouseView key={renderSeq} model={model} entries={rooms} />}
      <RoomList rooms={rooms} plans={model.plans} />
      <ImpactPanel now={model.total} base={base} subject="room settings" />
      <div className="method-row">Total for the rooms shown above. Shared walls are included.</div>
    </main>
  );
}
