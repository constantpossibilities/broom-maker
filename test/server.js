// Puts a finished broom into a copy of a server and takes it out again.   node test/server.js <server> out/broom-<name> [more brooms, all of them new ones]
const fs = require("fs"), path = require("path"), assert = require("assert"), crypto = require("crypto");
const [from, folder, ...more] = process.argv.slice(2).map((p) => path.resolve(p));
const copy = path.join(__dirname, "..", "work", `test-server-${path.basename(folder)}`);   // two of these can run side by side
const PL = require("../tool/places.js"), real = PL.places();
PL.places = () => ({ ...real, server: copy });
const V = require("../tool/server.js"), U = require("../engine/ue.js");
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const state = () => Object.fromEntries(walk(path.join(copy, "resources")).map((f) => [path.relative(copy, f), crypto.createHash("sha1").update(fs.readFileSync(f)).digest("hex")]));

fs.rmSync(copy, { recursive: true, force: true });
fs.cpSync(path.join(from, "resources"), path.join(copy, "resources"), { recursive: true });
if (require(path.join(folder, "server/broom.js")).fresh) try {
  const before = state(), all = [folder, ...more], { check } = require("../engine/check.js");
  for (const f of all) assert.deepEqual(V.put(f), { in: path.basename(f), moved: [] });
  for (const f of all) assert.deepEqual(V.put(f), { in: path.basename(f), moved: [] });
  const now = state();
  for (const f of Object.keys(before)) assert.equal(now[f], before[f], f);
  console.log(`ok   ${all.length} new brooms go in without a question, and nothing else on the server changes`);
  for (const f of all) assert.deepEqual(check(path.join(copy, "resources", path.basename(f), "paks")).filter((w) => !/needs a file nobody has|leads nowhere/.test(w)), []);
  // the files they share must be the same to the last byte
  const files = (f) => { const dir = path.join(f, "paks"), t = require("../engine/check.js").open(path.join(dir, fs.readdirSync(dir).find((n) => n.endsWith(".utoc")))); return new Map(t.all.filter((c) => c.path).map((c) => [c.path, crypto.createHash("sha1").update(c.data).digest("hex")])); };
  const [a, ...others] = all.map(files), shared = [...a.keys()].filter((p) => others.some((o) => o.has(p)));
  for (const o of others) for (const p of shared) if (o.has(p)) assert.equal(o.get(p), a.get(p), p);
  if (others.length) assert(shared.length >= 5);
  console.log(`ok   the ${shared.length} files of the shared carrier are the same in all of them`);
  // nobody else on the server holds the carrier's place
  const taken = new Set([...a.keys()].filter((p) => shared.includes(p)).map((p) => U.N.file(p.replace(/\.\w+$/, "")).toString("hex")));
  for (const r of fs.readdirSync(path.join(from, "resources"))) { const d = path.join(from, "resources", r, "paks"); if (fs.existsSync(d)) for (const n of fs.readdirSync(d).filter((x) => x.endsWith(".utoc"))) for (const id of U.places(path.join(d, n)).entries.keys()) assert(!taken.has(id), r); }
  for (const f of all) assert.deepEqual(V.takeOut(path.basename(f)).left, []);
  assert.deepEqual(state(), before);
  console.log("ok   taken out again: every file is as it was before\nall good");
} finally { fs.rmSync(copy, { recursive: true, force: true }); }
else try {
  const before = state(), item = require(path.join(folder, "server/broom.js")).item, old = Object.keys(require(path.join(copy, "resources/brooms/server/brooms.js"))).length;
  const asked = V.put(folder);
  assert(asked.ask?.length, "it should ask first");
  assert.deepEqual(state(), before);
  console.log(`ok   asks first and changes nothing: ${asked.ask.map((a) => `${a.name} (${a.resource}) holds the place of ${a.place}`)}`);
  const sizes = Object.fromEntries(V.holders(folder).flatMap((h) => h.files).map((f) => [f, U.places(f)]));
  assert(V.put(folder, asked.ask.map((a) => a.resource)).in);
  assert.equal(V.holders(folder).length, 0);
  const tied = Object.values(sizes)[0].swaps.length;
  assert(tied > 0);
  console.log("ok   after a yes nobody else holds the place");
  for (const [f, was] of Object.entries(sizes)) {
    const now = U.places(f);
    assert(now.entries.size < was.entries.size && now.entries.size >= was.entries.size - 3, `${was.entries.size} -> ${now.entries.size}`);
    assert(now.swaps.length < was.swaps.length && now.swaps.length >= was.swaps.length - 2);
    for (const [id, e] of now.entries) assert(e.imports.equals(was.entries.get(id).imports));
    console.log(`ok   ${path.basename(f)}: ${was.entries.size} files, now ${now.entries.size}; redirects ${was.swaps.length}, now ${now.swaps.length}; the rest untouched`);
  }
  delete require.cache[path.join(copy, "resources/brooms/server/brooms.js")];
  const rest = require(path.join(copy, "resources/brooms/server/brooms.js"));
  assert.equal(Object.keys(rest).length, old - 1);
  assert(!Object.values(rest).some((b) => b.item === item));
  console.log(`ok   the other resource lists ${old - 1} brooms instead of ${old}`);
  assert(V.put(folder).in);
  console.log("ok   putting it in again needs no question");
  const out = V.takeOut(path.basename(folder));
  assert.deepEqual(out.left, []);
  assert.deepEqual(state(), before);
  console.log("ok   taken out again: every file is as it was before");
  V.put(folder, asked.ask.map((a) => a.resource));
  fs.appendFileSync(path.join(copy, "resources/brooms/server/brooms.js"), "// newer\n");
  assert.deepEqual(V.takeOut(path.basename(folder)).left, ["brooms"]);
  console.log("ok   does not put old files over a resource that was updated since");
  console.log("all good");
} finally { fs.rmSync(copy, { recursive: true, force: true }); }
