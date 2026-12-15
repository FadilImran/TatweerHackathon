(function () {
  'use strict';
  const W = 112,
    H = 72;
  function sample(canvas) {
    const mini = document.createElement('canvas');
    mini.width = W;
    mini.height = H;
    const ctx = mini.getContext('2d');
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
  function match(a, b) {
    function score(dx, dy, stride) {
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
    function search(x0, y0, rx, ry, step, stride) {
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

  function geometry(frames, turn = 0, room = {}) {
    let section = 0;
    const origins = [{ x: 0, y: 0, section }];
    for (let i = 1; i < frames.length; i++) {
      const delta = match(frames[i - 1].sample, frames[i].sample),
        last = origins.at(-1);
      if (delta) origins.push({ x: last.x + delta.x, y: last.y + delta.y, section });
      else origins.push({ x: 0, y: 0, section: ++section });
    }
    const tangents = frames.map((f) => 0.65 * Math.min(1, f.aspect));
    const headings = [0],
      objects = [];
    const deg = 180 / Math.PI;
    for (let i = 1; i < frames.length; i++) {
      const p = origins[i],
        last = origins[i - 1];
      // Convert image motion to a yaw using perspective rather than
      // assuming a portrait and landscape camera cover the same angle.
      const shift = 2 * deg * Math.atan((p.x - last.x) * tangents[i]);
      headings.push(
        headings[i - 1] + (p.section === last.section ? shift : Math.min(85, 360 / (section + 1))),
      );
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
    const physicalWidths = {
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
      const features = f.features.map((o) => ({ ...o, source: i }));
      if (f.acPoint) features.push({ label: 'AC', x: f.acPoint[0], y: f.acPoint[1], size: 0.02 });
      const used = new Set();
      for (const item of features) {
        const angle = headings[i] + Math.atan((item.x - 0.5) * 2 * tangents[i]) * deg;
        const distance = (o) => Math.abs(((o.angle - angle + 5580) % 360) - 180);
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
        } else if (quality > existing.quality) Object.assign(existing, item, { angle, quality });
        used.add(existing);
        existing.sightings++;
        if (item.depth) existing.depths.push(item.depth * Math.hypot(1, (item.x - 0.5) * 2 * tangents[i]));
        if (item.widthHint) existing.widths.push(item.widthHint);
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
      objects.filter((o) => o.label === 'Window').sort((a, b) => b.quality - a.quality)[0]?.angle || 0;
    const median = (a) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
    for (const o of objects) {
      o.angle = (((o.angle - anchor) % 360) + 360) % 360;
      if (physicalWidths[o.label]) {
        const ray = o.angle / deg;
        const dist = median(o.depths);
        if (dist && room.width && room.depth) {
          const radius = dist * Math.hypot(Math.sin(ray) / room.width, Math.cos(ray) / room.depth);
          o.radius = Math.round(100 * Math.min(0.44, Math.max(0.06, radius))) / 100;
        }
        if (o.widths.length) {
          const ratio = median(o.widths) / physicalWidths[o.label];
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
  async function stitch(frames, origins) {
    const xmin = Math.min(...origins.map((p) => p.x)),
      ymin = Math.min(...origins.map((p) => p.y));
    const spanX = Math.max(...origins.map((p) => p.x)) - xmin + 1,
      spanY = Math.max(...origins.map((p) => p.y)) - ymin + 1;
    const aspect = frames[0].aspect;
    const w = Math.floor(Math.min(880, 3600 / spanX, (1100 * aspect) / spanY));
    const h = Math.round(w / aspect);
    const strip = document.createElement('canvas');
    strip.width = Math.ceil(w * spanX);
    strip.height = Math.ceil(h * spanY);
    const ctx = strip.getContext('2d');
    ctx.fillStyle = '#e8e5dd';
    ctx.fillRect(0, 0, strip.width, strip.height);
    const tile = document.createElement('canvas');
    tile.width = w;
    tile.height = h;
    const paint = tile.getContext('2d');
    for (let i = 0; i < frames.length; i++) {
      const img = new Image();
      img.src = frames[i].image;
      await img.decode();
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
      image: strip.toDataURL('image/jpeg', 0.78),
      count: frames.length,
      aspect: strip.width / strip.height,
    };
  }
  async function build(frames, turn = 0, room = {}) {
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
    const views = [];
    for (let i = 0; i < frames.length; i++) {
      const angle = ((headings[i] % 360) + 360) % 360;
      const prior = views.find((v) => Math.abs(((v.angle - angle + 540) % 360) - 180) < 9);
      if (prior) continue;
      const im = new Image();
      im.src = frames[i].image;
      await im.decode();
      const cv = document.createElement('canvas');
      const factor = Math.min(1, 900 / Math.max(im.width, im.height));
      cv.width = Math.round(im.width * factor);
      cv.height = Math.round(im.height * factor);
      cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
      views.push({
        angle,
        tan: tangents[i],
        pitch: offsets[i],
        section: turn ? 0 : origins[i].section,
        aspect: frames[i].aspect,
        image: cv.toDataURL('image/jpeg', 0.7),
        aligned: origins[i].section === 0,
      });
      if (views.length >= 36) break;
    }
    // Preserve surface details from the strongest observation of a wall
    // fixture. Crops never leave the local browser.
    for (const o of objects
      .filter((o) => ['Window', 'TV', 'Door'].includes(o.label) && o.bounds)
      .slice(0, 10)) {
      const im = new Image();
      im.src = frames[o.source].image;
      await im.decode();
      const [l, t, r, b] = o.bounds;
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round((r - l) * im.width));
      cv.height = Math.max(1, Math.round((b - t) * im.height));
      const ratio = Math.min(1, 360 / Math.max(cv.width, cv.height));
      cv.width = Math.max(1, Math.round(cv.width * ratio));
      cv.height = Math.max(1, Math.round(cv.height * ratio));
      cv.getContext('2d').drawImage(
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
      o.image = cv.toDataURL('image/jpeg', 0.74);
    }
    const finishes = {};
    for (const name of ['wall', 'floor']) {
      const samples = frames.map((f) => f.surfacesRGB?.[name]).filter((s) => s && s.area > 0.03);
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
  window.Reconstruction = { sample, match, build, geometry };
})();
