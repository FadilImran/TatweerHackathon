import type {
  Feature,
  GeometryFrame,
  GeometryResult,
  Origin,
  ReconstructedObject,
  RoomExtent,
  Sample,
} from './types';
const W = 112,
  H = 72;
export function sample(canvas: CanvasImageSource): Sample {
  const mini = document.createElement('canvas');
  mini.width = W;
  mini.height = H;
  const ctx = mini.getContext('2d')!;
  ctx.drawImage(canvas, 0, 0, W, H);
  const pixels = ctx.getImageData(0, 0, W, H).data;
  const gray = new Float32Array(W * H);
  for (let i = 0; i < gray.length; i++)
    gray[i] = 0.3 * pixels[i * 4] + 0.55 * pixels[i * 4 + 1] + 0.15 * pixels[i * 4 + 2];
  const edges = new Float32Array(W * H);
  for (let i = W + 1; i < edges.length - W - 1; i++)
    edges[i] = gray[i + 1] - gray[i - 1] + 0.7 * (gray[i + W] - gray[i - W]);
  return { gray, edges };
}
// Register consecutive views by normalized cross correlation. Require overlap in
// both brightness and edge structure to avoid joining unrelated rooms.
export function match(a: Sample, b: Sample): { x: number; y: number } | null {
  function score(dx: number, dy: number, stride: number) {
    let total = 0,
      aa = 0,
      bb = 0,
      ab = 0,
      sa = 0,
      sb = 0,
      ea = 0,
      eb = 0,
      eab = 0;
    const right = Math.min(W - 2, W - 2 - dx),
      bottom = Math.min(H - 2, H - 2 - dy);
    for (let y = Math.max(2, 2 - dy); y < bottom; y += stride) {
      for (let x = Math.max(2, 2 - dx); x < right; x += stride) {
        const j = y * W + x,
          i = j + dx + dy * W;
        const p = a.gray[i],
          q = b.gray[j];
        aa += p * p;
        bb += q * q;
        ab += p * q;
        sa += p;
        sb += q;
        total++;
        ea += a.edges[i] ** 2;
        eb += b.edges[j] ** 2;
        eab += a.edges[i] * b.edges[j];
      }
    }
    const va = aa - (sa * sa) / total,
      vb = bb - (sb * sb) / total;
    if (Math.min(va, vb) < total * 30) return -1;
    const light = (ab - (sa * sb) / total) / Math.sqrt(va * vb);
    const edge = eab / Math.sqrt(Math.max(1, ea * eb));
    return light * 0.58 + edge * 0.42 - 0.04 * (Math.abs(dx) / W + Math.abs(dy) / H);
  }
  let best = { x: 0, y: 0, value: -1 };
  function search(x0: number, y0: number, rx: number, ry: number, step: number, stride: number) {
    for (let y = y0 - ry; y <= y0 + ry; y += step)
      for (let x = x0 - rx; x <= x0 + rx; x += step) {
        const value = score(x, y, stride);
        if (value > best.value) best = { x, y, value };
      }
  }
  search(0, 0, 66, 20, 2, 3);
  const coarse = best;
  best = { ...best, value: -1 };
  search(coarse.x, coarse.y, 3, 3, 1, 1);
  return best.value > 0.43 ? { x: best.x / W, y: best.y / H } : null;
}

