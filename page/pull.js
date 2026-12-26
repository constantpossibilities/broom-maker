// The burst a broom comes out of, as the page shows it. Bursts of our own use the same amounts, sizes and lifetimes as the game file (engine/trails.js sends the list).
// The game's own effects cannot be shown here: MADE draws something close to each of them with shapes of our own.
import * as THREE from "three";
import { NOISE, PIECES, points } from "./trail.js";

const MOST = 200, COLOUR = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0);
const between = ([a, b], t) => a + (b - a) * t;

// ---------------------------------------------------------------- shapes
function feather() {
  const s = new THREE.Shape();
  s.moveTo(0, -.6); s.bezierCurveTo(.05, -.4, .2, -.3, .19, 0); s.bezierCurveTo(.18, .28, .1, .45, 0, .6); s.bezierCurveTo(-.08, .4, -.13, .2, -.12, -.05); s.bezierCurveTo(-.12, -.25, -.04, -.4, 0, -.6);
  const g = new THREE.ShapeGeometry(s, 6), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getY(i) ** 2 * .35 - Math.abs(p.getX(i)) * .4);
  g.computeVertexNormals();
  return g;
}
const SHAPES = {
  ...PIECES,
  feathers: { unit: 1, geometry: feather, material: () => new THREE.MeshStandardMaterial({ roughness: .6, side: THREE.DoubleSide }), tint: () => COLOUR.setHSL(.56 + Math.random() * .05, .75, .3 + Math.random() * .35) },
  shards: { unit: 1, geometry: () => new THREE.OctahedronGeometry(.5).scale(.34, 1.25, .34), material: () => new THREE.MeshPhysicalMaterial({ color: 0xcfeeff, roughness: .08, metalness: 0, emissive: 0x5fb8ff, emissiveIntensity: .35, flatShading: true }) },
};

// Each line is one kind of thing in the burst. count: how many, within `over` seconds. Centimetres and seconds.
const SMOKE = { kind: "puff", over: .18, grow: 2.2, drag: 3.2 }, LINES = { kind: "line", over: .05, long: 5, drag: 2.4 };
const MADE = {
  dark: [{ ...SMOKE, count: 54, size: [34, 72], life: [.8, 1.9], push: 260, around: 45, rise: 30, colours: ["#1a0a10", "#050406"], solid: .85 }, { ...SMOKE, count: 14, size: [22, 44], life: [.35, .8], push: 200, around: 30, colours: ["#c01830", "#30040c"], glow: 1.6, solid: .6 }, { ...LINES, count: 40, size: [1, 2.4], life: [.4, 1], push: 420, around: 30, colours: ["#ff3048"] }],
  crack: [{ kind: "flash", count: 1, size: [130, 130], life: [.3, .3], colours: ["#b9d8ff"], glow: 1.7 }, { ...LINES, count: 80, size: [1.4, 3], long: 9, life: [.25, .7], push: 760, around: 14, colours: ["#cfe6ff"] }, { ...SMOKE, count: 26, size: [20, 48], life: [.5, 1.3], push: 230, around: 24, colours: ["#cfe2ff", "#4f6fa8"], glow: .7, solid: .3 }],
  lightning: [{ kind: "flash", count: 3, over: .3, size: [70, 130], life: [.1, .22], colours: ["#8fb6ff"], glow: 1.5 }, { kind: "bolt", count: 26, over: .55, size: [80, 190], life: [.06, .16], colours: ["#9fc4ff"] }, { ...LINES, count: 70, size: [1.1, 2.5], life: [.3, .9], push: 560, around: 26, fall: 260, colours: ["#a9d0ff"] }],
  fire: [{ ...SMOKE, count: 62, size: [26, 58], life: [.35, .95], push: 330, around: 36, rise: 130, colours: ["#ff9a2c", "#d02202"], glow: 1.7, solid: .42 }, { ...SMOKE, count: 16, size: [36, 60], life: [.9, 1.8], push: 150, around: 40, rise: 150, colours: ["#241a16", "#0b0908"], solid: .45 }, { ...LINES, count: 70, size: [1, 2.6], long: 3, life: [.6, 1.7], push: 380, around: 36, rise: 90, colours: ["#ff8a2a"] }],
  green: [{ kind: "flash", count: 1, size: [150, 150], life: [.3, .3], colours: ["#18e060"], glow: .9 }, { ...SMOKE, count: 60, size: [28, 58], life: [.3, .8], push: 260, around: 40, rise: 210, colours: ["#3cff7a", "#078a34"], glow: 1.15, solid: .36 }, { ...LINES, count: 50, size: [1, 2.2], long: 3, life: [.4, 1], push: 320, around: 36, rise: 120, colours: ["#5cff8c"] }],
  ice: [{ kind: "flash", count: 1, size: [110, 110], life: [.24, .24], colours: ["#a4e0ff"], glow: 1.3 }, { kind: "shards", count: 46, over: .06, size: [10, 27], life: [.7, 1.6], push: 420, around: 34, fall: 420, drag: 1.4, turn: 1.2, along: true }, { ...SMOKE, count: 34, size: [26, 56], life: [.6, 1.7], push: 230, around: 34, colours: ["#e4f6ff", "#7fb0cc"], glow: .75, solid: .34 }, { ...LINES, count: 50, size: [.8, 1.8], long: 1.4, life: [.6, 1.6], push: 330, around: 34, fall: 60, colours: ["#cdf1ff"] }],
  feathers: [{ kind: "feathers", count: 48, over: .15, size: [13, 26], life: [1.2, 2.6], push: 330, around: 34, fall: 55, drag: 2.6, turn: .7 }, { ...SMOKE, count: 18, size: [20, 44], life: [.4, 1], push: 180, around: 26, colours: ["#d4e4ff", "#5f7dac"], glow: .5, solid: .28 }],
};
const own = ({ bits, make }, B, colour) => (B.glow ? { kind: "line", glow: B.glow / 3, long: 2.4, ...B.both, ...make, colours: [colour], fall: -(make.lift ?? 0), long: B.calm.long?.[0] ?? 3 } : { kind: bits, turn: B.both?.spin?.[1] ?? 0, wings: bits === "moths", ...B.both, ...make, rise: B.both?.rise ?? 0, fall: -(B.both?.fall ?? 0), drag: 1, over: .12 });

