import { geometry } from '../features/scan/geometry';
import type {
  CaptureView,
  Origin,
  Reconstruction,
  RoomExtent,
  StitchFrame,
  Strip,
  SurfaceSample,
  SurfaceName,
} from '../features/scan/types';
// Worker-only global, absent from the DOM lib this project type-checks against.
declare const FileReaderSync: { new (): { readAsDataURL(blob: Blob): string } };
async function photo(canvas: OffscreenCanvas, quality: number) {
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
  return new FileReaderSync().readAsDataURL(blob);
}
async function stitch(frames: StitchFrame[], origins: Origin[]): Promise<Strip> {
  const xmin = Math.min(...origins.map((p) => p.x)),
    ymin = Math.min(...origins.map((p) => p.y));
  const spanX = Math.max(...origins.map((p) => p.x)) - xmin + 1,
    spanY = Math.max(...origins.map((p) => p.y)) - ymin + 1;
  const aspect = frames[0].aspect;
  const w = Math.floor(Math.min(880, 3600 / spanX, (1100 * aspect) / spanY));
  const h = Math.round(w / aspect);
  const strip = new OffscreenCanvas(1, 1);
  strip.width = Math.ceil(w * spanX);
  strip.height = Math.ceil(h * spanY);
  const ctx = strip.getContext('2d')!;
  ctx.fillStyle = '#e8e5dd';
  ctx.fillRect(0, 0, strip.width, strip.height);
  const tile = new OffscreenCanvas(1, 1);
  tile.width = w;
  tile.height = h;
  const paint = tile.getContext('2d')!;
  for (let i = 0; i < frames.length; i++) {
    const img = await createImageBitmap(await (await fetch(frames[i].image)).blob());
    const p = origins[i],
      last = origins[i - 1];
    paint.globalCompositeOperation = 'source-over';
    paint.drawImage(img, 0, 0, w, h);
    if (last) {
      const dx = p.x - last.x,
        dy = p.y - last.y;
      const x = Math.abs(dx) >= Math.abs(dy);
      const gradient = paint.createLinearGradient(
        x && dx < 0 ? w : 0,
        !x && dy < 0 ? h : 0,
        x && dx >= 0 ? w : 0,
        !x && dy >= 0 ? h : 0,
      );
      const overlap = 1 - Math.abs(x ? dx : dy);
      gradient.addColorStop(overlap * 0.34, 'transparent');
      gradient.addColorStop(overlap * 0.66, '#000');
      paint.globalCompositeOperation = 'destination-in';
      paint.fillStyle = gradient;
      paint.fillRect(0, 0, w, h);
    }
    ctx.drawImage(tile, Math.round((p.x - xmin) * w), Math.round((p.y - ymin) * h));
  }
  return {
    image: await photo(strip, 0.78),
    count: frames.length,
    aspect: strip.width / strip.height,
  };
}
export async function build(frames: StitchFrame[], turn = 0, room: RoomExtent = {}): Promise<Reconstruction> {
  const { objects, origins, headings, sections, tangents, offsets } = geometry(frames, turn, room);
  const strips = [];
  for (let i = 0; i < sections; i++) {
    const positions = origins.filter((p) => p.section === i);
    const start = origins.indexOf(positions[0]);
    const views = frames.slice(start, start + positions.length);
    const strip = await stitch(views, positions);
    strips.push(strip);
  }
  // Keep a compact photographic record of observed headings. A new sector
  // replaces overlapping captures only if it covers a different direction.
  const views: CaptureView[] = [];
  for (let i = 0; i < frames.length; i++) {
    const angle = ((headings[i] % 360) + 360) % 360;
    const prior = views.find((v) => Math.abs(((v.angle - angle + 540) % 360) - 180) < 9);
    if (prior) continue;
    const im = await createImageBitmap(await (await fetch(frames[i].image)).blob());
    const cv = new OffscreenCanvas(1, 1);
    const factor = Math.min(1, 900 / Math.max(im.width, im.height));
    cv.width = Math.round(im.width * factor);
    cv.height = Math.round(im.height * factor);
    cv.getContext('2d')!.drawImage(im, 0, 0, cv.width, cv.height);
    views.push({
      angle,
      tan: tangents[i],
      pitch: offsets[i],
      section: turn ? 0 : origins[i].section,
      aspect: frames[i].aspect,
      image: await photo(cv, 0.7),
      aligned: origins[i].section === 0,
    });
    if (views.length >= 36) break;
  }
  // Preserve surface details from the strongest observation of a wall
  // fixture. Crops never leave the local browser.
  for (const o of objects
    .filter((o) => ['Window', 'TV', 'Door'].includes(o.label) && o.bounds)
    .slice(0, 10)) {
    const im = await createImageBitmap(await (await fetch(frames[o.source!].image)).blob());
    const [l, t, r, b] = o.bounds!;
    const cv = new OffscreenCanvas(1, 1);
    cv.width = Math.max(1, Math.round((r - l) * im.width));
    cv.height = Math.max(1, Math.round((b - t) * im.height));
    const ratio = Math.min(1, 360 / Math.max(cv.width, cv.height));
    cv.width = Math.max(1, Math.round(cv.width * ratio));
    cv.height = Math.max(1, Math.round(cv.height * ratio));
    cv.getContext('2d')!.drawImage(
      im,
      l * im.width,
      t * im.height,
      (r - l) * im.width,
      (b - t) * im.height,
      0,
      0,
      cv.width,
      cv.height,
    );
    o.image = await photo(cv, 0.74);
  }
  const finishes: Reconstruction['finishes'] = {};
  for (const name of ['wall', 'floor'] as const satisfies readonly SurfaceName[]) {
    const samples = frames
      .map((f) => f.surfacesRGB?.[name])
      .filter((s): s is SurfaceSample => !!s && s.area > 0.03);
    if (!samples.length) continue;
    const total = samples.reduce((v, s) => v + s.area, 0);
    finishes[name] = [16, 8, 0].reduce(
      (rgb, shift) =>
        rgb |
        (Math.round(samples.reduce((v, s) => v + ((s.color >> shift) & 255) * s.area, 0) / total) << shift),
      0,
    );
  }
  return { objects, strips, views, finishes, turn, count: frames.length, alignedSections: sections };
}
