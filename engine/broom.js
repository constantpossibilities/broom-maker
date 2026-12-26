// Writes a finished model as a broom of the game.
//
// The game keeps the first record it sees for a file, and it has seen its own brooms long before a server's files arrive. So everything comes under new names,
// and one small file that only this broom's blueprint uses (what the rider's cloak bumps into) is swapped for a copy that brings the new files along:
//   blueprint (changed in place, same length) -> cloak file (copy) -> model -> material -> pictures
// The model is written into a copy of the Moon Trimmer's file: one material, no cloth, the skeleton all brooms share.
//
// broom() puts a model in the place of one of the game's brooms. fresh() adds a broom next to all of them; how that works stands above it.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const U = require("./ue.js");
const CATALOG = require("../tool/catalog.js");
const { W, K, P, X, N, game } = U;

const SHELL = "/Game/RiggedObjects/Props/FlyingBroom/MoonTrimmerBroom/";
const MODEL = `${SHELL}SK_MoonTrimmerBroom`;
const LOOK = `${SHELL}Materials/MI_MoonTrimmerBroom`;
const PICTURE = `${SHELL}Textures/T_MoonTrimmer_broom_`;
const LEVELS = 5;
const ROOM = 25;                                             // centimetres around the model for the tail to swing in
const hex = (b) => Buffer.from(b).toString("hex");
const last = (p) => p.split("/").pop();
const link = (p) => N.link(`${p}/${last(p)}`);
const renamed = (from, to) => (n) => (n === last(from) ? last(to) : n);

// Letters only, so the game never takes the end of a name for a number.
function tagOf(text) {
  const h = crypto.createHash("sha256").update(text).digest();
  return `Bm${[...h].map((v) => String.fromCharCode(97 + (v % 26))).join("")}`;
}

// The same path with a name of its own, as long as the old one: SK_MoonTrimmerBroom -> SK_Bmxkqpaz...
function own(p, tag, keep = 0) {
  const name = last(p), a = name.indexOf("_") + 1, core = name.length - a - keep;
  const to = p.slice(0, p.length - name.length) + name.slice(0, a) + tag.repeat(3).slice(0, core) + name.slice(name.length - keep);
  if (core < 12 || U.has(`${to}.uasset`)) throw new Error(`no free name for ${p}`);
  return to;
}

// ---------------------------------------------------------------- the model
// The game keeps "bell_2" as "bell" and a number, but "bell_02" as it stands.
function nameParts(n) {
  const m = n.match(/^(.+)_(0|[1-9]\d*)$/);
  return m ? [m[1], Number(m[2]) + 1] : [n, 0];
}

function level(folder, mesh, i) {
  const part = (k) => fs.readFileSync(path.join(folder, `lod${i}.${k}`));
  const { verts: n, tris } = mesh.lods[i], bones = mesh.bones.length;
  if (n > 65535) throw new Error("too many points for one broom");
  const wide = part("i"), index = Buffer.alloc(tris * 6), near = Buffer.alloc(tris * 24);
  for (let k = 0; k < tris * 3; k++) index.writeUInt16LE(wide.readUInt32LE(k * 4), k * 2);
  for (let k = 0; k < tris; k++) {
    const [a, b, c] = [0, 1, 2].map((j) => index.readUInt16LE(k * 6 + j * 2));
    [a, b, c, a, b, b, c, c, a, a, b, c].forEach((v, j) => near.writeUInt16LE(v, k * 24 + j * 2));
  }
  const t = part("t"), nn = part("n"), w = part("w"), frame = Buffer.alloc(n * 8), skin = Buffer.alloc(n * 8);
  let most = 1;
  for (let k = 0; k < n; k++) {
    t.copy(frame, k * 8, k * 4, k * 4 + 4);
    nn.copy(frame, k * 8 + 4, k * 4, k * 4 + 4);
    const pulls = [];
    let sum = 0;
    for (let j = 0; j < bones; j++) {
      const v = w[k * bones + j];
      if (v) pulls.push([v, j]);
      sum += v;
    }
    if (pulls.length > 4 || sum !== 255) throw new Error("a point does not know what it moves with");
    pulls.sort((x, y) => y[0] - x[0]);
    most = Math.max(most, pulls.length);
    pulls.forEach(([v, j], q) => { skin[k * 8 + q] = j; skin[k * 8 + 4 + q] = v; });
  }
  const o = new W();
  o.u8(1).u8(0).u8(2).bulk(2, tris * 3, index).u32(12).u32(n).bulk(12, n, part("p")).u8(1).u8(0).u32(1).u32(n).u32(0).u32(0).bulk(8, n, frame).bulk(4, n, part("uv"))
    .u8(1).u8(0).u32(0).u32(4).u32(n * 4).u32(n).u32(0).bulk(1, n * 8, skin).u8(1).u8(0).u32(0).bulk(4, 0, Buffer.alloc(0)).u8(2).bulk(2, tris * 12, near).zero(8);
  return { b: o.b, most, n, tris };
}

