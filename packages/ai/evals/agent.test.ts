import { expect, test } from 'vitest';
import { baseRoom } from '@riwaq/model';
import { agent, tools, selectProviders, type ChatProvider, type ToolContext } from '../src';
import { scenario } from '../src/offline';
const room = baseRoom('Private label');
const ctx: ToolContext = {
  room,
  home: {
    name: 'Secret name',
    place: 'liwa',
    settings: { tariff: 0.27 },
    rooms: [{ id: crypto.randomUUID(), plan: room, base: room }],
  },
};
const questions = [
  'Close blinds',
  'إغلاق الستائر',
  'insulate walls',
  'عزل الجدران',
  'Add shading',
  'تظليل النافذة',
  'Replace AC',
  'مكيف انفرتر',
  'Precooling',
  'التبريد المسبق',
];
for (const question of questions)
  for (const temp of [22, 24, 26, 28])
    test(question + ' ' + temp, async () => {
      const { patch } = scenario(
        question + ' ' + temp,
        room,
        (await import('@riwaq/climate')).cities.liwa,
        ctx.home.settings,
      );
      expect(patch.temp).toBe(temp);
      const tool = tools.find((t) => t.name === 'simulate_room')!;
      const result = (await tool.run({ changes: patch }, ctx)) as { plan: { kwh: number } };
      expect(result.plan.kwh).toBeGreaterThan(500);
      expect(result.plan.kwh).toBeLessThan(8000);
    });
test('tool responses omit names and reject invalid inputs', async () => {
  for (const t of tools) {
    const result = await t.run(
      t.name === 'simulate_room'
        ? { changes: {} }
        : t.name === 'heat_safety'
          ? { threshold: 30 }
          : t.name === 'solar_sizing'
            ? { roofArea: 30 }
            : {},
      ctx,
    );
    expect(JSON.stringify(result)).not.toMatch(/Private label|Secret name/);
  }
  await expect(tools[1].run({ changes: { temp: -1 } }, ctx)).rejects.toThrow();
});
test('six validated tool rounds and a final answer', async () => {
  const provider: ChatProvider = {
    id: 'openai',
    model: 'stub',
    async *stream({ tools }) {
      if (tools.length) yield { type: 'call', call: { id: '1', name: 'size_ac', input: {} } };
      else yield { type: 'delta', text: 'Estimate' };
    },
  };
  const events = [];
  for await (const event of agent(provider, 'Size?', ctx, 1000, new AbortController().signal))
    events.push(event);
  expect(events.filter((e) => e.type === 'tool')).toHaveLength(6);
  expect(events.at(-1)).toMatchObject({ type: 'done' });
});
test('explicit selection and automatic provider fallback order', () => {
  const keys = (['anthropic', 'openai', 'google'] as const).map((id) => ({
    id,
    key: 'example',
    model: 'stub',
  }));
  expect(selectProviders(keys, ['google', 'anthropic', 'openai'], 'auto').map((p) => p.id)).toEqual([
    'google',
    'anthropic',
  ]);
  expect(selectProviders(keys, ['google'], 'openai').map((p) => p.id)).toEqual(['openai', 'google']);
});