// ---------------------------------------------------------------- soft puffs: smoke, fire, a flash
function puffs() {
  const g = new THREE.InstancedBufferGeometry(), make = (n) => new THREE.InstancedBufferAttribute(new Float32Array(MOST * n), n).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const at = make(4), tint = make(4), more = make(3);        // place and size; colour and strength; seed, age, how much it is light
  g.setAttribute("at", at);
  g.setAttribute("tint", tint);
  g.setAttribute("more", more);
  const material = new THREE.ShaderMaterial({
    vertexShader: "attribute vec4 at, tint; attribute vec3 more; varying vec2 vUv; varying vec4 vTint; varying vec3 vMore; void main() { vUv = position.xy; vTint = tint; vMore = more; float a = more.x * 40. + more.y * (more.x - .5) * 2.; vec2 d = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy; vec4 p = viewMatrix * vec4(at.xyz, 1.); p.xy += d * at.w; gl_Position = projectionMatrix * p; }",
    fragmentShader: `varying vec2 vUv; varying vec4 vTint; varying vec3 vMore; ${NOISE}
      void main() { float r = length(vUv), n = fbm(vUv * 1.9 + vMore.x * 91.), a = vMore.z > 1.5 ? exp(-r * r * 4.5) * smoothstep(1., .7, r) : smoothstep(1., .25, r + (n - .5) * 1.1 + vMore.y * .35) * (.55 + n * .6);
        vec3 c = vTint.rgb * (vMore.z > 1.5 ? 1. : mix(.55, 1.5, n)); gl_FragColor = vec4(c * vTint.a * a, vMore.z > .5 ? 0. : vTint.a * a); }`,   // light is added, smoke covers: one picture can hold both
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return { mesh, at, tint, more, g };
}

function bolts() {
  const g = new THREE.BufferGeometry(), pos = new THREE.BufferAttribute(new Float32Array(60 * 11 * 6), 3).setUsage(THREE.DynamicDrawUsage), index = [];
  for (let b = 0; b < 60; b++) for (let i = 0; i < 10; i++) { const n = (b * 11 + i) * 2; index.push(n, n + 1, n + 2, n + 2, n + 1, n + 3); }
  g.setAttribute("position", pos);
  g.setIndex(index);
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return { mesh, pos, g };
}

export class Burst {
  constructor(scene, lists) {
    this.lists = lists;
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);
    this.puffs = puffs();
    this.lines = points();
    this.bolts = bolts();
    this.solid = {};
    this.light = new THREE.PointLight(0xffffff, 0, 9, 1.4);  // always there: a light that comes and goes makes every part of the broom build its shader anew
    scene.add(this.light);
    this.group.add(this.puffs.mesh, this.lines.mesh, this.bolts.mesh);
    this.runs = [];
    this.alive = [];
  }

  play({ effect, colour, size = 1 }) {
    const p = this.lists.pulls[effect];
    if (!p || effect === "none") return;
    const list = p.bits ? [own(p, this.lists.bits[p.bits], colour)] : MADE[effect];
    this.runs.push(...list.map((what) => ({ what, age: 0, born: 0, size })));
    for (const { kind } of list) if (SHAPES[kind] && !this.solid[kind]) {
      const s = SHAPES[kind], m = new THREE.InstancedMesh(s.geometry(), s.material(), MOST);
      m.frustumCulled = false;
      if (s.tint) for (let i = 0; i < MOST; i++) m.setColorAt(i, s.tint());
      this.solid[kind] = m;
      this.group.add(m);
    }
    this.light.color.set(p.light ?? colour);
    this.shine = { age: 0, size };
  }
  stop() { this.runs = []; this.alive = []; this.shine = null; this.light.intensity = 0; this.group.visible = false; }

  born(what, size, middle) {
    const way = new THREE.Vector3().randomDirection(), push = (what.push ?? 0) / 100 * (.35 + Math.random() * .8);
    return { what, dice: Math.random(), age: 0, life: between(what.life, Math.random()), size: between(what.size, Math.random()) / 100 * size, p: new THREE.Vector3().randomDirection().multiplyScalar((what.around ?? 0) / 100 * Math.cbrt(Math.random()) * size).add(middle), v: way.multiplyScalar(push * size).addScaledVector(UP, (what.rise ?? 0) / 100), axis: new THREE.Vector3().randomDirection(), turn: (Math.random() < .5 ? -1 : 1) * Math.PI * (what.turn ?? 0) };
  }

  update(dt, now, camera, middle) {
    if (this.shine) { const s = this.shine; s.age += dt; this.light.position.copy(middle).add(UP); this.light.intensity = s.age > 1 ? 0 : 10 * s.size * Math.min(1, s.age * 30) * Math.exp(-s.age * 5); if (s.age > 1) this.shine = null; }
    if (!this.runs.length && !this.alive.length) { this.group.visible = false; return; }
    this.group.visible = true;
    this.runs = this.runs.filter((r) => {
      r.age += dt;
      const want = Math.min(r.what.count, Math.ceil(r.what.count * (r.age / Math.max(.01, r.what.over ?? .01))));
      for (; r.born < want; r.born++) this.alive.push(this.born(r.what, r.size, middle));
      return r.born < r.what.count;
    });
    this.alive = this.alive.filter((x) => (x.age += dt) < x.life);
    for (const x of this.alive) {
      x.v.multiplyScalar(Math.exp(-(x.what.drag ?? 1.2) * dt));
      x.v.y -= ((x.what.fall ?? 0) / 100) * dt;
      x.p.addScaledVector(x.v, dt);
      const wild = (x.what.swirl ?? 0) / 100;
      x.p.x += Math.sin(now * 3.1 + x.dice * 40) * wild * .25 * dt;
      x.p.y += Math.cos(now * 2.7 + x.dice * 70) * wild * .25 * dt;
    }
    const by = (kind) => this.alive.filter((x) => x.what.kind === kind);
    // puffs, the far ones first
    const soft = this.alive.filter((x) => x.what.kind === "puff" || x.what.kind === "flash").map((x) => [x.p.distanceToSquared(camera.position), x]).sort((a, b) => b[0] - a[0]).slice(0, MOST), a = new THREE.Color(), b = new THREE.Color();
    soft.forEach(([, x], i) => {
      const { what } = x, s = x.age / x.life, flash = what.kind === "flash", glow = what.glow ?? 1;
      a.set(what.colours[0]).lerp(b.set(what.colours[1] ?? what.colours[0]), s).multiplyScalar(glow);
      this.puffs.at.setXYZW(i, x.p.x, x.p.y, x.p.z, x.size * (flash ? .7 + s * .5 : between([.45, what.grow ?? 1], 1 - (1 - s) ** 2) * .5));
      this.puffs.tint.setXYZW(i, a.r, a.g, a.b, (what.solid ?? 1) * Math.min(1, s * 12) * (1 - s) ** (flash ? 1.5 : 1.1));
      this.puffs.more.setXYZ(i, x.dice, s, flash ? 2 : glow > 1 ? 1 : 0);
    });
    this.puffs.g.instanceCount = soft.length;
    for (const k of ["at", "tint", "more"]) this.puffs[k].needsUpdate = true;
    // lines and points of light
    const lines = by("line").slice(0, MOST), L = this.lines, first = lines[0]?.what;
    L.mesh.visible = lines.length > 0;
    if (first) {
      L.material.uniforms.a.value.set(first.colours[0]).multiplyScalar(first.glow ?? 5);
      L.material.uniforms.b.value.set(first.colours[0]).multiplyScalar(2);
      lines.forEach((x, i) => { const s = x.age / x.life; L.at.setXYZW(i, x.p.x, x.p.y, x.p.z, x.size * .5); L.way.setXYZ(i, ...x.v.clone().normalize()); L.more.setXY(i, x.size * .5 * (1 + (x.what.long ?? 1) * Math.min(1, x.v.length() / 2)), Math.min(1, s * 16) * (s < .6 ? 1 : (1 - s) / .4)); });
      L.g.instanceCount = lines.length;
      for (const k of ["at", "more", "way"]) L[k].needsUpdate = true;
    }
    // bolts jump to a new shape every picture
    const arcs = by("bolt").slice(0, 60), look = new THREE.Vector3(), side = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3();
    this.bolts.mesh.visible = arcs.length > 0;
    if (arcs.length) {
      this.bolts.mesh.material.color.set(arcs[0].what.colours[0]).multiplyScalar(6);
      arcs.forEach((x, k) => {
        look.subVectors(camera.position, x.p).normalize();
        side.crossVectors(x.axis, look).normalize();
        for (let i = 0; i < 11; i++) {
          const t = i / 10, off = Math.sin(t * Math.PI) * x.size * .16;
          p.copy(x.p).addScaledVector(x.axis, t * x.size).addScaledVector(side, (Math.random() - .5) * 2 * off).addScaledVector(look, (Math.random() - .5) * off);
          const w = .008 * (1 - t * .75);
          q.copy(side).multiplyScalar(w);
          this.bolts.pos.array.set([p.x - q.x, p.y - q.y, p.z - q.z, p.x + q.x, p.y + q.y, p.z + q.z], (k * 11 + i) * 6);
        }
      });
      this.bolts.g.setDrawRange(0, arcs.length * 60);
      this.bolts.pos.needsUpdate = true;
    }
    // solid things
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3();
    for (const [kind, m] of Object.entries(this.solid)) {
      const mine = by(kind).slice(0, MOST), { unit } = SHAPES[kind];
      mine.forEach((x, i) => {
        if (x.what.along) Q.setFromUnitVectors(UP, look.copy(x.v).normalize()); else Q.setFromAxisAngle(x.axis, x.dice * 6 + x.turn * x.age * 2);
        S.setScalar(x.size * unit * Math.min(1, .25 + x.age * 8) * Math.min(1, (x.life - x.age) * 6 / x.life));
        if (x.what.wings) S.x *= .35 + .65 * Math.abs(Math.sin(now * 14 + x.dice * 50));
        m.setMatrixAt(i, M.compose(x.p, Q, S));
      });
      m.count = mine.length;
      m.visible = mine.length > 0;
      m.instanceMatrix.needsUpdate = true;
    }
  }
}
