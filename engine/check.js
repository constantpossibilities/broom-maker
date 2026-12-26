// Opens finished files the way the game does and follows everything in them. Returns a list of what is wrong (empty: all good).
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const U = require("./ue.js");
const { S, P, K, X, N } = U;
const hex = (b) => Buffer.from(b).toString("hex");

const stock = new Map();                                     // id of a file of the game -> its path
for (const { f } of U.tocs) for (const p of f.keys()) if (p.endsWith(".uasset")) stock.set(hex(N.file(p.slice(0, -7))), p);
// the rest of the game's files, looked through only when something is not in the main part
let rest = false;
function known(id) {
  if (!stock.has(id) && !rest) {
    rest = true;
    for (const n of fs.readdirSync(S.DIR).filter((x) => /^pakchunk.*\.utoc$/.test(x) && !/^pakchunk0(optional)?-/.test(x))) for (const p of S.files(S.openToc(S.DIR + n)).keys()) if (p.endsWith(".uasset")) { const k = hex(N.file(p.slice(0, -7))); if (!stock.has(k)) stock.set(k, p); }
  }
  return stock.has(id);
}
const shown = new Map();                                     // path -> links other files may use
const publicOf = (b) => new Set(P.parse(b).exports.map((x) => BigInt(`0x${x.gi}`)).filter((g) => g !== 0xffffffffffffffffn).map(String));
const gameLinks = (p) => {
  if (!shown.has(p)) shown.set(p, publicOf(U.game(p).data));
  return shown.get(p);
};

function open(file) {
  const t = S.openToc(file), names = S.files(t), all = [];
  for (let i = 0; i < t.n; i++) all.push({ id: Buffer.from(S.chunk(t, i).id), data: Buffer.from(S.read(t, i)), i });
  for (const [p, i] of names) all[i].path = p;
  return { t, all };
}

function header(b) {
  const n = b.readInt32LE(28), at = 32 + n * 8 + 4, size = b.readInt32LE(32 + n * 8), list = new Map();
  for (let k = 0; k < n; k++) {
    const e = at + k * 32, count = b.readUInt32LE(e + 24), off = b.readUInt32LE(e + 28);
    list.set(hex(b.subarray(32 + k * 8, 40 + k * 8)), { size: Number(b.readBigUInt64LE(e)), exports: b.readInt32LE(e + 8), needs: Array.from({ length: count }, (_, j) => hex(b.subarray(e + 24 + off + j * 8, e + 32 + off + j * 8))) });
  }
  let p = at + size + 4;
  const swaps = Array.from({ length: b.readInt32LE(p) }, (_, k) => [hex(b.subarray(p + 4 + k * 16, p + 12 + k * 16)), hex(b.subarray(p + 12 + k * 16, p + 20 + k * 16))]);
  return { list, swaps };
}

