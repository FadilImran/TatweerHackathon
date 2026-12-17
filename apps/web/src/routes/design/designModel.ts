import { Thermal } from '@riwaq/model';
import type { Room } from '@riwaq/shared';
import type { Point, ScanFrame, SurfaceAreas } from '../../features/scan/types';

export type Design = Room & {
  floors: number;
  ratios: number[];
  ach: number;
  obstruction: number;
  vegetation: number;
  neighbour?: boolean;
  palms?: boolean;
};
export type SurveyKind = 'site' | 'building';
export type Survey = {
  count: number;
  image: string;
  sky: number;
  green: number;
  glass: number;
  paving: number;
  building: number;
  note: string;
  detail: string;
};
export type Drawing = { image: string; points: Point[]; aspect: number; width: number; depth: number };

export function defaultDesign(): Design {
  return {
    ...Thermal.baseRoom('Villa'),
    width: 14,
    depth: 10,
    height: 3.2,
    floors: 2,
    people: 6,
    temp: 24,
    exposed: 4,
    equipment: 1300,
    ratios: [38, 20, 18, 20],
    coolRoof: false,
    ach: 0.5,
    obstruction: 0,
    vegetation: 0,
  };
}

export function asDesign(room: Room): Design {
  return { ...defaultDesign(), ...room };
}

export function readDesignInput(plan: Design, input: HTMLInputElement | HTMLSelectElement): Design {
  const { name, value } = input;
  if (/^side[0-3]$/.test(name)) {
    const ratios = [...plan.ratios];
    ratios[Number(name.slice(-1))] = Number(value);
    return { ...plan, ratios };
  }
  if (!Object.hasOwn(plan, name)) return plan;
  const previous = plan[name as keyof Design];
  const next =
    input instanceof HTMLInputElement && input.type === 'checkbox'
      ? input.checked
      : typeof previous === 'number'
        ? Number(value)
        : value;
  return { ...plan, [name]: next };
}

export function summarizeSurvey(kind: SurveyKind, frames: ScanFrame[], plan: Design) {
  if (!frames.length) throw Error('No views were captured.');
  const outside = frames.filter(
    ({ surfaces: f }) => f.sky + f.building + f.green + f.paving > 0.12 && f.interior < 0.18,
  );
  const average = (key: keyof SurfaceAreas) =>
    Math.round((100 * outside.reduce((sum, frame) => sum + frame.surfaces[key], 0)) / (outside.length || 1));
  const sky = average('sky'),
    green = average('green'),
    paving = average('paving'),
    building = average('building'),
    glass = average('glass');
  const evidence: Survey = {
    count: frames.length,
    image: (outside[0] ?? frames[0]).image,
    sky,
    green,
    paving,
    building,
    glass,
    note: '',
    detail: '',
  };
  let patch: Partial<Design> = {};
  if (kind === 'site' && outside.length) {
    const shade = Math.min(60, Math.round(0.5 * green + average('canopy') + 0.2 * building));
    patch = { obstruction: shade, vegetation: green };
    evidence.note = green + '% greenery · ' + sky + '% sky';
    const pavingTip = paving > 15 ? 'Shade hard paving near windows to limit reflected heat. ' : '';
    const shadeTip =
      green > 10
        ? 'Check which windows the trees actually shade.'
        : 'Consider exterior screens where trees offer little cover.';
    evidence.detail =
      'The site views show about ' +
      green +
      '% greenery, ' +
      sky +
      '% sky and ' +
      paving +
      '% paving. ' +
      pavingTip +
      shadeTip +
      ' We suggest ' +
      shade +
      '% existing shade as a starting guess.';
  } else if (kind === 'building' && building >= 8 && glass >= 1) {
    const ratio = Math.min(90, Math.max(1, Math.round((100 * glass) / (glass + building))));
    patch = { ratios: [ratio, ...plan.ratios.slice(1)] };
    evidence.note = '~' + ratio + '% front glass';
    const tip =
      ratio > 28
        ? 'Test smaller windows or a solar-control coating.'
        : 'Check windows on the other walls too.';
    evidence.detail =
      'The building views suggest about ' +
      ratio +
      '% glass on the front. ' +
      tip +
      ' We assume these views show the front.';
  } else if (kind === 'building' && frames.some((frame) => frame.windowRatio)) {
    const ratio = Math.round(Math.max(...frames.map((frame) => frame.windowRatio ?? 0)) * 100);
    patch = { ratios: [ratio, ...plan.ratios.slice(1)] };
    evidence.note = 'Interior glass · ~' + ratio + '%';
    evidence.detail =
      'In the clearest window view, glass covers roughly ' +
      ratio +
      '% of the visible wall. Check whether that wall faces the front before applying it to the whole building. The rest of the walls keep their own settings.';
  } else {
    evidence.note = 'Check manually';
    evidence.detail =
      kind === 'site'
        ? 'No clear outdoor view detected. Check existing shade under Windows.'
        : 'Not enough visible façade and glass to estimate coverage. Check glass on each side under Windows.';
  }
  return { evidence, patch, outdoors: outside.length };
}
