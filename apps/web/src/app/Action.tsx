import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Icon } from './Icon';

/**
 * A button styled like the old `action()` helper. `id` is rendered as `data-action` only as a
 * stable selector for CSS and browser tests; the click is handled by `onClick`.
 */
export function Action(props: {
  id: string;
  label: ReactNode;
  icon?: LucideIcon;
  className?: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className={props.className ?? 'btn'} data-action={props.id} onClick={props.onClick}>
      {props.icon && <Icon icon={props.icon} />}
      {props.label}
    </button>
  );
}
