import { test, expect } from 'vitest';
import { baseRoom } from '@riwaq/model';
import { pdf } from '../src/jobs/report-render';
test('worker produces a PDF from the connected house model', async () => {
  const base = baseRoom();
  const data = await pdf({ name: 'Demo', settings: { tariff: 0.27 }, place: 'liwa' }, [
    { plan: { ...base, shade: true }, base },
  ]);
  expect(data.subarray(0, 5).toString()).toBe('%PDF-');
});