// mesh: what take.py wrote, bones: the skeleton of the broom it was made from (parents and places)
function model(folder, mesh, bones) {
  const split = bones.map((b) => nameParts(b.name));
  for (const [n] of split) U.hashes.set(n, N.name(n));
  const { b, h } = U.addNames(game(`${MODEL}.uasset`).data, [...new Set(split.map(([n]) => n))]);
  const at = U.where(b, h), e = h.exports.findIndex((x) => x.name === last(MODEL));
  const r = new K.R(b, at[e], h.names), o = new W();
  K.props(r);
  o.raw(b.subarray(0, r.p + 6));
  r.p += 6;
  const lo = [0, 1, 2].map((k) => Math.min(...mesh.lods.map((l) => l.lo[k])) - ROOM), hi = [0, 1, 2].map((k) => Math.max(...mesh.lods.map((l) => l.hi[k])) + ROOM);
  const half = [0, 1, 2].map((k) => (hi[k] - lo[k]) / 2);
  for (let k = 0; k < 3; k++) o.f((hi[k] + lo[k]) / 2);
  half.forEach((v) => o.f(v));
  o.f(Math.hypot(...half));
  r.p += 28;
  if (r.i32() !== 1) throw new Error("the shell should have one material");
  const slot = Buffer.from(r.bytes(40));
  slot.writeFloatLE(mesh.lods[0].density, 24);
  o.i32(1).raw(slot);
  // the skeleton of the broom this one was made from
  r.p += 4 + r.b.readInt32LE(r.p) * 12;
  r.p += 4 + r.b.readInt32LE(r.p) * 40;
  r.p += 4 + r.b.readInt32LE(r.p) * 12;
  const name = (i) => o.u32(h.names.indexOf(split[i][0])).u32(split[i][1]);
  if (split.some(([n]) => !h.names.includes(n))) throw new Error("a bone without a name");
  o.i32(bones.length);
  bones.forEach((x, i) => { name(i); o.i32(x.parent); });
  o.i32(bones.length);
  bones.forEach((x) => x.pose.forEach((v) => o.f(v)));
  o.i32(bones.length);
  bones.forEach((x, i) => { name(i); o.i32(i); });
  o.u32(r.u32());
  const levels = r.i32();
  if (levels !== LEVELS || mesh.lods.length !== LEVELS) throw new Error("a broom has five detail levels");
  o.i32(levels);
  const all = () => { o.i32(bones.length); bones.forEach((_, i) => o.u16(i)); };
  let near;
  for (let i = 0; i < levels; i++) {
    const d = level(folder, mesh, i);
    o.u8(1).u8(0).u32(0).u32(i ? 1 : 0);
    all();
    o.i32(1).u8(1).u8(0).u16(0).u32(0).u32(d.tris).u32(0).u8(1).u32(1).u32(1).u32(0).i32(0);
    all();
    o.i32(d.n).i32(d.most).i16(-1).zero(16).i32(-1).i32(1).u32(0).i32(d.n).zero(d.n * 8).u32(0);
    all();
    o.u32(d.b.length);
    if (i) {
      o.raw(d.b);
      continue;
    }
    near = d.b;                                              // the nearest level lies in a file beside it
    o.u32(0x10501).i32(d.b.length).u32(d.b.length).i64(0).u8(2).u32(d.tris * 3).u8(2).u32(d.tris * 12).u32(1).u32(d.n).u32(0).u32(0).u32(12).u32(d.n)
      .u32(0).u32(0).u32(0).u32(4).u32(d.n * 4).u32(d.n).u32(0).u32(0).u32(0);
  }
  const tail = b.subarray(b.length - 6);
  if (hex(tail) !== "040500000000") throw new Error("the end of the shell");
  o.raw(tail);
  const out = o.b;
  out.writeBigInt64LE(BigInt(out.length - at[e]), h.exports[e].o + 8);
  return { data: out, near };
}

