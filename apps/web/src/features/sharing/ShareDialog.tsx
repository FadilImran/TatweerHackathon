import { useEffect, useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { Thermal } from '@riwaq/model';
import qrcode from 'qrcode-generator';
import { Action } from '../../app/Action';
import { addRooms } from '../../app/commands';
import { closeDialog, openDialog } from '../../app/dialog';
import { fmt } from '../../app/format';
import { cities, city, current, project } from '../../app/store';
import { importData, shareData, type RoomTransfer } from '../../routes/rooms/data';

export function openShare() {
  openDialog('Share a room', <ShareDialog payload={shareData(current(), project)} />);
}

export function previewImport(data: unknown) {
  openDialog('Import room', <ImportRoom payload={importData(data)} />);
}

function ImportRoom({ payload: data }: { payload: RoomTransfer }) {
  const localWeather =
    Object.hasOwn(cities, data.place) && !['cityDevice', 'cityPinHome', 'cityPinLab'].includes(data.place);
  return (
    <div className="modal-body">
      <h3 translate="no">{data.plan.name}</h3>
      <p>
        {fmt(data.plan.width * data.plan.depth, 2)} m² · {data.plan.temp}°C ·{' '}
        {Thermal.directions[data.plan.facing]} facing
      </p>
      <p className="sub">
        Importing adds this room and uses {localWeather ? cities[data.place].name : city().name} for the
        project. {!localWeather && 'The original custom location is unavailable here.'}
      </p>
      <div className="modal-actions">
        <Action id="close" label="Cancel" onClick={closeDialog} />
        <button
          className="btn primary"
          id="accept-room"
          onClick={() => {
            if (localWeather) {
              project.place = data.place;
              project.locationMode = 'manual';
            }
            if (data.tariff !== undefined) project.tariff = data.tariff;
            if (data.carbon !== undefined) project.carbon = data.carbon;
            addRooms([{ plan: data.plan, base: data.base }]);
          }}
        >
          Import room
        </button>
      </div>
    </div>
  );
}

function ShareDialog({ payload }: { payload: RoomTransfer }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  const [includeRoom, setIncludeRoom] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const page = location.href.split('#')[0];
  const local =
    location.protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const link = page + '#share=' + encodeURIComponent(JSON.stringify(payload));

  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
    );
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'riwaq-room.json';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function read(file?: File) {
    if (!file) return;
    try {
      if (file.size > 50000) throw Error('Too large');
      const data: unknown = JSON.parse(await file.text());
      if (alive.current) previewImport(data);
    } catch {
      if (alive.current) setError('Choose a valid Riwaq room file.');
    }
  }

  return (
    <div className="modal-body">
      <p>Share the current design and baseline. Photos and videos stay on this device.</p>
      {local ? (
        <p className="notice">
          Use the project file to move a room between devices. When you open Riwaq at a network address, this
          panel also shows a QR code.
        </p>
      ) : (
        <>
          <div id="qr">
            <QrCode link={includeRoom ? link : page} />
          </div>
          <p className="sub" id="qr-caption">
            Scan with your phone to open Riwaq. A local network link requires both devices on the same Wi-Fi.
          </p>
          <label className="check">
            <input
              id="transfer"
              type="checkbox"
              checked={includeRoom}
              onChange={(event) => setIncludeRoom(event.currentTarget.checked)}
            />
            Include this room’s settings in the code
          </label>
        </>
      )}
      <div className="modal-actions">
        <Action id="import" label="Import file" icon={Upload} onClick={() => fileInput.current?.click()} />
        <Action id="download" label="Save room" icon={Download} className="btn primary" onClick={download} />
      </div>
      <input
        type="file"
        id="import-file"
        accept=".json,application/json"
        hidden
        ref={fileInput}
        onChange={(event) => void read(event.currentTarget.files?.[0])}
      />
      <p id="import-error" className="error">
        {error}
      </p>
    </div>
  );
}

function QrCode({ link }: { link: string }) {
  const qr = qrcode(0, 'L');
  try {
    qr.addData(link);
    qr.make();
  } catch {
    return 'Use Save room for this larger plan.';
  }
  const size = qr.getModuleCount();
  const modules = Array.from({ length: size }, (_, row) => {
    let path = '';
    for (let column = 0; column < size; column++) {
      if (qr.isDark(row, column)) path += `M${column} ${row}h1v1h-1z`;
    }
    return path;
  }).join('');
  return (
    <svg
      viewBox={`-6 -6 ${size + 12} ${size + 12}`}
      role="img"
      aria-label="QR code"
      shapeRendering="crispEdges"
    >
      <rect x="-6" y="-6" width={size + 12} height={size + 12} fill="white" />
      <path d={modules} fill="black" />
    </svg>
  );
}
