// 3D pizza for "build your own": picked toppings fall onto the dough, removed ones fly off. The pizza turns slowly
// and can be dragged round. Renders only while the section is on screen. The page script owns the order state and
// tells this file about it through window.pizzaTops and the "pizza:tops" / "pizza:added" events.
import * as THREE from "./vendor/three.js";
import { RoomEnvironment, EffectComposer, RenderPass, GTAOPass, UnrealBloomPass, BokehPass, OutputPass } from "./vendor/three.js";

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

async function start(canvas) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  } catch {
    // no WebGL: a photo stands in; the topping buttons, price and cart still work
    const img = new Image();
    img.src = "img/margherita.webp";
    img.alt = "";
    canvas.closest("[data-stage]")?.classList.add("flat");
    canvas.replaceWith(img);
    return;
  }
  const perf3d = window.perf3d;
  // real photos for the sauce, cheese and toppings (cut and graded offline from free Unsplash photos).
  // Whatever doesn't load in time falls back to the painted textures below.
  const NAMES = ["pizza-base", "rilievo", "crosta", "salame", "pomodoro", "funghi", "foglia", "prosciutto"];
  const loadTex = name => new Promise(res => new THREE.TextureLoader().load(`img/tex/${name}.webp`, t => {
    if (name !== "rilievo") t.colorSpace = THREE.SRGBColorSpace; // relief and gloss are data, not colour
    t.anisotropy = 8;
    res(t);
  }, undefined, () => res(null)));
  const got = await Promise.race([Promise.all(NAMES.map(loadTex)), new Promise(res => setTimeout(() => res([]), 6000))]);
  const photo = Object.fromEntries(NAMES.map((n, i) => [n, got[i] || null]));
  renderer.setPixelRatio(perf3d.dpr());
  renderer.toneMapping = THREE.ACESFilmicToneMapping; // film-like: reds stay tomato red instead of turning pink
  renderer.toneMappingExposure = 1.05;
  perf3d.onLite(() => { renderer.setPixelRatio(1); resize(); });

  const scene = new THREE.Scene();
  { const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); }
  scene.environmentIntensity = 0.5;
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 50);
  camera.position.set(0, 3.3, 4.15);
  camera.lookAt(0, -0.08, 0);
  camera.layers.enable(1); // layer 1: steam and sparks, left out of the AO and depth-of-field depth passes
  const fxCam = camera.clone();
  fxCam.layers.set(0);
  // the stage's own gradient, painted into the scene so the post effects work on a solid frame
  scene.background = tex(512, 512, (g, w) => {
    g.setTransform(0.7 * w, 0, 0, 0.6 * w, 0.5 * w, 0.6 * w);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    gr.addColorStop(0, "#7c2a1a"); gr.addColorStop(0.7, "#360f0e"); gr.addColorStop(1, "#1d0707");
    g.fillStyle = gr; g.fillRect(-2, -2, 4, 4);
  });
  // lit like food photos: the main light comes low from behind, so cheese and oil glisten; a soft fill from the front
  const key = new THREE.DirectionalLight(0xffdcb0, 3);
  key.position.set(-2.6, 3.6, -3.2);
  const rim = new THREE.DirectionalLight(0xffe2c4, 1.15);
  rim.position.set(2.2, 3.4, 4);
  scene.add(key, rim);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  key.castShadow = !perf3d.lite;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -1.9, right: 1.9, top: 1.9, bottom: -1.9, near: 2, far: 11 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.015;
  perf3d.onLite(() => { key.castShadow = false; });
  const oven = new THREE.PointLight(0xff8a3c, 12, 9, 2); // the wood oven glowing off to one side
  oven.position.set(-2.6, 0.9, -1.2);
  scene.add(oven);

  const S = perf3d.lite ? 1 : 2; // texture detail: half size on weak devices
  const sm = (lo, hi, x) => { const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo))); return t * t * (3 - 2 * t); };

  // dark walnut board, flour dusted round the pizza, and a soft shadow under it
  const woodTop = tex(512 * S, 512 * S, g => {
    g.scale(S, S);
    g.fillStyle = "#3a2116"; g.fillRect(0, 0, 512, 512);
    const r = rng(7);
    for (let i = 0; i < 140; i++) { // long grain
      const y0 = r() * 512, amp = 2 + r() * 6, f = 0.004 + r() * 0.01;
      g.strokeStyle = r() < 0.6 ? `rgba(18,8,4,${0.18 + r() * 0.25})` : `rgba(110,66,40,${0.12 + r() * 0.2})`;
      g.lineWidth = 0.6 + r() * 2.2;
      g.beginPath();
      for (let x = 0; x <= 512; x += 8) g[x ? "lineTo" : "moveTo"](x, y0 + Math.sin(x * f + i) * amp);
      g.stroke();
    }
    for (let i = 0; i < 1400; i++) {
      const an = r() * 6.283, d = 256 * (0.86 + r() ** 2 * 0.12);
      g.fillStyle = `rgba(245,232,210,${0.06 + r() * 0.2})`;
      g.beginPath(); g.arc(256 + Math.cos(an) * d, 256 + Math.sin(an) * d, 0.4 + r() * 1.3, 0, 7); g.fill();
    }
  });
  const woodSide = new THREE.MeshStandardMaterial({ color: 0x24130c, roughness: 0.8 });
  const board = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.84, 0.08, 96), [woodSide, new THREE.MeshStandardMaterial({ map: woodTop, roughness: 0.78 }), woodSide]);
  board.position.y = -0.04;
  board.receiveShadow = true;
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

  // dough: a lathe profile with the puffy cornicione
  const prof = [new THREE.Vector2(0, 0), new THREE.Vector2(1.5, 0)];
  for (let i = 0; i <= 32; i++) {
    const an = Math.PI * (i / 32);
    prof.push(new THREE.Vector2(1.34 + Math.cos(an) * 0.16, 0.062 * (i / 32) + Math.sin(an) * 0.19));
  }
  prof.push(new THREE.Vector2(0, 0.062));
  // golden crust with charred "leopard" spots on top of the rim; the oven swaps raw for baked under the dome.
  // The texture wraps the whole rim, so it is stretched ~3.4x sideways: spots are drawn 0.3 wide to come out round.
  const doughTex = baked => tex(1024 * S, 256 * S, g => {
    g.scale(S, S);
    const lin = g.createLinearGradient(0, 0, 0, 256);
    (baked
      ? [[0, "#c7814a"], [0.08, "#d9a062"], [0.28, "#cf9150"], [0.42, "#b06f32"], [0.56, "#ad6a2e"], [0.7, "#cf9a5c"], [0.88, "#dfb27a"], [1, "#c99c66"]]
      : [[0, "#d99a5c"], [0.08, "#e6b272"], [0.28, "#dba05e"], [0.42, "#c4823e"], [0.56, "#bf7d3a"], [0.7, "#d9a462"], [0.88, "#e8bf88"], [1, "#d8b07a"]]
    ).forEach(([o, col]) => lin.addColorStop(o, col));
    g.fillStyle = lin; g.fillRect(0, 0, 1024, 256);
    const r = rng(11);
    const spot = (x, y, sz, c0, c1, c2) => {
      for (const dx of x < 40 ? [0, 1024] : x > 984 ? [0, -1024] : [0]) { // across the seam too
        g.save(); g.translate(x + dx, y); g.scale(0.3, 1);
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, sz);
        gr.addColorStop(0, c0); gr.addColorStop(0.5, c1); gr.addColorStop(1, c2);
        g.fillStyle = gr; g.beginPath(); g.arc(0, 0, sz, 0, 7); g.fill(); g.restore();
      }
    };
    for (let i = 0; i < 120; i++) spot(r() * 1024, 256 * (0.2 + r() * 0.55), 14 + r() * 26, "rgba(140,70,24,.4)", "rgba(140,70,24,.18)", "rgba(140,70,24,0)");
    for (let i = 0; i < 4000; i++) { // grain of the dough
      g.fillStyle = r() < 0.5 ? `rgba(120,70,30,${0.04 + r() * 0.08})` : `rgba(255,240,215,${0.05 + r() * 0.1})`;
      g.fillRect(r() * 1024, r() * 256, 1 + r() * 2, 1 + r() * 4);
    }
    for (let i = 0; i < (baked ? 85 : 50); i++) { // char comes in irregular clusters, darkest on top of the rim
      const cx = r() * 1024, cy = 256 * (0.46 + (r() - 0.5) * (r() < 0.75 ? 0.3 : 0.8)), n = 2 + Math.floor(r() * 5);
      spot(cx, cy, 14 + r() * 16, "rgba(110,55,20,.35)", "rgba(130,70,28,.15)", "rgba(130,70,28,0)");
      for (let k = 0; k < n; k++) {
        const a = r() * 0.4 + 0.15;
        spot(cx + (r() - 0.5) * 8, cy + (r() - 0.5) * 26, 2 + r() ** 2 * 11, `rgba(30,14,6,${0.55 + a})`, `rgba(70,34,14,${a + 0.2})`, "rgba(120,62,24,0)");
      }
    }
    g.fillStyle = baked ? "#cf9556" : "#dcaa6c"; // the flat middle is a fan of long triangles: plain colour, or spots smear into streaks
    g.fillRect(0, 0, 1024, 20);
    for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(255,246,228,${0.15 + r() * 0.3})`; g.fillRect(r() * 1024, 256 * (0.6 + r() * 0.4), 1.2, 1.2); } // flour
  });
  if (photo.crosta) { // a real, unrolled crust; mirrored twice round the rim, so the seams close
    photo.crosta.wrapS = THREE.MirroredRepeatWrapping;
    photo.crosta.repeat.x = 2;
  }
  const dough = photo.crosta ? { raw: photo.crosta, baked: photo.crosta } : { raw: doughTex(false), baked: doughTex(true) };
  const doughMat = new THREE.MeshStandardMaterial({ map: dough.raw, color: photo.crosta ? 0xe9bd8c : 0xffffff, roughness: 0.78, envMapIntensity: 0.7 });
  const doughGeo = new THREE.LatheGeometry(prof, perf3d.lite ? 200 : 320);
  { // hand-stretched: the rim swells and dips a little all the way round (whole-number waves, so the seam closes)
    const pos = doughGeo.attributes.position, v = new THREE.Vector3(), r = rng(57);
    const blisters = Array.from({ length: 70 }, () => ({ a: r() * Math.PI * 2, y: 0.11 + r() * 0.13, s: 0.04 + r() * 0.07, amp: 0.006 + r() ** 2 * 0.022 }));
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const rad = Math.hypot(v.x, v.z);
      if (rad < 1.22) continue; // the flat middle stays under the sauce (it poked through in wedges)
      const an = Math.atan2(v.z, v.x);
      let bulge = 0; // air pockets puff the rim out in round bumps
      for (const b of blisters) {
        const da = ((an - b.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI, dy = v.y - b.y;
        bulge += b.amp * Math.exp(-(da * da) / (b.s * b.s) - (dy * dy) / 0.0025);
      }
      const dr = rad - 1.34, dy0 = v.y - 0.05, len = Math.hypot(dr, dy0) || 1, nr = rad + (dr / len) * bulge;
      v.set(v.x * nr / rad, v.y + (dy0 / len) * bulge, v.z * nr / rad);
      const w = 1 + 0.018 * Math.sin(an * 5 + 1.3) + 0.01 * Math.sin(an * 11 + 0.4) + 0.006 * Math.sin(an * 23);
      pos.setXYZ(i, v.x * w, v.y * w ** 2, v.z * w);
    }
    doughGeo.computeVertexNormals();
  }
  const bump = tex(512 * S, 128 * S, g => { // airy, blistered dough
    g.scale(S, S);
    g.fillStyle = "#808080"; g.fillRect(0, 0, 512, 128);
    const r = rng(31);
    for (let i = 0; i < 1400; i++) {
      const v = 70 + r() * 150;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.save(); g.translate(r() * 512, r() * 128); g.scale(0.3, 1); g.beginPath(); g.arc(0, 0, 0.8 + r() * 3, 0, 7); g.fill(); g.restore();
    }
  });
  bump.colorSpace = THREE.NoColorSpace;
  doughMat.bumpMap = bump;
  doughMat.bumpScale = 1.4;
  const crust = new THREE.Mesh(doughGeo, doughMat);
  crust.castShadow = true;
  pizza.add(crust);

  const leafTex = (base, light, vein, veins = true) => { // drawn in the leaf shape's own units (its UVs), +-0.2
    const t = tex(256, 256, g => {
      g.setTransform(256 / 0.4, 0, 0, -256 / 0.4, 128, 128);
      g.fillStyle = base; g.fillRect(-0.2, -0.2, 0.4, 0.4);
      const gr = g.createLinearGradient(-0.09, 0, 0.09, 0);
      gr.addColorStop(0, "rgba(0,0,0,.25)"); gr.addColorStop(0.5, light); gr.addColorStop(1, "rgba(0,0,0,.25)");
      g.fillStyle = gr; g.fillRect(-0.2, -0.2, 0.4, 0.4);
      g.strokeStyle = vein; g.lineWidth = 0.006;
      g.beginPath(); g.moveTo(0, -0.18); g.lineTo(0, 0.18); g.stroke();
      g.lineWidth = 0.0028;
      if (veins) for (let y = -0.13; y < 0.15; y += 0.035) for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(0, y); g.quadraticCurveTo(sx * 0.03, y + 0.02, sx * 0.08, y + 0.05); g.stroke(); }
    });
    t.repeat.set(2.5, 2.5);
    t.offset.set(0.5, 0.5);
    return t;
  };

  // sauce and melted fior di latte are one surface: the cheese pools have real height and the toppings settle on them
  const TOP = 0.064, R = 1.2;
  const F = perf3d.lite ? 256 : 512; // cheese "thickness" field over the square [-R, R] x [-R, R]
  const field = new Float32Array(F * F);
  const baseImg = photo["pizza-base"]?.image;
  if (baseImg) {
    const c = document.createElement("canvas");
    c.width = c.height = F;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(baseImg, 0, 0, F, F);
    const px = g.getImageData(0, 0, F, F).data;
    for (let j = 0; j < F; j++) for (let i = 0; i < F; i++) {
      const k = j * F + i, o = k * 4, mn = Math.min(px[o], px[o + 1], px[o + 2]), mx = Math.max(px[o], px[o + 1], px[o + 2]);
      const rr = Math.hypot(i / (F - 1) * 2 - 1, j / (F - 1) * 2 - 1); // the photo's own crust edge is not cheese
      field[k] = px[o + 3] < 128 ? 0 : sm(120, 190, mn) * (1 - sm(0.4, 0.7, (mx - mn) / (mx || 1))) * (1 - sm(0.84, 0.9, rr)) * 1.25;
    }
    const tmp = new Float32Array(F * F), rb = Math.round(F / 200) + 1; // two box blurs: soft, melted edges
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < F; j++) for (let i = 0; i < F; i++) { let sum = 0, n = 0; for (let d = -rb; d <= rb; d++) { const x = i + d; if (x >= 0 && x < F) { sum += field[j * F + x]; n++; } } tmp[j * F + i] = sum / n; }
      for (let j = 0; j < F; j++) for (let i = 0; i < F; i++) { let sum = 0, n = 0; for (let d = -rb; d <= rb; d++) { const y = j + d; if (y >= 0 && y < F) { sum += tmp[y * F + i]; n++; } } field[j * F + i] = sum / n; }
    }
  } else {
    const r = rng(41), blobs = [];
    for (let i = 0; i < 10; i++) {
      const an = (i / 10) * Math.PI * 2 + r() * 0.5, d = i ? 0.38 + r() * 0.45 : 0.05;
      const cx = Math.cos(an) * d, cz = Math.sin(an) * d;
      for (let k = 0, n = 3 + Math.floor(r() * 3); k < n; k++) blobs.push([cx + (r() - 0.5) * 0.24, cz + (r() - 0.5) * 0.24, 0.075 + r() * 0.07]);
    }
    for (let j = 0; j < F; j++) for (let i = 0; i < F; i++) {
      const x = (i / (F - 1) * 2 - 1) * R, z = (j / (F - 1) * 2 - 1) * R;
      let sum = 0;
      for (const [bx, bz, br] of blobs) { const q = ((x - bx) ** 2 + (z - bz) ** 2) / (br * br); if (q < 9) sum += Math.exp(-q); }
      field[j * F + i] = sum; // overlapping soft blobs merge into round, melted-looking pools
    }
  }
  const fieldAt = (x, z) => {
    const fx = Math.min(F - 1.001, Math.max(0, (x / R + 1) / 2 * (F - 1))), fz = Math.min(F - 1.001, Math.max(0, (z / R + 1) / 2 * (F - 1)));
    const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, o = j * F + i;
    return (field[o] * (1 - tx) + field[o + 1] * tx) * (1 - tz) + (field[o + F] * (1 - tx) + field[o + F + 1] * tx) * tz;
  };
  const CH = 0.05; // cheese at its thickest
  const cheeseH = (x, z) => sm(0.42, 1.05, fieldAt(x, z)) * CH;
  const restOn = (x, z, rad) => Math.max(cheeseH(x, z), cheeseH(x + rad, z), cheeseH(x - rad, z), cheeseH(x, z + rad), cheeseH(x, z - rad));
  const fieldCanvas = px => { // one pixel per field cell
    const c = document.createElement("canvas");
    c.width = c.height = F;
    const g = c.getContext("2d"), img = g.createImageData(F, F);
    for (let k = 0; k < F * F; k++) px(field[k], img.data, k * 4);
    g.putImageData(img, 0, 0);
    return c;
  };
  const cheeseLayer = baked => {
    const thin = baked ? [236, 190, 112] : [242, 214, 150], thick = baked ? [244, 222, 176] : [240, 232, 210], oil = [196, 74, 22];
    return fieldCanvas((f, d, o) => {
      const ca = sm(0.36, 0.48, f), oa = 0.5 * sm(0.29, 0.4, f) * (1 - ca), a = ca + oa * (1 - ca); // cheese over an orange, oily edge
      const t = sm(0.1, 0.8, sm(0.42, 1.05, f));
      for (let ch = 0; ch < 3; ch++) d[o + ch] = a ? ((thin[ch] + (thick[ch] - thin[ch]) * t) * ca + oil[ch] * oa * (1 - ca)) / a : 0;
      d[o + 3] = a * 255;
    });
  };
  const baseTex = baked => tex(1024 * S, 1024 * S, g => {
    g.scale(S, S);
    const c = 512, r = rng(5);
    g.beginPath();
    for (let i = 0; i <= 90; i++) {
      const an = (i / 90) * Math.PI * 2, rad = c * (0.9 + Math.sin(an * 7) * 0.012 + Math.sin(an * 13 + 1) * 0.01 + r() * 0.01);
      g[i ? "lineTo" : "moveTo"](c + Math.cos(an) * rad, c + Math.sin(an) * rad);
    }
    g.save(); g.clip();
    const sauce = g.createRadialGradient(c, c, 0, c, c, c * 0.92);
    sauce.addColorStop(0, baked ? "#a8281a" : "#b52f1c"); sauce.addColorStop(0.78, baked ? "#952116" : "#a3261a"); sauce.addColorStop(1, "#7a1a10");
    g.fillStyle = sauce; g.fillRect(0, 0, 1024, 1024);
    const blob = (x, y, sz, col, al) => { const o = g.createRadialGradient(x, y, 0, x, y, sz); o.addColorStop(0, `rgba(${col},${al})`); o.addColorStop(1, `rgba(${col},0)`); g.fillStyle = o; g.fillRect(x - sz, y - sz, sz * 2, sz * 2); };
    for (let i = 0; i < 70; i++) blob(c + (r() - 0.5) * c * 1.8, c + (r() - 0.5) * c * 1.8, 30 + r() * 90, r() < 0.5 ? "200,64,30" : "105,18,10", 0.28); // thicker and thinner sauce
    for (let i = 0; i < 520; i++) { // tomato pulp and a pinch of oregano
      const x = c + (r() - 0.5) * c * 1.8, y = c + (r() - 0.5) * c * 1.8, herb = r() < 0.18;
      g.fillStyle = herb ? `rgba(${50 + r() * 30},${60 + r() * 30},20,.6)` : r() < 0.5 ? `rgba(${110 + r() * 40},${14 + r() * 12},8,${0.3 + r() * 0.4})` : `rgba(${215 + r() * 30},${70 + r() * 30},40,${0.2 + r() * 0.3})`;
      g.beginPath(); g.ellipse(x, y, herb ? 1 + r() * 2 : 2 + r() * 8, herb ? 0.8 + r() : 1.5 + r() * 4, r() * 3, 0, 7); g.fill();
    }
    for (let i = 0; i < 50; i++) blob(c + (r() - 0.5) * c * 1.5, c + (r() - 0.5) * c * 1.5, 6 + r() * 16, "255,170,70", 0.4); // olive oil
    const edge = g.createRadialGradient(c, c, c * 0.8, c, c, c * 0.93); // sauce thins out over the dough at the edge
    edge.addColorStop(0, "rgba(214,120,62,0)"); edge.addColorStop(1, `rgba(${baked ? "150,50,20" : "214,120,62"},.55)`);
    g.fillStyle = edge; g.fillRect(0, 0, 1024, 1024);
    g.restore();
    g.imageSmoothingQuality = "high";
    g.drawImage(cheeseLayer(baked), 0, 0, 1024, 1024);
    for (let i = 0; i < 1800; i++) { // curd texture in the cheese
      const x = r() * 1024, y = r() * 1024;
      if (fieldAt((x / c - 1) * R, (y / c - 1) * R) < 0.6) continue;
      g.fillStyle = r() < 0.5 ? `rgba(190,160,110,${0.08 + r() * 0.1})` : `rgba(255,252,240,${0.15 + r() * 0.2})`;
      g.beginPath(); g.ellipse(x, y, 2 + r() * 6, 1.5 + r() * 4, r() * 3, 0, 7); g.fill();
    }
    if (baked) for (let i = 0; i < 400; i++) { // browned blisters on top of the cheese
      const x = r() * 1024, y = r() * 1024;
      if (fieldAt((x / c - 1) * R, (y / c - 1) * R) < 0.85) continue;
      const sz = 3 + r() * 9, o = g.createRadialGradient(x, y, 0, x, y, sz);
      o.addColorStop(0, "rgba(120,62,20,.7)"); o.addColorStop(0.5, "rgba(190,120,50,.4)"); o.addColorStop(1, "rgba(220,160,80,0)");
      g.fillStyle = o; g.beginPath(); g.arc(x, y, sz, 0, 7); g.fill();
    }
  });
  const bakedPhoto = img => tex(1024 * S, 1024 * S, g => {
    g.scale(S, S);
    g.drawImage(img, 0, 0, 1024, 1024);
    g.globalCompositeOperation = "source-atop"; // only where the photo is
    g.fillStyle = "rgba(255,160,50,.1)"; g.fillRect(0, 0, 1024, 1024); // a golden, not grey, bake
    const r = rng(9);
    for (let i = 0; i < 300; i++) {
      const x = r() * 1024, y = r() * 1024;
      if (fieldAt((x / 512 - 1) * R, (y / 512 - 1) * R) < 0.9) continue;
      const sz = 3 + r() * 7, o = g.createRadialGradient(x, y, 0, x, y, sz);
      o.addColorStop(0, "rgba(176,104,36,.5)"); o.addColorStop(0.5, "rgba(214,150,64,.25)"); o.addColorStop(1, "rgba(220,160,80,0)");
      g.fillStyle = o; g.beginPath(); g.arc(x, y, sz, 0, 7); g.fill();
    }
  });
  const baseMaps = baseImg ? { raw: photo["pizza-base"], baked: bakedPhoto(baseImg) } : { raw: baseTex(false), baked: baseTex(true) };
  const roughMap = photo.rilievo || new THREE.CanvasTexture(fieldCanvas((f, d, o) => { d[o] = d[o + 1] = d[o + 2] = 255 * (0.44 - 0.2 * sm(0.3, 0.7, f)); d[o + 3] = 255; })); // cheese is shinier than sauce
  const baseMat = new THREE.MeshPhysicalMaterial({ color: 0xe8d2b4, map: baseMaps.raw, roughnessMap: roughMap, roughness: 1, transparent: true, alphaTest: 0.02, clearcoat: 0.3, clearcoatRoughness: 0.22, specularIntensity: 0.6, envMapIntensity: 0.45 });
  const relief = photo.rilievo || tex(1024 * S, 1024 * S, g => {
    g.scale(S, S);
    g.fillStyle = "#808080"; g.fillRect(0, 0, 1024, 1024);
    const r = rng(77);
    for (let i = 0; i < 5000; i++) {
      const v = 80 + r() * 100;
      g.fillStyle = `rgba(${v},${v},${v},.5)`;
      g.beginPath(); g.ellipse(r() * 1024, r() * 1024, 1.5 + r() * 6, 1 + r() * 3.5, r() * 3, 0, 7); g.fill();
    }
  });
  relief.colorSpace = THREE.NoColorSpace;
  baseMat.bumpMap = relief;
  baseMat.bumpScale = photo.rilievo ? 3.5 : 0.7;
  if (baseImg) baseMat.color.set(0xffffff);
  const N = perf3d.lite ? 110 : 200;
  const baseGeo = new THREE.PlaneGeometry(2 * R, 2 * R, N, N).rotateX(-Math.PI / 2);
  {
    const pos = baseGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), rr = Math.hypot(x, z);
      const wave = rr < 1 ? 0.0022 * Math.sin(x * 7.3 + 1) * Math.sin(z * 6.1 + 2) * (1 - rr) : 0; // sauce is never perfectly flat
      pos.setY(i, TOP + 0.002 + wave + cheeseH(x, z));
    }
    baseGeo.computeVertexNormals();
    const idx = baseGeo.index.array, keep = [], out = k => Math.hypot(pos.getX(k), pos.getZ(k)) > R + 0.01;
    for (let t = 0; t < idx.length; t += 3) if (!out(idx[t]) && !out(idx[t + 1]) && !out(idx[t + 2])) keep.push(idx[t], idx[t + 1], idx[t + 2]);
    baseGeo.setIndex(keep);
  }
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.receiveShadow = true;
  pizza.add(base);
  { // basil with real volume, over the flat leaves of the photo: folded along the midrib, tips curling up
    const r = rng(43);
    const LEAVES = [[-0.28, -0.74, 2.2], [0.32, -0.62, 0.9], [-0.03, -0.37, 0.2], [-0.8, -0.1, 1.9], [-0.5, 0.45, 2.5], [0.39, 0.6, 1.4], [0.93, 0.13, 1.7]]; // x, z, turn
    const NU = 14, NW = 10, geos = [0, 1, 2].map(() => {
      const g = new THREE.PlaneGeometry(1, 1, NW, NU), pos = g.attributes.position, k = 0.8 + r() * 0.5, ph = r() * 6.28;
      for (let i = 0; i < pos.count; i++) {
        const w = pos.getX(i) * 2, t = pos.getY(i) + 0.5; // -1..1 across, 0..1 from stem to tip
        const half = 0.105 * Math.sin(Math.PI * t ** 0.72) ** 0.8 * (1 - 0.25 * t);
        const y = 0.045 * k * Math.abs(w) ** 1.4 * Math.sin(Math.PI * t) + 0.075 * k * (t - 0.45) ** 2 * 2 + 0.008 * Math.sin(t * 17 + w * 2 + ph) * Math.abs(w);
        pos.setXYZ(i, w * half, y, (0.5 - t) * 0.38);
      }
      g.computeVertexNormals();
      return g;
    });
    const map = photo.foglia ? photo.foglia.clone() : leafTex("#2c6b24", "rgba(150,210,100,.25)", "rgba(150,205,110,.3)");
    if (photo.foglia) { map.repeat.set(0.8, 1); map.offset.set(0, 0); map.needsUpdate = true; } // its midrib sits 40% across
    else { map.repeat.set(1, 1); map.offset.set(0, 0); }
    const basil = new THREE.MeshPhysicalMaterial({ map, color: new THREE.Color(1, 1.3, 0.6), roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.35, envMapIntensity: 0.5, side: THREE.DoubleSide });
    LEAVES.forEach(([x, z, turn], i) => {
      const m = new THREE.Mesh(geos[i % 3], basil);
      m.position.set(x, TOP + 0.012 + restOn(x, z, 0.08), z);
      m.rotation.set((r() - 0.5) * 0.2, turn, (r() - 0.5) * 0.24);
      m.scale.setScalar(0.85 + r() * 0.35);
      m.castShadow = m.receiveShadow = true;
      pizza.add(m);
    });
  }
  { // beads of olive oil catching the light
    const r = rng(71), n = 60, oil = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 8), new THREE.MeshPhysicalMaterial({ color: 0xd9811c, roughness: 0.06, clearcoat: 1, transparent: true, opacity: 0.5, depthWrite: false }), n), o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const an = r() * 6.283, d = Math.sqrt(r()) * 1.05, x = Math.cos(an) * d, z = Math.sin(an) * d, s = 0.007 + r() ** 3 * 0.024;
      o.position.set(x, TOP + 0.003 + cheeseH(x, z), z);
      o.scale.set(s * (1 + r() * 0.5), s * 0.35, s);
      o.rotation.y = r() * 6.283;
      o.updateMatrix();
      oil.setMatrixAt(i, o.matrix);
    }
    pizza.add(oil);
  }
  let baked = false;
  const setBaked = b => {
    baked = b;
    doughMat.map = b ? dough.baked : dough.raw;
    if (photo.crosta) doughMat.color.set(b ? 0xdda66c : 0xe9bd8c); // a darker gold out of the oven
    baseMat.map = b ? baseMaps.baked : baseMaps.raw; // golden cheese with brown blisters, darker sauce
  };

  // toppings: geometry, material, how many pieces, half-height, spacing
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...o });
  const gloss = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.3, ...o });
  const cup = (geo, k) => { const pos = geo.attributes.position; for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + (pos.getX(i) ** 2 + pos.getZ(i) ** 2) * k); geo.computeVertexNormals(); return geo; };
  const flat = geo => geo.rotateX(Math.PI / 2);
  const salamiFace = tex(256, 256, g => {
    const gr = g.createRadialGradient(128, 128, 20, 128, 128, 128);
    gr.addColorStop(0, "#a3222a"); gr.addColorStop(0.82, "#8a1a20"); gr.addColorStop(0.95, "#5c0e12"); gr.addColorStop(1, "#3e080a");
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    const r = rng(3);
    for (let i = 0; i < 90; i++) { // fat
      const an = r() * 6.28, d = Math.sqrt(r()) * 108;
      g.fillStyle = `rgba(250,${215 + r() * 25},${200 + r() * 25},${0.55 + r() * 0.4})`;
      g.beginPath(); g.ellipse(128 + Math.cos(an) * d, 128 + Math.sin(an) * d, 2 + r() * 5, 1.5 + r() * 3.5, r() * 3, 0, 7); g.fill();
    }
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(40,6,6,${0.25 + r() * 0.3})`; g.beginPath(); g.arc(r() * 256, r() * 256, 0.8 + r() * 1.6, 0, 7); g.fill(); } // pepper
  });
  const tomatoCut = tex(256, 256, g => {
    const flesh = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    flesh.addColorStop(0, "#e0482a"); flesh.addColorStop(0.85, "#d23420"); flesh.addColorStop(1, "#a81a0c");
    g.fillStyle = flesh; g.fillRect(0, 0, 256, 256);
    for (let k = 0; k < 3; k++) { // seed chambers: jelly and seeds
      const an = k * 2.094 + 0.3;
      g.save(); g.translate(128 + Math.cos(an) * 54, 128 + Math.sin(an) * 54); g.rotate(an);
      const gel = g.createRadialGradient(0, 0, 0, 0, 0, 40);
      gel.addColorStop(0, "rgba(255,150,80,.95)"); gel.addColorStop(1, "rgba(240,110,60,.6)");
      g.fillStyle = gel; g.beginPath(); g.ellipse(0, 0, 36, 30, 0, 0, 7); g.fill();
      g.fillStyle = "rgba(250,220,140,.9)";
      for (let n = 0; n < 6; n++) { g.beginPath(); g.ellipse((n % 3 - 1) * 13, (n < 3 ? -1 : 1) * 9, 4.5, 2.6, 0.3, 0, 7); g.fill(); }
      g.restore();
    }
    g.fillStyle = "#e85a34"; g.beginPath(); g.arc(128, 128, 18, 0, 7); g.fill();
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
  const mushTex = tex(256, 256, g => { // drawn in the shape's own units, like the slice's UVs
    g.setTransform(256 / 0.28, 0, 0, -256 / 0.28, 128, 128);
    g.beginPath(); mushroom.getPoints(16).forEach((q, i) => g[i ? "lineTo" : "moveTo"](q.x, q.y)); g.closePath();
    const f = g.createRadialGradient(0, 0, 0, 0, 0, 0.14);
    f.addColorStop(0, "#dcc6a2"); f.addColorStop(0.75, "#c3a47c"); f.addColorStop(1, "#8a6440");
    g.fillStyle = f; g.fill();
    g.save(); g.clip();
    g.strokeStyle = "rgba(120,86,52,.35)"; g.lineWidth = 0.0025;
    for (let k = 0; k <= 24; k++) { const an = Math.PI * (0.05 + 0.9 * k / 24); g.beginPath(); g.moveTo(0, 0.005); g.lineTo(Math.cos(an) * 0.15, 0.005 + Math.sin(an) * 0.13); g.stroke(); } // gills
    g.restore();
    g.strokeStyle = "#6b4a2b"; g.lineWidth = 0.014; g.stroke(); // brown skin round the cap
  });
  mushTex.repeat.set(1 / 0.28, 1 / 0.28);
  mushTex.offset.set(0.5, 0.5);
  if (photo.funghi) { photo.funghi.repeat.set(1 / 0.28, 1 / 0.28); photo.funghi.offset.set(0.5, 0.5); } // cropped to the slice's shape
  if (photo.foglia) { photo.foglia.repeat.set(5, 2.78); photo.foglia.offset.set(0.5, 0.5); } // leaf shape units -> the cropped leaf
  const leaf = new THREE.Shape(); // arugula: long, with deep lobes and a bigger lobe at the tip
  {
    const L = 0.17, side = [];
    for (let k = 0; k <= 40; k++) {
      const t = k / 40, lobe = 0.3 + 0.7 * Math.abs(Math.sin(t * Math.PI * 3.5)) ** 0.6; // a few round lobes
      side.push([0.07 * Math.sin(Math.PI * t) ** 0.7 * lobe * (t > 0.72 ? 1.3 : 1), -L + t * 2 * L]);
    }
    leaf.moveTo(0, -L);
    side.forEach(([x, y]) => leaf.lineTo(x, y));
    side.reverse().forEach(([x, y]) => leaf.lineTo(-x, y));
  }
  const bend = (geo, k) => { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + p.getX(i) ** 2 * k); geo.computeVertexNormals(); return geo; };
  const ham = new THREE.PlaneGeometry(0.5, 0.26, 36, 14); // a paper-thin slice: ragged oval, draped in soft folds
  {
    const p = ham.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / 0.25, w = p.getY(i) / 0.13;
      const half = 0.13 * (1 - Math.abs(u) ** 3) ** 0.45 * (1 + 0.1 * Math.sin(u * 9 + 1) + 0.06 * Math.sin(u * 21 + w));
      const fold = Math.sin(u * 8 + w * 1.6 + 0.8 * Math.sin(w * 2));
      p.setXYZ(i, u * 0.21 + 0.018 * Math.cos(u * 8 + w * 1.6), w * half, 0.03 * fold + 0.012 * Math.sin(u * 19 - w * 4));
    }
  }
  ham.rotateX(-Math.PI / 2); ham.computeVertexNormals();

  const DEFS = {
    salame: { geo: cup(new THREE.CylinderGeometry(0.17, 0.17, 0.024, 40, 1, false), 0.55), mat: [gloss(0x4a0a0e, { roughness: 0.5 }), gloss(0xffffff, { map: photo.salame || salamiFace, roughness: 0.34, clearcoat: 0.6, envMapIntensity: 0.7 }), gloss(0x4a0a0e)], n: 9, h: 0.012, gap: 0.3 },
    prosciutto: { geo: ham, mat: std(0xffffff, { map: photo.prosciutto || hamTex, roughness: 0.42, side: THREE.DoubleSide }), n: 7, h: 0.034, gap: 0.36, tilt: 0.1 },
    cipolla: { geo: flat(new THREE.TorusGeometry(0.12, 0.011, 6, 36, Math.PI * 1.4)), mat: std(0xb05a8a, { roughness: 0.35 }), n: 8, h: 0.011, gap: 0.24 },
    funghi: { geo: new THREE.ExtrudeGeometry(mushroom, { depth: 0.007, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.004, bevelSegments: 2 }).rotateX(-Math.PI / 2), mat: [std(0xffffff, { map: photo.funghi || mushTex, roughness: 0.6 }), std(0x7d5f40, { roughness: 0.8 })], n: 10, h: 0.004, gap: 0.24 },
    olive: { geo: flat(new THREE.TorusGeometry(0.056, 0.03, 14, 28)), mat: gloss(0x2a1a22, { roughness: 0.2, clearcoat: 1 }), n: 12, h: 0.03, gap: 0.17 },
    peperoncino: { geo: flat(new THREE.TorusGeometry(0.045, 0.017, 8, 20)), mat: std(0x3d8b2a, { roughness: 0.3 }), n: 12, h: 0.017, gap: 0.16 },
    pomodorini: { geo: new THREE.CylinderGeometry(0.108, 0.094, 0.045, 32), mat: [gloss(0xc8200f, { roughness: 0.2, clearcoat: 1 }), gloss(0xe8a894, { map: photo.pomodoro || tomatoCut, roughness: 0.3, clearcoat: 0.5, envMapIntensity: 0.6 }), gloss(0xc8200f)], n: 8, h: 0.022, gap: 0.28 },
    rucola: { geo: bend(new THREE.ShapeGeometry(leaf, 6).rotateX(-Math.PI / 2), 3), mat: std(0xffffff, { map: photo.foglia || leafTex("#365f1f", "rgba(120,170,80,.16)", "rgba(160,195,120,.45)", false), roughness: 0.55, side: THREE.DoubleSide }), n: 14, h: 0.02, gap: 0.2, tilt: 0.25 },
  };
  const ORDER = Object.keys(DEFS); // also the layer order, so flat pieces of different toppings never z-fight

  // where each topping's pieces rest: spread out with a minimum gap, inside the sauce
  const spots = {}, taken = [];
  for (const k of ORDER) {
    const d = DEFS[k], r = rng(hash(k)), out = [];
    for (let tries = 0; out.length < d.n && tries < 900; tries++) {
      const a = r() * Math.PI * 2, rad = Math.sqrt(r()) * 0.98;
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      if (tries < 600 && taken.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < 0.024)) continue; // not right on top of another topping, while there is room
      if (out.every(p => (p.x - x) ** 2 + (p.z - z) ** 2 > d.gap ** 2)) out.push({ x, z, ry: r() * Math.PI * 2, tx: (r() - 0.5) * 2, tz: (r() - 0.5) * 2, sc: 0.84 + r() * 0.32 });
    }
    spots[k] = out;
    taken.push(...out);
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
          m.castShadow = true;
          m.scale.setScalar(s.sc);
          const restY = TOP + 0.006 + restOn(s.x, s.z, 0.1) + d.h * s.sc + layer * 0.004 + i * 0.0012; // settles on the melted cheese
          m.position.set(s.x, restY + 2.2 + Math.random() * 1.4, s.z);
          m.rotation.set(s.tx * 1.2, s.ry, s.tz * 1.2);
          m.visible = false;
          pizza.add(m);
          return { m, s, d, restY, vy: 0, delay: i * 0.045 + Math.random() * 0.12 + (bake ? Math.max(0, 2.5 - bake.t) : 0), landed: false }; // in the oven: wait for the dome
        });
      } else if (!want && live[k]) {
        live[k].forEach(p => { p.t = 0; p.vy = 2 + Math.random() * 1.5; leaving.push(p); });
        delete live[k];
      }
    }
  }
  setTops(window.pizzaTops || []);
  addEventListener("pizza:tops", e => { setTops(e.detail); if (bake) bake.dirty = true; else if (baked) setBaked(false); });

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
  for (let i = 0; i < EMB; i++) emb.push({ life: 0, v: new THREE.Vector3(), p: new THREE.Vector3(0, -9, 0) });
  const embGeo = new THREE.BufferGeometry();
  embGeo.setAttribute("position", new THREE.BufferAttribute(embPos, 3));
  embGeo.setAttribute("color", new THREE.BufferAttribute(embCol, 3));
  const dot = tex(64, 64, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, "#fff"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
  const embers = new THREE.Points(embGeo, new THREE.PointsMaterial({ size: 0.09, map: dot, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  embers.frustumCulled = false;
  embers.layers.set(1);
  scene.add(embers);
  const ember = new THREE.Color(0xffa040), dark = new THREE.Color(0x140402), white = new THREE.Color(0xffffff);
  let bake = null;
  const puffTex = tex(128, 128, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, "rgba(255,255,255,.55)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
  const puffs = Array.from({ length: 8 }, () => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, color: 0xffdcc0, transparent: true, depthWrite: false, opacity: 0 }));
    sp.visible = false;
    sp.layers.set(1);
    scene.add(sp);
    return { sp, t: 9, amp: 0 };
  });
  const steam = () => puffs.forEach((p, i) => { p.t = -i * 0.18; p.amp = 0.09; p.x = (Math.random() - 0.5) * 1.6; p.z = (Math.random() - 0.5) * 1.2; });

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

  let post = null;
  if (!perf3d.lite) {
    post = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
    post.addPass(new RenderPass(scene, camera));
    const ao = new GTAOPass(scene, fxCam, 1, 1, undefined, { radius: 0.12, distanceExponent: 1.5, thickness: 0.6, scale: 1.2, samples: 16 });
    ao.blendIntensity = 0.9;
    post.addPass(ao);
    post.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.12, 0.3, 1.4));
    post.addPass(new BokehPass(scene, fxCam, { focus: 5.6, aperture: 0.003, maxblur: 0.004 }));
    post.addPass(new OutputPass());
  }
  perf3d.onLite(() => { post = null; });
  const slow = [];

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    for (const c of [camera, fxCam]) { c.aspect = w / h; c.updateProjectionMatrix(); }
    if (post) { post.setPixelRatio(renderer.getPixelRatio()); post.setSize(w, h); }
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pace = reduce ? 0.6 : 1; // calmer, not frozen, with reduced motion
  let last = performance.now();
  const frame = now => {
    const raw = (now - last) / 1000, dt = Math.min(0.05, raw) * pace;
    if (post && slow.length < 90 && slow.push(raw) === 90 && slow.sort((a, b) => a - b)[45] > 0.028) post = null; // too slow here: plain render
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
      mouthMat.color.copy(dark).lerp(white, fire * flick);
      fireLight.intensity = 26 * fire * flick;
      if (fire > 0.3) for (let n = 0; n < 3; n++) { // keep a few embers flying
        const e = emb.find(x => x.life <= 0);
        if (!e) break;
        e.life = 0.8 + Math.random() * 0.7;
        e.max = e.life;
        e.p.set((Math.random() - 0.5) * 0.9, 0.15 + Math.random() * 0.5, 1.8);
        e.v.set((Math.random() - 0.5) * 1.2, 1.6 + Math.random() * 1.6, 0.6 + Math.random() * 0.9);
      }
      if (!bake.swapped && t > 1.05) { setBaked(true); bake.swapped = true; }
      if (t > 2.55) { if (bake.dirty) setBaked(false); bake = null; kiln.visible = false; vel = 6; hopV = 2.2; steam(); }
    }
    for (const p of puffs) { // steam: rises, widens, fades over ~2.4 s
      p.t += dt;
      let k = p.t / 2.4;
      if (k >= 1) { p.t = -Math.random() * 2.5; p.amp = 0.06; p.x = (Math.random() - 0.5) * 1.4; p.z = (Math.random() - 0.5) * 1; k = p.t / 2.4; }
      p.sp.visible = k > 0 && k < 1;
      if (!p.sp.visible) continue;
      p.sp.position.set(p.x + Math.sin(p.t * 2 + p.x) * 0.15, 0.3 + k * 1.6, p.z);
      p.sp.scale.setScalar(0.5 + k * 1.3);
      p.sp.material.opacity = Math.sin(k * Math.PI) * p.amp;
    }
    if (bake || emb.some(e => e.life > 0)) { // nothing to move or upload while no ember is alive
      emb.forEach((e, i) => {
        if (e.life > 0) { e.life -= dt; e.v.y -= 0.6 * dt; e.p.addScaledVector(e.v, dt); }
        const k = Math.max(0, e.life) / (e.max || 1);
        e.p.toArray(embPos, i * 3);
        embCol[i * 3] = ember.r * k; embCol[i * 3 + 1] = ember.g * k; embCol[i * 3 + 2] = ember.b * k;
      });
      embGeo.attributes.position.needsUpdate = embGeo.attributes.color.needsUpdate = true;
    }

    for (const k in live) for (const p of live[k]) {
      if (p.landed) continue;
      if ((p.delay -= dt) > 0) continue;
      p.m.visible = true;
      p.vy -= 12 * dt;
      p.m.position.y += p.vy * dt;
      const air = Math.min(1, Math.max(0, (p.m.position.y - p.restY) / 2)); // straightens out as it nears the dough
      const tilt = p.d.tilt || 0.05;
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
      p.m.scale.setScalar(Math.max(0.001, 1 - p.t / 0.35) * p.s.sc);
      if (p.t >= 0.35) { p.m.removeFromParent(); leaving.splice(i, 1); }
    }
    if (post) post.render(dt); else renderer.render(scene, camera);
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
