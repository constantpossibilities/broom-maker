// The whole window: a broom in flight through a storm, its name in giant letters behind it.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { dress, show } from "./looks.js";
import { stock } from "./stock.js";
import { Trail } from "./trail.js";
import { Burst } from "./pull.js";
import { MOVES, turnOf } from "/api/moves";                  // the same lines the game runs (parts/client/moves.js)

const SKIES = {                                              // top, middle, horizon, cloud, cloud shade, sun, sun strength, sky light, sun height, clouds overhead
  storm: ["#04060b", "#0c1522", "#2b4152", "#465869", "#0a111b", "#bcd2ff", 2.3, 1.5, .8, 1],
  night: ["#03050c", "#0a1428", "#223a5c", "#2f4460", "#0a1222", "#a9c4ff", 1.8, 1.4, .6, 0],
  dusk: ["#1b2a4a", "#55608a", "#e39a72", "#d79c8c", "#4b4a6c", "#ffbd85", 2.6, .85, .2, 0],
  day: ["#0f4f96", "#3f86c4", "#a9cfe6", "#e8f1f7", "#4f86b4", "#fff0d2", 3, 1, .75, 0],
};
const SPOTS = {                                              // where the camera goes, and what it looks at
  home: [[-3.35, .5, -.95], [0, 0, .12]], busy: [[-2.7, .35, .9], [0, .02, .28]], size: [[-3.1, 1.25, 2.9], [0, 0, .3]], colour: [[-2.3, .55, .55], [0, 0, .28]],
  trail: [[-2.2, .75, -2.7], [0, -.05, 1.1]], pull: [[-4.1, .75, 1.9], [0, .1, .1]], fly: [[-.35, 1.0, 5.0], [0, .1, -.6]], server: [[-3.0, .5, 1.5], [0, 0, .22]], over: [[-3.7, 1.9, 3.7], [0, 0, .3]],
};
const LIMITS = { "to the left": ["x", -.70], "to the right": ["x", .70], up: ["y", .80], down: ["y", -.70], forward: ["z", -1.25], back: ["z", 1.85] };
const still = matchMedia("(prefers-reduced-motion: reduce)");
const ease = (t) => (t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

const SKY = `uniform vec3 top, mid, low, cloud, shade, flashAt; uniform float t, roof, flash; varying vec3 vDir;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
  float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 11.; a *= .5; } return s; }
  void main() { vec3 d = normalize(vDir); float h = d.y, puff = .4; vec3 c = mix(low, mid, smoothstep(-.02, .28, h)); c = mix(c, top, smoothstep(.2, .9, h));
    if (h < 0. || roof > 0.) { float up = step(0., h); vec2 p = d.xz / max(abs(h) + up * .07, .02) * mix(1.1, .8, up) + vec2(up * 7., -t * mix(1., .6, up)); vec2 q = p * .8, bend = vec2(fbm(q + 3.1), fbm(q * 1.1 + 9.7)) * 1.5; float n = fbm(q + bend), m = fbm(q + bend + vec2(.22, .3)); puff = smoothstep(.3, .82, n);
      vec3 k = mix(shade, cloud, clamp(puff * .8 + (n - m) * 2.6 + .2, 0., 1.)); c = h < 0. ? mix(low, k, smoothstep(0., .22, -h)) : mix(c, k * .8, smoothstep(.03, .3, h) * smoothstep(.2, .6, n) * roof); puff = mix(.4, puff, smoothstep(.02, .1, abs(h))); }
    c += vec3(.55, .72, 1.) * flash * (.05 + .8 * exp(-4.2 * distance(d, flashAt))) * (.35 + puff);
    gl_FragColor = vec4(c, 1.); }`;

// Fine lines of rain and wind that run past; the faster the broom, the longer
function rain() {
  const N = 150, g = new THREE.InstancedBufferGeometry(), seed = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) { const a = Math.random() * Math.PI * 2, r = 1.1 + Math.random() ** .6 * 5; seed.set([Math.cos(a) * r, Math.sin(a) * r * .8, Math.random() * 26, .6 + Math.random()], i * 4); }
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setAttribute("seed", new THREE.InstancedBufferAttribute(seed, 4));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = N;
  const m = new THREE.ShaderMaterial({
    uniforms: { run: { value: 0 }, len: { value: .5 }, much: { value: .2 }, tint: { value: new THREE.Color("#a9c6e8") } },
    vertexShader: "attribute vec4 seed; uniform float run, len; varying float v; void main() { vec3 p = vec3(seed.xy, mod(seed.z + run * seed.w, 26.) - 11.); vec4 a = viewMatrix * vec4(p, 1.), b = viewMatrix * vec4(p + vec3(0., -.05, 1.) * len * seed.w, 1.); vec2 s = normalize(b.xy - a.xy + 1e-5); vec4 q = mix(a, b, position.y); q.xy += vec2(-s.y, s.x) * position.x * .0028 * max(1., -q.z * .4); v = position.y * smoothstep(.6, 2.2, -q.z); gl_Position = projectionMatrix * q; }",
    fragmentShader: "uniform float much; uniform vec3 tint; varying float v; void main() { gl_FragColor = vec4(tint, v * (1. - v) * 3. * much); }",
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return mesh;
}

export class View {
  constructor(canvas, lists) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, .05, 900);
    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: .08, enablePan: false, minDistance: 1.1, maxDistance: 9, rotateSpeed: .7 });
    this.controls.addEventListener("start", () => { this.move = null; this.idle = false; });
    this.camera.position.set(...SPOTS.home[0]);
    this.controls.target.set(...SPOTS.home[1]);
    this.idle = true;
    const colour = () => ({ value: new THREE.Color() });
    this.uniforms = { top: colour(), mid: colour(), low: colour(), cloud: colour(), shade: colour(), t: { value: 0 }, roof: { value: 0 }, flash: { value: 0 }, flashAt: { value: new THREE.Vector3(.8, .2, 0) } };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 32), new THREE.ShaderMaterial({ uniforms: this.uniforms, side: THREE.BackSide, depthWrite: false, toneMapped: false, vertexShader: "varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); }", fragmentShader: SKY }));
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -1;
    this.sun = new THREE.DirectionalLight();
    this.rim = new THREE.DirectionalLight(0xffffff, 2.4);
    this.rim.position.set(3, 1.2, 2.4);
    this.strike = new THREE.DirectionalLight(0xbfd6ff, 0);
    this.fly = new THREE.Group();
    this.rain = rain();
    this.scene.add(this.dome, this.sun, this.rim, this.strike, this.fly, this.rain);
    this.trail = new Trail(this.scene, lists);
    this.burst = new Burst(this.scene, lists);
    this.wind = 1;                                           // 0: the broom stands still, as when it is pulled out
    this.letters = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0 }));
    this.letters.renderOrder = 1;
    this.scene.add(this.letters);
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: 4 }));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(8, 8), .55, .55, 1.05));
    this.composer.addPass(new OutputPass());
    this.tail = new THREE.Vector3(0, 0, 1.3);
    this.ahead = 0;                                          // how far the broom is from its place, in metres behind it
    this.past = [];
    this.parts = new Map();
    this.stock = new Map();
    this.boosting = false;
    this.aside = this.asideNow = 0;
    this.sky("storm");
    this.next = 2500;
    new ResizeObserver(() => this.size()).observe(canvas);
    this.size();
    this.last = this.drawn = performance.now();
    this.renderer.setAnimationLoop((now) => this.frame(now));
  }

  size() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.w = w;
    this.h = h;
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 1 ? 54 : 38;
    this.camera.updateProjectionMatrix();
  }

  sky(name) {
    const [top, mid, low, cloud, shade, sun, strength, ambient, height, roof] = SKIES[name];
    this.storm = name === "storm";
    Object.entries({ top, mid, low, cloud, shade }).forEach(([k, v]) => this.uniforms[k].value.set(v));
    this.uniforms.roof.value = roof;
    this.uniforms.flash.value = 0;
    this.sun.color.set(sun);
    this.sun.intensity = strength;
    this.sun.position.set(-3, 5 * height + .6, 1.4);
    this.rim.intensity = name === "day" ? .8 : 2.6;
    this.bright = name === "day" ? .9 : name === "dusk" ? .92 : .85;
    const from = new THREE.PMREMGenerator(this.renderer), s = new THREE.Scene();
    s.add(this.dome.clone());
    this.scene.environment?.dispose();
    this.scene.environment = from.fromScene(s, .02, 1, 900).texture;
    this.scene.environmentIntensity = ambient * 1.5;
    from.dispose();
  }

  accent(hexed) {
    const c = new THREE.Color(hexed), hsl = c.getHSL({});
    if (hsl.l < .35) c.setHSL(hsl.h, hsl.s, .35);
    show.uEdge.value.copy(c);
    this.rim.color.copy(c).lerp(new THREE.Color(1, 1, 1), .25);
  }

  // ---- the name behind the broom
  name(text) {
    const words = text.trim().toUpperCase().replace(/,/g, "") || " ";
    if (words === this.said) return;
    this.said = words;
    let lines = [words];
    if (words.length > 11 && words.includes(" ")) {
      const w = words.split(" "), cuts = w.slice(1).map((_, i) => [w.slice(0, i + 1).join(" "), w.slice(i + 1).join(" ")]);
      lines = cuts.sort((a, b) => Math.max(...a.map((x) => x.length)) - Math.max(...b.map((x) => x.length)))[0];
    }
    const c = document.createElement("canvas"), x = c.getContext("2d"), font = (s) => `700 ${s}px "Bahnschrift Condensed", Bahnschrift, "Arial Narrow", sans-serif`, slant = .16;
    x.font = font(400);
    const wide = Math.max(...lines.map((l) => x.measureText(l).width)), size = Math.min(620, (400 * 1880) / wide), step = size * .82;
    c.width = 2048;
    c.height = Math.ceil(step * lines.length + size * .12);
    x.font = font(size);
    x.textBaseline = "alphabetic";
    const fade = x.createLinearGradient(0, 0, 0, c.height);
    fade.addColorStop(0, "rgba(255,255,255,1)");
    fade.addColorStop(.55, "rgba(255,255,255,.92)");
    fade.addColorStop(1, "rgba(255,255,255,.3)");
    x.fillStyle = fade;
    const full = Math.max(...lines.map((l) => x.measureText(l).width));
    lines.forEach((l, i) => { const y = step * (i + 1) - size * .06; x.setTransform(1, 0, -slant, 1, (2048 - full) / 2 + slant * y * .5, 0); x.fillText(l, i ? full - x.measureText(l).width : 0, y); });
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    this.letters.material.map?.dispose();
    this.letters.material.map = map;
    this.letters.material.needsUpdate = true;
    this.lettersShape = c.height / c.width;
    this.lettersIn = 0;
  }

  // ---- brooms
  async put(group, parts, { swoop = true } = {}) {
    const turn = (this.turn = (this.turn ?? 0) + 1), quick = still.matches;
    if (this.model && swoop && !quick) { this.going = { from: this.ahead, to: -26, long: .5, at: 0, how: (t) => t ** 3 }; this.boosting = true; await new Promise((r) => setTimeout(r, 480)); }
    if (turn !== this.turn) return false;
    this.clear();
    this.parts.clear();
    this.model = group;
    group.traverse((o) => { if (o.isMesh) for (const m of [o.material].flat()) { const id = Number(m.name.match(/part (\d+)/)?.[1] ?? 0), part = parts?.find((p) => p.id === id); if (part) this.parts.set(id, dress(m, part)); } });
    this.fly.add(group);
    this.measure(group, parts);
    show.uScan.value = 0;
    if (swoop && !quick) { this.past.length = 0; this.ahead = 16; this.going = { from: 16, to: 0, long: 1.05, at: 0, how: (t) => 1 - (1 - t) ** 3.4 }; } else { this.ahead = 0; this.going = null; }
    this.boosting = false;
    return true;
  }

  measure(group, parts) {                                    // where the twigs end, whatever was added around them
    const ends = [], p = new THREE.Vector3();
    group.updateMatrixWorld(true);
    group.traverse((o) => {
      if (!o.isMesh || (parts && !parts.find((x) => x.game && o.material.name === `part ${x.id}`))) return;
      const at = o.geometry.attributes.position;
      for (let i = 0; i < at.count; i += 3) { p.fromBufferAttribute(at, i); ends.push([p.x, p.y, p.z]); }
    });
    if (!ends.length) return void this.tail.set(0, 0, 1.2);
    const last = ends.reduce((m, e) => Math.max(m, e[2]), -9), near = ends.filter((e) => e[2] > last - .22);
    this.tail.set(...[0, 1].map((k) => near.reduce((s, e) => s + e[k], 0) / near.length), last - .16);
  }

  // One of the game's brooms, straight from the game
  async game(item, options) {
    if (!this.stock.has(item)) this.stock.set(item, stock(this.renderer, item));
    const asked = (this.asked = item), group = await this.stock.get(item);
    this.stock.delete(item);
    this.stock.set(item, Promise.resolve(group));            // newest last
    if (this.asked !== asked) return;
    await this.put(group, null, options);
    for (const [old, g] of this.stock) if (this.stock.size > 4 && old !== item) { this.stock.delete(old); g.then((x) => x !== this.model && x.userData.free()).catch(() => {}); }
  }

  async load(url, parts, options) {
    this.asked = url;
    const { scene } = await new GLTFLoader().loadAsync(url);
    scene.userData.free = () => scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); for (const v of Object.values(o.material)) if (v?.isTexture) v.dispose(); o.material.dispose(); } });
    scene.userData.once = true;
    await this.put(scene, parts, options);
  }

  // ---- pulling it out: gone, then the burst, and the move of the broom itself
  pull(choice) {
    if (!this.model || this.going) return;
    this.calm = true;
    this.burst.stop();
    if (choice.away) this.burst.play(choice);
    this.out = { choice, move: still.matches ? MOVES.none : MOVES[choice.move] ?? MOVES.none, age: -.75 };
    this.model.visible = false;
  }
  standStill(on) {
    this.calm = on;
    if (!on) { this.burst.stop(); this.settled(); }
  }
  settled() {
    this.out = null;
    if (!this.model) return;
    this.model.visible = true;
    this.model.position.set(0, 0, 0);
    this.model.quaternion.identity();
    this.model.scale.setScalar(1);
  }
  outNow(dt) {
    const o = this.out, before = o.age;
    o.age += dt;
    if (o.age < 0) return;
    if (before < 0) { this.burst.play(o.choice); o.age = 0; }
    if (o.age >= o.move.seconds) return this.settled();
    const { x = 0, y = 0, z = 0, size = 1, ...turn } = o.move.at(o.age / o.move.seconds), [qx, qy, qz, qw] = turnOf(turn);   // the game: x left, y ahead, z up, centimetres
    this.model.visible = true;
    this.model.position.set(-x, z, -y).multiplyScalar(.01);
    this.model.quaternion.set(qx, -qz, qy, qw);
    this.model.scale.setScalar(size);
  }

  clear() {
    this.settled();
    this.burst.stop();
    this.boxed([]);
    if (!this.model) return;
    this.fly.remove(this.model);
    if (this.model.userData.once) this.model.userData.free();
    this.model = null;
  }

  colours(choices) { for (const [id, p] of this.parts) p.put(choices[id]); }
  hot(id) { for (const [k, p] of this.parts) p.hot(k === id ? 1 : 0); }
  under(x, y) {                                              // which part is under the mouse
    if (!this.model || this.going || this.out) return null;
    const box = this.canvas.getBoundingClientRect(), ray = (this.ray ??= new THREE.Raycaster());
    ray.setFromCamera(new THREE.Vector2(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2), this.camera);
    const hit = ray.intersectObject(this.model, true)[0];
    return hit ? Number([hit.object.material].flat()[0].name.match(/part (\d+)/)?.[1] ?? -1) : null;
  }

  // ---- camera, and the light show
  to(spot, long = 1.1) {
    this.idle = spot === "home";
    const [p, t] = SPOTS[spot], from = { p: this.camera.position.clone(), t: this.controls.target.clone() }, to = { p: new THREE.Vector3(...p), t: new THREE.Vector3(...t) };
    if (still.matches) { this.camera.position.copy(to.p); this.controls.target.copy(to.t); return; }
    this.move = { from, to, at: 0, long };
  }
  scan(on) { this.scanning = on; }
  reveal() { if (!still.matches) { show.uReveal.value = -1.5; this.revealing = true; } }

  lightning(close = false) {
    if (still.matches) return;
    const a = close ? Math.PI * 1.02 : Math.random() * Math.PI * 2, face = new THREE.Vector3().subVectors(this.controls.target, this.camera.position).setY(0).normalize(), side = new THREE.Vector3(-face.z, 0, face.x), off = close ? .25 : (Math.random() - .5) * 1.5;
    const dir = Math.random() < .75 || close ? face.clone().addScaledVector(side, off).normalize() : new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    this.uniforms.flashAt.value.copy(dir).setY(.28).normalize();
    this.strike.position.copy(dir).setY(.6).multiplyScalar(10);
    this.bolt = { age: 0, strong: close ? 1.5 : .6 + Math.random() * .5 };
    if (this.bolts) { this.scene.remove(this.bolts); this.bolts.geometry.dispose(); this.bolts.material.dispose(); this.bolts = null; }
    if (!close && Math.random() < .35) return;                // sometimes only the clouds light up
    const pos = [], index = [], far = close ? 70 : 110, base = dir.clone().multiplyScalar(far), run = (x, y, wide, steps, lean) => {
      for (let i = 0; i <= steps; i++) {
        const w = wide * (1 - i / steps * .7), n = pos.length / 3, c = base.clone().addScaledVector(side, x);
        c.y = y;
        pos.push(c.x - side.x * w, c.y, c.z - side.z * w, c.x + side.x * w, c.y, c.z + side.z * w);
        if (i) index.push(n - 2, n - 1, n, n, n - 1, n + 1);
        if (wide > .15 && i > 2 && Math.random() < .28) { const at = [x, y]; later.push(() => run(...at, wide * .4, 5 + Math.random() * 5 | 0, (Math.random() - .5) * 7)); }
        x += (Math.random() - .5) * 5.5 + lean * .4;
        y -= 2.2 + Math.random() * 2.6;
      }
    }, later = [];
    run(0, 42, .3, 20, 0);
    while (later.length) later.pop()();
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    this.bolts = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 6.5, 10), transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }));
    this.bolts.frustumCulled = false;
    this.scene.add(this.bolts);
  }

  launch() {                                                 // off with a flash, and round again
    if (still.matches) return;
    this.lightning(true);
    this.boosting = true;
    setTimeout(() => { this.going = { from: 0, to: -30, long: .75, at: 0, how: (t) => t ** 3 }; }, 350);
    setTimeout(() => { this.past.length = 0; this.ahead = 18; this.boosting = false; this.going = { from: 18, to: 0, long: 1.3, at: 0, how: (t) => 1 - (1 - t) ** 3.4 }; }, 1500);
  }

  // The room a broom has, with the crossed sides in red
  boxed(over) {
    if (this.box) { this.fly.remove(this.box); this.box.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); this.box = null; }
    if (!over.length) return;
    const g = (this.box = new THREE.Group()), size = new THREE.Vector3(1.4, 1.5, 3.1), mid = new THREE.Vector3(0, .05, .3);
    const lines = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(...size)), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: .4 }));
    lines.position.copy(mid);
    g.add(lines);
    for (const side of new Set(over.map((o) => o.side).filter((k) => LIMITS[k]))) {
      const [axis, at] = LIMITS[side], [w, h] = axis === "x" ? [size.z, size.y] : axis === "y" ? [size.x, size.z] : [size.x, size.y];
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: 0xff3b1f, transparent: true, opacity: .1, side: THREE.DoubleSide, depthWrite: false }));
      wall.add(new THREE.LineSegments(new THREE.EdgesGeometry(wall.geometry), new THREE.LineBasicMaterial({ color: 0xff3a18 })));
      if (axis === "x") wall.rotation.y = Math.PI / 2;
      if (axis === "y") wall.rotation.x = Math.PI / 2;
      wall.position.copy(mid);
      wall.position[axis] = at;
      g.add(wall);
    }
    g.traverse((o) => { o.renderOrder = 4; });
    this.fly.add(g);
  }

  sway(t, to) { return still.matches ? to.set(0, 0, 0) : to.set(Math.sin(t * .7) * .05, Math.sin(t * 1.3) * .035 + Math.sin(t * .53) * .02, 0); }
  was(ago) {                                                 // how far ahead the broom was a moment ago
    if (ago <= 0 || this.past.length < 2) return this.ahead;
    const want = this.clock - ago;
    for (let i = this.past.length - 1; i > 0; i--) if (this.past[i - 1][0] <= want) { const [a, x] = this.past[i - 1], [b, y] = this.past[i]; return x + (y - x) * Math.min(1, (want - a) / Math.max(1e-6, b - a)); }
    return this.past[0][1];
  }

  frame(ms) {
    if (document.hidden) { this.last = ms; return; }
    if (!document.hasFocus() && ms - this.drawn < 90) return;  // somebody works in Blender: leave the graphics card to them
    if (ms - this.drawn < 14) return;                        // 60 pictures a second are enough
    this.drawn = ms;
    const dt = Math.min(.1, (ms - this.last) / 1000), t = (this.clock = ms / 1000), { trail, camera, controls, uniforms } = this, slow = still.matches;
    this.last = ms;
    trail.boost += ((this.boosting ? 1 : 0) - trail.boost) * Math.min(1, dt * (this.boosting ? 7 : 2));
    this.wind += ((this.calm ? .06 : 1) - this.wind) * Math.min(1, dt * 3);
    const fast = (slow ? 0 : 1) * (1 + trail.boost * 2.2) * this.wind;
    uniforms.t.value += dt * .35 * fast;
    this.rain.material.uniforms.run.value += dt * 26 * fast;
    this.rain.material.uniforms.len.value = .35 + trail.boost * 1.5;
    this.rain.material.uniforms.much.value = (this.storm ? .4 : .16) + trail.boost * .5;
    // where the broom is
    if (this.going) { const g = this.going; g.at += dt; const k = Math.min(1, g.at / g.long); this.ahead = g.from + (g.to - g.from) * g.how(k); if (k === 1) this.going = null; }
    this.past.push([t, this.ahead]);
    while (this.past.length > 160) this.past.shift();
    if (this.out) this.outNow(dt);
    this.sway(t, this.fly.position);
    this.fly.position.z = this.ahead;
    if (!slow) this.fly.rotation.set(Math.sin(t * 1.3 + 1) * .012 - Math.max(-.12, Math.min(.12, this.ahead * .012)), 0, Math.sin(t * .7 + 1.2) * .05 + this.ahead * .03);
    show.uTime.value = t;
    show.uScan.value += ((this.scanning ? 1 : 0) - show.uScan.value) * Math.min(1, dt * 4);
    if (this.revealing) { show.uReveal.value += dt * 2.1; if (show.uReveal.value > 2.6) { show.uReveal.value = 99; this.revealing = false; } }
    const p = new THREE.Vector3();
    trail.group.visible = Boolean(this.model) && !this.box && show.uScan.value < .5 && !this.revealing && !this.calm;
    this.burst.update(dt, t, camera, this.fly.position);
    trail.update(dt, t, camera, (ago, to) => { to.copy(this.tail).add(this.sway(t - ago, p)); to.z += this.was(ago); return to; });
    // the camera
    if (this.move) { const m = this.move; m.at += dt; const k = ease(Math.min(1, m.at / m.long)); camera.position.lerpVectors(m.from.p, m.to.p, k); controls.target.lerpVectors(m.from.t, m.to.t, k); if (m.at >= m.long) this.move = null; } else if (this.idle && !slow) {
      const [q] = SPOTS.home;
      camera.position.x += (q[0] + Math.sin(t * .17) * .25 - camera.position.x) * dt * .6;
      camera.position.y += (q[1] + Math.sin(t * .23) * .28 - camera.position.y) * dt * .6;
      camera.position.z += (q[2] + Math.sin(t * .13) * .55 - camera.position.z) * dt * .6;
    }
    controls.update();
    this.asideNow += (this.aside - this.asideNow) * Math.min(1, dt * 6);
    camera.setViewOffset(this.w, this.h, this.asideNow / 2, this.drop ?? 0, this.w, this.h);
    // the letters stand behind the broom, wherever one looks from
    const { letters } = this, eye = new THREE.Vector3().subVectors(controls.target, camera.position), near = eye.length();
    eye.normalize();
    const depth = near + 3.4, high = 2 * depth * Math.tan((camera.fov * Math.PI) / 360), room = high * ((this.w - this.asideNow) / this.h) * .9, tall = Math.min(room * (this.lettersShape ?? .3), high * .5);
    this.lettersIn = Math.min(1, (this.lettersIn ?? 0) + dt * 1.8);
    const come = 1 - (1 - this.lettersIn) ** 3, right = new THREE.Vector3().crossVectors(eye, camera.up).normalize();
    letters.position.copy(camera.position).addScaledVector(eye, depth).addScaledVector(new THREE.Vector3().crossVectors(right, eye), high * (.18 - (this.drop ?? 0) / this.h)).addScaledVector(right, (1 - come) * 1.6);
    letters.quaternion.copy(camera.quaternion);
    letters.scale.set(tall / (this.lettersShape ?? .3), tall, 1);
    letters.material.opacity += ((this.quiet ? .1 : 1) * come * (this.box ? .15 : 1) - letters.material.opacity) * Math.min(1, dt * 6);
    // weather
    if (this.storm && !slow && (this.next -= dt * 1000) < 0) { this.lightning(); this.next = 5000 + Math.random() * 7000; }
    let flash = 0;
    if (this.bolt) {
      const b = this.bolt;
      b.age += dt;
      flash = b.age > .9 ? 0 : b.strong * (b.age < .07 ? 1 : b.age < .13 ? .25 : b.age < .2 ? .85 : .85 * Math.exp(-(b.age - .2) * 6));
      if (this.bolts) { this.bolts.visible = b.age < .42; this.bolts.material.opacity = Math.min(1, flash * 1.4); }
      if (b.age > .9) this.bolt = null;
    }
    uniforms.flash.value = flash;
    this.strike.intensity = flash * 4;
    letters.material.color.setScalar(this.bright + flash * .35);
    this.composer.render(dt);
  }

  // A picture shows the broom alone, from the side, on nothing. Two of them are made: for the list along the bottom of the window, and for the list in the game.
  studio(model, aspect) {
    const s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, aspect, .05, 50);
    s.add(new THREE.HemisphereLight(0xdfe9ff, 0x6a5442, 2.2));
    for (const [x, y, z, i] of [[-3, 5, 2, 3.2], [4, 2, -3, 1.4]]) { const l = new THREE.DirectionalLight(0xffffff, i); l.position.set(x, y, z); s.add(l); }
    s.add(model);
    model.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(model), mid = b.getCenter(new THREE.Vector3()), size = b.getSize(new THREE.Vector3());
    const far = Math.max(size.z * .5 / (aspect * .87), size.y * .58, .39) / Math.tan((13 * Math.PI) / 180) + size.x * .5;
    cam.position.set(mid.x - far * .93, mid.y + far * .3, mid.z + far * .22);
    cam.lookAt(mid);
    return [s, cam];
  }
  bare(draw) {                                               // without the line that runs over a broom as it appears
    const before = [show.uReveal.value, show.uScan.value];
    [show.uReveal.value, show.uScan.value] = [99, 0];
    try { draw(); } finally { [show.uReveal.value, show.uScan.value] = before; }
  }

  async small(item, width = 480, height = 320) {
    const { renderer: r } = this, model = await stock(r, item), kind = { type: THREE.HalfFloatType, samples: 4 };
    const raw = new THREE.WebGLRenderTarget(width, height, kind), out = new THREE.WebGLRenderTarget(width, height), pass = new OutputPass(), data = new Uint8Array(width * height * 4);
    const target = r.getRenderTarget(), colour = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha();
    this.bare(() => { r.setRenderTarget(raw); r.setClearColor(0, 0); r.clear(); r.render(...this.studio(model, width / height)); });
    pass.render(r, out, raw);
    r.readRenderTargetPixels(out, 0, 0, width, height, data);
    r.setRenderTarget(target);
    r.setClearColor(colour, alpha);
    for (const x of [raw, out, pass]) x.dispose();
    model.userData.free();
    const c = Object.assign(document.createElement("canvas"), { width, height }), pen = c.getContext("2d"), flipped = pen.createImageData(width, height);
    for (let y = 0; y < height; y++) flipped.data.set(data.subarray((height - 1 - y) * width * 4, (height - y) * width * 4), y * width * 4);
    pen.putImageData(flipped, 0, 0);
    return c.toDataURL("image/webp", .9);
  }

  async shot(width = 720, height = 405) {
    const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }), { model } = this;
    r.setSize(width, height, false);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    this.settled();
    this.hot(null);
    this.bare(() => r.render(...this.studio(model, width / height)));
    const url = r.domElement.toDataURL("image/webp", .9);
    this.fly.add(model);
    r.dispose();
    r.forceContextLoss();
    return url;
  }
}
