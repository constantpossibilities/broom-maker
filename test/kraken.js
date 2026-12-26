// The tool's own unpacker against the real one, on blocks from all over the game. Needs engine/oo.exe (see engine/oo.cpp).   node test/kraken.js [how many blocks] [first one]
const fs = require("fs"), os = require("os"), path = require("path"), { execFileSync } = require("child_process");
const S = require("../engine/store.js"), { unpack } = require("../engine/kraken.js");
const [many = 1500, first = 0] = process.argv.slice(2).map(Number), le40 = (b, o) => b.readUInt32LE(o) + b[o + 4] * 2 ** 32, le24 = (b, o) => b.readUIntLE(o, 3);
const tocs = S.tocs(), all = tocs.reduce((s, t) => s + t.blocks, 0), step = all / many, picks = [];
let before = 0;
for (const t of tocs) { for (let k = Math.ceil((before - first) / step) * step + first; k < before + t.blocks; k += step) { const o = t.cb + Math.floor(k - before) * 12; if (Math.floor(k - before) >= 0 && t.b[o + 11]) picks.push({ file: t.file.replace(".utoc", ".ucas"), at: le40(t.b, o), n: le24(t.b, o + 5), size: le24(t.b, o + 8) }); } before += t.blocks; }
const tmp = path.join(os.tmpdir(), `bm-k${process.pid}`);
let good = 0, bytes = 0, time = 0;
const wrong = {};
for (let i = 0; i < picks.length; i += 50) {
  const some = picks.slice(i, i + 50);
  fs.writeFileSync(`${tmp}l`, some.map((x) => [x.file, x.at, x.n, x.size, 1].join("|")).join("\n") + "\n");
  execFileSync(path.join(__dirname, "..", "engine", "oo.exe"), [`${tmp}l`, `${tmp}r`]);
  const real = fs.readFileSync(`${tmp}r`);
  let o = 0;
  for (const x of some) {
    const src = Buffer.alloc(x.n), f = fs.openSync(x.file, "r");
    fs.readSync(f, src, 0, x.n, x.at);
    fs.closeSync(f);
    const t = process.hrtime.bigint();
    let what = "different bytes";
    try { if (Buffer.compare(unpack(src, x.size), real.subarray(o, o + x.size)) === 0) what = null; } catch (e) { what = e.message; }
    time += Number(process.hrtime.bigint() - t) / 1e9;
    if (what) (wrong[what] ??= []).push(`${path.basename(x.file)} ${x.at}`); else good++;
    o += x.size;
    bytes += x.size;
  }
}
for (const e of "lr") fs.rmSync(tmp + e);
for (const [w, l] of Object.entries(wrong)) console.log(`FAIL ${l.length} times: ${w} (${l.slice(0, 3).join(", ")})`);
console.log(`${good} of ${picks.length} blocks the same, ${Math.round(bytes / 1e6)} MB, ${Math.round(bytes / 1e6 / time)} MB a second`);
process.exit(good === picks.length ? 0 : 1);