// Association state; quality, depths and widths are removed before returning.
interface WorkingObject extends ReconstructedObject {
  quality?: number;
  depths?: number[];
  widths?: number[];
}
export function geometry(frames: GeometryFrame[], turn = 0, room: RoomExtent = {}): GeometryResult {
  let section = 0;
  const origins: Origin[] = [{ x: 0, y: 0, section }];
  for (let i = 1; i < frames.length; i++) {
    const delta = match(frames[i - 1].sample, frames[i].sample),
      last = origins.at(-1)!;
    if (delta) origins.push({ x: last.x + delta.x, y: last.y + delta.y, section });
    else origins.push({ x: 0, y: 0, section: ++section });
  }
  const tangents = frames.map((f) => 0.65 * Math.min(1, f.aspect));
  const headings = [0],
    objects: WorkingObject[] = [];
  const deg = 180 / Math.PI;
  for (let i = 1; i < frames.length; i++) {
    const p = origins[i],
      last = origins[i - 1];
    // Convert image motion to a yaw using perspective rather than
    // assuming a portrait and landscape camera cover the same angle.
    const shift = 2 * deg * Math.atan((p.x - last.x) * tangents[i]);
    headings.push(headings[i - 1] + (p.section === last.section ? shift : Math.min(85, 360 / (section + 1))));
  }
  if (turn && frames.length > 1) {
    // The user explicitly marked a complete sweep. Constrain its endpoints
    // and retain estimated relative speeds where registration succeeded.
    const step = 360 / (frames.length - 1),
      weights = headings.slice(1).map((h, i) => {
        if (origins[i].section !== origins[i + 1].section) return step;
        return Math.min(2.5 * step, Math.max(0.18 * step, Math.abs(h - headings[i])));
      });
    const total = weights.reduce((a, b) => a + b, 0);
    for (let i = 1; i < frames.length; i++)
      headings[i] = headings[i - 1] + (turn * 360 * weights[i - 1]) / total;
  }
  const offsets = origins.map((p, i) =>
    Math.max(-22, Math.min(22, -Math.atan((p.y * 2 * tangents[i]) / frames[i].aspect) * deg)),
  );
  const physicalWidths: Record<string, number> = {
    Bed: 1.73,
    Sofa: 2.15,
    Chair: 0.86,
    Plant: 0.88,
    Table: 1.24,
    Desk: 1.24,
    Fridge: 1.1,
    Wardrobe: 1.1,
  };
  for (const [i, f] of frames.entries()) {
    const features: (Feature & { source?: number })[] = f.features.map((o) => ({ ...o, source: i }));
    if (f.acPoint) features.push({ label: 'AC', x: f.acPoint[0], y: f.acPoint[1], size: 0.02 });
    const used = new Set<WorkingObject>();
    for (const item of features) {
      const angle = headings[i] + Math.atan((item.x - 0.5) * 2 * tangents[i]) * deg;
      const distance = (o: WorkingObject) => Math.abs(((o.angle - angle + 5580) % 360) - 180);
      let existing = objects
        .filter(
          (o) =>
            o.label === item.label &&
            !used.has(o) &&
            distance(o) < (item.label === 'Plant' || item.label === 'Chair' ? 14 : 23),
        )
        .sort((a, b) => distance(a) - distance(b))[0];
      const quality =
        item.size * (item.bounds && (item.bounds[0] < 0.02 || item.bounds[2] > 0.98) ? 0.35 : 1);
      if (!existing) {
        existing = { ...item, angle, quality, sightings: 0, depths: [], widths: [] };
        objects.push(existing);
      } else if (quality > existing.quality!) Object.assign(existing, item, { angle, quality });
      used.add(existing);
      existing.sightings++;
      if (item.depth) existing.depths!.push(item.depth * Math.hypot(1, (item.x - 0.5) * 2 * tangents[i]));
      if (item.widthHint) existing.widths!.push(item.widthHint);
    }
  }
  // Drop small isolated detections in longer sweeps, but retain the
  // only observation of a class on a surface visible for just one frame.
  for (let j = objects.length - 1; j >= 0; j--) {
    const o = objects[j];
    if (
      frames.length >= 6 &&
      o.sightings === 1 &&
      o.size < 0.035 &&
      objects.some((p) => p !== o && p.label === o.label && p.sightings >= 2)
    )
      objects.splice(j, 1);
  }
  const anchor =
    objects.filter((o) => o.label === 'Window').sort((a, b) => b.quality! - a.quality!)[0]?.angle || 0;
  const median = (a: number[]) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
  for (const o of objects) {
    o.angle = (((o.angle - anchor) % 360) + 360) % 360;
    if (physicalWidths[o.label]) {
      const ray = o.angle / deg;
      const dist = median(o.depths!);
      if (dist && room.width && room.depth) {
        const radius = dist * Math.hypot(Math.sin(ray) / room.width, Math.cos(ray) / room.depth);
        o.radius = Math.round(100 * Math.min(0.44, Math.max(0.06, radius))) / 100;
      }
      if (o.widths!.length) {
        const ratio = median(o.widths!) / physicalWidths[o.label];
        o.scale = Math.round(20 * Math.min(1.35, Math.max(0.65, 0.45 + 0.55 * ratio))) / 20;
      }
    }
    delete o.depths;
    delete o.widths;
    delete o.quality;
  }
  return {
    objects,
    origins,
    headings: headings.map((h) => h - anchor),
    tangents,
    offsets,
    sections: section + 1,
  };
}
