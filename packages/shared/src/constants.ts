const directions = ['North', 'East', 'South', 'West'];
const glazing = {
  single: { u: 5.7, solar: 0.78, name: 'Single clear' },
  double: { u: 2.8, solar: 0.58, name: 'Double clear' },
  lowe: { u: 1.7, solar: 0.32, name: 'Double low-E' },
};
const wallTypes = {
  block: { u: 2.1, roof: 2.4, name: 'Bare block' },
  standard: { u: 1.25, roof: 1.4, name: 'Light insulation' },
  insulated: { u: 0.42, roof: 0.32, name: 'Insulated' },
};
function baseRoom(name = 'Living room'): Room {
  return {
    name,
    width: 6,
    depth: 5,
    height: 3,
    glass: 5.5,
    facing: 3,
    people: 3,
    top: true,
    exposed: 2,
    start: 9,
    end: 23,
    temp: 22,
    glazing: 'single',
    wall: 'standard',
    shade: false,
    inverter: false,
    fan: false,
    equipment: 180,
    existing: 0,
    cop: 2.8,
  };
}
const tariffs: Record<string, [string, number?, number?, number?]> = {
  flat: ['Flat rate'],
  nationalFlat: ['UAE national · apartment', 0.067, 0.075, 30],
  nationalVilla: ['UAE national · villa', 0.067, 0.075, 400],
  expatFlat: ['Expat · apartment', 0.268, 0.305, 20],
  expatVilla: ['Expat · villa', 0.268, 0.305, 200],
};

import type { Room } from './index';
export { baseRoom, glazing, wallTypes, tariffs, directions };
