// The trail as the page shows it: the same amounts, sizes and lifetimes as the game's effect (engine/trails.js sends the list), drawn with shapes of our own.
// The broom hangs still here and the air runs past it, along +z.
import * as THREE from "three";

const STEPS = 48, MOST = 260, WIND = 25;                     // metres a second
const COLOUR = new THREE.Color();

// ---------------------------------------------------------------- the band
export const NOISE = `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
  float fbm(vec2 p) { return noise(p) * .55 + noise(p * 2.1 + 7.) * .3 + noise(p * 4.3 + 3.) * .15; }`;
const LOOKS = {
  light: "float side = 1. - abs(v * 2. - 1.); float a = smoothstep(0., .9, side) * (.75 + .25 * noise(vec2(along * 1.5 - t * 9., 1.)));",
  magic: "float w = fbm(vec2(along * 1.3 - t * 8., v * 2.5)); float side = 1. - abs(v * 2. - 1. + (w - .5) * .9); float a = smoothstep(.25, .95, side) * smoothstep(.2, .75, w) * 1.5;",
  smoke: "float w = fbm(vec2(along * 1.1 - t * 6., v * 1.8)); float side = 1. - abs(v * 2. - 1.); float a = smoothstep(0., .7, side) * smoothstep(.22, .7, w + side * .18);",
  flame: "float w = fbm(vec2(along * 1.9 - t * 14., v * 2.6)); float side = 1. - abs(v * 2. - 1.); float a = smoothstep(0., .45, side + w * 1.5 - .95 - age * .5) * (.5 + w) * 1.7;",
};

