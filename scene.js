(function () {
  'use strict';
  const T = window.THREE;
  let scene,
    renderer,
    camera,
    container,
    observer,
    spin = 0.69,
    tilt = 0.52,
    scale = 1,
    cutaways = [];
  const materials = new Map();
  const toRad = Math.PI / 180;
  function material(color) {
    if (!materials.has(color)) materials.set(color, new T.MeshStandardMaterial({ color, roughness: 0.85 }));
    return materials.get(color);
  }
  function shape(parent, geo, color, x, y, z) {
    const part = new T.Mesh(geo, material(color));
    part.position.set(x, y, z);
    part.castShadow = true;
    part.receiveShadow = true;
    parent.add(part);
    return part;
  }
  function box(parent, x, y, z, w, h, d, color) {
    return shape(parent, new T.BoxGeometry(w, h, d), color, x, y, z);
  }
  function group(parent, x, y, z, angle = 0) {
    const g = new T.Group();
    g.position.set(x, y, z);
    g.rotation.y = angle;
    parent.add(g);
    return g;
  }
  function tree(parent, x, z, h) {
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
  function glass(parent, x, y, z, w, h, dir) {
    box(parent, x, y, z, w + 0.06, h + 0.06, 0.068, 0x425b5d);
    box(parent, x, y, z + 0.04 * dir, w, h, 0.04, 0x85b5bd);
    box(parent, x, y, z + 0.075 * dir, 0.035, h, 0.02, 0x40575a);
    box(parent, x, y - h / 2, z + 0.07 * dir, w + 0.2, 0.07, 0.15, 0xdcd5c4);
  }
  function addInterior(parent, r, objects) {
    const w = r.width,
      d = r.depth,
      h = r.height;
    box(parent, 0, -0.09, 0, w + 0.28, 0.18, d + 0.28, 0xdac3a7);
    for (let i = 0; i < Math.min(60, Math.floor(w / 0.23)); i++)
      box(parent, -w / 2 + i * 0.23, 0.003, 0, 0.006, 0.005, d, 0xc6ad90);
    const walls = [];
    for (let i = 0; i < 4; i++) {
      const span = i % 2 ? d : w,
        offset = (i % 2 ? w : d) / 2;
      const side = group(parent, 0, 0, 0, (-i * Math.PI) / 2);
      const wall = group(side, 0, 0, -offset);
      box(wall, 0, h / 2, -0.065, span + 0.12, h, 0.13, 0xf6ecdf);
      box(wall, 0, 0.06, 0.012, span, 0.12, 0.024, 0xe2d7c4);
      cutaways.push(wall);
      walls.push({ wall, span });
    }
    const openings = objects.filter((o) => o.label === 'Window');
    if (!openings.length && r.glass > 0) openings.push({ angle: 0 });
    const along = (angle) => {
      const n = Math.round(angle / 90);
      const { wall, span } = walls[n % 4];
      return { wall, span, off: Math.tan((angle - 90 * n) * toRad) * 0.32 * span };
    };
    if (r.glass > 0)
      for (const o of openings) {
        const { wall, span, off } = along(o.angle);
        const width = Math.min(0.84 * span, Math.sqrt((1.35 * r.glass) / openings.length));
        const height = Math.min(0.77 * h, r.glass / openings.length / width);
        const x = T.MathUtils.clamp(off, (-span + width) / 2, (span - width) / 2);
        glass(wall, x, h * 0.54, 0.022, width, height, 1);
        if (r.shade) box(wall, x, h * 0.54 + height / 2 + 0.06, 0, width + 0.24, 0.08, 0.72, 0x9d7d60);
      }
    const counts = {},
      occupied = [];
    for (const o of [...objects].sort((a, b) => b.size - a.size)) {
      const index = counts[o.label] || 0;
      counts[o.label] = index + 1;
      if (index > 1) continue;
      const { wall, span, off } = along(o.angle);
      if (o.label === 'Door') {
        box(wall, off, 1.02, 0.038, Math.min(0.91, span * 0.8), 2.04, 0.06, 0xb38b65);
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
        if (ac) box(wall, off, h * 0.86 - 0.11, 0.23, 0.78, 0.044, 0.015, 0x607577);
        continue;
      }
      const angle = o.angle * toRad;
      const radius = o.label === 'Table' ? 0.1 : 0.34;
      const x = w * radius * Math.sin(angle),
        z = -d * radius * Math.cos(angle);
      const rot = Math.round(o.angle / 90);
      const s = Math.min(1, w / 3, d / 3);
      const size = {
        Bed: [1.73, 2],
        Sofa: [2.15, 0.86],
        Chair: [0.86, 0.86],
        Plant: [0.88, 0.88],
        Table: [1.24, 0.68],
        Desk: [1.24, 0.68],
        Fridge: [1.1, 0.66],
        Wardrobe: [1.1, 0.66],
      }[o.label];
      if (!size) continue;
      const halfW = s * size[rot % 2] * 0.5,
        halfD = s * size[1 - (rot % 2)] * 0.5;
      const limitX = w / 2 - halfW - 0.06,
        limitZ = d / 2 - halfD - 0.06;
      // Find the nearest free patch to each estimated object bearing.
      let best = null,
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
      if (!best) continue;
      occupied.push(best);
      const g = group(parent, best.px, 0, best.pz, (-rot * Math.PI) / 2);
      g.scale.setScalar(s);
      if (o.label === 'Plant') {
        shape(g, new T.CylinderGeometry(0.25, 0.16, 0.38, 16), 0xab7456, 0, 0.19, 0);
        tree(g, 0, 0, 1.28);
      } else if (o.label === 'Sofa' || o.label === 'Chair') {
        const len = o.label === 'Sofa' ? 2.15 : 0.86;
        box(g, 0, 0.26, 0, len, 0.46, 0.85, 0xba8060);
        box(g, 0, 0.64, -0.36, len, 0.45, 0.21, 0xc98d65);
        for (let i of [-1, 1]) {
          box(g, i * (len / 2 - 0.08), 0.5, 0, 0.16, 0.42, 0.86, 0xc88c67);
          box(g, (i * (len - 0.34)) / 4, 0.51, 0.09, (len - 0.37) / 2, 0.13, 0.65, 0xe2ac88);
        }
      } else if (o.label === 'Bed') {
        box(g, 0, 0.25, 0, 1.7, 0.42, 2, 0x966b51);
        box(g, 0, 0.55, 0, 1.7, 0.25, 2, 0xfff8e6);
        box(g, 0, 0.7, 0.43, 1.73, 0.08, 1.14, 0x97b1ab);
        for (const i of [-1, 1]) box(g, i * 0.39, 0.74, -0.61, 0.69, 0.14, 0.4, 0xfffff5);
      } else if (o.label === 'Wardrobe' || o.label === 'Fridge') {
        box(g, 0, 1, 0, 1.1, 2, 0.66, o.label === 'Fridge' ? 0xd6dee0 : 0xb48c68);
      } else if (o.label === 'Desk' || o.label === 'Table') {
        const height = o.label === 'Desk' ? 0.78 : 0.46;
        box(g, 0, height, 0, 1.24, 0.1, 0.68, 0x946440);
        for (const i of [-1, 1]) box(g, 0.51 * i, height / 2, 0, 0.065, height, 0.54, 0x6d5745);
      }
    }
  }
  function addBuilding(parent, b) {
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
      for (let i of [-1, 1]) box(surface, i * (span / 2 - 0.22), h / 2, -0.08, 0.34, h, 0.2, 0xf0e1c9);
    }
    box(house, 0, 0.01, -d / 2 - extent * 0.14, Math.min(w * 0.44, 3), 0.09, extent * 0.28, 0xc8b9a3);
    const treeCount = Math.min(10, Math.round(b.vegetation / 7));
    for (let i = 0; i < treeCount; i++)
      tree(
        house,
        (i % 2 ? 1 : -1) * (w / 2 + extent * 0.17),
        d * (0.4 - Math.floor(i / 2) * 0.2),
        Math.min(4, extent * 0.27),
      );
  }
  function release() {
    observer?.disconnect();
    if (scene)
      scene.traverse((p) => {
        p.geometry?.dispose();
        p.shadow?.dispose();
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
    renderer.setSize(width, height, false);
    const size = scale * Math.max(1, (height / width) * 1.47);
    camera.left = (-size * width) / height;
    camera.right = -camera.left;
    camera.top = size;
    camera.bottom = -size;
    camera.position.set(
      90 * Math.sin(spin) * Math.cos(tilt),
      90 * Math.sin(tilt),
      90 * Math.cos(spin) * Math.cos(tilt),
    );
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    cutaways.forEach((wall, i) => (wall.visible = Math.cos(spin + (i * Math.PI) / 2) > -0.01));
    renderer.render(scene, camera);
  }
  function show(target, params, objects, building = false, reset = false) {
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
    if (reset || !container || container !== target) {
      spin = 0.72;
      tilt = 0.53;
    }
    release();
    container = target;
    target.replaceChildren(renderer.domElement);
    scene = new T.Scene();
    camera = new T.OrthographicCamera(-10, 10, 10, -10, 0.1, 350);
    const model = group(scene, 0, 0, 0);
    if (building) addBuilding(model, params);
    else addInterior(model, params, objects);
    const high = params.height * (building ? params.floors : 1);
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
    let last = null;
    const canvas = renderer.domElement;
    canvas.onpointerdown = (e) => {
      canvas.setPointerCapture(e.pointerId);
      last = [e.clientX, e.clientY];
    };
    canvas.onpointermove = (e) => {
      if (!last) return;
      spin -= (e.clientX - last[0]) * 0.012;
      tilt = T.MathUtils.clamp(tilt + (e.clientY - last[1]) * 0.008, 0.17, 1.38);
      last = [e.clientX, e.clientY];
      draw();
    };
    canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = () => (last = null);
    observer = new ResizeObserver(draw);
    observer.observe(target);
    draw();
  }
  window.ZillScene = {
    show,
    release,
    rotate: (delta) => {
      spin += delta;
      draw();
    },
  };
})();
