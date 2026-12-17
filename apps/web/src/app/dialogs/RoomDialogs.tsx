import { useState, type FormEvent } from 'react';
import { Check, ChevronRight, Plus, ScanLine } from 'lucide-react';
import type { Room } from '@riwaq/shared';
import { Action } from '../Action';
import { Icon } from '../Icon';
import { closeDialog } from '../dialog';
import { RoomFields, readRoom } from '../fields';
import { fmt } from '../format';
import { useProject } from '../store';

/** Form submit wrapper: disables the submit button while busy and shows thrown errors. */
export function useSubmit(handler: (form: HTMLFormElement) => unknown) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    try {
      await handler(form);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return { error, busy, onSubmit };
}
export function FormEnd({ label, error, busy }: { label: string; error: string; busy: boolean }) {
  return (
    <>
      <div className="error" role="alert">
        {error}
      </div>
      <div className="modal-actions">
        <Action id="close" label="Cancel" onClick={closeDialog} />
        <button type="submit" className="btn primary" disabled={busy}>
          {label}
        </button>
      </div>
    </>
  );
}

export function EditRoomDialog(props: { isNew: boolean; initial: Room; onSave: (plan: Room) => void }) {
  const { error, busy, onSubmit } = useSubmit((form) => props.onSave(readRoom(form, props.initial)));
  return (
    <form className="modal-body" id="edit-form" onSubmit={onSubmit}>
      <p className="sub">
        {props.isNew
          ? 'Set the starting conditions for this room.'
          : 'Changes update your plan. Keep your original baseline or replace it after editing.'}
      </p>
      <RoomFields room={props.initial} />
      <FormEnd label={props.isNew ? 'Add room' : 'Save changes'} error={error} busy={busy} />
    </form>
  );
}

export function ChooseRoomDialog(props: { open: (i: number) => void; add: () => void; scan: () => void }) {
  const project = useProject();
  return (
    <div className="modal-body">
      {project.rooms.map((e, i) => (
        <button key={i} className="option" data-room={i} onClick={() => props.open(i)}>
          <span>{`${e.plan.name} · ${fmt(e.plan.width * e.plan.depth, 1)} m²`}</span>
          <Icon icon={i === project.active ? Check : ChevronRight} />
        </button>
      ))}
      <div className="modal-actions">
        <Action id="new" label="Add manually" icon={Plus} onClick={props.add} />
        <Action id="scan" label="Scan room" icon={ScanLine} className="btn primary" onClick={props.scan} />
      </div>
    </div>
  );
}

export function ConfirmDialog(props: { text: string; label: string; confirm: () => void }) {
  return (
    <div className="modal-body">
      <p>{props.text}</p>
      <div className="modal-actions">
        <Action id="close" label="Cancel" onClick={closeDialog} />
        <button id="confirm" className="btn primary" onClick={props.confirm}>
          {props.label}
        </button>
      </div>
    </div>
  );
}