function band() {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(STEPS * 6), at = new Float32Array(STEPS * 6), index = [];
  for (let i = 0; i < STEPS; i++) {
    for (const s of [0, 1]) at.set([i / (STEPS - 1), s, 0], (i * 2 + s) * 3);
    if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
  }
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute("at", new THREE.BufferAttribute(at, 3));
  g.setIndex(index);
  const materials = {};
  for (const kind of Object.keys(LOOKS)) materials[kind] = new THREE.ShaderMaterial({
    uniforms: { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, t: { value: 0 }, len: { value: 1 }, solid: { value: 1 } },
    vertexShader: "attribute vec3 at; varying vec2 vAt; void main() { vAt = at.xy; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }",
    fragmentShader: `uniform vec3 a, b; uniform float t, len, solid; varying vec2 vAt; ${NOISE}
      void main() { float age = vAt.x, v = vAt.y, along = age * len; ${LOOKS[kind].replace("float a =", "float body =")}
        float fade = age < .12 ? mix(.7, .4, age / .12) : age < .3 ? mix(.4, .5, (age - .12) / .18) : mix(.5, 0., (age - .3) / .7);
        gl_FragColor = vec4(mix(a, b, age), clamp(body, 0., 1.) * fade * solid); }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: true,
  });
  const mesh = new THREE.Mesh(g, materials.light);
  mesh.frustumCulled = false;
  return { mesh, materials, pos };
}

const WIDTHS = [[0, .1], [.04, .3], [.18, .36], [.45, 1], [1, .35]];
const between = (stops, t) => { let i = 1; while (i < stops.length - 1 && t > stops[i][0]) i++; const [a, p] = stops[i - 1], [b, q] = stops[i]; return p + (q - p) * Math.max(0, Math.min(1, (t - a) / (b - a))); };

// ---------------------------------------------------------------- the pieces
function leaf() {
  const s = new THREE.Shape();
  s.moveTo(0, -.5); s.bezierCurveTo(.42, -.25, .4, .2, 0, .5); s.bezierCurveTo(-.4, .2, -.42, -.25, 0, -.5);
  const g = new THREE.ShapeGeometry(s, 6), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.abs(p.getX(i)) * .35 + p.getY(i) ** 2 * .3);
  g.computeVertexNormals();
  return g;
}
function page() {
  const g = new THREE.PlaneGeometry(.72, 1, 8, 3), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 4.2) * .12);
  g.computeVertexNormals();
  return g;
}
function moth() {
  const s = new THREE.Shape();
  s.moveTo(0, .1); s.bezierCurveTo(.3, .5, .75, .42, .62, .08); s.bezierCurveTo(.55, -.05, .3, -.05, .34, -.16); s.bezierCurveTo(.3, -.42, .06, -.36, 0, -.1);
  const a = new THREE.ShapeGeometry(s, 5), b = a.clone().scale(-1, 1, 1), n = a.attributes.position.count, pos = new Float32Array(n * 6);
  pos.set(a.attributes.position.array); pos.set(b.attributes.position.array, n * 3);
  for (let i = 0; i < n * 2; i++) pos[i * 3 + 2] = Math.abs(pos[i * 3]) * .5;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex([...a.index.array, ...[...a.index.array].map((v) => v + n)]);
  g.computeVertexNormals();
  return g;
}
const both = THREE.DoubleSide;
// unit: centimetres one step of the game's size stands for
export const PIECES = {
  coins: { unit: 3.4, geometry: () => new THREE.CylinderGeometry(.5, .5, .09, 18).rotateX(Math.PI / 2), material: () => new THREE.MeshStandardMaterial({ color: 0xf0b93a, metalness: 1, roughness: .28, emissive: 0x7a4d08, emissiveIntensity: .5 }) },
  leaves: { unit: 1, geometry: leaf, material: () => new THREE.MeshStandardMaterial({ roughness: .7, side: both }), tint: () => COLOUR.setHSL(.03 + Math.random() * .08, .85, .3 + Math.random() * .2) },
  pages: { unit: 170, geometry: page, material: () => new THREE.MeshStandardMaterial({ color: 0xe9ddc0, roughness: .85, side: both }) },
  moths: { unit: 7, geometry: moth, material: () => new THREE.MeshStandardMaterial({ color: 0x3b3320, emissive: 0xffd98a, emissiveIntensity: 1.6, side: both }) },
  bubbles: { unit: 100, geometry: () => new THREE.SphereGeometry(.5, 20, 14), material: () => new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .02, metalness: 0, transparent: true, opacity: .28, iridescence: 1, iridescenceIOR: 1.4, depthWrite: false }) },
};

// Points of light, drawn out along the way they fly: `way` for each of them
export function points() {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const make = (n) => new THREE.InstancedBufferAttribute(new Float32Array(MOST * n), n).setUsage(THREE.DynamicDrawUsage);
  const at = make(4), more = make(2), way = make(3);         // place and width; length and strength; which way
  for (let i = 0; i < MOST; i++) way.setXYZ(i, 0, 0, 1);
  g.setAttribute("at", at);
  g.setAttribute("more", more);
  g.setAttribute("way", way);
  const material = new THREE.ShaderMaterial({
    uniforms: { a: { value: new THREE.Color() }, b: { value: new THREE.Color() } },
    vertexShader: `attribute vec4 at; attribute vec2 more; attribute vec3 way; varying vec2 vUv; varying float vOn;
      void main() { vUv = position.xy; vOn = more.y; vec4 p = viewMatrix * vec4(at.xyz, 1.); vec2 d = (viewMatrix * vec4(way, 0.)).xy; float l = length(d); d = l > .05 ? d / l : vec2(0., 1.);
        float len = mix(at.w, more.x, min(1., l * 1.4)); p.xy += d * position.y * len + vec2(d.y, -d.x) * position.x * at.w; gl_Position = projectionMatrix * p; }`,
    fragmentShader: "uniform vec3 a, b; varying vec2 vUv; varying float vOn; void main() { float r = length(vUv); float s = exp(-r * r * 5.) * step(r, 1.); gl_FragColor = vec4(mix(b, a, vOn), s * vOn); }",
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return { mesh, material, at, more, way, g };
}

// ----------------------------------------------------------------
export class Trail {
  constructor(scene, lists) {
    this.lists = lists;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.bands = [0, 1, 2].map(() => band());
    this.bands.forEach((b) => this.group.add(b.mesh));
    this.points = points();
    this.group.add(this.points.mesh);
    this.solid = {};
    this.alive = [];
    this.owed = 0;
    this.boost = 0;
    this.choice = {};
  }

  set(choice) {
    if (choice.bits !== this.choice.bits) { this.alive = []; this.owed = 0; }
    this.choice = { ...choice };
    const piece = PIECES[choice.bits];
    if (piece && !this.solid[choice.bits]) {
      const m = new THREE.InstancedMesh(piece.geometry(), piece.material(), MOST);
      m.frustumCulled = false;
      if (piece.tint) for (let i = 0; i < MOST; i++) m.setColorAt(i, piece.tint());
      this.solid[choice.bits] = m;
      this.group.add(m);
    }
  }

  born(kind, tail) {
    const lerp = ([a, b], t) => a + (b - a) * t, dice = Math.random(), ball = new THREE.Vector3().randomDirection(), r = Math.cbrt(Math.random());
    return {
      dice, age: 0, life: lerp(kind.life, Math.random()), p: ball.clone().multiplyScalar((kind.around ?? 16) * r / 100).add(tail), size: lerp(kind.size, dice) / 100, long: (kind.long?.[0] ?? 3) + (kind.long?.[1] ?? 1.5) * dice,
      v: new THREE.Vector3().randomDirection().multiplyScalar(((kind.push ?? 70) * (.4 + Math.random() * .8)) / 100).add(new THREE.Vector3(0, (kind.rise ?? 0) / 100, 0)), carried: .93,
      turn: (Math.random() < .5 ? -1 : 1) * Math.PI * 2 * (kind.spin?.[1] ?? 0), begin: Math.random() * Math.PI * (kind.spin?.[2] ?? 0),
    };
  }

  // path(seconds ago) gives where the tail was. A tail that jumped away takes the band with it
  update(dt, now, camera, path) {
    const c = this.choice, R = this.lists.ribbons[c.ribbon], B = this.lists.bits[c.bits], glow = c.glow ?? 1, boost = this.boost;
    // the bands: one while cruising, a bigger one and two at the sides in a boost
    this.bands.forEach(({ mesh, materials, pos }, i) => {
      mesh.visible = Boolean(R) && (i === 0 || boost > .02);
      mesh.renderOrder = 2;
      if (!mesh.visible) return;
      const m = (mesh.material = materials[c.ribbon]), side = [0, .48, -.48][i], size = i ? .5 * boost : 1 + .3 * boost, tail = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3(), out = new THREE.Vector3(), look = new THREE.Vector3();
      const dark = new THREE.Color(c.colour).getHSL({}).l < .08;
      m.blending = c.ribbon === "smoke" || dark ? THREE.NormalBlending : THREE.AdditiveBlending;
      m.uniforms.a.value.set(c.colour).multiplyScalar(c.ribbon === "smoke" ? 1.1 : dark ? .4 : 1.6 * glow);
      m.uniforms.b.value.set(c.fade).multiplyScalar(c.ribbon === "smoke" ? .9 : dark ? .4 : .9 * glow);
      m.uniforms.t.value = now;
      m.uniforms.len.value = R.life * WIND;
      m.uniforms.solid.value = (dark ? 1.6 : 1.25) * (i ? boost : 1);
      const place = (age, to) => { path(age * R.life, tail); return to.set(tail.x + side, tail.y + Math.sin(now * 2 - age * 9 + i) * .1 * age, tail.z + age * R.life * WIND); };
      for (let k = 0; k < STEPS; k++) {
        const age = (k / (STEPS - 1)) ** 1.5;
        place(age, p);
        place(age + .01, q).sub(p);
        out.crossVectors(q, look.subVectors(camera.position, p)).normalize().multiplyScalar((R.width / 100) * (c.width ?? 1) * between(WIDTHS, age) * size * .5);
        pos.set([p.x - out.x, p.y - out.y, p.z - out.z, p.x + out.x, p.y + out.y, p.z + out.z], k * 6);
        const at = mesh.geometry.attributes.at.array;
        at[k * 6] = at[k * 6 + 3] = age;
      }
      mesh.geometry.attributes.position.needsUpdate = true;
      mesh.geometry.attributes.at.needsUpdate = true;
    });
    // the bits
    for (const [name, m] of Object.entries(this.solid)) m.visible = name === c.bits;
    this.points.mesh.visible = Boolean(B?.glow);
    if (!B) return;
    const kind = { ...B.both, ...(boost > .5 ? B.fast : B.calm) }, tail = path(0, new THREE.Vector3());
    this.owed += kind.rate * (c.amount ?? 1) * dt;
    while (this.owed > 1) { this.owed--; if (this.alive.length < MOST) this.alive.push(this.born(kind, tail)); }
    const down = ((kind.lift ?? kind.fall ?? 0) / 100), noise = kind.noise ?? .3, drag = kind.drag ?? [.5, 1.4], wind = WIND * (1 + boost * .6);
    this.alive = this.alive.filter((x) => (x.age += dt) < x.life);
    for (const x of this.alive) {
      const k = Math.exp(-(drag[0] + (drag[1] - drag[0]) * (x.age / x.life)) * dt);
      x.carried *= k;
      x.v.multiplyScalar(k);
      x.v.y += down * dt * 2;
      x.p.addScaledVector(x.v, dt);
      x.p.x += Math.sin(now * 3.1 + x.dice * 40) * noise * dt;
      x.p.y += Math.cos(now * 2.7 + x.dice * 70) * noise * dt;
      x.p.z += wind * (1 - x.carried) * dt;
    }
    if (B.glow) {
      const { at, more, material, g } = this.points;
      material.uniforms.a.value.set(c.bitsColour).multiplyScalar(5 * glow);
      material.uniforms.b.value.set(c.bitsColour).multiplyScalar(2 * glow);
      this.alive.forEach((x, i) => {
        const s = x.age / x.life, on = s < .06 ? s / .06 : s < .6 ? 1 - .2 * (s - .06) / .54 : .8 * (1 - (s - .6) / .4);
        at.setXYZW(i, x.p.x, x.p.y, x.p.z, x.size * .5);              // half: the quad goes both ways
        more.setXY(i, x.size * .5 * x.long, on);
      });
      g.instanceCount = this.alive.length;
      at.needsUpdate = more.needsUpdate = true;
      return;
    }
    const m = this.solid[c.bits], piece = PIECES[c.bits], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), axis = new THREE.Vector3(...(kind.spin?.[0] ?? [0, 0, 1])).normalize(), S = new THREE.Vector3();
    this.alive.forEach((x, i) => {
      const grow = Math.min(1, .25 + x.age * 8) * Math.min(1, (x.life - x.age) * 6 / x.life), s = x.size * piece.unit * grow;
      Q.setFromAxisAngle(axis, x.begin + x.turn * x.age);
      S.setScalar(s);
      if (c.bits === "moths") S.x *= .35 + .65 * Math.abs(Math.sin(now * 14 + x.dice * 50));
      m.setMatrixAt(i, M.compose(x.p, Q, S));
    });
    m.count = this.alive.length;
    m.instanceMatrix.needsUpdate = true;
  }
}
