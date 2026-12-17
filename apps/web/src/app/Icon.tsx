import type { LucideIcon, LucideProps } from 'lucide-react';

/** A lucide icon drawn like the old `createIcons` output (stroke 1.8, hidden from screen readers). */
export function Icon({ icon: Glyph, ...props }: { icon: LucideIcon } & LucideProps) {
  return <Glyph strokeWidth={1.8} aria-hidden="true" {...props} />;
}
