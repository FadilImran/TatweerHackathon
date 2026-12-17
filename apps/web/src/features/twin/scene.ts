import { Thermal } from '@riwaq/model';
import * as THREE from 'three';
import type { Room } from '@riwaq/shared';
import type { Bounds, CaptureView, Point, SurfaceName } from '../scan/types';

/** A detected or illustrative object to place in the room model. */
export interface SceneObject {
  label: string;
  /** Bearing in degrees from the main window. */
  angle: number;
  size: number;
  color?: number;
  bounds?: Bounds;
  image?: string;
  radius?: number;
  scale?: number;
  /** Normalised floor position; written back when the user drags furniture. */
  position?: Point;
}
/** A captured photo at a heading. Older saved scans may lack the optional fields. */
export type SceneView = Pick<CaptureView, 'angle' | 'aspect' | 'image'> &
  Partial<Pick<CaptureView, 'tan' | 'pitch' | 'section' | 'aligned'>>;
interface SceneParamsBase {
  width: number;
  depth: number;
  height: number;
  facing: number;
  sample?: boolean;
  photoMode?: boolean;
  inside?: boolean;
  captureViews?: SceneView[];
  onChange?: () => void;
}
export interface RoomSceneParams extends Room, SceneParamsBase {
  finishes?: Partial<Record<SurfaceName, number>>;
  sizing?: { count: number };
}
export interface BuildingSceneParams extends SceneParamsBase {
  floors: number;
  wall: Room['wall'];
  ratios: number[];
  vegetation: number;
  coolRoof?: boolean;
  screen?: boolean;
  shade?: boolean;
  neighbour?: boolean;
  tower?: boolean;
  arcade?: boolean;
  palms?: boolean;
}
type City = Parameters<typeof Thermal.solarPosition>[0];
type Opening = Pick<SceneObject, 'angle'> & Partial<SceneObject>;
interface GlassOpening {
  x: number;
  y: number;
  w: number;
  h: number;
}
type WallGroup = THREE.Group & { userData: { glass?: GlassOpening[] } };
interface Wall {
  wall: WallGroup;
  span: number;
}
interface Annotation {
  point: THREE.Object3D;
  button: HTMLButtonElement;
  parent: THREE.Object3D;
}
interface Slot {
  px: number;
  pz: number;
  halfW: number;
  halfD: number;
}
interface Move {
  g: THREE.Group;
  best: Slot;
  occupied: Slot[];
  limitX: number;
  limitZ: number;
  o: SceneObject;
}
type LensView = SceneView & { section: number };
interface Lens {
  views: LensView[];
  index: number;
  yaw: number;
  pitch: number;
  planes: THREE.Mesh[];
  title?: HTMLSpanElement | null;
  go?: (i: number) => void;
}

const T = THREE;
let scene: THREE.Scene | null,
  renderer: THREE.WebGLRenderer | undefined,
  // Orthographic for the model, perspective for the walkthrough lens.
  camera: THREE.OrthographicCamera | THREE.PerspectiveCamera,
  container: HTMLElement | null,
  observer: ResizeObserver | undefined,
  spin = 0.69,
  tilt = 0.52,
  scale = 1,
  cutaways: THREE.Group[] = [],
  annotations: Annotation[] = [],
  projectionMaps: (THREE.Material | THREE.Texture)[] = [],
  generation = 0,
  photoMode = false;
