// 3D pizza for "build your own": picked toppings fall onto the dough, removed ones fly off. The pizza turns slowly
// and can be dragged round. Renders only while the section is on screen. The page script owns the order state and
// tells this file about it through window.pizzaTops and the "pizza:tops" / "pizza:added" events.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

// small seeded random, so every topping lands in the same nice spread each time
function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }
const hash = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 2147483647, 7) || 1;

function tex(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function start(canvas) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  } catch {
    // no WebGL: a photo stands in; the topping buttons, price and cart still work
    const img = new Image();
    img.src = "https://images.unsplash.com/photo-1604068549290-dea0e4a305ca?w=900&h=900&fit=crop&q=75&auto=format";
    img.alt = "";
    canvas.closest("[data-stage]")?.classList.add("flat");
    canvas.replaceWith(img);
    return;
  }
  const perf3d = window.perf3d;
  renderer.setPixelRatio(perf3d.dpr());
  renderer.toneMapping = THREE.NeutralToneMapping;
  perf3d.onLite(() => { renderer.setPixelRatio(1); resize(); });

  const scene = new THREE.Scene();
  { const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); }
  scene.environmentIntensity = 0.5;
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 50);
  camera.position.set(0, 3.75, 4.05);
  camera.lookAt(0, -0.15, 0);
  const key = new THREE.DirectionalLight(0xffe2b8, 2.4);
  key.position.set(2.5, 5, 3);
  scene.add(key);
  const oven = new THREE.PointLight(0xff5a1f, 22, 9, 2); // the wood oven glowing off to one side
  oven.position.set(-2.6, 0.9, -1.2);
  scene.add(oven);

  // slate board and a soft shadow
  const board = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.84, 0.08, 96), new THREE.MeshStandardMaterial({ color: 0x2a1512, roughness: 0.92 }));
  board.position.y = -0.04;
  scene.add(board);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(5, 5), new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false,
    map: tex(256, 256, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0.55, "rgba(0,0,0,.55)"); r.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = r; g.fillRect(0, 0, w, w); }),
  }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -0.09;
  scene.add(shadow);

  const pizza = new THREE.Group();
  scene.add(pizza);

  // dough: a lathe profile with the puffy cornicione, charred "leopard" spots on the rim
  const prof = [new THREE.Vector2(0, 0), new THREE.Vector2(1.5, 0)];
  for (let i = 0; i <= 16; i++) {
    const a = Math.PI * (i / 16);
    prof.push(new THREE.Vector2(1.34 + Math.cos(a) * 0.16, 0.062 * (i / 16) + Math.sin(a) * 0.19));
  }
  prof.push(new THREE.Vector2(0, 0.062));
  // raw and baked versions: the oven swaps them while the pizza is hidden under the dome
  const doughTex = baked => tex(1024, 256, (g, w, h) => {
    const lin = g.createLinearGradient(0, 0, 0, h);
    const c = baked ? ["#e2b87e", "#b96f2e", "#a65d24", "#d6a466"] : ["#f0d3a2", "#d99a55", "#c98443", "#e6c08a"];
    c.forEach((col, i) => lin.addColorStop([0, 0.35, 0.6, 1][i], col));
    g.fillStyle = lin; g.fillRect(0, 0, w, h);
    const r = rng(11);
    for (let i = 0; i < (baked ? 520 : 260); i++) { // leopard spots, densest on top of the rim
      const y = h * (0.15 + r() * 0.55), s = (1.5 + r() ** 2 * 9) * (baked ? 1.3 : 1);
      g.fillStyle = `rgba(${40 + r() * 30},${18 + r() * 10},8,${0.45 + r() * 0.5})`;
      g.beginPath(); g.ellipse(r() * w, y, s * 1.6, s, 0, 0, Math.PI * 2); g.fill();
    }
    for (let i = 0; i < 400; i++) { g.fillStyle = "rgba(255,245,225,.35)"; g.fillRect(r() * w, r() * h, 1.5, 1.5); } // flour
  });
  const dough = { raw: doughTex(false), baked: doughTex(true) };
  const doughMat = new THREE.MeshStandardMaterial({ map: dough.raw, roughness: 0.82 });
  pizza.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 128), doughMat));

  // the base layer: San Marzano sauce with a wobbly edge, torn fior di latte, a few basil leaves
  const TOP = 0.064;
  const baseTex = baked => tex(1024, 1024, (g, w) => {
    const c = w / 2, r = rng(5);
    g.beginPath();
    for (let i = 0; i <= 90; i++) {
      const a = (i / 90) * Math.PI * 2, rad = c * (0.9 + Math.sin(a * 7) * 0.012 + Math.sin(a * 13 + 1) * 0.01 + r() * 0.01);
      g[i ? "lineTo" : "moveTo"](c + Math.cos(a) * rad, c + Math.sin(a) * rad);
    }
    const sauce = g.createRadialGradient(c, c, 0, c, c, c * 0.92);
    sauce.addColorStop(0, "#c9341f"); sauce.addColorStop(0.8, "#b32716"); sauce.addColorStop(1, "#8f1d10");
    g.fillStyle = sauce; g.fill();
    for (let b = 0; b < 8; b++) { // mozzarella: overlapping soft circles make a torn blob
      const a = (b / 8) * Math.PI * 2 + r(), d = c * (b ? 0.32 + r() * 0.38 : 0), bx = c + Math.cos(a) * d, by = c + Math.sin(a) * d;
      for (let k = 0; k < 6; k++) {
        const x = bx + (r() - 0.5) * 70, y = by + (r() - 0.5) * 70, s = 26 + r() * 34;
        const m = g.createRadialGradient(x, y, 0, x, y, s);
        m.addColorStop(0, "rgba(255,249,236,1)"); m.addColorStop(0.7, "rgba(246,230,200,.95)"); m.addColorStop(1, "rgba(246,230,200,0)");
        g.fillStyle = m; g.beginPath(); g.arc(x, y, s, 0, Math.PI * 2); g.fill();
        if (baked && k % 2) { // melted cheese browns in spots
          const bx2 = x + (r() - 0.5) * s, by2 = y + (r() - 0.5) * s, bs = 6 + r() * 14;
          const br = g.createRadialGradient(bx2, by2, 0, bx2, by2, bs);
          br.addColorStop(0, "rgba(176,104,38,.75)"); br.addColorStop(1, "rgba(176,104,38,0)");
          g.fillStyle = br; g.beginPath(); g.arc(bx2, by2, bs, 0, Math.PI * 2); g.fill();
        }
      }
    }
    for (let l = 0; l < 4; l++) { // basil
      const a = r() * Math.PI * 2, d = c * (0.2 + r() * 0.5);
      g.save(); g.translate(c + Math.cos(a) * d, c + Math.sin(a) * d); g.rotate(r() * Math.PI);
      g.fillStyle = "#2f6e2a"; g.beginPath(); g.ellipse(0, 0, 34, 17, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#5c9a46"; g.lineWidth = 2; g.beginPath(); g.moveTo(-30, 0); g.lineTo(30, 0); g.stroke();
      g.restore();
    }
  });
  const baseMaps = { raw: baseTex(false), baked: baseTex(true) };
  const baseMat = new THREE.MeshStandardMaterial({ map: baseMaps.raw, transparent: true, roughness: 0.5 });
  const base = new THREE.Mesh(new THREE.CircleGeometry(1.2, 96), baseMat);
  let baked = false;
  const setBaked = b => { baked = b; doughMat.map = b ? dough.baked : dough.raw; baseMat.map = b ? baseMaps.baked : baseMaps.raw; };
  base.rotation.x = -Math.PI / 2;
  base.position.y = TOP;
  pizza.add(base);

  // toppings: geometry, material, how many pieces, half-height, spacing
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...o });
  const flat = geo => geo.rotateX(Math.PI / 2);
  const salamiFace = tex(128, 128, (g, w) => {
    g.fillStyle = "#9c1c24"; g.fillRect(0, 0, w, w);
    const r = rng(3);
    for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(255,${200 + r() * 40},${200 + r() * 40},${0.5 + r() * 0.4})`; g.beginPath(); g.arc(r() * w, r() * w, 1.5 + r() * 3.5, 0, 7); g.fill(); }
  });
  const hamTex = tex(256, 64, (g, w, h) => {
    const lin = g.createLinearGradient(0, 0, 0, h);
    lin.addColorStop(0, "#f6e3dc"); lin.addColorStop(0.22, "#e9a7a6"); lin.addColorStop(0.5, "#d4717a"); lin.addColorStop(1, "#c25d68");
    g.fillStyle = lin; g.fillRect(0, 0, w, h);
  });
  const mushroom = new THREE.Shape();
  mushroom.moveTo(-0.035, -0.11); mushroom.lineTo(0.035, -0.11); mushroom.lineTo(0.04, -0.01);
  mushroom.quadraticCurveTo(0.14, -0.02, 0.13, 0.03); mushroom.quadraticCurveTo(0.1, 0.12, 0, 0.12);
  mushroom.quadraticCurveTo(-0.1, 0.12, -0.13, 0.03); mushroom.quadraticCurveTo(-0.14, -0.02, -0.04, -0.01); mushroom.closePath();
  const leaf = new THREE.Shape();
  leaf.moveTo(0, -0.17);
  [[0.05, -0.1, 0.03, -0.05], [0.09, -0.04, 0.05, 0.01], [0.1, 0.03, 0.05, 0.08], [0.045, 0.16, 0, 0.17],
   [-0.045, 0.16, -0.05, 0.08], [-0.1, 0.03, -0.05, 0.01], [-0.09, -0.04, -0.03, -0.05], [-0.05, -0.1, 0, -0.17]].forEach(q => leaf.quadraticCurveTo(...q));
  const bend = (geo, k) => { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + p.getX(i) ** 2 * k); geo.computeVertexNormals(); return geo; };
  const ham = new THREE.PlaneGeometry(0.5, 0.2, 20, 4);
  { const p = ham.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 22) * 0.022 + Math.sin(p.getY(i) * 30) * 0.008); }
  ham.rotateX(-Math.PI / 2); ham.computeVertexNormals();

  const DEFS = {
    salame: { geo: new THREE.CylinderGeometry(0.17, 0.17, 0.024, 32), mat: [std(0x7d1219, { roughness: 0.6 }), std(0xffffff, { map: salamiFace, roughness: 0.42 }), std(0x7d1219)], n: 9, h: 0.012, gap: 0.3 },
    prosciutto: { geo: ham, mat: std(0xffffff, { map: hamTex, roughness: 0.42, side: THREE.DoubleSide }), n: 6, h: 0.03, gap: 0.36, tilt: 0.12 },
    cipolla: { geo: flat(new THREE.TorusGeometry(0.12, 0.011, 6, 36, Math.PI * 1.4)), mat: std(0xb05a8a, { roughness: 0.35 }), n: 8, h: 0.011, gap: 0.24 },
    funghi: { geo: new THREE.ExtrudeGeometry(mushroom, { depth: 0.016, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.005, bevelSegments: 2 }).rotateX(-Math.PI / 2), mat: std(0xdcc6a6, { roughness: 0.75 }), n: 10, h: 0.004, gap: 0.24 },
    olive: { geo: flat(new THREE.TorusGeometry(0.05, 0.026, 12, 24)), mat: std(0x1b1714, { roughness: 0.22 }), n: 12, h: 0.026, gap: 0.17 },
    peperoncino: { geo: flat(new THREE.TorusGeometry(0.045, 0.017, 8, 20)), mat: std(0x3d8b2a, { roughness: 0.3 }), n: 12, h: 0.017, gap: 0.16 },
    pomodorini: { geo: new THREE.SphereGeometry(0.085, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.75, 1), mat: std(0xd42a1c, { roughness: 0.28 }), n: 9, h: 0, gap: 0.24 },
    rucola: { geo: bend(new THREE.ShapeGeometry(leaf, 6).rotateX(-Math.PI / 2), 3), mat: std(0x4f8f2f, { roughness: 0.6, side: THREE.DoubleSide }), n: 14, h: 0.02, gap: 0.2, tilt: 0.25 },
  };
  const ORDER = Object.keys(DEFS); // also the layer order, so flat pieces of different toppings never z-fight

  // where each topping's pieces rest: spread out with a minimum gap, inside the sauce
  const spots = {};
  for (const k of ORDER) {
    const d = DEFS[k], r = rng(hash(k)), out = [];
    for (let tries = 0; out.length < d.n && tries < 600; tries++) {
      const a = r() * Math.PI * 2, rad = Math.sqrt(r()) * 0.98;
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      if (out.every(p => (p.x - x) ** 2 + (p.z - z) ** 2 > d.gap ** 2)) out.push({ x, z, ry: r() * Math.PI * 2, tx: (r() - 0.5) * 2, tz: (r() - 0.5) * 2 });
    }
    spots[k] = out;
  }

  const live = {}; // topping -> pieces on (or falling to) the pizza
  const leaving = [];
  function setTops(list) {
    for (const k of ORDER) {
      const want = list.includes(k);
      if (want && !live[k]) {
        const d = DEFS[k], layer = ORDER.indexOf(k);
        live[k] = spots[k].map((s, i) => {
          const m = new THREE.Mesh(d.geo, d.mat);
          const restY = TOP + d.h + layer * 0.004 + i * 0.0012;
          m.position.set(s.x, restY + 2.2 + Math.random() * 1.4, s.z);
          m.rotation.set(s.tx * 1.2, s.ry, s.tz * 1.2);
          m.visible = false;
          pizza.add(m);
          return { m, s, d, restY, vy: 0, delay: i * 0.045 + Math.random() * 0.12, landed: false };
        });
      } else if (!want && live[k]) {
        live[k].forEach(p => { p.t = 0; p.vy = 2 + Math.random() * 1.5; leaving.push(p); });
        delete live[k];
      }
    }
  }
  setTops(window.pizzaTops || []);
  addEventListener("pizza:tops", e => { setTops(e.detail); if (baked && !bake) setBaked(false); });

  // the wood kiln: a brick dome comes down over the pizza, fire roars in its mouth, embers fly, it lifts off baked
  const bricks = tex(1024, 256, (g, w, h) => {
    g.fillStyle = "#3a1810"; g.fillRect(0, 0, w, h);
    const r = rng(21);
    for (let row = 0, y = 0; y < h; row++, y += 22) {
      for (let x = row % 2 ? -32 : 0; x < w; x += 64) {
        const t = r();
        g.fillStyle = `rgb(${120 + t * 40},${50 + t * 22},${30 + t * 12})`;
        g.fillRect(x + 2, y + 2, 60, 18);
      }
    }
    const soot = g.createLinearGradient(0, 0, 0, h);
    soot.addColorStop(0, "rgba(20,6,4,.55)"); soot.addColorStop(0.5, "rgba(20,6,4,0)");
    g.fillStyle = soot; g.fillRect(0, 0, w, h);
  });
  bricks.wrapS = THREE.RepeatWrapping;
  bricks.repeat.set(4, 1);
  const kiln = new THREE.Group();
  kiln.visible = false;
  scene.add(kiln);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.72, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ map: bricks, roughness: 0.92 }));
  dome.scale.y = 0.66;
  const arch = new THREE.Shape();
  arch.moveTo(-0.62, 0); arch.lineTo(-0.62, 0.14); arch.absarc(0, 0.14, 0.62, Math.PI, 0, true); arch.lineTo(0.62, 0); arch.closePath();
  const fireTex = tex(256, 160, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h * 1.05, 4, w / 2, h * 0.9, w * 0.6);
    gr.addColorStop(0, "#fff4c2"); gr.addColorStop(0.25, "#ffc04a"); gr.addColorStop(0.55, "#ff6a14"); gr.addColorStop(1, "#3a0a02");
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  const mouthMat = new THREE.MeshBasicMaterial({ map: fireTex, color: 0x140402, toneMapped: false });
  const mouthGeo = new THREE.ShapeGeometry(arch, 24);
  { const uv = mouthGeo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + 0.62) / 1.24, uv.getY(i) / 0.76); }
  const mouth = new THREE.Mesh(mouthGeo, mouthMat);
  mouth.position.set(0, 0.01, 1.74); // just in front of the dome wall
  mouth.rotation.x = -0.1;
  const fireLight = new THREE.PointLight(0xff6a1a, 0, 6, 2);
  fireLight.position.set(0, 0.4, 2.1);
  kiln.add(dome, mouth, fireLight);
  // embers out of the mouth
  const EMB = 90, embPos = new Float32Array(EMB * 3), embCol = new Float32Array(EMB * 3), emb = [];
  for (let i = 0; i < EMB; i++) emb.push({ life: 0, v: new THREE.Vector3() });
  const embGeo = new THREE.BufferGeometry();
  embGeo.setAttribute("position", new THREE.BufferAttribute(embPos, 3));
  embGeo.setAttribute("color", new THREE.BufferAttribute(embCol, 3));
  const dot = tex(64, 64, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, "#fff"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
  const embers = new THREE.Points(embGeo, new THREE.PointsMaterial({ size: 0.09, map: dot, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  embers.frustumCulled = false;
  scene.add(embers);
  const ember = new THREE.Color(0xffa040), dark = new THREE.Color(0x140402), flame = new THREE.Color(0xff8a20), hot = new THREE.Color(0xffd27a), white = new THREE.Color(0xffffff);
  let bake = null;

  // turning: slow by itself, faster when dragged, a quick happy spin when added to the cart
  let vel = 0.25, hop = 0, hopV = 0, dragging = false, lastX = 0, lastT = 0;
  addEventListener("pizza:added", () => { if (!bake) bake = { t: 0, swapped: false }; });
  canvas.addEventListener("pointerdown", e => { dragging = true; lastX = e.clientX; lastT = performance.now(); canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", e => {
    if (!dragging) return;
    const now = performance.now(), dx = e.clientX - lastX;
    pizza.rotation.y += dx * 0.012;
    vel = (dx * 0.012) / Math.max(0.008, (now - lastT) / 1000);
    lastX = e.clientX; lastT = now;
  });
  const drop = () => { dragging = false; };
  canvas.addEventListener("pointerup", drop);
  canvas.addEventListener("pointercancel", drop);

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pace = reduce ? 0.6 : 1; // calmer, not frozen, with reduced motion
  let last = performance.now();
  const frame = now => {
    const dt = Math.min(0.05, (now - last) / 1000) * pace;
    last = now;
    if (!dragging) {
      vel += (0.25 - vel) * (1 - Math.exp(-dt * 1.6));
      pizza.rotation.y += vel * dt;
    }
    hopV -= 14 * dt; hop += hopV * dt;
    if (hop < 0) { hop = 0; hopV = Math.abs(hopV) > 1 ? -hopV * 0.3 : 0; }
    pizza.position.y = hop * 0.25;

    if (bake) {
      const t = (bake.t += dt);
      kiln.visible = true;
      const ease = k => 1 - (1 - k) ** 3;
      kiln.position.y = t < 0.5 ? 3.4 * (1 - ease(t / 0.5)) : t < 1.95 ? Math.max(0, Math.sin((t - 0.5) * 18) * 0.04 * Math.max(0, 1 - (t - 0.5) * 5)) : 4.2 * ((t - 1.95) / 0.6) ** 2;
      mouth.visible = kiln.position.y < 0.25; // the mouth only shows once the dome sits on the board
      const fire = Math.min(1, Math.max(0, Math.min((t - 0.45) / 0.25, (2 - t) / 0.3)));
      const flick = 0.72 + 0.28 * Math.sin(t * 41) * Math.sin(t * 23 + 1);
      mouthMat.color.copy(dark).lerp(t % 0.3 < 0.15 ? hot : white, fire * flick);
      fireLight.intensity = 26 * fire * flick;
      if (fire > 0.3) for (let n = 0; n < 3; n++) { // keep a few embers flying
        const e = emb.find(x => x.life <= 0);
        if (!e) break;
        e.life = 0.8 + Math.random() * 0.7;
        e.max = e.life;
        e.p = new THREE.Vector3((Math.random() - 0.5) * 0.9, 0.15 + Math.random() * 0.5, 1.8);
        e.v.set((Math.random() - 0.5) * 1.2, 1.6 + Math.random() * 1.6, 0.6 + Math.random() * 0.9);
      }
      if (!bake.swapped && t > 1.05) { setBaked(true); bake.swapped = true; }
      if (t > 2.55) { bake = null; kiln.visible = false; vel = 6; hopV = 2.2; }
    }
    emb.forEach((e, i) => {
      if (e.life > 0) { e.life -= dt; e.v.y -= 0.6 * dt; e.p.addScaledVector(e.v, dt); }
      const k = Math.max(0, e.life) / (e.max || 1);
      (e.p || new THREE.Vector3(0, -9, 0)).toArray(embPos, i * 3);
      ember.clone().multiplyScalar(k).toArray(embCol, i * 3);
    });
    embGeo.attributes.position.needsUpdate = embGeo.attributes.color.needsUpdate = true;

    for (const k in live) for (const p of live[k]) {
      if (p.landed) continue;
      if ((p.delay -= dt) > 0) continue;
      p.m.visible = true;
      p.vy -= 12 * dt;
      p.m.position.y += p.vy * dt;
      const air = Math.min(1, Math.max(0, (p.m.position.y - p.restY) / 2)); // straightens out as it nears the dough
      const tilt = p.d.tilt || 0;
      p.m.rotation.x = p.s.tx * (1.2 * air + tilt);
      p.m.rotation.z = p.s.tz * (1.2 * air + tilt);
      if (p.m.position.y <= p.restY) {
        p.m.position.y = p.restY;
        if (p.vy < -1.4) p.vy = -p.vy * 0.25; // a small bounce
        else { p.vy = 0; p.landed = true; }
      }
    }
    for (let i = leaving.length - 1; i >= 0; i--) {
      const p = leaving[i];
      p.t += dt;
      p.m.position.y += p.vy * dt;
      p.m.rotation.x += dt * 6 * p.s.tx;
      p.m.scale.setScalar(Math.max(0.001, 1 - p.t / 0.35));
      if (p.t >= 0.35) { p.m.removeFromParent(); leaving.splice(i, 1); }
    }
    renderer.render(scene, camera);
  };
  // render only while the section is on screen
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting) { last = performance.now(); renderer.setAnimationLoop(frame); }
    else renderer.setAnimationLoop(null);
  }).observe(canvas);
}

// started last: the helpers above are consts and must exist first
const canvas = document.querySelector("[data-builder3d]");
if (canvas) start(canvas);