// ---------------------------------------------------------------- pictures and material
function pictures(folder, tag, files) {
  const swaps = [];
  for (const k of ["D", "E", "MRO", "N"]) {
    const from = PICTURE + k, to = own(from, tag, k.length + 1), stock = game(`${from}.uasset`), head = Buffer.from(stock.data);
    const pixels = fs.readFileSync(path.join(folder, `tex_${k}.bin`)), beside = { ".ubulk": [], ".uptnl": [] };
    let at = 0;
    for (const m of X.parse(stock.data).mips) {
      const d = pixels.subarray(at, at + m.size);
      at += m.size;
      if (m.inl) d.copy(head, m.dataAt);
      else beside[m.flags & 0x800 ? ".uptnl" : ".ubulk"].push([m.off, d]);
    }
    if (at !== pixels.length) throw new Error(`picture ${k} has the wrong size`);
    for (const [ending, list] of Object.entries(beside)) {
      if (!list.length) continue;
      const g = game(from + ending), data = Buffer.alloc(g.data.length);
      list.forEach(([off, d]) => d.copy(data, off));
      if (list.reduce((s, [, d]) => s + d.length, 0) !== data.length) throw new Error(`picture ${k}${ending}`);
      files.push({ path: to + ending, id: Buffer.concat([N.file(to), g.id.subarray(8)]), data });
    }
    const c = U.copy(from, to, { data: head, rename: renamed(from, to) });
    files.push(c.file);
    swaps.push(c.swap);
  }
  return swaps;
}

function material(tag, bright, swaps, files) {
  const q = Buffer.from(game(`${LOOK}.uasset`).data), H = P.parse(q);
  let set = 0;
  for (const x of K.props(new K.R(q, H.data, H.names))) {
    if (x.nm !== "ScalarParameterValues") continue;
    for (const l of U.list(q, H, x)) {
      const id = l.find((y) => y.nm === "ParameterInfo"), v = l.find((y) => y.nm === "ParameterValue");
      const name = new K.R(q, K.props(new K.R(q, id.at, H.names))[0].at, H.names).name();
      if (name === "Emissive Brightness") { q.writeFloatLE(bright, v.at); set++; }
    }
  }
  if (set !== 1) throw new Error("the material has no glow setting");
  const c = U.copy(LOOK, own(LOOK, tag), { data: q, rename: renamed(LOOK, own(LOOK, tag)), swaps });
  files.push(c.file);
  return c.swap;
}