const materials = new Map<number, THREE.MeshStandardMaterial>();
const toRad = Math.PI / 180;
function material(color: number) {
  if (!materials.has(color)) materials.set(color, new T.MeshStandardMaterial({ color, roughness: 0.85 }));
  return materials.get(color)!;
}
function shape(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  color: number,
  x: number,
  y: number,
  z: number,
) {
  const part: THREE.Mesh = new T.Mesh(geo, material(color));
  part.position.set(x, y, z);
  part.castShadow = true;
  part.receiveShadow = true;
  parent.add(part);
  return part;
}
function box(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  color: number,
) {
  return shape(parent, new T.BoxGeometry(w, h, d), color, x, y, z);
}
function group(parent: THREE.Object3D, x: number, y: number, z: number, angle = 0) {
  const g = new T.Group();
  g.position.set(x, y, z);
  g.rotation.y = angle;
  parent.add(g);
  return g;
}
function tree(parent: THREE.Object3D, x: number, z: number, h: number) {
  const p = group(parent, x, 0, z);
  shape(p, new T.CylinderGeometry(0.026 * h, 0.042 * h, h * 0.72, 10), 0x966c46, 0, h * 0.36, 0);
  for (let i = 0; i < 7; i++) {
    const ang = (i * Math.PI) / 3;
    shape(
      p,
      new T.IcosahedronGeometry(h * (i === 6 ? 0.27 : 0.19), 1),
      [0x7e9966, 0x8ca872, 0x678755][i % 3],
      i === 6 ? 0 : Math.cos(ang) * h * 0.16,
      (i === 6 ? 0.88 : 0.68 + 0.045 * Math.sin(ang * 2)) * h,
      i === 6 ? 0 : Math.sin(ang) * h * 0.16,
    );
  }
}
function glass(parent: THREE.Object3D, x: number, y: number, z: number, w: number, h: number, dir: number) {
  box(parent, x, y, z, w + 0.06, h + 0.06, 0.068, 0x425b5d);
  box(parent, x, y, z + 0.04 * dir, w, h, 0.04, 0x85b5bd);
  box(parent, x, y, z + 0.075 * dir, 0.035, h, 0.02, 0x40575a);
  box(parent, x, y - h / 2, z + 0.07 * dir, w + 0.2, 0.07, 0.15, 0xdcd5c4);
}
function facadePhoto(
  o: { image?: string },
  wall: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
) {
  if (!o.image) return;
  const token = generation;
  const texture = new T.TextureLoader().load(o.image, () => {
    if (generation === token) draw();
  });
  texture.colorSpace = T.SRGBColorSpace;
  const mat = new T.MeshBasicMaterial({ map: texture });
  projectionMaps.push(mat, texture);
  const mesh = new T.Mesh(new T.PlaneGeometry(width, height), mat);
  mesh.position.set(x, y, z);
  wall.add(mesh);
}
function shadowShell(parent: THREE.Object3D, walls: Wall[], w: number, d: number, h: number) {
  // Cutaway walls are hidden as the viewer rotates. These matching
  // shadow casters keep all four walls and the ceiling in the light pass.
  const mat = new T.MeshBasicMaterial({ side: T.DoubleSide, colorWrite: false, depthWrite: false });
  projectionMaps.push(mat);
  const lid = new T.Mesh(new T.PlaneGeometry(w, d), mat);
  lid.rotation.x = -Math.PI / 2;
  lid.position.y = h;
  lid.castShadow = true;
  parent.add(lid);
  walls.forEach(({ wall, span }) => {
    const shape = new T.Shape();
    shape.moveTo(-span / 2, 0);
    shape.lineTo(span / 2, 0);
    shape.lineTo(span / 2, h);
    shape.lineTo(-span / 2, h);
    shape.closePath();
    let previous = -span / 2;
    for (const opening of (wall.userData.glass || []).sort((a, b) => a.x - b.x)) {
      const left = Math.max(previous + 0.003, opening.x - opening.w / 2),
        right = Math.min(span / 2 - 0.003, opening.x + opening.w / 2);
      if (right <= left) continue;
      const path = new T.Path(),
        bottom = opening.y - opening.h / 2,
        top = opening.y + opening.h / 2;
      path.moveTo(left, bottom);
      path.lineTo(left, top);
      path.lineTo(right, top);
      path.lineTo(right, bottom);
      path.closePath();
      shape.holes.push(path);
      previous = right;
    }
    const shadow = new T.Mesh(new T.ShapeGeometry(shape), mat);
    shadow.position.copy(wall.position);
    shadow.castShadow = true;
    wall.parent!.add(shadow);
  });
}
function palm(parent: THREE.Object3D, x: number, z: number, h: number) {
  const g = group(parent, x, 0, z);
  shape(g, new T.CylinderGeometry(0.09, 0.16, h, 9), 0x916240, 0, h / 2, 0);
  for (let i = 0; i < 11; i++) {
    const frond = group(g, 0, h, 0, i * 2.4);
    for (let j = 0; j < 5; j++) {
      const leaf = shape(
        frond,
        new T.SphereGeometry(1, 6, 5),
        i % 2 ? 0x73985c : 0x4f7044,
        (j + 0.5) * h * 0.075,
        h * (0.08 - 0.014 * (j - 2) ** 2),
        0,
      );
      leaf.scale.set(h * 0.078, h * 0.019, h * (0.071 - 0.008 * j));
      leaf.rotation.z = 0.35 - 0.17 * j;
    }
  }
}
let lightRig: {
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  width: number;
  facing: number;
} | null;
function daylight(city: City, day: number, hour: number) {
  if (!lightRig || !scene || inside) return;
  const { sun, hemi, width, facing } = lightRig;
  const pos = Thermal.solarPosition(city, day, hour);
  const az = pos.azimuth * toRad - (facing * Math.PI) / 2;
  const span = Math.sqrt(1 - pos.up ** 2) * width * 2.3;
  sun.position.set(Math.sin(az) * span, pos.up * width * 2.3, -Math.cos(az) * span);
  sun.intensity = Math.max(0, Math.min(2.65, pos.up * 9));
  sun.color.set(pos.up < 0.35 ? 0xffbb79 : 0xfff1d2);
  hemi.intensity = pos.up > 0 ? 1.68 : 0.73;
  draw();
}
function addInterior(parent: THREE.Object3D, r: RoomSceneParams, objects: SceneObject[]) {
  const w = r.width,
    d = r.depth,
    h = r.height;
  box(parent, 0, -0.09, 0, w + 0.28, 0.18, d + 0.28, 0xdac3a7);
  floorFinish(parent, w, d, r.finishes?.floor ?? 0xe2c19d);
  const wallColor = r.finishes?.wall ?? 0xf9ecda;
  const walls: Wall[] = [];
  for (let i = 0; i < 4; i++) {
    const span = i % 2 ? d : w,
      offset = (i % 2 ? w : d) / 2;
    const side = group(parent, 0, 0, 0, (-i * Math.PI) / 2);
    const wall: WallGroup = group(side, 0, 0, -offset);
    box(wall, 0, h / 2, -0.065, span + 0.12, h, 0.13, wallColor).castShadow = false;
    box(wall, 0, 0.06, 0.012, span, 0.12, 0.024, 0xe2d7c4);
    box(wall, 0, h - 0.055, 0.017, span, 0.095, 0.034, 0xfdf6ed);
    cutaways.push(wall);
    walls.push({ wall, span });
  }
  const openings: Opening[] = objects.filter((o) => o.label === 'Window');
  if (!openings.length && r.glass > 0) openings.push({ angle: 0 });
  const along = (angle: number) => {
    const n = Math.round(angle / 90);
    const { wall, span } = walls[n % 4];
    return { wall, span, off: Math.tan((angle - 90 * n) * toRad) * 0.32 * span };
  };
  if (r.glass > 0)
    for (const o of openings) {
      const { wall, span, off } = along(o.angle);
      const ratio = o.bounds
        ? T.MathUtils.clamp(
            ((o.bounds[2] - o.bounds[0]) / (o.bounds[3] - o.bounds[1] || 1)) * 1.35,
            0.65,
            3.2,
          )
        : 1.35;
      const width = Math.min(0.84 * span, Math.sqrt((ratio * r.glass) / openings.length));
      const height = Math.min(0.77 * h, r.glass / openings.length / width);
      const x = T.MathUtils.clamp(off, (-span + width) / 2, (span - width) / 2);
      if (!photoMode) {
        (wall.userData.glass ??= []).push({ x, y: h * 0.54, w: width, h: height });
        const start = wall.children.length;
        glass(wall, x, h * 0.54, 0.022, width, height, 1);
        wall.children.slice(start, start + 2).forEach((part) => (part.castShadow = false));
        facadePhoto(o, wall, x, h * 0.54, 0.09, width - 0.015, Math.max(0.01, height - 0.02));
        if (r.sample) {
          for (const side of [-1, 1])
            for (let i = 0; i < 6; i++) {
              const px = x + side * (width / 2 - 0.04 + i * 0.064);
              soft(
                wall,
                px,
                h * 0.44,
                0.13 + (i % 2) * 0.055,
                0.095,
                h * 0.85,
                0.105,
                i % 2 ? 0xd4b490 : 0xe1c6a3,
                0.044,
              );
            }
        }
      }
      if (!r.shade) marker(wall, x, h * 0.54 + height / 2 + 0.2, 0.27, 'shade', 'Shade glass', 'window');
      else marker(wall, x, h * 0.54 + height / 2 + 0.2, 0.27, 'shade', 'Shade active', 'window');
      if (r.shade && !photoMode)
        box(wall, x, h * 0.54 + height / 2 + 0.06, 0, width + 0.24, 0.08, 0.72, 0x9d7d60);
    }
  if (!photoMode) shadowShell(parent, walls, w, d, h);
  const counts: Record<string, number> = {},
    occupied: Slot[] = [];
  for (const o of (photoMode ? [] : [...objects]).sort((a, b) => b.size - a.size)) {
    const index = counts[o.label] || 0;
    counts[o.label] = index + 1;
    if (index > 7) continue;
    const { wall, span, off } = along(o.angle);
    if (o.label === 'Door') {
      box(wall, off, 1.02, 0.038, Math.min(0.91, span * 0.8), 2.04, 0.06, 0xb38b65);
      facadePhoto(o, wall, off, 1.02, 0.076, Math.min(0.91, span * 0.8), 2.04);
      box(wall, off + 0.24, 1, 0.093, 0.07, 0.07, 0.08, 0x564f3d);
      continue;
    }
    if (o.label === 'AC' || o.label === 'TV') {
      const ac = o.label === 'AC';
      box(
        wall,
        off,
        h * (ac ? 0.86 : 0.48),
        0.145,
        Math.min(ac ? 1.12 : 1.35, span * 0.86),
        ac ? 0.34 : 0.78,
        0.16,
        ac ? 0xf9faf7 : 0x243e45,
      );
      if (!ac) facadePhoto(o, wall, off, h * 0.48, 0.23, Math.min(1.32, span * 0.84), 0.74);
      if (ac) box(wall, off, h * 0.86 - 0.11, 0.23, 0.78, 0.044, 0.015, 0x607577);
      continue;
    }
    const angle = o.angle * toRad;
    const radius = o.radius ?? (o.label === 'Table' ? 0.1 : 0.34);
    const x = w * (o.position?.[0] ?? radius * Math.sin(angle)),
      z = d * (o.position?.[1] ?? -radius * Math.cos(angle));
    const rot = Math.round(o.angle / 90);
    const s =
      Math.min(1, w / 3, d / 3) *
      Math.min(o.scale ?? 1, (Math.min(w, d) - 0.14) / (2.15 * Math.min(1, w / 3, d / 3)));
    const size = (
      {
        Bed: [1.73, 2],
        Sofa: [2.15, 0.86],
        Chair: [0.86, 0.86],
        Plant: [0.88, 0.88],
        Table: [1.24, 0.68],
        Desk: [1.24, 0.68],
        Fridge: [1.1, 0.66],
        Wardrobe: [1.1, 0.66],
      } as Record<string, [number, number] | undefined>
    )[o.label];
    if (!size) continue;
    const halfW = s * size[rot % 2] * 0.5,
      halfD = s * size[1 - (rot % 2)] * 0.5;
    const limitX = w / 2 - halfW - 0.06,
      limitZ = d / 2 - halfD - 0.06;
    // Find the nearest free patch to each estimated object bearing.
    let best: Slot | null = null,
      distance = Infinity;
    for (let ix = -14; ix <= 14; ix++)
      for (let iz = -14; iz <= 14; iz++) {
        const px = (limitX * ix) / 14,
          pz = (limitZ * iz) / 14;
        const error = (px - x) ** 2 + (pz - z) ** 2;
        if (
          error >= distance ||
          occupied.some(
            (a) =>
              Math.abs(a.px - px) < halfW + a.halfW + 0.07 && Math.abs(a.pz - pz) < halfD + a.halfD + 0.07,
          )
        )
          continue;
        distance = error;
        best = { px, pz, halfW, halfD };
      }
    if (
      o.position &&
      Math.abs(x) <= limitX &&
      Math.abs(z) <= limitZ &&
      !occupied.some(
        (a) => Math.abs(a.px - x) < halfW + a.halfW + 0.04 && Math.abs(a.pz - z) < halfD + a.halfD + 0.04,
      )
    )
      best = { px: x, pz: z, halfW, halfD };
    if (!best) continue;
    occupied.push(best);
    const g = group(parent, best.px, 0, best.pz, (-rot * Math.PI) / 2);
    g.scale.setScalar(s);
    moves.push({ g, best, occupied, limitX, limitZ, o });
    const detectedColor = o.color ?? 0xc98d65;
    const tint = new T.Color(detectedColor).lerp(new T.Color(0xd8bb96), 0.12).getHex();
    if (o.label === 'Plant') {
      shape(g, new T.CylinderGeometry(0.25, 0.16, 0.38, 16), 0xab7456, 0, 0.19, 0);
      tree(g, 0, 0, 1.28);
    } else if (o.label === 'Sofa' || o.label === 'Chair') {
      const len = o.label === 'Sofa' ? 2.15 : 0.86;
      soft(g, 0, 0.25, 0, len, 0.33, 0.85, tint);
      for (const leg of [-1, 1])
        for (const foot of [-1, 1])
          box(g, leg * (len / 2 - 0.1), 0.067, foot * 0.32, 0.07, 0.13, 0.07, 0x754f3d);
      const light = new T.Color(tint).lerp(new T.Color(0xfff5e8), 0.19).getHex();
      for (const sign of [-1, 1]) {
        const cushion = soft(
          g,
          (sign * (len - 0.35)) / 4,
          0.74,
          -0.18,
          (len - 0.36) / 2,
          0.51,
          0.21,
          light,
          0.1,
        );
        cushion.rotation.x = -0.14;
      }
      if (o.label === 'Sofa') {
        const pillow = soft(g, -len * 0.29, 0.74, 0.01, 0.45, 0.42, 0.18, 0xa35837, 0.085);
        pillow.rotation.z = 0.22;
        pillow.rotation.x = -0.25;
        const pillow2 = soft(g, len * 0.29, 0.74, 0.01, 0.45, 0.42, 0.18, 0x44685b, 0.085);
        pillow2.rotation.z = -0.22;
        pillow2.rotation.x = -0.25;
      }
      soft(g, 0, 0.64, -0.36, len, 0.45, 0.21, tint);
      for (const i of [-1, 1]) {
        soft(g, i * (len / 2 - 0.08), 0.5, 0, 0.16, 0.42, 0.86, tint);
        soft(g, (i * (len - 0.34)) / 4, 0.51, 0.09, (len - 0.37) / 2, 0.16, 0.65, light);
      }
    } else if (o.label === 'Bed') {
      box(g, 0, 0.25, 0, 1.7, 0.42, 2, 0x966b51);
      soft(g, 0, 0.64, -0.95, 1.82, 1.22, 0.14, tint);
      soft(g, 0, 0.55, 0, 1.7, 0.25, 2, 0xfff8e6);
      soft(g, 0, 0.7, 0.43, 1.73, 0.15, 1.14, tint);
      soft(g, 0, 0.79, 0.8, 1.77, 0.065, 0.37, 0xd4b28d);
      for (const i of [-1, 1]) soft(g, i * 0.39, 0.74, -0.61, 0.69, 0.14, 0.4, 0xfffff5);
    } else if (o.label === 'Wardrobe' || o.label === 'Fridge') {
      box(g, 0, 1, 0, 1.1, 2, 0.66, o.label === 'Fridge' ? 0xd6dee0 : tint);
    } else if (o.label === 'Desk' || o.label === 'Table') {
      const height = o.label === 'Desk' ? 0.78 : 0.46;
      soft(g, 0, height, 0, 1.24, 0.1, 0.68, o.color ?? 0x946440);
      if (o.label === 'Table' && r.sample) {
        soft(g, 0, -0.001, 0, 2.7, 0.025, 1.95, 0xd9c39f);
        for (const sign of [-1, 1]) box(g, 0, 0.015, 0.84 * sign, 2.57, 0.01, 0.04, 0xad885d);
        shape(g, new T.CylinderGeometry(0.09, 0.08, 0.13, 24), 0xfff3e2, 0.22, height + 0.115, 0.05);
        shape(g, new T.CylinderGeometry(0.085, 0.085, 0.006, 24), 0x553623, 0.22, height + 0.18, 0.05);
      }
      for (const i of [-1, 1]) box(g, 0.51 * i, height / 2, 0, 0.065, height, 0.54, 0x6d5745);
    }
  }

  // Prefer an uninterrupted wall opposite the main window, then adjacent
  // walls with fewer detected openings and tall objects. Screening only.
  const spec = r.sizing || { count: 1, size: 12000 };
  const obstacles = objects.filter((o) =>
    ['Door', 'Window', 'Wardrobe', 'Fridge', 'TV', 'AC'].includes(o.label),
  );
  let side = [2, 1, 3, 0]
    .map((i, j) => ({
      i,
      score:
        j * 0.6 +
        obstacles
          .filter((o) => Math.round(o.angle / 90) % 4 === i)
          .reduce((a, o) => a + (o.label === 'Window' || o.label === 'Door' ? 3 : 1), 0),
    }))
    .sort((a, b) => a.score - b.score)[0].i;
  if (r.sample) side = 3;
  const candidate = walls[side];
  if (spec.count > 0) {
    const n = Math.min(4, spec.count);
    for (let i = 0; i < n; i++) {
      const x = ((i - (n - 1) / 2) * candidate.span) / (n + 1);
      // Keep proposed hardware visible even on the cutaway wall.
      const mount = group(parent, 0, 0, 0, (-side * Math.PI) / 2);
      extras.push(mount);
      const stand = group(mount, 0, 0, -(side % 2 ? w : d) / 2);
      const g = group(stand, x, h * 0.85, 0.16);
      const backing = box(
        stand,
        x,
        h * 0.85,
        -0.01,
        Math.min(1.5, candidate.span / (n + 1)),
        0.57,
        0.04,
        0x90c8bb,
      );
      backing.material = new T.MeshBasicMaterial({ color: 0x79b7aa, transparent: true, opacity: 0.35 });
      projectionMaps.push(backing.material as THREE.Material);
      const model = box(g, 0, 0, 0, Math.min(1.08, (candidate.span / (n + 1)) * 0.92), 0.32, 0.22, 0xfafcf8);
      model.material = new T.MeshStandardMaterial({
        color: 0xd7f5f1,
        roughness: 0.55,
        emissive: 0x147d74,
        emissiveIntensity: 0.22,
      });
      projectionMaps.push(model.material as THREE.Material);
      box(g, 0, -0.095, 0.124, 0.57, 0.04, 0.018, 0x167e75);
      marker(stand, x, h * 0.85 + 0.28, 0.29, 'ac', 'Proposed AC', 'equipment');
    }
    // Floor arrows show intended air distribution and remain visible even
    // when the wall mounting point is on the cutaway side.
    const rot = (-side * Math.PI) / 2;
    const axis = group(parent, 0, 0.036, 0, rot);
    extras.push(axis);
    for (let i = -1; i <= 1; i++) {
      const dir = new T.Vector3(i * 0.25, 0, 1).normalize();
      const origin = new T.Vector3(i * w * 0.13, 0, -(side % 2 ? w : d) * 0.38);
      const arrow = new T.ArrowHelper(dir, origin, Math.min(w, d) * 0.58, 0x16978c, 0.27, 0.22);
      (arrow.line.material as THREE.LineBasicMaterial).transparent = true;
      (arrow.line.material as THREE.LineBasicMaterial).opacity = 0.56;
      axis.add(arrow);
    }
  }
  const rear = walls[side === 3 ? 3 : (side + 1) % 4];
  marker(
    rear.wall,
    -rear.span * 0.25,
    h * 0.67,
    0.2,
    'shell',
    r.wall === 'insulated' ? 'Insulated wall' : 'Improve insulation',
    'recommend',
  );
  if (photoMode && r.captureViews?.length) paintWalls(walls, r, generation);
}
function addBuilding(parent: THREE.Object3D, b: BuildingSceneParams) {
  const w = b.width,
    d = b.depth,
    floor = b.height,
    h = b.floors * floor,
    extent = Math.max(w, d);
  const house = group(parent, 0, 0, 0, (-b.facing * Math.PI) / 2);
  box(parent, 0, -0.2, 0, extent * 1.72, 0.34, extent * 1.72, 0xe3d3bd);
  box(house, 0, 0.01, 0, w + 1.2, 0.16, d + 1.2, 0xf5f0e7);
  box(house, 0, h / 2 + 0.12, 0, w, h, d, b.wall === 'insulated' ? 0xfff6df : 0xe5c9a9);
  box(house, 0, h + 0.18, 0, w + 0.28, 0.18, d + 0.28, b.coolRoof ? 0xfffef8 : 0xb49b81);
  for (let side = 0; side < 4; side++) {
    const span = side % 2 ? d : w;
    const face = group(house, 0, 0, 0, (-side * Math.PI) / 2);
    const surface = group(face, 0, 0, -(side % 2 ? w : d) / 2);
    const n = Math.max(2, Math.round(span / 3));
    const bay = span / n;
    const height = floor * Math.min(0.88, Math.sqrt(b.ratios[side] / 100) * 1.2);
    const width = height > 0 ? Math.min(bay * 0.92, (((bay * b.ratios[side]) / 100) * floor) / height) : 0;
    for (let level = 0; level < b.floors; level++) {
      const bottom = level * floor + 0.12;
      for (let i = 0; i < n; i++) {
        const x = -span / 2 + bay * (i + 0.5);
        if (i === 0 && level === 0 && side === 0) {
          box(surface, x, 1.15, -0.08, Math.min(1.48, bay * 0.75), 2.2, 0.15, 0x8f6541);
          box(surface, x, 2.46, -0.58, bay, 0.13, 1.2, 0xfff6e3);
          continue;
        }
        if (width > 0) {
          glass(surface, x, bottom + floor * 0.51, -0.04, width, height, -1);
          if (b.screen)
            for (let j = -3; j <= 3; j++)
              box(surface, x + (width * j) / 7, bottom + floor * 0.51, -0.18, 0.06, height, 0.12, 0x805431);
          if (b.shade)
            box(
              surface,
              x,
              bottom + floor * 0.51 + height / 2 + 0.13,
              -0.39,
              width + 0.26,
              0.12,
              0.86,
              0x92704f,
            );
        }
      }
      box(surface, 0, bottom + floor, -0.075, span + 0.26, 0.24, 0.26, 0xfff7ec);
    }
    for (const i of [-1, 1]) box(surface, i * (span / 2 - 0.22), h / 2, -0.08, 0.34, h, 0.2, 0xf0e1c9);
  }
  box(house, 0, 0.01, -d / 2 - extent * 0.14, Math.min(w * 0.44, 3), 0.09, extent * 0.28, 0xc8b9a3);
  if (b.neighbour)
    box(
      parent,
      -extent * 0.73,
      b.height * b.floors * 0.61,
      0,
      extent * 0.3,
      b.height * b.floors * 1.22,
      extent * 0.71,
      0xbdac90,
    );
  if (b.tower) {
    box(house, -w * 0.27, h + 1.36, 0, 1.7, 2.6, 1.7, 0xf1dfbf);
    box(house, -w * 0.27, h + 2.2, 0, 1.73, 0.64, 1.73, 0x4a463d);
    box(house, -w * 0.27, h + 2.82, 0, 1.95, 0.22, 1.95, 0xffeada);
  }
  if (b.arcade) {
    box(house, 0, 2.75, -d / 2 - 0.85, w + 0.2, 0.2, 1.85, 0xf8ebcf);
    for (let j = 0; j < 5; j++) box(house, (j - 2) * w * 0.225, 1.4, -d / 2 - 1.6, 0.23, 2.7, 0.23, 0xe8d6b6);
  }
  const treeCount = Math.min(10, Math.max(b.palms ? 4 : 0, Math.round(b.vegetation / 7)));
  for (let i = 0; i < treeCount; i++)
    palm(
      house,
      (i % 2 ? 1 : -1) * (w / 2 + extent * 0.17),
      d * (0.4 - Math.floor(i / 2) * 0.2),
      Math.min(4, extent * 0.27),
    );
}

