// 3D embers rising from the oven in the hero photo. Fast scrolling fans the fire. Nothing is drawn once the hero is off screen.
import * as THREE from "./vendor/three.js";

const canvas = document.querySelector("[data-3d]");
if (canvas) start(canvas);

function start(canvas) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: "low-power" });
  } catch {
    canvas.remove(); // no WebGL: the photo alone still works
    return;
  }
  const hero = canvas.parentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const narrow = matchMedia("(max-width: 760px)").matches;
  const perf3d = window.perf3d;
  renderer.setPixelRatio(perf3d.dpr());

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 60);
  camera.position.set(0, 0, 9);

  const N = narrow ? 220 : 620;
  const pos = new Float32Array(N * 3), seed = new Float32Array(N), size = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = (Math.random() - 0.35) * (narrow ? 9 : 18); // a little more on the oven side
    pos[i * 3 + 1] = (Math.random() - 0.5) * 12;
    pos[i * 3 + 2] = -6 + Math.random() * 11;
    seed[i] = Math.random();
    size[i] = 0.7 + Math.random() ** 4 * 5;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
  geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  geo.setDrawRange(0, perf3d.count(N)); // light mode draws a share of the embers

  const uniforms = { uTime: { value: 0 }, uLift: { value: 0 }, uPixel: { value: renderer.getPixelRatio() }, uWind: { value: new THREE.Vector2() } };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime; uniform float uLift; uniform float uPixel; uniform vec2 uWind;
      attribute float aSeed; attribute float aSize;
      varying float vHeat; varying float vFade;
      void main() {
        vec3 p = position;
        float speed = 0.3 + aSeed * 0.9;
        float y = mod(p.y + 6.0 + uLift * speed, 12.0) - 6.0;
        float life = (y + 6.0) / 12.0;
        p.y = y;
        p.x += sin(uTime * 0.8 + aSeed * 40.0) * 0.35 * life + uWind.x * life * 1.6;
        p.z += cos(uTime * 0.6 + aSeed * 30.0) * 0.25;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uPixel * (62.0 / -mv.z) * (1.0 - life * 0.5);
        vHeat = 1.0 - life;
        vFade = smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.7, 1.0, life));
        vFade *= 0.55 + 0.45 * sin(uTime * 6.0 + aSeed * 100.0);
      }`,
    fragmentShader: /* glsl */ `
      varying float vHeat; varying float vFade;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d);
        vec3 col = mix(vec3(1.0, 0.3, 0.07), vec3(1.0, 0.85, 0.5), vHeat);
        gl_FragColor = vec4(col, pow(a, 1.6) * vFade * 1.25);
      }`,
  });
  scene.add(new THREE.Points(geo, mat));

  const resize = () => {
    const w = hero.clientWidth, h = hero.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(hero);
  resize();
  perf3d.onLite(() => { renderer.setPixelRatio(1); uniforms.uPixel.value = 1; geo.setDrawRange(0, perf3d.count(N)); resize(); });

  const pointer = new THREE.Vector2();
  addEventListener("pointermove", e => pointer.set(e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5), { passive: true });

  let last = performance.now(), lift = 0;
  const pace = reduce ? 0.55 : 1; // calmer, not frozen, with reduced motion
  const frame = now => {
    const dt = Math.min(0.05, (now - last) / 1000) * pace;
    last = now;
    const s = window.scroll3d || { velocity: 0 };
    lift += dt * (1 + Math.min(4, Math.abs(s.velocity) * 0.06)); // scrolling fans the fire
    uniforms.uTime.value += dt;
    uniforms.uLift.value = lift;
    uniforms.uWind.value.x += (pointer.x - uniforms.uWind.value.x) * 0.03;
    camera.position.x += (pointer.x * 1.2 - camera.position.x) * 0.04;
    camera.position.y += (-pointer.y * 0.6 - camera.position.y) * 0.04;
    camera.lookAt(1, 0, 0);
    renderer.render(scene, camera);
  };
  new IntersectionObserver(([e]) => {
    last = performance.now();
    renderer.setAnimationLoop(e.isIntersecting ? frame : null);
  }).observe(hero);
}