// ---------------------------------------------------------------- the model with its material and pictures
// folder: from take.py, base: folder from extract.js
function dressed({ folder, base, tag }) {
  const mesh = JSON.parse(fs.readFileSync(path.join(folder, "mesh.json"))), { bright } = JSON.parse(fs.readFileSync(path.join(folder, "tex.json")));
  const { bones } = JSON.parse(fs.readFileSync(path.join(base, "model.json")));
  if (bones.map((b) => b.name).join() !== mesh.bones.join()) throw new Error("the model was made from another broom");
  const files = [];
  const look = material(tag, bright, pictures(folder, tag, files), files);
  const { to } = shaped(model(folder, mesh, bones), tag, files, [look]);
  const from = { [to]: MODEL, [own(LOOK, tag)]: LOOK, ...Object.fromEntries(["D", "E", "MRO", "N"].map((k) => [own(PICTURE + k, tag, k.length + 1), PICTURE + k])) };
  return { files, to, from };
}

function shaped(m, tag, files, swaps) {
  const to = own(MODEL, tag), c = U.copy(MODEL, to, { data: m.data, rename: renamed(MODEL, to), swaps });
  files.push(c.file, { path: `${to}.ubulk`, id: Buffer.concat([N.file(to), game(`${MODEL}.ubulk`).id.subarray(8)]), data: m.near });
  return { to, swap: c.swap };
}

// ---------------------------------------------------------------- in the place of one of the game's brooms
// place: item whose place it takes. Returns the files and swaps for one container.
function broom({ folder, base, place, tag }) {
  const S = CATALOG[place], { files, to, from } = dressed({ folder, base, tag });
  const cloak = own(S.phys, tag), ph = U.copy(S.phys, cloak, { wait: [to], rename: renamed(S.phys, cloak) });
  files.push(ph.file);
  // the three blueprints that show the broom: ridden, in the hand, in the shop
  const links = new Map([...ph.swap.links, [hex(link(S.model)), link(to)]]), arrows = new Map([[hex(N.file(S.phys)), N.file(cloak)]]);
  const changed = [];
  for (const kind of ["BP_FlyingBroomCapsule_", "BP_FlyingBroomProp_", "BP_FlyingBroom_VendorPreview_"]) {
    const p = `${S.cap.replace("BP_FlyingBroomCapsule_", kind)}.uasset`, g = game(p), data = U.rework(g.data, { links, files: arrows });
    if (data.length !== g.data.length) throw new Error(`${last(p)} changed its length`);
    if (data.equals(g.data)) throw new Error(`${last(p)} does not use the model`);
    files.push({ path: p, id: g.id, data });
    changed.push(p);
  }
  return { files, swaps: [[S.phys, cloak]], changed, model: to, from: { ...from, [cloak]: S.phys } };
}

// ---------------------------------------------------------------- next to all of the game's brooms
// The game only knows the brooms in its own lists, and a server cannot add to them. But one of them is on no list a player sees: the plain House Broom, which the
// game reads from the disc only when somebody gets on it. It becomes the carrier: it flies, and nothing of it can be seen. The new broom's own model is then held
// to the rider by the client script, where the carrier would be. So any number of new brooms fit on one server, and none of the seventeen is touched.
// The carrier is the same in every broom this tool makes, down to the names of its files, so it does not matter whose copy the game reads.
const HOUSE = "/Game/Pawn/Player/Broom/Blueprints/Brooms/House/";
const HOUSE_ITEM = "/Game/Gameplay/ToolSet/Items/InventoryItems/Broom/BP_BroomHouseItem";
const FRESH = "BroomHouse";
// The game holds the rider's root to the broom's socket "playerAttachSocket", on the bone broomSocket, which its flying clips keep at (0, -17.24, 17.43) of the
// broom. So this is how far ahead and how high the broom is, seen from the rider's root bone.
const SEAT = { socket: "SKT_Reference", seat: [17.24, -17.43] };