function marker(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  kind: string,
  label: string,
  action: string,
) {
  const point = new T.Object3D();
  point.position.set(x, y, z);
  parent.add(point);
  const button = document.createElement('button');
  button.className = 'twin-marker ' + kind;
  button.type = 'button';
  button.dataset.action = action;
  button.innerHTML = '<span class="marker-dot"></span><b>' + label + '</b>';
  button.setAttribute('aria-label', label + ' — see recommendation');
  container!.appendChild(button);
  annotations.push({ point, button, parent });
}
async function paintWalls(walls: Wall[], r: RoomSceneParams, token: number) {
  const frames = await Promise.all(
    r.captureViews!.map(async (f) => {
      const im = new Image();
      im.src = f.image;
      try {
        await im.decode();
        return { ...f, im };
      } catch {
        return null;
      }
    }),
  );
  if (token !== generation || !container) return;
  const usable = frames.filter((f) => f !== null);
  walls.forEach(({ wall, span }, i) => {
    const c = document.createElement('canvas');
    c.width = 550;
    c.height = Math.max(180, Math.min(650, Math.round((550 * r.height) / span)));
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#e5d6bf';
    ctx.fillRect(0, 0, c.width, c.height);
    // Ray projection onto the declared rectangular envelope. Assumes
    // a camera near the centre at eye height, level, with ~66° HFOV.
    const distance = (i % 2 ? r.width : r.depth) / 2,
      eye = Math.min(r.height * 0.7, 1.55);
    for (let x = 0; x < c.width; x++) {
      const xx = (x / c.width - 0.5) * span;
      const ray = i * 90 + (Math.atan2(xx, distance) * 180) / Math.PI;
      const best = usable
        .map((f) => ({ ...f, delta: ((ray - f.angle + 540) % 360) - 180 }))
        .filter((f) => Math.abs(f.delta) < Math.atan(f.tan || 0.65) / toRad)
        .sort((a, b) => Math.abs(a.delta) - Math.abs(b.delta))[0];
      if (!best) continue;
      const forward = Math.hypot(distance, xx) * Math.cos((best.delta * Math.PI) / 180);
      const tan = best.tan || Math.tan((33 * Math.PI) / 180);
      const u = 0.5 + Math.tan((best.delta * Math.PI) / 180) / (2 * tan);
      const visibleHeight = (2 * forward * tan) / best.aspect;
      const top = ((r.height - eye - visibleHeight / 2) / r.height) * c.height;
      const height = (visibleHeight / r.height) * c.height;
      ctx.globalAlpha = Math.min(1, (33 - Math.abs(best.delta)) / 4);
      ctx.drawImage(
        best.im,
        Math.max(0, Math.min(best.im.width - 1, Math.round(u * best.im.width))),
        0,
        1,
        best.im.height,
        x,
        top,
        1,
        height,
      );
    }
    ctx.globalAlpha = 1;
    const texture = new T.CanvasTexture(c);
    texture.colorSpace = T.SRGBColorSpace;
    const mat = new T.MeshBasicMaterial({ map: texture, side: T.FrontSide });
    projectionMaps.push(texture, mat);
    const mesh = new T.Mesh(new T.PlaneGeometry(span, r.height), mat);
    mesh.position.set(0, r.height / 2, 0.018);
    wall.add(mesh);
  });
  draw();
}

