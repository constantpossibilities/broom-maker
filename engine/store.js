// Reads files out of the game's .utoc/.ucas containers. Read only.
const fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const { places, PAKS } = require("../tool/places.js");
const GAME = places().game;
if (!GAME) throw new Error("Hogwarts Legacy was not found on this computer.");
const DIR = GAME + "/" + PAKS + "/";
function openToc(file) {
  const b = fs.readFileSync(file), u = (o) => b.readUInt32LE(o);
  const t = { file, b, head: u(20), n: u(24), blocks: u(28), bs: u(32), methods: u(36), ml: u(40), blockSize: u(44), dirSize: u(48), parts: u(52), id: b.readBigUInt64LE(56), flags: b[80], partSize: b.readBigUInt64LE(88) };
  t.ids = t.head; t.ol = t.ids + t.n * 12; t.cb = t.ol + t.n * 10; t.mn = t.cb + t.blocks * t.bs; let p = t.mn + t.methods * t.ml;
  if (t.flags & 4) { const h = u(p); p += 4 + h * 2 + t.blocks * 20; }
  t.dir = p; t.meta = p + t.dirSize; return t;
}
const TMP = require("os").tmpdir();
const be40 = (b, o) => b[o] * 2 ** 32 + b.readUInt32BE(o + 1);
const le40 = (b, o) => b.readUInt32LE(o) + b[o + 4] * 2 ** 32;
const le24 = (b, o) => b.readUIntLE(o, 3);
function chunk(t, i) { return { i, id: t.b.subarray(t.ids + i * 12, t.ids + i * 12 + 12), type: t.b[t.ids + i * 12 + 11], off: be40(t.b, t.ol + i * 10), len: be40(t.b, t.ol + i * 10 + 5) }; }
function read(t, i) {
  const c = chunk(t, i), first = Math.floor(c.off / t.blockSize), last = Math.floor((c.off + c.len - 1) / t.blockSize), lines = [];
  for (let k = first; k <= last; k++) { const o = t.cb + k * 12; lines.push([t.file.replace(".utoc", ".ucas"), le40(t.b, o), le24(t.b, o + 5), le24(t.b, o + 8), t.b[o + 11]].join("|")); }
  const l = path.join(TMP, `bm-l${process.pid}`), r = path.join(TMP, `bm-r${process.pid}`); fs.writeFileSync(l, lines.join("\n") + "\n");
  execFileSync(path.join(__dirname, "oo.exe"), [l, r]); const all = fs.readFileSync(r); fs.unlinkSync(l); fs.unlinkSync(r); const s = c.off - first * t.blockSize; return all.subarray(s, s + c.len);
}
function files(t) {
  const b = t.b; let q = t.dir; const str = () => { const l = b.readInt32LE(q); q += 4; let s; if (l >= 0) { s = b.toString("latin1", q, q + Math.max(0, l - 1)); q += l; } else { s = b.toString("utf16le", q, q + (-l - 1) * 2); q += -l * 2; } return s; };
  const out = new Map(); if (!t.dirSize) return out; const mount = str(), nd = b.readUInt32LE(q); q += 4; const D = q; q += nd * 16; const nf = b.readUInt32LE(q); q += 4; const F = q; q += nf * 12; const ns = b.readUInt32LE(q); q += 4; const S = []; for (let i = 0; i < ns; i++) S.push(str());
  const NO = 0xffffffff, st = [[0, mount.replace(/^(\.\.\/)+/, "")]];
  while (st.length) { const [i, pre] = st.pop(), o = D + i * 16, nm = b.readUInt32LE(o), ch = b.readUInt32LE(o + 4), sib = b.readUInt32LE(o + 8); let fi = b.readUInt32LE(o + 12); if (sib !== NO) st.push([sib, pre]); const here = nm === NO ? pre : pre + S[nm] + "/"; if (ch !== NO) st.push([ch, here]); while (fi !== NO) { out.set((here + S[b.readUInt32LE(F + fi * 12)]).replace(/^\/?Phoenix\/Content\//, "/Game/").replace(/\/\/+/g, "/"), b.readUInt32LE(F + fi * 12 + 8)); fi = b.readUInt32LE(F + fi * 12 + 4); } }
  return out;
}
module.exports = { DIR, openToc, chunk, read, files, tocs: () => fs.readdirSync(DIR).filter((f) => f.endsWith(".utoc")).map((f) => openToc(DIR + f)) };
