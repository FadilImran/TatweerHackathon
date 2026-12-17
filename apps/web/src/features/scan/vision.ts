import { Thermal } from '@riwaq/model';
import * as Reconstruction from './reconstruction';
import { runWorker } from '../../workers/run';
import type { Room } from '@riwaq/shared';
import type { Feature, Point, ScanFrame, SurfaceName, SurfaceSample } from './types';

/** Per-pixel class ids from the segmentation worker. */
interface Segmentation {
  ids: Uint8Array;
  w: number;
  h: number;
  count: number;
}
/** A starting room estimated from one group of scanned frames. */
export interface ScanSuggestion {
  room: Room;
  frames: ScanFrame[];
  visible: string[];
  image: string;
  point: Point | null;
  indoor: boolean;
  referenceWidth: number | null | undefined;
  acPoint: Point | null;
  possibleUnit: boolean;
}
type Media = HTMLVideoElement | HTMLImageElement;
export const RoomScan = (() => {
  function mediaEvent(el: Media, event: string, signal: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(fail, 18000);
      function finish(error?: Error) {
        clearTimeout(timeout);
        el.removeEventListener(event, ready);
        el.removeEventListener('error', fail);
        signal.removeEventListener('abort', cancel);
        if (error) reject(error);
        else resolve();
      }
      function ready() {
        finish();
      }
      function cancel() {
        finish(new DOMException('Stopped', 'AbortError'));
      }
      function fail() {
        finish(new Error('This browser could not read the file. Try a JPEG image or an MP4 video.'));
      }
      el.addEventListener(event, ready);
      el.addEventListener('error', fail);
      signal.addEventListener('abort', cancel);
    });
  }
  function capture(el: Media) {
    const w = (el as HTMLVideoElement).videoWidth || (el as HTMLImageElement).naturalWidth,
      h = (el as HTMLVideoElement).videoHeight || (el as HTMLImageElement).naturalHeight;
    const scale = Math.min(1, 960 / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    canvas.getContext('2d')!.drawImage(el, 0, 0, canvas.width, canvas.height);
    return canvas;
  }
  // ADE20K labels for visible features, not measurements of physical dimensions.
  const labels: Record<number, string> = {
    7: 'Bed',
    8: 'Window',
    14: 'Door',
    18: 'Curtains',
    23: 'Sofa',
    33: 'Desk',
    50: 'Fridge',
    63: 'Blind',
    71: 'Stove',
    74: 'Computer',
    89: 'TV',
    139: 'Fan',
  };

  // A slim dark vent below a light, wide housing is only a candidate.
  // Never derive a unit's capacity or efficiency from this visual cue.
  function possibleAC(canvas: HTMLCanvasElement, ids: Uint8Array, w: number, h: number): Point | null {
    const sample = document.createElement('canvas');
    const width = 240,
      height = Math.round((width * canvas.height) / canvas.width);
    if (height < 55 || height > 620) return null;
    sample.width = width;
    sample.height = height;
    const ctx = sample.getContext('2d')!;
    ctx.drawImage(canvas, 0, 0, width, height);
    const rgba = ctx.getImageData(0, 0, width, height).data;
    const light = new Uint8Array(width * height);
    for (let i = 0; i < light.length; i++) {
      light[i] = (rgba[4 * i] + 2 * rgba[4 * i + 1] + rgba[4 * i + 2]) / 4;
    }
    let confidence = 0,
      center: Point | null = null;
    for (const length of [27, 40, 60, 90, 120]) {
      const rise = Math.round(length * 0.19);
      for (let y = rise + 2; y < height * 0.59; y++) {
        for (let x = 3; x < width - length - 3; x += 3) {
          const cls =
            ids[Math.floor(((y - rise / 2) * h) / height) * w + Math.floor(((x + length / 2) * w) / width)];
          if ([8, 18, 63, 7, 23, 3, 2].includes(cls)) continue;
          for (const slope of [0, -0.1, 0.1, -0.2, 0.2, -0.3, 0.3, -0.4, 0.4]) {
            let hits = 0,
              contrast = 0;
            for (let i = 0; i < 12; i++) {
              const dx = Math.floor((length * i) / 12);
              const sy = y + Math.round((dx - length / 2) * slope);
              const pos = sy * width + x + dx;
              if (sy < rise + 1) break;
              const top = light[pos - rise * width],
                mid = light[pos - 3 * width];
              const dark = Math.min(light[pos], light[pos + width]);
              if (
                top > 141 &&
                mid > 125 &&
                Math.abs(top - mid) < 56 &&
                dark < mid - 38 &&
                light[pos + 4 * width] > dark + 12
              ) {
                hits++;
                contrast += mid - dark;
              }
              if (i - hits > 1) break;
            }
            if (hits >= 10 && contrast > confidence) {
              confidence = contrast;
              center = [(x + length / 2) / width, (y - rise / 2) / height];
            }
          }
        }
      }
    }
    return center;
  }
  function doorScale(ids: Uint8Array, w: number, h: number, aspect: number) {
    let top = h,
      bottom = 0,
      left = w,
      right = 0,
      area = 0;
    for (let i = 0; i < ids.length; i++) {
      if (ids[i] !== 14) continue;
      const x = i % w,
        y = Math.floor(i / w);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      left = Math.min(left, x);
      right = Math.max(right, x);
      area++;
    }
    const height = bottom - top;
    const width = (right - left) * aspect;
    if (
      top < 2 ||
      left < 2 ||
      bottom >= h - 2 ||
      right >= w - 2 ||
      height < h * 0.3 ||
      width / height < 0.25 ||
      width / height > 0.64 ||
      area < height * (right - left) * 0.65
    )
      return null;
    // Width in view at the door plane under a 2.1 m door reference.
    const metres = (2.1 * aspect * h) / height;
    return metres >= 2 && metres <= 10 ? Math.round(metres * 10) / 10 : null;
  }

  async function analyse(canvas: HTMLCanvasElement, network: Worker): Promise<ScanFrame> {
    const square = document.createElement('canvas');
    const size = 512;
    square.width = square.height = size;
    const ctx = square.getContext('2d')!;
    ctx.drawImage(canvas, 0, 0, size, size);
    const rgba = ctx.getImageData(0, 0, size, size).data;
    const plane = size * size,
      data = new Float32Array(plane * 3);
    const means = [0.485, 0.456, 0.406],
      deviations = [0.229, 0.224, 0.225];
    for (let channel = 0; channel < 3; channel++) {
      for (let i = 0; i < plane; i++)
        data[channel * plane + i] = (rgba[i * 4 + channel] / 255 - means[channel]) / deviations[channel];
    }
    const { ids, w, h, count } = await runWorker<Segmentation>(
      network,
      { data, size, base: new URL(import.meta.env.BASE_URL + 'models/', location.href).href },
      [data.buffer],
    );
    const pixels = w * h,
      areas = new Float32Array(count);
    let x = 0,
      y = 0;
    for (let i = 0; i < pixels; i++) {
      areas[ids[i]]++;
      if (ids[i] === 8) {
        x += i % w;
        y += Math.floor(i / w);
      }
    }
    const point: Point | null = areas[8] > pixels * 0.008 ? [x / areas[8] / w, y / areas[8] / h] : null;
    for (let i = 0; i < count; i++) areas[i] /= pixels;
    const visible = Object.keys(labels)
      .filter((i) => areas[+i] > 0.008)
      .map((i) => labels[+i]);
    let type = 'Room';
    if (areas[71] + areas[50] > 0.02) type = 'Kitchen';
    else if (areas[7] > 0.05) type = 'Bedroom';
    else if (areas[23] + areas[30] > 0.03) type = 'Living room';
    else if (areas[33] + areas[74] > 0.04) type = 'Study';
    const wallFraction = areas[0] + areas[8] + areas[18] + areas[63];
    const windowRatio = point ? Math.min(0.7, Math.max(0.05, areas[8] / Math.max(0.2, wallFraction))) : null;
    const acPoint = possibleAC(canvas, ids, w, h);
    const referenceWidth = doorScale(ids, w, h, canvas.width / canvas.height);
    const features: Feature[] = [];
    const palette = ctx.getImageData(0, 0, size, size).data;

    // Isolate distinct instances (two chairs or windows in the same frame
    // must not collapse to the midpoint of one semantic mask).
    const seen = new Uint8Array(pixels),
      stack = new Int32Array(pixels);
    const types: Record<number, string> = {
      7: 'Bed',
      8: 'Window',
      14: 'Door',
      23: 'Sofa',
      33: 'Desk',
      50: 'Fridge',
      89: 'TV',
      30: 'Chair',
      17: 'Plant',
      64: 'Table',
      15: 'Table',
      35: 'Wardrobe',
      10: 'Wardrobe',
      75: 'Chair',
    };
    const surfacesRGB: Partial<Record<SurfaceName, SurfaceSample>> = {};
    for (let seed = 0; seed < pixels; seed++) {
      const key = ids[seed];
      if (seen[seed] || (!types[key] && key !== 0 && key !== 3)) continue;
      let count = 0,
        minX = w,
        maxX = 0,
        minY = h,
        maxY = 0,
        sx = 0,
        sy = 0,
        red = 0,
        green = 0,
        blue = 0;
      let len = 1;
      stack[0] = seed;
      seen[seed] = 1;
      while (len) {
        const i = stack[--len],
          xx = i % w,
          yy = Math.floor(i / w);
        for (const next of [xx ? i - 1 : -1, xx < w - 1 ? i + 1 : -1, i - w, i + w]) {
          if (next < 0 || next >= pixels || seen[next] || ids[next] !== key) continue;
          stack[len++] = next;
          seen[next] = 1;
        }
        sx += xx;
        sy += yy;
        count++;
        minX = Math.min(minX, xx);
        maxX = Math.max(maxX, xx);
        minY = Math.min(minY, yy);
        maxY = Math.max(maxY, yy);
        const p = 4 * (Math.floor((yy * size) / h) * size + Math.floor((xx * size) / w));
        red += palette[p];
        green += palette[p + 1];
        blue += palette[p + 2];
      }
      const area = count / pixels;
      if (area < 0.006) continue;
      const color =
        (Math.round(red / count) << 16) | (Math.round(green / count) << 8) | Math.round(blue / count);
      if (key === 0 || key === 3) {
        const name = key === 0 ? 'wall' : 'floor';
        if (!surfacesRGB[name] || area > surfacesRGB[name]!.area) surfacesRGB[name] = { area, color };
        continue;
      }
      const aspect = canvas.width / canvas.height;
      const tanHalf = 0.65 * Math.min(1, aspect);
      const fullBottom = maxY < h - 2 && maxY / h > 0.58;
      const depth = fullBottom ? (1.5 * aspect) / ((maxY / h - 0.5) * 2 * tanHalf) : null;
      features.push({
        label: types[key],
        x: sx / count / w,
        y: sy / count / h,
        size: area,
        color,
        bounds: [minX / w, minY / h, (maxX + 1) / w, (maxY + 1) / h],
        aspect,
        depth,
        widthHint: depth && minX > 1 && maxX < w - 2 ? (depth * 2 * tanHalf * (maxX - minX + 1)) / w : null,
      });
    }
    return {
      features,
      surfacesRGB,
      surfaces: {
        interior: areas[3] + areas[5] + areas[7] + areas[23],
        sky: areas[2],
        building: areas[1] + areas[25] + areas[48],
        green: areas[4] + areas[9] + areas[17] + areas[72],
        glass: areas[8],
        paving: areas[6] + areas[11] + areas[52],
        canopy: areas[86] + areas[106],
      },
      sample: Reconstruction.sample(canvas),
      aspect: canvas.width / canvas.height,
      type,
      visible,
      point,
      windowRatio,
      acPoint,
      referenceWidth,
      indoor: areas[0] + areas[3] + areas[5] > 0.1 || visible.length > 0,
      image: canvas.toDataURL('image/jpeg', 0.8),
    };
  }
  async function scan(file: File, progress: (message: string) => void, signal: AbortSignal) {
    const video = file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(file.name);
    const el: Media = document.createElement(video ? 'video' : 'img');
    // Video members are only read when `video` is true. Setting muted, playsInline
    // and preload on an image adds inert properties, as before.
    const player = el as HTMLVideoElement;
    const url = URL.createObjectURL(file);
    const frames: ScanFrame[] = [];
    const network = new Worker(new URL('../../workers/vision.worker.ts', import.meta.url), {
      type: 'module',
    });
    try {
      player.muted = true;
      player.playsInline = true;
      player.preload = 'auto';
      const loaded = mediaEvent(el, video ? 'loadeddata' : 'load', signal);
      el.src = url;
      await loaded;
      signal.throwIfAborted();
      if (video && player.duration === Infinity) {
        const end = mediaEvent(el, 'seeked', signal);
        player.currentTime = 1e9;
        await end;
      }
      if (video && (!Number.isFinite(player.duration) || player.duration <= 0))
        throw new Error('Please use a saved video with a known duration.');
      progress('Starting on-device vision…');

      const n = video ? Math.min(36, Math.max(6, Math.ceil(player.duration * 1.8))) : 1;
      for (let i = 0; i < n; i++) {
        signal.throwIfAborted();
        progress('Analysing frame ' + (i + 1) + ' of ' + n);
        if (video) {
          const seek = mediaEvent(el, 'seeked', signal);
          player.currentTime = Math.min(
            player.duration * 0.99,
            player.duration * (0.01 + (0.98 * i) / (n - 1)),
          );
          await seek;
        }
        signal.throwIfAborted();
        const frame = await analyse(capture(el), network);
        frame.time = video ? player.currentTime : 0;
        frames.push(frame);
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      return frames;
    } finally {
      network.terminate();
      el.removeAttribute('src');
      if (video) player.load();
      URL.revokeObjectURL(url);
    }
  }
  function suggest(frames: ScanFrame[]): ScanSuggestion {
    const types = frames.map((f) => f.type).filter((t) => t !== 'Room');
    const votes = (t: string) => types.filter((v) => v === t).length;
    const type = types.sort((a, b) => votes(b) - votes(a))[0] || 'Room';
    const room = Thermal.baseRoom(type);
    const presets: Record<string, [number, number, number, number]> = {
      Kitchen: [4, 3, 500, 2],
      Study: [4, 3, 190, 1],
      Bedroom: [4.5, 4, 90, 2],
      'Living room': [6, 5, 180, 3],
      Room: [4, 4, 130, 2],
    };
    [room.width, room.depth, room.equipment, room.people] = presets[type];
    if (type === 'Bedroom') {
      room.start = 22;
      room.end = 7;
    }
    const clearest = [...frames].sort((a, b) => (b.windowRatio || 0) - (a.windowRatio || 0))[0];
    const visible = Array.from(new Set(frames.flatMap((f) => f.visible)));
    const referenceWidth = frames.find((f) => f.referenceWidth)?.referenceWidth;
    if (referenceWidth) room.width = referenceWidth;
    const covered = visible.includes('Curtains') || visible.includes('Blind');
    const fraction = clearest.windowRatio || (covered ? 0.22 : 0.15);
    room.glass = Math.round(room.width * room.height * fraction * 10) / 10;
    return {
      room,
      frames,
      visible,
      image: clearest.image,
      point: clearest.point,
      indoor: frames.some((f) => f.indoor),
      referenceWidth,
      acPoint: clearest.acPoint,
      possibleUnit: frames.some((f) => f.acPoint),
    };
  }
  return { scan, suggest };
})();