function nothing(bones) {                                    // a model with no surface: one triangle without size, inside the handle
  const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "broom-carrier-")), one = { verts: 3, tris: 1, density: 1, lo: [-10, -60, 0], hi: [10, 60, 30] };
  const at = bones.findIndex((b) => b.name === "broom"), point = Buffer.alloc(12), weights = Buffer.alloc(bones.length);
  if (at < 0) throw new Error("the skeleton has no handle");
  point.writeFloatLE(20, 4);
  point.writeFloatLE(17, 8);
  weights[at] = 255;
  const three = (b) => Buffer.concat([b, b, b]), corners = Buffer.alloc(12);
  [0, 1, 2].forEach((v) => corners.writeUInt32LE(v, v * 4));
  const parts = { p: three(point), n: three(Buffer.from([0, 0, 127, 127])), t: three(Buffer.from([127, 0, 0, 127])), uv: Buffer.alloc(12), w: three(weights), i: corners };
  try {
    for (let i = 0; i < LEVELS; i++) for (const [k, d] of Object.entries(parts)) fs.writeFileSync(path.join(dir, `lod${i}.${k}`), d);
    return model(dir, { bones: bones.map((b) => b.name), lods: Array(LEVELS).fill(one) }, bones);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function noSparkle(b) {                                      // the Moon Trimmer has moths round its lantern
  const h = P.parse(b), i = h.names.findIndex((n) => n.startsWith("AccentVFX_8_")), hits = [];
  for (let o = h.data; o < b.length - 37; o++) if (b.readUInt32LE(o) === i && b.readUInt32LE(o + 4) === 0 && h.names[b.readUInt32LE(o + 8)] === "ObjectProperty" && b.readUInt32LE(o + 16) === 4) hits.push(o + 25);
  if (i < 0 || hits.length !== 1 || b.readInt32LE(hits[0]) >= 0) throw new Error("the sparkle was not found");
  b.writeInt32LE(0, hits[0]);
}

function carrier(shell) {
  const tag = tagOf("Broom Maker carrier 1"), S = CATALOG.BroomMoonTrimmer, files = [], { bones } = JSON.parse(fs.readFileSync(path.join(shell, "model.json")));
  const thing = shaped(nothing(bones), tag, files, []), from = { [thing.to]: MODEL }, swaps = [], links = new Map(), arrows = new Map();
  for (const kind of ["BP_FlyingBroomCapsule_", "BP_FlyingBroomProp_"]) {
    const src = S.cap.replace("BP_FlyingBroomCapsule_", kind), to = own(src, tag), data = Buffer.from(game(`${src}.uasset`).data);
    if (kind.includes("Capsule")) noSparkle(data);
    const c = U.copy(src, to, { data, swaps: [thing.swap], rename: (n) => (n === src ? to : n.replace(last(src), last(to))) });
    files.push(c.file);
    from[to] = src;
    // whoever asks for the House Broom's gets ours
    const house = `${HOUSE}${kind}House`, there = new Set(U.shown(c.file.data, to));
    for (const name of U.shown(game(`${house}.uasset`).data, house)) {
      const ours = name.replace(house, to).replace(last(house), last(to));
      if (there.has(ours)) links.set(hex(N.link(name)), N.link(ours));
    }
    arrows.set(hex(N.file(house)), N.file(to));
    swaps.push([house, to]);
  }
  const g = game(`${HOUSE_ITEM}.uasset`), data = U.rework(g.data, { links, files: arrows });
  if (data.length !== g.data.length || data.equals(g.data)) throw new Error("the House Broom is not as it was");
  files.push({ path: `${HOUSE_ITEM}.uasset`, id: g.id, data });
  return { files, swaps, from };
}

// shell: the Moon Trimmer from extract.js, for the carrier's skeleton
function fresh({ folder, base, shell, tag }) {
  const own = dressed({ folder, base, tag }), c = carrier(shell);
  return { files: [...own.files, ...c.files], swaps: c.swaps, changed: [`${HOUSE_ITEM}.uasset`], model: own.to, from: { ...own.from, ...c.from } };
}

module.exports = { broom, fresh, tagOf, own, MODEL, LOOK, PICTURE, FRESH, SEAT };
