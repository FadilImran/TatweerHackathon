import type { ReactNode } from 'react';
import type { Room } from '@riwaq/shared';
import type { Planning } from '@riwaq/model';
import { fmt } from '../../app/format';
import { arabic, type City, type Entry, type Stats } from '../../app/store';

type SolarConfig = Parameters<typeof Planning.solar>[3];
export type ToolEntry = Pick<Entry, 'base' | 'plan' | 'readings'> & {
  solar?: SolarConfig;
  meter?: { kwh: number; at: number };
};
export type ToolContext = {
  entry: ToolEntry;
  room: Room;
  place: City;
  now: Stats;
  base: Stats;
  apply(patch: Partial<Room>, both?: boolean): void;
};

export const tr = (english: string, arabicText: string) => (arabic() ? arabicText : english);
export const months = () =>
  Array.from({ length: 12 }, (_, i) =>
    new Date(2024, i, 1).toLocaleDateString(arabic() ? 'ar-AE' : 'en-GB', { month: 'short' }),
  );
export const amount = (n: number) => fmt(n, 1) + ' ' + tr('AED', 'درهم');
export const energy = (n: number) => fmt(n, 1) + ' ' + tr('kWh', 'ك.و.س');
export const payback = (price: number, saved: number) =>
  saved > 0 ? fmt(price / saved, 1) + ' ' + tr('years', 'سنة') : '—';
export const fieldNumber = (form: FormData, name: string) => Number(form.get(name));

export function Metric({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div>
      <small>{label}</small>
      <strong>{value}</strong>
    </div>
  );
}
export function PriceSummary({
  investment,
  saved,
  delta,
}: {
  investment: number;
  saved: number;
  delta: number;
}) {
  return (
    <div className="metrics">
      <Metric label={tr('Yearly saving', 'التوفير السنوي')} value={amount(saved)} />
      <Metric label={tr('Electricity saved', 'الكهرباء الموفرة')} value={energy(delta)} />
      <Metric label={tr('Payback', 'فترة الاسترداد')} value={payback(investment, saved)} />
      <Metric label={tr('10-year net', 'الصافي خلال ١٠ سنوات')} value={amount(saved * 10 - investment)} />
    </div>
  );
}
