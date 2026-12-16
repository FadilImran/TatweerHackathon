(function () {
  'use strict';
  const T = typeof module === 'undefined' ? window.Thermal : require('./thermal');
  const P = typeof module === 'undefined' ? window.Planning : require('./planning');
  const directions = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];
  function layout(entries, field = 'plan') {
    const spaces = [],
      links = [];
    for (const [index, entry] of entries.entries()) {
      const r = entry[field],
        odd = r.facing % 2;
      const room = {
        i: index,
        r,
        w: odd ? r.depth : r.width,
        d: odd ? r.width : r.depth,
        x: 0,
        z: 0,
        shared: [0, 0, 0, 0],
        partitionWatts: 0,
        openings: [],
      };
      if (index) {
        const prev = entries[index - 1],
          prior = spaces[index - 1];
        const exit = prev.reconstruction?.objects
          .filter((o) => o.label === 'Door')
          .sort((a, b) => b.source - a.source)[0];
        const heading = exit?.angle ?? prev.reconstruction?.views.at(-1)?.angle;
        const preferred =
          entry.side ?? (heading == null ? 1 : (Math.round(heading / 90) + prior.r.facing) % 4);
        let placed = false;
        for (const from of [...spaces].reverse()) {
          for (const k of [0, 1, 3, 2]) {
            const side = (preferred + k) % 4,
              [dx, dz] = directions[side];
            const x = from.x + (dx * (from.w + room.w)) / 2,
              z = from.z + (dz * (from.d + room.d)) / 2;
            if (
              spaces.some(
                (a) =>
                  Math.abs(x - a.x) < (a.w + room.w) / 2 - 0.001 &&
                  Math.abs(z - a.z) < (a.d + room.d) / 2 - 0.001,
              )
            )
              continue;
            room.x = x;
            room.z = z;
            room.side = side;
            room.parent = from.i;
            room.inferred = entry.side === undefined && heading != null && k === 0 && from === prior;
            const span = dx ? Math.min(from.d, room.d) : Math.min(from.w, room.w);
            const offset =
              exit && room.inferred
                ? Math.max(-0.34, Math.min(0.34, (exit.x ?? 0.5) - 0.5)) * Math.max(0, span - 1)
                : 0;
            const door = {
              a: from.i,
              b: index,
              x: from.x + (dx * from.w) / 2 - dz * offset,
              z: from.z + (dz * from.d) / 2 + dx * offset,
              width: Math.min(1, span * 0.82),
              side,
            };
            links.push(door);
            from.openings.push({ ...door, other: index });
            room.openings.push({ ...door, side: (side + 2) % 4, other: from.i });
            placed = true;
            break;
          }
          if (placed) break;
        }
      }
      // Count every common wall once, including neighbours added later.
      for (const a of spaces) {
        const dx = room.x - a.x,
          dz = room.z - a.z;
        const overlapX =
          Math.min(room.x + room.w / 2, a.x + a.w / 2) - Math.max(room.x - room.w / 2, a.x - a.w / 2);
        const overlapZ =
          Math.min(room.z + room.d / 2, a.z + a.d / 2) - Math.max(room.z - room.d / 2, a.z - a.d / 2);
        const span = Math.abs(overlapX) < 0.001 ? overlapZ : Math.abs(overlapZ) < 0.001 ? overlapX : 0;
        if (span <= 0.001) continue;
        const side = overlapX < 0.001 ? (dx > 0 ? 1 : 3) : dz > 0 ? 2 : 0;
        const area = span * Math.min(r.height, a.r.height);
        a.shared[(side - a.r.facing + 4) % 4] += area;
        room.shared[(side + 2 - r.facing + 4) % 4] += area;
        const flow = 1.6 * area * (r.temp - a.r.temp);
        a.partitionWatts += flow;
        room.partitionWatts -= flow;
      }
      spaces.push(room);
    }
    return { spaces, links };
  }
  function evaluate(entries, field, city) {
    const { spaces, links } = layout(entries, field);
    const plans = spaces.map(({ r, shared, partitionWatts }) =>
      T.evaluate({ ...r, shared, partitionWatts }, city),
    );
    return { spaces, links, plans, total: P.sumStats(plans) };
  }
  function draw(target, model, entries, fmt, esc) {
    const { spaces, links } = model;
    const minX = Math.min(...spaces.map((a) => a.x - a.w / 2)),
      maxX = Math.max(...spaces.map((a) => a.x + a.w / 2));
    const minZ = Math.min(...spaces.map((a) => a.z - a.d / 2)),
      maxZ = Math.max(...spaces.map((a) => a.z + a.d / 2));
    const cx = (maxX + minX) / 2,
      cz = (maxZ + minZ) / 2;
    const w = maxX - minX,
      d = maxZ - minZ;
    target.innerHTML = `<div class="row"><h2>Whole-house twin</h2><button class="btn" id="walk-home">Walk inside</button></div>
      <p class="sub">Doorways and camera headings suggest room connections. Adjust each direction below. Shared walls exchange heat according to the temperature difference.</p>
      <div class="house-frame"><div id="home-view"></div><div id="walk-label"></div></div>
      <div class="home-nav">${spaces.map((a) => `<button class="btn" data-enter="${a.i}">${esc(a.r.name)}</button>`).join('')}</div>
      <div class="house-details"><svg viewBox="${minX - 0.3} ${minZ - 0.3} ${w + 0.6} ${d + 0.6}" role="img" aria-label="Connected floor plan">
      ${spaces.map((a) => `<rect x="${a.x - a.w / 2}" y="${a.z - a.d / 2}" width="${a.w}" height="${a.d}" fill="#f6e6c9" stroke="#234e43" stroke-width=".065"/><text x="${a.x}" y="${a.z}" text-anchor="middle" font-size="${Math.min(0.5, a.w / (a.r.name.length * 0.62 + 2))}">${a.i + 1} ${esc(a.r.name)}</text>`).join('')}
      ${links.map((l) => `<rect x="${l.x - (l.side % 2 ? 0.09 : l.width / 2)}" y="${l.z - (l.side % 2 ? l.width / 2 : 0.09)}" width="${l.side % 2 ? 0.18 : l.width}" height="${l.side % 2 ? l.width : 0.18}" fill="#dd9641"/>`).join('')}</svg>
      <div>${spaces
        .slice(1)
        .map(
          (s) =>
            `<label class="field">${s.i + 1}. ${esc(s.r.name)} ← ${esc(spaces[s.parent].r.name)} ${s.inferred ? '· scan' : '· layout'}<select data-room-side="${s.i}">${T.directions.map((name, j) => `<option value="${j}" ${s.side === j ? 'selected' : ''}>${name}</option>`).join('')}</select></label>`,
        )
        .join('')}</div></div>
      <p>${fmt(spaces.reduce((s, a) => s + a.shared.reduce((x, y) => x + y, 0), 0) / 2, 1)} m² shared walls · ${fmt(model.total.energy)} kWh/year</p>`;
    const V = window.THREE,
      view = target.querySelector('#home-view');
    let renderer;
    try {
      renderer = new V.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      view.textContent = '3D needs WebGL. Use the floor plan below.';
      return () => {};
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
    view.append(renderer.domElement);
    const scene = new V.Scene(),
      cam = new V.PerspectiveCamera(51, 1, 0.03, 1000);
    scene.add(new V.HemisphereLight(0xfff6e4, 0xb79d80, 2.5));
    const sun = new V.DirectionalLight(0xffffff, 1.7);
    sun.position.set(-3, 7, 5);
    scene.add(sun);
    const walls = [];
    function cube(x, y, z, b, h, depth, color) {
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
        function wall(lo, hi, base, height) {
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
        let size = {
          Bed: [1.7, 0.55, 2],
          Table: [1.1, 0.6, 0.7],
          Desk: [1.3, 0.78, 0.7],
          Chair: [0.6, 0.85, 0.6],
          Sofa: [2.1, 0.86, 0.84],
          Plant: [0.4, 1, 0.4],
          Wardrobe: [1.2, 2, 0.6],
          Fridge: [0.7, 1.8, 0.7],
        }[o.label];
        if (!size) continue;
        size = size.map((n) => n * (o.scale || 1));
        const angle = (o.angle * Math.PI) / 180,
          rot = (a.r.facing * Math.PI) / 2;
        const [u, v] = o.position || [
          Math.sin(angle) * (o.radius ?? 0.3),
          -Math.cos(angle) * (o.radius ?? 0.3),
        ];
        const bounded = (n, span, s) =>
          Math.sign(n) * Math.min(Math.abs(n * span), Math.max(0, (span - s) / 2 - 0.05));
        const m = cube(
          a.x + bounded(u * Math.cos(rot) - v * Math.sin(rot), a.w, size[0]),
          size[1] / 2,
          a.z + bounded(u * Math.sin(rot) + v * Math.cos(rot), a.d, size[2]),
          ...size,
          o.color ?? 0xb98158,
        );
        m.rotation.y = -rot - (Math.round(o.angle / 90) * Math.PI) / 2;
      }
    }
    let yaw = 0,
      pitch = 0,
      index = -1,
      last,
      frame;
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
    function enter(next) {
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
      target.querySelector('#walk-home').textContent = index < 0 ? 'Walk inside' : 'Overview';
      const label = target.querySelector('#walk-label');
      label.innerHTML =
        index < 0
          ? 'Drag to orbit'
          : `<strong>${esc(room.r.name)}</strong> ${room.openings.map((o) => `<button data-enter="${o.other}">→ ${esc(spaces[o.other].r.name)}</button>`).join('')}`;
      if (!room) {
        yaw = 0.35;
        render();
        return;
      }
      const focus = door
        ? { x: room.x - door.x, z: room.z - door.z }
        : { x: room.openings[0].x - room.x, z: room.openings[0].z - room.z };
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
      function walk(now) {
        const t = Math.min(1, (now - time) / 1150);
        if (t < 0.5) cam.position.lerpVectors(start, middle, t * 2);
        else cam.position.lerpVectors(middle, end, t * 2 - 1);
        render();
        if (t < 1) frame = requestAnimationFrame(walk);
      }
      frame = requestAnimationFrame(walk);
    }
    target.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.id === 'walk-home') enter(index < 0 ? 0 : -1);
      if (b.dataset.enter !== undefined) enter(+b.dataset.enter);
    };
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
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      scene.traverse((m) => {
        m.geometry?.dispose();
        m.material?.dispose();
      });
      renderer.dispose();
      target.onclick = null;
    };
  }
  const api = { layout, evaluate, draw };
  if (typeof module !== 'undefined') module.exports = api;
  else window.House = api;
})();