// from: our path -> the game's file it is a copy of. The game's own material asks for a picture that was never shipped; a copy may do the same.
function check(dir, { folder, made, from = {} } = {}) {
  const wrong = [], bad = (m) => wrong.push(m), ours = new Map(), needs = new Map(), swaps = new Map();
  const boxes = fs.readdirSync(dir).filter((f) => f.endsWith(".utoc")).map((f) => ({ f, ...open(path.join(dir, f)) }));
  for (const { f, t, all } of boxes) {
    for (const ending of ["pak", "ucas"]) if (!fs.existsSync(path.join(dir, f.replace("utoc", ending)))) bad(`${f}: no .${ending}`);
    let head;
    for (const c of all) {
      if (!crypto.createHash("sha1").update(c.data).digest().equals(t.b.subarray(t.meta + c.i * 33, t.meta + c.i * 33 + 20))) bad(`${c.path ?? "header"}: checksum`);
      if (c.id[11] === 10) head = header(c.data);
    }
    if (!head) { bad(`${f}: no header`); continue; }
    head.swaps.forEach(([a, b]) => swaps.set(a, b));
    for (const c of all) {
      if (c.id[11] !== 2) continue;
      const id = hex(c.id.subarray(0, 8)), e = head.list.get(id);
      if (!e) bad(`${c.path}: not in the header`);
      else if (e.size !== c.data.length) bad(`${c.path}: length ${c.data.length}, header says ${e.size}`);
      if (hex(N.file(c.path.slice(0, -7))) !== id) bad(`${c.path}: number does not fit its name`);
      if (ours.has(id)) bad(`${c.path}: there twice`);
      ours.set(id, c);
      needs.set(id, e?.needs ?? []);
    }
    for (const c of all) if (c.id[11] > 2 && c.id[11] < 10 && !all.some((x) => x.id[11] === 2 && x.id.subarray(0, 8).equals(c.id.subarray(0, 8)))) bad(`${c.path}: belongs to nothing`);
  }
  for (const [a, b] of swaps) {
    if (!stock.has(a)) bad("a swap for a file the game does not have");
    if (!ours.has(b)) bad("a swap to a file that is not here");
  }
  // what the game has loaded once a file is there: its own first record for its own files, ours for ours
  const reach = (id, seen = new Set()) => {
    const real = swaps.get(id) ?? id;
    if (seen.has(real)) return seen;
    seen.add(real);
    const c = ours.get(real);
    if (c && !stock.has(real)) needs.get(real).forEach((n) => reach(n, seen));
    return seen;
  };
  for (const [id, c] of ours) {
    let h;
    try { h = P.parse(c.data); U.where(c.data, h); } catch (e) { bad(`${c.path}: ${e.message}`); continue; }
    if (h.names[c.data.readUInt32LE(0)] !== c.path.slice(0, -7)) bad(`${c.path}: calls itself ${h.names[c.data.readUInt32LE(0)]}`);
    h.names.forEach((n, i) => { if (!N.name(n).equals(c.data.subarray(h.hn + 8 + i * 8, h.hn + 16 + i * 8))) bad(`${c.path}: checksum of the name ${n}`); });
    const place = stock.has(id);
    if (place && c.data.length !== U.game(c.path).data.length) bad(`${c.path}: the game knows it with another length`);
    // a file of the game keeps the needs the game wrote down for it
    const list = place ? U.header.entry(id).imports : null;
    const direct = place ? Array.from({ length: list.length / 8 }, (_, i) => hex(list.subarray(i * 8, i * 8 + 8))) : needs.get(id);
    const there = new Set(direct.flatMap((n) => [...reach(n)]));
    const links = new Set(), source = from[c.path.slice(0, -7)];
    const excused = source ? new Set([...P.parse(U.game(`${source}.uasset`).data).imports, ...(U.header.entry(hex(N.file(source))).imports.toString("hex").match(/.{16}/g) ?? [])]) : new Set();
    let loose = false;
    for (const n of there) {
      const o = ours.get(n);
      if (o && !(place && n === id)) publicOf(o.data).forEach((l) => links.add(l));
      else if (known(n)) gameLinks(stock.get(n)).forEach((l) => links.add(l));
      else if (!direct.includes(n)) continue;                  // that file answers for itself
      else if (n !== id && excused.has(n)) loose = true;
      else if (n !== id) bad(`${c.path}: needs a file nobody has (${n})`);
    }
    for (const x of h.imports) {
      const v = BigInt(`0x${x}`);
      if (v >> 62n === 2n && !links.has(String(v)) && !(loose && excused.has(x))) bad(`${c.path}: a link that leads nowhere (${x})`);
    }
  }
  if (folder && made) compare(folder, made, ours, boxes.flatMap((b) => b.all), bad);
  return wrong;
}

// The model as it stands in the finished file against what came out of Blender.
function compare(folder, made, ours, all, bad) {
  const c = ours.get(hex(N.file(made))), near = all.find((x) => x.path === `${made}.ubulk`), mesh = JSON.parse(fs.readFileSync(path.join(folder, "mesh.json")));
  const h = P.parse(c.data), r = new K.R(c.data, h.data, h.names);
  K.props(r);
  r.p += 34;
  r.arr(() => r.bytes(40));
  const bones = r.arr(() => { const n = r.name(); r.i32(); return n; });
  if (bones.join() !== mesh.bones.join()) bad("the model has other bones");
  r.arr(() => r.bytes(40));
  r.arr(() => r.bytes(12));
  r.u32();
  const levels = r.i32();
  for (let i = 0; i < levels; i++) {
    const l = K.lod(r);
    let s;
    if (l.inlined) s = K.streamed(r), r.p = l.dataAt + l.size;
    else { s = K.streamed(new K.R(near.data, 0, h.names)); r.p = l.dataAt + 20 + 10 + 15 * 4; }
    const file = (k) => fs.readFileSync(path.join(folder, `lod${i}.${k}`)), want = mesh.lods[i];
    if (l.sections[0].tris !== want.tris || s.pos.n !== want.verts) bad(`detail level ${i}: ${s.pos.n} points, ${l.sections[0].tris} faces`);
    if (!s.pos.d.d.equals(file("p")) || !s.smvb.uv.d.equals(file("uv"))) bad(`detail level ${i}: points or pictures moved`);
    const corner = file("i");
    for (let k = 0; k < want.tris * 3; k++) if (s.idx.d.readUInt16LE(k * 2) !== corner.readUInt32LE(k * 4)) { bad(`detail level ${i}: faces`); break; }
    const w = file("w"), nb = bones.length;
    for (let k = 0; k < want.verts; k++) for (let j = 0; j < 4; j++) { const v = s.sw.d.d[k * 8 + 4 + j]; if (v && w[k * nb + l.sections[0].bones[s.sw.d.d[k * 8 + j]]] !== v) { bad(`detail level ${i}: weights`); k = 1e9; break; } }
  }
  if (r.p + 6 !== c.data.length) bad(`the model ends ${c.data.length - r.p - 6} bytes early`);
}

module.exports = { check, open };
