// Reads one broom out of the installed game and leaves it as plain numbers for Blender.   node extract.js <item> <folder>
// Points in centimetres in the game's own axes: x left, y towards the nose, z up.
const fs = require("fs");
const path = require("path");
const U = require("../engine/ue.js");
const CATALOG = require("./catalog.js");
const { K, P, X, game, has, where } = U;

const half = (h) => {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023;
  return s * (e ? 2 ** (e - 15) * (1 + f / 1024) : (2 ** -14 * f) / 1024);
};
const turn = (q, v) => {
  const [x, y, z, w] = q, c = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const t = c([x, y, z], v).map((n) => n * 2), u = c([x, y, z], t);
  return v.map((n, i) => n + w * t[i] + u[i]);
};
const times = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];

function model(file) {
  const b = game(`${file}.uasset`).data, h = P.parse(b), name = file.split("/").pop();
  const r = new K.R(b, where(b, h)[h.exports.findIndex((e) => e.name === name)], h.names);
  K.props(r);
  r.p += 6 + 28;
  const slots = r.arr(() => { r.i32(); const slot = r.name(); r.p += 28; return slot; });
  const bones = r.arr(() => ({ name: r.name(), parent: r.i32() }));
  const pose = r.arr(() => Array.from({ length: 10 }, () => r.f()));
  bones.forEach((bone, i) => {
    const up = bones[bone.parent], q = pose[i].slice(0, 4), t = pose[i].slice(4, 7);
    bone.q = up ? times(up.q, q) : q;
    bone.at = up ? turn(up.q, t).map((v, k) => v + up.at[k]) : t;
    bone.pose = pose[i];
  });
  const map = r.i32();
  r.p += map * 12;
  r.u32();
  r.i32();
  const lod = K.lod(r);
  let s;
  if (lod.inlined) s = K.streamed(r);
  else {
    r.p += 12;
    s = K.streamed(new K.R(game(`${file}.ubulk`).data, r.i64(), h.names));
  }
  return { slots, bones, sections: lod.sections, s };
}

function extract(item, out) {
  const broom = CATALOG[item];
  const { slots, bones, sections, s } = model(broom.model);
  const n = s.pos.n, wanted = sections.filter((x) => broom.looks[slots[x.mat]]);
  const index = [], face = [], owner = new Int32Array(n).fill(-1);
  const at = (i) => (s.idx.s === 4 ? s.idx.d.readUInt32LE(i * 4) : s.idx.d.readUInt16LE(i * 2));
  for (const x of wanted) {
    for (let i = 0; i < x.tris * 3; i++) {
      const v = at(x.base + i);
      index.push(v);
      owner[v] = sections.indexOf(x);
    }
    for (let i = 0; i < x.tris; i++) face.push(x.mat);
  }
  const uv = new Float32Array(n * 2), pairs = s.smvb.uvs, wide = s.smvb.full ? 4 : 2, weight = new Float32Array(n * bones.length), inf = s.sw.maxInf, step = s.sw.b16 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    for (const k of [0, 1]) {
      const o = (i * pairs * 2 + k) * wide;
      uv[i * 2 + k] = wide === 4 ? s.smvb.uv.d.readFloatLE(o) : half(s.smvb.uv.d.readUInt16LE(o));
    }
    if (owner[i] < 0) continue;
    const list = sections[owner[i]].bones, o = i * inf * (step + 1);
    for (let k = 0; k < inf; k++) {
      const w = s.sw.d.d[o + inf * step + k];
      if (w) weight[i * bones.length + list[step === 2 ? s.sw.d.d.readUInt16LE(o + k * 2) : s.sw.d.d[o + k]]] += w / 255;
    }
  }
  fs.mkdirSync(out, { recursive: true });
  const save = (name, data) => fs.writeFileSync(path.join(out, name), Buffer.from(data.buffer ?? data, data.byteOffset ?? 0, data.byteLength));
  save("p.f4", s.pos.d.d);
  save("tan.i1", s.smvb.tan.d);
  save("uv.f4", uv);
  save("w.f4", weight);
  save("i.u4", new Uint32Array(index));
  save("face.u4", new Uint32Array(face));
  const pictures = {};
  for (const [slot, base] of Object.entries(broom.looks)) {
    for (const kind of ["D", "E", "MRO", "N"]) {
      const file = `${base}_${kind}`, name = `${base.split("/").pop()}_${kind}`;
      if (!has(`${file}.uasset`)) continue;
      (pictures[slot] ??= {})[kind] = name;
      if (fs.existsSync(path.join(out, `${name}.dxt`))) continue;
      const t = X.parse(game(`${file}.uasset`).data), top = t.mips[0];
      const data = top.inl ? top.data : game(`${file}${top.flags & 0x800 ? ".uptnl" : ".ubulk"}`).data.subarray(top.off, top.off + top.size);
      fs.writeFileSync(path.join(out, `${name}.dxt`), data);
      const format = t.str.replace(/\0/g, ""), block = format === "PF_DXT1" ? 8 : 16, share = Math.sqrt((data.length / block) * 16 / (t.sx * t.sy));   // some are stored smaller than their label says
      fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify({ format, x: t.sx * share, y: t.sy * share }));
    }
  }
  fs.writeFileSync(path.join(out, "model.json"), JSON.stringify({ item, name: broom.name, glow: broom.glow, slots, bones, pictures, points: n, faces: face.length }));
  return { points: n, faces: face.length };
}

module.exports = { extract, model };
if (require.main === module) console.log(extract(process.argv[2], process.argv[3]));