let inside: Lens | null = null,
  zoom = 1,
  moves: Move[] = [],
  extras: THREE.Group[] = [],
  placement = false;
function interiorLens(frames: SceneView[], token: number) {
  camera = new T.PerspectiveCamera(50, 1, 0.05, 20);
  const views: LensView[] = frames.map((f, i) => ({ ...f, section: f.section ?? (f.aligned ? 0 : i) }));
  const active: Lens = (inside = { views, index: 0, yaw: 0, pitch: 0, planes: [] });
  scene!.background = new T.Color(0x20352f);
  const caption = document.createElement('div');
  caption.className = 'lens-caption';
  caption.innerHTML =
    '<button type="button" aria-label="Previous angle">‹</button><span></span><button type="button" aria-label="Next angle">›</button>';
  container!.appendChild(caption);
  active.title = caption.querySelector('span');
  active.go = (i: number) => {
    const j = (i + views.length) % views.length;
    active.index = j;
    const frame = views[j];
    active.yaw = frame.angle;
    active.pitch = frame.pitch || 0;
    draw();
  };
  (caption.firstElementChild as HTMLButtonElement).onclick = () => active.go!(active.index - 1);
  (caption.lastElementChild as HTMLButtonElement).onclick = () => active.go!(active.index + 1);
  if (views.length === 1) caption.querySelectorAll('button').forEach((b) => (b.hidden = true));
  const centre = views.findIndex(
    (f, i) => i >= Math.floor(views.length / 2) && f.section === views[0].section,
  );
  active.index = Math.max(0, centre);
  active.yaw = views[active.index].angle;
  active.pitch = views[active.index].pitch || 0;
  for (const f of views) {
    const tan = f.tan || 0.65,
      rot = new T.Euler((f.pitch || 0) * toRad, -f.angle * toRad, 0, 'YXZ');
    const plane = new T.PlaneGeometry(tan * 4, (tan * 4) / f.aspect);
    const texture = new T.TextureLoader().load(f.image, () => {
      if (token === generation) draw();
    });
    texture.colorSpace = T.SRGBColorSpace;
    const mat = new T.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    // Feather overlaps while keeping the frame nearest the viewing ray sharp.
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
          vec2 edges = min(vMapUv, 1.0 - vMapUv);
          diffuseColor.a *= smoothstep(0.0, 0.045, min(edges.x,edges.y));`,
      );
    };
    const m = new T.Mesh(plane, mat);
    m.rotation.copy(rot);
    m.position.set(0, 0, -2).applyEuler(rot);
    m.frustumCulled = false;
    scene!.add(m);
    active.planes.push(m);
    projectionMaps.push(texture, mat);
  }
}
function drawLens(width: number, height: number) {
  const v = inside!,
    f = v.views[v.index];
  const view = camera as THREE.PerspectiveCamera;
  const span = f.tan || 0.65;
  view.aspect = width / height;
  view.fov = T.MathUtils.clamp(
    (2 * Math.atan(Math.min((span / f.aspect) * 1.1, (span / view.aspect) * 1.55) / zoom)) / toRad,
    17,
    86,
  );
  view.rotation.set(v.pitch * toRad, -v.yaw * toRad, 0, 'YXZ');
  view.updateProjectionMatrix();
  let nearest = 360;
  const visibleSegment = v.views.filter((a) => a.section === f.section);
  v.planes.forEach((p, i) => {
    const frame = v.views[i];
    p.visible = frame.section === f.section;
    if (!p.visible) return;
    const distance = Math.abs(((frame.angle - v.yaw + 540) % 360) - 180);
    p.renderOrder = 360 - distance;
    nearest = Math.min(distance, nearest);
  });
  v.title!.textContent =
    nearest > Math.atan(span) / toRad + 6
      ? 'Outside scan · use arrows'
      : v.views.length === 1
        ? 'Photo · drag to look around'
        : `${visibleSegment.length === v.views.length ? 'View' : 'Section ' + (f.section + 1) + ' · view'} ${v.index + 1} / ${v.views.length}`;
  renderer!.render(scene!, view);
}
function look(delta: number, vertical: number) {
  const v = inside!;
  v.yaw = (v.yaw + delta + 360) % 360;
  const first = v.views[v.index];
  let best = Infinity,
    i = v.index;
  v.views.forEach((f, j) => {
    if (f.section !== first.section) return;
    const d = Math.abs(((f.angle - v.yaw + 540) % 360) - 180);
    if (d < best) {
      best = d;
      i = j;
    }
  });
  v.index = i;
  const center = v.views[i],
    limit = (Math.atan(center.tan || 0.65) / toRad) * 0.8;
  if (best > limit)
    v.yaw = (center.angle + Math.sign(((v.yaw - center.angle + 540) % 360) - 180) * limit + 360) % 360;
  const verticalLimit = (Math.atan((center.tan || 0.65) / center.aspect) / toRad) * 0.8;
  v.pitch = T.MathUtils.clamp(
    v.pitch + vertical,
    (center.pitch || 0) - verticalLimit,
    (center.pitch || 0) + verticalLimit,
  );
  draw();
}
// Round upholstery edges without requiring a mesh library.
function soft(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  color: number,
  r = 0.08,
) {
  const geo = new T.BoxGeometry(w, h, d, 8, 6, 6),
    pos = geo.attributes.position;
  r = Math.min(r, w * 0.45, h * 0.45, d * 0.45);
  const core = new T.Vector3(w / 2 - r, h / 2 - r, d / 2 - r);
  const lo = core.clone().negate();
  const v = new T.Vector3(),
    p = new T.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    p.copy(v).clamp(lo, core);
    v.sub(p).normalize().multiplyScalar(r).add(p);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return shape(parent, geo, color, x, y, z);
}
function floorFinish(parent: THREE.Object3D, w: number, d: number, color: number) {
  const c = document.createElement('canvas');
  c.width = c.height = 768;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#' + color.toString(16).padStart(6, '0');
  ctx.fillRect(0, 0, 768, 768);
  let seed = 19;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let col = 0; col < 14; col++) {
    const x = (col * 768) / 14;
    ctx.fillStyle = `rgba(98,54,18,${0.018 + random() * 0.075})`;
    ctx.fillRect(x, 0, 55, 768);
    ctx.fillStyle = '#422e1d30';
    ctx.fillRect(x, 0, 1.6, 768);
    for (let y = random() * 245; y < 768; y += 245) ctx.fillRect(x, y, 55, 1.3);
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = random() > 0.5 ? '#ffffff17' : '#422e1d0c';
      ctx.fillRect(x + random() * 54, random() * 768, 0.65, random() * 150);
    }
  }
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  const m = new T.MeshStandardMaterial({ map, roughness: 0.89 });
  const floor = new T.Mesh(new T.PlaneGeometry(w, d), m);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.003;
  floor.receiveShadow = true;
  parent.add(floor);
  projectionMaps.push(m, map);
}

function release() {
  inside = null;
  moves = [];
  extras = [];
  placement = false;
  container?.querySelector('.lens-caption')?.remove();
  generation++;
  lightRig = null;
  annotations.forEach((a) => a.button.remove());
  annotations = [];
  projectionMaps.forEach((m) => m.dispose());
  projectionMaps = [];
  observer?.disconnect();
  if (scene)
    scene.traverse((p) => {
      (p as { geometry?: THREE.BufferGeometry }).geometry?.dispose();
      (p as { shadow?: THREE.LightShadow }).shadow?.dispose();
    });
  materials.forEach((m) => m.dispose());
  materials.clear();
  scene = null;
  container = null;
  cutaways = [];
}
function draw() {
  if (!container?.isConnected) return;
  const width = container.clientWidth,
    height = container.clientHeight;
  if (!width || !height) return;
  renderer!.setSize(width, height, false);
  if (inside) {
    drawLens(width, height);
    return;
  }
  const view = camera as THREE.OrthographicCamera;
  const size = (scale * Math.max(1, (height / width) * 1.47)) / zoom;
  view.left = (-size * width) / height;
  view.right = -view.left;
  view.top = size;
  view.bottom = -size;
  view.position.set(
    90 * Math.sin(spin) * Math.cos(tilt),
    90 * Math.sin(tilt),
    90 * Math.cos(spin) * Math.cos(tilt),
  );
  view.lookAt(0, 0, 0);
  view.updateProjectionMatrix();
  cutaways.forEach((wall, i) => (wall.visible = Math.cos(spin + (i * Math.PI) / 2) > -0.01));
  renderer!.render(scene!, view);
  const occupied: { x: number; y: number; w: number }[] = [];
  for (const a of [...annotations].sort(
    (a, b) => Number(b.button.classList.contains('ac')) - Number(a.button.classList.contains('ac')),
  )) {
    const p = a.point.getWorldPosition(new T.Vector3()).project(view);
    a.button.hidden = !a.parent.visible || Math.abs(p.x) > 0.95 || Math.abs(p.y) > 0.84;
    if (a.button.hidden) continue;
    const x = Math.max(55, Math.min(width - 55, ((p.x + 1) * width) / 2)),
      top = ((1 - p.y) * height) / 2;
    let y = top;
    for (let k = 0; k < 5; k++) {
      if (
        !occupied.some(
          (b) => Math.abs(x - b.x) < (b.w + a.button.offsetWidth) / 2 + 5 && Math.abs(y - b.y) < 25,
        )
      )
        break;
      y += 26;
    }
    a.button.style.left = x + 'px';
    a.button.style.top = Math.min(height - 51, y) + 'px';
    occupied.push({ x, y, w: a.button.offsetWidth });
  }
}
function show(
  target: HTMLElement | null,
  params: RoomSceneParams,
  objects: SceneObject[],
  building?: false,
  reset?: boolean,
): void;
function show(
  target: HTMLElement | null,
  params: BuildingSceneParams,
  objects: SceneObject[],
  building: true,
  reset?: boolean,
): void;
function show(
  target: HTMLElement | null,
  params: RoomSceneParams | BuildingSceneParams,
  objects: SceneObject[],
  building = false,
  reset = false,
) {
  if (!target) return;
  if (!renderer) {
    try {
      renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(2, devicePixelRatio));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = T.PCFSoftShadowMap;
    } catch {
      target.textContent = '3D needs WebGL. Use the plan or the walkthrough views on this device.';
      return;
    }
  }
  const firstView = reset || !container || container !== target;
  if (firstView) {
    zoom = 1;
    spin = 0.72;
    if (!building && !params.sample && !params.photoMode && !params.inside) {
      const furnishing = objects
        .filter((o) => ['Sofa', 'Bed', 'Desk'].includes(o.label))
        .sort((a, b) => b.size - a.size)[0];
      if (furnishing && Math.round(furnishing.angle / 90) % 4 === 1) spin = -0.72;
    }
    tilt = 0.53;
  }
  release();
  container = target;
  photoMode = !!params.photoMode;
  target.replaceChildren(renderer.domElement);
  scene = new T.Scene();
  camera = new T.OrthographicCamera(-10, 10, 10, -10, 0.1, 350);
  const model = group(scene, 0, 0, 0);
  if (params.inside && params.captureViews?.length) interiorLens(params.captureViews, generation);
  else if (building) addBuilding(model, params as BuildingSceneParams);
  else addInterior(model, params as RoomSceneParams, objects);
  const high = params.height * (building ? (params as BuildingSceneParams).floors : 1);
  const width = Math.max(params.width, params.depth);
  model.position.y = -high * (building ? 0.37 : 0.42);
  scale = building ? width * 0.74 + high * 0.43 : width * 0.47 + high * 0.45;
  const hemi = new T.HemisphereLight(0xfffdf5, 0xe8dbcd, 2.16);
  scene.add(hemi);
  const sun = new T.DirectionalLight(0xffeed5, 2.22);
  sun.position.set(-width, high * 2 + width, width * 0.69);
  sun.castShadow = true;
  const r = width + high;
  Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, far: r * 6 });
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.014;
  scene.add(sun);
  lightRig = { sun, hemi, width: Math.max(width, high), facing: building ? 0 : params.facing };
  let last: [number, number] | null = null,
    drag: { item: Move; plane: THREE.Plane; offset: THREE.Vector3 } | null = null;
  const raycaster = new T.Raycaster();
  const ray = (e: PointerEvent) => {
    const b = renderer!.domElement.getBoundingClientRect();
    raycaster.setFromCamera(
      new T.Vector2(((e.clientX - b.left) * 2) / b.width - 1, 1 - ((e.clientY - b.top) * 2) / b.height),
      camera,
    );
  };
  const canvas = renderer.domElement;
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    last = [e.clientX, e.clientY];
    if (placement) {
      ray(e);
      const hit = raycaster.intersectObjects(
        moves.map((m) => m.g),
        true,
      )[0];
      const item = moves.find(
        (m) =>
          m.g.children.includes(hit?.object as THREE.Object3D) ||
          m.g.children.includes(hit?.object?.parent as THREE.Object3D),
      );
      if (item) {
        const plane = new T.Plane(new T.Vector3(0, 1, 0), -model.position.y);
        const point = raycaster.ray.intersectPlane(plane, new T.Vector3());
        if (point) drag = { item, plane, offset: item.g.position.clone().sub(point) };
      }
    }
  };
  canvas.onpointermove = (e) => {
    if (!last) return;
    if (drag) {
      ray(e);
      const pt = raycaster.ray.intersectPlane(drag.plane, new T.Vector3());
      if (!pt) return;
      const { g, best, occupied, limitX, limitZ } = drag.item;
      pt.add(drag.offset);
      const x = T.MathUtils.clamp(pt.x, -limitX, limitX),
        z = T.MathUtils.clamp(pt.z, -limitZ, limitZ);
      if (
        !occupied.some(
          (b) =>
            b !== best &&
            Math.abs(b.px - x) < best.halfW + b.halfW + 0.045 &&
            Math.abs(b.pz - z) < best.halfD + b.halfD + 0.045,
        )
      ) {
        best.px = x;
        best.pz = z;
        g.position.set(x, 0, z);
        draw();
      }
      return;
    }
    if (inside) {
      look((last[0] - e.clientX) * 0.16, (e.clientY - last[1]) * 0.16);
      last = [e.clientX, e.clientY];
      return;
    }
    spin -= (e.clientX - last[0]) * 0.012;
    tilt = T.MathUtils.clamp(tilt + (e.clientY - last[1]) * 0.008, 0.17, 1.38);
    last = [e.clientX, e.clientY];
    draw();
  };
  canvas.onpointerup =
    canvas.onpointercancel =
    canvas.onlostpointercapture =
      () => {
        if (drag) {
          const { o, g } = drag.item;
          o.position = [g.position.x / params.width, g.position.z / params.depth];
          params.onChange?.();
        }
        last = null;
        drag = null;
      };
  observer = new ResizeObserver(draw);
  observer.observe(target);
  draw();
}
export const RiwaqScene = {
  daylight,
  show,
  release,
  zoom: (n: number) => {
    zoom = T.MathUtils.clamp(zoom * n, 0.75, 2.6);
    draw();
  },
  arrange: () => {
    placement = !placement;
    return placement;
  },
  overlay: (on: boolean) => {
    extras.forEach((g) => (g.visible = on));
    annotations.forEach((a) => (a.button.style.display = on ? '' : 'none'));
    draw();
  },
  rotate: (delta: number) => {
    if (inside) {
      inside.go!(inside.index + 1);
      return;
    }
    spin += delta;
    draw();
  },
};
