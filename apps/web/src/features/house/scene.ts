import * as V from 'three';
import { House } from '@riwaq/model';
import type { Entry } from '../../app/store';
export type HouseModel = ReturnType<typeof House.evaluate>;

export function mountHouseScene(view: HTMLDivElement, model: HouseModel, entries: Entry[]) {
  const { spaces } = model;
  const { directions } = House;
  const minX = Math.min(...spaces.map((a) => a.x - a.w / 2)),
    maxX = Math.max(...spaces.map((a) => a.x + a.w / 2));
  const minZ = Math.min(...spaces.map((a) => a.z - a.d / 2)),
    maxZ = Math.max(...spaces.map((a) => a.z + a.d / 2));
  const cx = (maxX + minX) / 2,
    cz = (maxZ + minZ) / 2;
  const w = maxX - minX,
    d = maxZ - minZ;
  let renderer: V.WebGLRenderer;
  try {
    renderer = new V.WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
  view.append(renderer.domElement);
  const scene = new V.Scene(),
    cam = new V.PerspectiveCamera(51, 1, 0.03, 1000);
  scene.add(new V.HemisphereLight(0xfff6e4, 0xb79d80, 2.5));
  const sun = new V.DirectionalLight(0xffffff, 1.7);
  sun.position.set(-3, 7, 5);
  scene.add(sun);
  const walls: { wall: V.Mesh; height: number; base: number }[] = [];
  function cube(x: number, y: number, z: number, b: number, h: number, depth: number, color: number) {
    const m = new V.Mesh(new V.BoxGeometry(b, h, depth), new V.MeshStandardMaterial({ color }));
    m.position.set(x, y, z);
    scene.add(m);
    return m;
  }
  for (const a of spaces) {
    const finishes = entries[a.i].reconstruction?.finishes;
    cube(a.x, -0.08, a.z, a.w, 0.16, a.d, finishes?.floor ?? 0xe6c8a1);
    for (let side = 0; side < 4; side++) {
      const [dx, dz] = directions[side];
      const span = dx ? a.d : a.w;
      const door = a.openings.find((o) => o.side === side);
      const offset = door ? (dx ? door.z - a.z : door.x - a.x) : 0;
      function wall(lo: number, hi: number, base: number, height: number) {
        const mid = (lo + hi) / 2;
        const wall = cube(
          a.x + (dx * a.w) / 2 + (dx ? 0 : mid),
          base + height / 2,
          a.z + (dz * a.d) / 2 + (dz ? 0 : mid),
          dx ? 0.085 : hi - lo,
          height,
          dx ? hi - lo : 0.085,
          finishes?.wall ?? 0xf5e5cb,
        );
        walls.push({ wall, height, base });
      }
      if (door) {
        wall(-span / 2, offset - door.width / 2, 0, a.r.height);
        wall(offset + door.width / 2, span / 2, 0, a.r.height);
        if (a.r.height > 2.05)
          wall(offset - door.width / 2, offset + door.width / 2, 2.05, a.r.height - 2.05);
      } else wall(-span / 2, span / 2, 0, a.r.height);
      if (side === a.r.facing && a.r.glass && a.shared[0] === 0) {
        const size = Math.min(span * 0.8, Math.sqrt(a.r.glass * 1.3));
        cube(
          a.x + dx * (a.w / 2 - 0.06),
          a.r.height * 0.55,
          a.z + dz * (a.d / 2 - 0.06),
          dx ? 0.05 : size,
          Math.min(a.r.height * 0.6, a.r.glass / size),
          dx ? size : 0.05,
          0x76aaa8,
        );
      }
    }
    const objects = entries[a.i].reconstruction?.objects || [];
    for (const o of objects) {
      const dimensions: Record<string, [number, number, number]> = {
        Bed: [1.7, 0.55, 2],
        Table: [1.1, 0.6, 0.7],
        Desk: [1.3, 0.78, 0.7],
        Chair: [0.6, 0.85, 0.6],
        Sofa: [2.1, 0.86, 0.84],
        Plant: [0.4, 1, 0.4],
        Wardrobe: [1.2, 2, 0.6],
        Fridge: [0.7, 1.8, 0.7],
      };
      const original = dimensions[o.label];
      if (!original) continue;
      const scale = o.scale || 1;
      const size: [number, number, number] = [original[0] * scale, original[1] * scale, original[2] * scale];
      const angle = ((o.angle ?? 0) * Math.PI) / 180,
        rot = (a.r.facing * Math.PI) / 2;
      const [u, v] = o.position || [
        Math.sin(angle) * (o.radius ?? 0.3),
        -Math.cos(angle) * (o.radius ?? 0.3),
      ];
      const bounded = (n: number, span: number, s: number) =>
        Math.sign(n) * Math.min(Math.abs(n * span), Math.max(0, (span - s) / 2 - 0.05));
      const m = cube(
        a.x + bounded(u * Math.cos(rot) - v * Math.sin(rot), a.w, size[0]),
        size[1] / 2,
        a.z + bounded(u * Math.sin(rot) + v * Math.cos(rot), a.d, size[2]),
        ...size,
        o.color ?? 0xb98158,
      );
      m.rotation.y = -rot - (Math.round((o.angle ?? 0) / 90) * Math.PI) / 2;
    }
  }
  let yaw = 0,
    pitch = 0,
    index = -1,
    last: PointerEvent | null = null,
    frame = 0;
  function render() {
    const width = view.clientWidth,
      height = view.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    cam.aspect = width / height;
    if (index < 0) {
      const span = Math.max(w / cam.aspect, d, w) * 1.45;
      cam.position.set(cx + Math.sin(yaw) * span * 0.55, span, cz + Math.cos(yaw) * span * 0.55);
      cam.lookAt(cx, 0, cz);
    } else cam.rotation.set(pitch, -yaw, 0, 'YXZ');
    cam.updateProjectionMatrix();
    renderer.render(scene, cam);
  }
  function enter(next: number) {
    cancelAnimationFrame(frame);
    const prior = spaces[index],
      room = spaces[next];
    index = next;
    const door = prior?.openings.find((o) => o.other === next);
    for (const { wall, height, base } of walls) {
      wall.visible = index >= 0 || !base;
      wall.scale.y = index >= 0 ? 1 : Math.min(0.85 / height, 1);
      wall.position.y = base + (height * wall.scale.y) / 2;
    }
    if (!room) {
      yaw = 0.35;
      render();
      return;
    }
    const focus = door
      ? { x: room.x - door.x, z: room.z - door.z }
      : room.openings.length
        ? { x: room.openings[0].x - room.x, z: room.openings[0].z - room.z }
        : { x: 0, z: -1 };
    yaw = Math.atan2(focus.x, -focus.z);
    pitch = -0.13;
    const end = new V.Vector3(room.x, 1.5, room.z);
    if (!door || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      cam.position.copy(end);
      render();
      return;
    }
    const start = cam.position.clone(),
      middle = new V.Vector3(door.x, 1.5, door.z),
      time = performance.now();
    function walk(now: number) {
      const t = Math.min(1, (now - time) / 1150);
      if (t < 0.5) cam.position.lerpVectors(start, middle, t * 2);
      else cam.position.lerpVectors(middle, end, t * 2 - 1);
      render();
      if (t < 1) frame = requestAnimationFrame(walk);
    }
    frame = requestAnimationFrame(walk);
  }
  view.onpointerdown = (e) => {
    view.setPointerCapture(e.pointerId);
    last = e;
  };
  view.onpointermove = (e) => {
    if (!last) return;
    yaw -= (e.clientX - last.clientX) * 0.01;
    pitch = Math.max(-1.2, Math.min(1, (e.clientY - last.clientY) * 0.008 + pitch));
    last = e;
    render();
  };
  view.onlostpointercapture = () => (last = null);
  const observer = new ResizeObserver(render);
  observer.observe(view);
  enter(-1);
  return {
    enter,
    dispose() {
      observer.disconnect();
      cancelAnimationFrame(frame);
      scene.traverse((m) => {
        if (m instanceof V.Mesh) {
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((material: V.Material) => material.dispose());
          else m.material.dispose();
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
      view.onpointerdown = null;
      view.onpointermove = null;
      view.onlostpointercapture = null;
    },
  };
}
