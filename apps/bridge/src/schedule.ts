import { occupied } from '@riwaq/model';
import type { Schedule } from '@riwaq/shared';
export function desired(plan: Schedule, now = Date.now()) {
  const h = new Date(now + plan.offset * 3600000).getUTCHours();
  if (!occupied(plan, h)) return null;
  const delta = plan.precool ? (h >= 11 && h < 14 ? -1.5 : h >= 14 && h < 18 ? 1 : 0) : 0;
  return Math.min(30, Math.max(18, plan.temp + delta));
}
