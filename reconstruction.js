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
  function geometry(frames) {
    let section = 0;
    const origins = [{ x: 0, y: 0, section }];
    for (let i = 1; i < frames.length; i++) {
      const delta = match(frames[i - 1].sample, frames[i].sample),
        last = origins.at(-1);
      if (delta) origins.push({ x: last.x + delta.x, y: last.y + delta.y, section });
      else origins.push({ x: 0, y: 0, section: ++section });
    }
    // Keep unregistered angles in their own strips. Their relative headings
    // are approximate and spaced in capture order for the cutaway.
    let bearing = 0;
    const objects = [],
      headings = [];
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i],
        pos = origins[i];
      if (i > 0)
        bearing +=
          pos.section === origins[i - 1].section
            ? (pos.x - origins[i - 1].x) * 66
            : Math.min(85, 360 / (section + 1));
      headings.push(bearing);
      const features = f.features.slice();
      if (f.acPoint) features.push({ label: 'AC', x: f.acPoint[0], y: f.acPoint[1], size: 0.02 });
      for (const item of features) {
        const angle = bearing + (Math.atan((item.x - 0.5) * 1.3) * 180) / Math.PI;
        const existing = objects.find(
          (obj) => obj.label === item.label && Math.abs(((obj.angle - angle + 5400 + 180) % 360) - 180) < 38,
        );
        if (!existing) objects.push({ ...item, angle });
        else if (item.size > existing.size) Object.assign(existing, item, { angle });
      }
    }
    const anchor = objects.filter((o) => o.label === 'Window').sort((a, b) => b.size - a.size)[0]?.angle || 0;
    for (const obj of objects) obj.angle = (((obj.angle - anchor) % 360) + 360) % 360;
    return { objects, origins, headings: headings.map((h) => h - anchor), sections: section + 1 };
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
  async function build(frames) {
    const { objects, origins, headings, sections } = geometry(frames);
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
      const prior = views.find((v) => Math.abs(((v.angle - angle + 540) % 360) - 180) < 19);
      if (prior) continue;
      const im = new Image();
      im.src = frames[i].image;
      await im.decode();
      const cv = document.createElement('canvas');
      const factor = Math.min(1, 640 / Math.max(im.width, im.height));
      cv.width = Math.round(im.width * factor);
      cv.height = Math.round(im.height * factor);
      cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
      views.push({
        angle,
        aspect: frames[i].aspect,
        image: cv.toDataURL('image/jpeg', 0.7),
        aligned: origins[i].section === 0,
      });
      if (views.length >= 16) break;
    }
    return { objects, strips, views, count: frames.length, alignedSections: sections };
  }
  window.Reconstruction = { sample, match, build };
})();
