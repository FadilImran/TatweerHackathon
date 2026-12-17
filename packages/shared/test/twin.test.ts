import { expect, test } from 'vitest';
import { twin, twinObject, workspace } from '../src';

const sofa = {
  label: 'Sofa',
  angle: 270,
  size: 0.17,
  radius: 0.3,
  scale: 1.1,
  color: 0xc5ab88,
  position: [0.4, 0.6],
};

test('the 3D twin keeps layout numbers and strips any image or photo data', () => {
  const parsed = twin.parse({
    objects: [{ ...sofa, image: 'data:image/jpeg;base64,AAAA', source: 3, sightings: 2, x: 0.5 }],
    finishes: { wall: 0xf9ecda, floor: 0xe2c19d },
    turn: 1,
    count: 24,
    confirmed: true,
    strips: [{ image: 'data:image/jpeg;base64,BBBB' }],
    views: [{ image: 'data:image/jpeg;base64,CCCC' }],
  });
  expect(parsed.objects).toEqual([sofa]);
  expect(JSON.stringify(parsed)).not.toMatch(/image|data:|strips|views|source/);
  expect(parsed).toMatchObject({
    finishes: { wall: 0xf9ecda, floor: 0xe2c19d },
    turn: 1,
    count: 24,
    confirmed: true,
  });
});

test('invalid objects are rejected one by one', () => {
  expect(twinObject.safeParse({ ...sofa, label: '<img src=x>' }).success).toBe(false);
  expect(twinObject.safeParse({ ...sofa, size: Number.NaN }).success).toBe(false);
  expect(twinObject.safeParse({ ...sofa, color: -1 }).success).toBe(false);
  expect(twinObject.safeParse({ label: 'Window', angle: 0, size: 0.2 }).success).toBe(true);
  expect(twin.safeParse({ objects: Array.from({ length: 81 }, () => sofa) }).success).toBe(false);
});

test('a project workspace can carry twins keyed by room id', () => {
  const id = crypto.randomUUID();
  const parsed = workspace.parse({ active: 0, period: 'year', twins: { [id]: { objects: [sofa] } } });
  expect(parsed.twins?.[id].objects).toHaveLength(1);
  expect(
    workspace.safeParse({ active: 0, period: 'year', twins: { 'not-a-uuid': { objects: [] } } }).success,
  ).toBe(false);
});
