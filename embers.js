// 3D embers rising from the oven over the hero photo (Three.js, one draw call).
import * as THREE from "three";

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
  const host = canvas.parentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const narrow = matchMedia("(max-width: 760px)").matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 60);
  camera.position.set(0, 0, 9);

  // particles live in a box biased to the right, where the oven and pizza are
  const N = narrow ? 320 : 900;
  const pos = new Float32Array(N * 3), seed = new Float32Array(N), size = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = narrow ? (Math.random() - 0.5) * 8 : -2 + Math.random() * 10;
    pos[i * 3 + 1] = (Math.random() - 0.5) * 10;
    pos[i * 3 + 2] = -6 + Math.random() * 11;   // some embers drift right past the camera
    seed[i] = Math.random();
    size[i] = 0.7 + Math.random() ** 4 * 5;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
  geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));

  const uniforms = { uTime: { value: 0 }, uPixel: { value: renderer.getPixelRatio() }, uWind: { value: new THREE.Vector2() } };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime; uniform float uPixel; uniform vec2 uWind;
      attribute float aSeed; attribute float aSize;
      varying float vHeat; varying float vFade;
      void main() {
        vec3 p = position;
        float speed = 0.3 + aSeed * 0.9;
        float y = mod(p.y + 5.0 + uTime * speed, 10.0) - 5.0;   // rise, then start again below
        float life = (y + 5.0) / 10.0;
        p.y = y;
        p.x += sin(uTime * 0.8 + aSeed * 40.0) * 0.35 * life + uWind.x * life * 1.6;
        p.z += cos(uTime * 0.6 + aSeed * 30.0) * 0.25;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uPixel * (62.0 / -mv.z) * (1.0 - life * 0.5);
        vHeat = 1.0 - life;
        vFade = smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.7, 1.0, life));
        vFade *= 0.55 + 0.45 * sin(uTime * 6.0 + aSeed * 100.0);   // flicker
      }`,
    fragmentShader: /* glsl */ `
      varying float vHeat; varying float vFade;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d);
        vec3 col = mix(vec3(1.0, 0.3, 0.07), vec3(1.0, 0.85, 0.5), vHeat);   // cools from gold to red as it rises
        gl_FragColor = vec4(col, pow(a, 1.6) * vFade * 1.25);
      }`,
  });
  scene.add(new THREE.Points(geo, mat));

  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(host);
  resize();

  const pointer = new THREE.Vector2();
  if (!reduce) addEventListener("pointermove", e => pointer.set(e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5), { passive: true });

  const t0 = performance.now();
  const frame = () => {
    uniforms.uTime.value = (performance.now() - t0) / 1000;
    uniforms.uWind.value.x += (pointer.x - uniforms.uWind.value.x) * 0.03;
    camera.position.x += (pointer.x * 1.2 - camera.position.x) * 0.04;   // parallax gives the depth away
    camera.position.y += (-pointer.y * 0.6 - camera.position.y) * 0.04;
    camera.lookAt(1.5, 0, 0);
    renderer.render(scene, camera);
  };
  if (reduce) { uniforms.uTime.value = 7; camera.lookAt(1.5, 0, 0); renderer.render(scene, camera); return; }
  // only animate while the hero is on screen
  new IntersectionObserver(([e]) => renderer.setAnimationLoop(e.isIntersecting ? frame : null)).observe(host);
}
