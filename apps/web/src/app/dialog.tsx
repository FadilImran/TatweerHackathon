import { useEffect, useLayoutEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Icon } from './Icon';
import { useStudio } from './store';

/**
 * React dialog system for the shared `<dialog id="modal">`.
 *
 * React renders the `<dialog>` element but never its children. Each React dialog is
 * portalled into a fresh `display: contents` wrapper, so the legacy bridge
 * (`app/legacy.tsx` → `dialog()`) can still replace the dialog's HTML at any time without
 * breaking React: the old wrapper is simply detached and unmounted afterwards.
 *
 * - `openDialog(title, body, className?)` shows a React dialog (replacing whatever is open).
 * - `closeDialog()` closes it. Escape and a click on the backdrop also close it.
 * - `onDialogClose(fn)` registers a side effect for every close (scan abort, staged frames…).
 * - Opening or closing dispatches `replaceview` on the dialog, which legacy tools listen to.
 */
export const modal = () => document.getElementById('modal') as HTMLDialogElement;
let seq = 0;
const closeHooks = new Set<() => void>();
export function onDialogClose(fn: () => void) {
  closeHooks.add(fn);
  return () => closeHooks.delete(fn);
}

export function openDialog(title: string, body: ReactNode, className = '') {
  const el = modal();
  el.dispatchEvent(new Event('replaceview'));
  el.className = className;
  el.removeAttribute('data-legacy');
  const container = document.createElement('div');
  container.style.display = 'contents';
  el.replaceChildren(container);
  useStudio.setState({ dialog: { key: ++seq, title, body, container } });
}
export function closeDialog() {
  modal()?.close();
}

export function DialogHost() {
  const dialog = useStudio((s) => s.dialog);
  useEffect(() => {
    const el = modal();
    const closed = () => {
      if (el.open) return;
      el.dispatchEvent(new Event('replaceview'));
      closeHooks.forEach((fn) => fn());
      el.replaceChildren();
      el.removeAttribute('data-legacy');
      useStudio.setState({ dialog: null });
    };
    const backdrop = (e: MouseEvent) => {
      if (e.target !== el) return;
      const rect = el.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)
        el.close();
    };
    el.addEventListener('close', closed);
    el.addEventListener('click', backdrop);
    return () => {
      el.removeEventListener('close', closed);
      el.removeEventListener('click', backdrop);
    };
  }, []);
  useLayoutEffect(() => {
    if (!dialog) return;
    const el = modal();
    if (!el.open) el.showModal();
    el.scrollTop = 0;
  }, [dialog]);
  return (
    <>
      <dialog id="modal" aria-labelledby="dialog-title" />
      {dialog &&
        createPortal(
          <>
            <div className="modal-head">
              <h2 id="dialog-title">{dialog.title}</h2>
              <button className="icon" aria-label="Close dialog" onClick={closeDialog}>
                <Icon icon={X} />
              </button>
            </div>
            {dialog.body}
          </>,
          dialog.container,
          String(dialog.key),
        )}
    </>
  );
}
