// Draws a broom of the game straight from the numbers and pictures that were read out of it, without Blender: that takes a moment instead of seconds.
import * as THREE from "three";
import { dress } from "./looks.js";

const at = (item, file) => fetch(`/api/base/${item}~${file}`).then(async (r) => { if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `There is no ${file}.`); return r; });
const FORMATS = { PF_DXT1: THREE.RGB_S3TC_DXT1_Format, PF_DXT5: THREE.RGBA_S3TC_DXT5_Format, PF_BC5: THREE.RED_GREEN_RGTC2_Format };
// The game's pictures into ours: metal, roughness and shade sit in other channels, bumps keep two of three numbers and point down
const TURN = { D: "c.rgb", E: "c.rgb", MRO: "c.bgr", N: "vec3(c.r, 1. - c.g, sqrt(max(0., 1. - dot(c.rg * 2. - 1., c.rg * 2. - 1.))) * .5 + .5)" };
const SIZE = { D: 2048, E: 1024, MRO: 1024, N: 2048 };
const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

async function picture(renderer, item, name, kind) {
  const [{ format, x, y }, data] = await Promise.all([at(item, `${name}.json`).then((r) => r.json()), at(item, `${name}.dxt`).then((r) => r.arrayBuffer())]);
  const paint = kind === "D" || kind === "E", raw = new THREE.CompressedTexture([{ data: new Uint8Array(data), width: x, height: y }], x, y, FORMATS[format]);
  raw.minFilter = raw.magFilter = THREE.LinearFilter;
  raw.colorSpace = paint ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  raw.needsUpdate = true;
  const to = new THREE.WebGLRenderTarget(Math.min(x, SIZE[kind]), Math.min(y, SIZE[kind]), { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8, colorSpace: paint ? THREE.SRGBColorSpace : THREE.NoColorSpace, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  const m = new THREE.ShaderMaterial({ uniforms: { from: { value: raw } }, vertexShader: "varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0., 1.); }", fragmentShader: `uniform sampler2D from; varying vec2 v; void main() { vec4 c = texture2D(from, v); gl_FragColor = vec4(${TURN[kind]}, 1.); }`, depthTest: false, toneMapped: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), before = renderer.getRenderTarget();
  renderer.setRenderTarget(to);
  renderer.render(quad, flat);
  renderer.setRenderTarget(before);
  raw.dispose();
  m.dispose();
  quad.geometry.dispose();
  return to;
}

export async function stock(renderer, item) {
  const J = await at(item, "model.json").then((r) => r.json());
  const [p, tan, uv, index, face] = await Promise.all([["p.f4", Float32Array], ["tan.i1", Int8Array], ["uv.f4", Float32Array], ["i.u4", Uint32Array], ["face.u4", Uint32Array]].map(([f, T]) => at(item, f).then((r) => r.arrayBuffer()).then((b) => new T(b))));
  const n = p.length / 3, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {                              // the game: x left, y to the nose, z up, centimetres
    pos.set([-p[i * 3] / 100, p[i * 3 + 2] / 100, -p[i * 3 + 1] / 100], i * 3);
    nor.set([-tan[i * 8 + 4] / 127, tan[i * 8 + 6] / 127, -tan[i * 8 + 5] / 127], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  const targets = new Map(), order = [], materials = [], group = new THREE.Group();
  for (const [s, slot] of J.slots.entries()) {
    const kinds = J.pictures[slot];
    if (!kinds) continue;                                    // what the cloth is worked out from, never drawn
    const start = order.length;
    for (let t = 0; t < face.length; t++) if (face[t] === s) order.push(index[t * 3], index[t * 3 + 1], index[t * 3 + 2]);
    g.addGroup(start, order.length - start, materials.length);
    const pic = {};
    for (const [kind, name] of Object.entries(kinds)) { if (!targets.has(name)) targets.set(name, await picture(renderer, item, name, kind)); pic[kind] = targets.get(name).texture; }
    const m = new THREE.MeshStandardMaterial({ map: pic.D, normalMap: pic.N, roughnessMap: pic.MRO, metalnessMap: pic.MRO, metalness: 1, roughness: 1, side: THREE.DoubleSide, name: `part ${s}` });
    if (pic.E && J.glow) Object.assign(m, { emissiveMap: pic.E, emissive: new THREE.Color(1, 1, 1), emissiveIntensity: J.glow * 2 });
    dress(m, { colour: [.2, .2, .2], glow: 0 });
    materials.push(m);
  }
  g.setIndex(order);
  const mesh = new THREE.Mesh(g, materials);
  mesh.frustumCulled = false;
  group.add(mesh);
  group.userData = { faces: order.length / 3, free: () => { g.dispose(); materials.forEach((m) => m.dispose()); targets.forEach((t) => t.dispose()); } };
  return group;
}
