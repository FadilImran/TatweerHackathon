import { useMemo, useState } from 'react';
import { create } from 'zustand';
import { Camera, Pencil, ScanLine, ShieldCheck, Video } from 'lucide-react';
import type { Room } from '@riwaq/shared';
import { RoomScan } from '../../features/scan/vision';
import { Action } from '../Action';
import { Icon } from '../Icon';
import { closeDialog } from '../dialog';
import { RoomFields, Select } from '../fields';
import { fmt } from '../format';
import { FormEnd, useSubmit } from './RoomDialogs';

export type Frame = { image: string; time: number };
export type ScanGroup = {
  image: string;
  indoor: boolean;
  room: Room;
  visible: string[];
  point?: number[];
  acPoint?: number[];
  referenceWidth?: number;
  possibleUnit?: boolean;
  frames: Frame[];
};

export function ScanPickerDialog(props: {
  start: (file?: File) => void;
  record: () => void;
  manual: () => void;
}) {
  const picked = (e: { currentTarget: HTMLInputElement }) => props.start(e.currentTarget.files?.[0]);
  return (
    <div className="modal-body">
      <p>
        Take a wide photo or turn slowly in a circle from the centre of the room. Keep the camera level so
        neighbouring views overlap. For a house tour, mark each new room after the scan.
      </p>
      <label
        className="drop"
        id="drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          props.start(e.dataTransfer.files[0]);
        }}
      >
        <Icon icon={ScanLine} />
        <strong>Choose a photo or walkthrough</strong>
        <span>JPG, PNG, WebP, MP4 or browser-supported video</span>
        <input id="media" type="file" accept="image/*,video/*" onChange={picked} />
      </label>
      <div className="camera-options">
        <Action
          id="recorder"
          label="Record in app"
          icon={Video}
          className="btn primary"
          onClick={props.record}
        />
        <label className="btn">
          <Icon icon={Camera} />
          Take photo
          <input type="file" id="snap" accept="image/*" capture="environment" onChange={picked} />
        </label>
      </div>
      <p className="privacy">
        <Icon icon={ShieldCheck} />
        {
          ' Your images are analysed on this device. Captured images clear on reload. Signed-in projects save the room settings.'
        }
      </p>
      <div className="modal-actions">
        <Action
          id="new"
          label="Enter details manually"
          icon={Pencil}
          className="textbtn"
          onClick={props.manual}
        />
      </div>
    </div>
  );
}

export const useScanProgress = create(() => ({ text: 'Reading media…' }));
export function ScanProgressDialog() {
  const text = useScanProgress((s) => s.text);
  return (
    <div className="modal-body processing">
      <span className="spin"></span>
      <h3 id="progress">{text}</h3>
      <p>Scanning on this device. Video processing may take a moment.</p>
      <Action id="close" label="Cancel" onClick={closeDialog} />
    </div>
  );
}

export function ScanErrorDialog(props: { message: string; manual: () => void; retry: () => void }) {
  return (
    <div className="modal-body">
      <p>{props.message.slice(0, 200)}</p>
      <div className="modal-actions">
        <Action id="new" label="Enter manually" onClick={props.manual} />
        <Action id="scan" label="Try again" icon={ScanLine} className="btn primary" onClick={props.retry} />
      </div>
    </div>
  );
}

export function ReviewScanDialog(props: {
  frames: Frame[];
  boundaries: number[];
  submit: (form: HTMLFormElement, groups: ScanGroup[]) => Promise<void>;
}) {
  const { frames } = props;
  const [boundaries, setBoundaries] = useState(props.boundaries);
  const starts = useMemo(() => [0, ...[...boundaries].sort((a, b) => a - b)], [boundaries]);
  const groups: ScanGroup[] = useMemo(
    () => starts.map((start, i) => RoomScan.suggest(frames.slice(start, starts[i + 1]))),
    [frames, starts],
  );
  const { error, busy, onSubmit } = useSubmit((form) => props.submit(form, groups));
  function toggle(n: number) {
    // Mutate the shared list too, so closing the dialog clears it like the other scan state.
    const at = props.boundaries.indexOf(n);
    if (at >= 0) props.boundaries.splice(at, 1);
    else props.boundaries.push(n);
    setBoundaries([...props.boundaries]);
  }
  return (
    <div className="modal-body">
      {frames.length > 1 && (
        <>
          <p>{`${frames.length} frames · ${groups.length} ${groups.length === 1 ? 'room' : 'rooms'}. Tap a frame to start a new room there or merge it with the previous one.`}</p>
          <div className="frames">
            {frames.map((frame, i) => (
              <button
                key={i}
                type="button"
                data-frame={i}
                disabled={i === 0}
                aria-pressed={starts.includes(i)}
                onClick={() => toggle(i)}
              >
                <img src={frame.image} alt="" />
                {`${fmt(frame.time, 1)}s ${starts.includes(i) ? '· Start' : ''}`}
              </button>
            ))}
          </div>
        </>
      )}
      <p className="notice">
        Room type and visible features are AI estimates. Dimensions, orientation, AC details and occupancy use
        editable starting values. Window area is approximate. Check them before sizing equipment.
      </p>
      <form id="review-form" onSubmit={onSubmit}>
        {groups.map((g, i) => (
          <fieldset className="review-block" key={`${starts[i]}-${starts[i + 1]}`}>
            <div className="scan-result">
              <img src={g.image} alt="Scan preview" />
              <div>
                <h3>{g.indoor ? g.room.name : 'Room unclear'}</h3>
                <p>
                  {g.visible.length
                    ? 'Detected ' + g.visible.join(', ')
                    : 'No clear features found. Check the starting values.'}
                </p>
                <p>{g.point ? 'Window area inferred from the image.' : 'Window area uses a default.'}</p>
              </div>
            </div>
            {g.referenceWidth ? (
              <p className="sub">
                Width estimate uses the view at a door assumed to be 2.1 m tall. Check the actual wall width.
              </p>
            ) : null}
            {g.possibleUnit ? (
              <label className="check ac-candidate">
                <input type="checkbox" className="ac-confirm" />
                Possible wall AC spotted. Confirm if present.
              </label>
            ) : null}
            {g.frames.length > 2 ? (
              <Select
                name={`${i}-sweep`}
                label="How did you film this room?"
                options={{
                  0: 'Automatic · partial pan or walkthrough',
                  1: 'Full 360° clockwise turn',
                  '-1': 'Full 360° anticlockwise turn',
                }}
                value={0}
              />
            ) : null}
            <details className="review-estimates">
              <summary>{`Check estimates for room ${i + 1} · ${g.room.width} × ${g.room.depth} m · ${g.room.temp}°C`}</summary>
              <RoomFields room={g.room} prefix={`${i}-`} />
            </details>
          </fieldset>
        ))}
        <FormEnd
          label={groups.length === 1 ? 'Create cooling plan' : 'Create ' + groups.length + ' plans'}
          error={error}
          busy={busy}
        />
      </form>
    </div>
  );
}
