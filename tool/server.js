// Puts a finished broom into an ArcaneMP server, and takes it out again.
// New brooms stand next to all others and ask for nobody's place. Each broom of the game can hold one custom broom instead: if another one is there already, nothing happens until the person agrees; then the old one makes room:
//   a broom from this tool: its folder is set aside
//   part of a bigger resource: its game files are written again without that one broom, and it is taken off the resource's list
// Everything that is changed is kept first, in the server's folder "broom-maker-backup".
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { places } = require("./places.js");
const CATALOG = require("./catalog.js");

class Problem extends Error {}
const BACKUP = "broom-maker-backup";
const list = (dir) => { try { return fs.readdirSync(dir); } catch { return []; } };
const sum = (file) => crypto.createHash("sha1").update(fs.readFileSync(file)).digest("hex");
const fresh = (file) => { delete require.cache[require.resolve(file)]; return require(file); };
const NOTE = "// Broom Maker:";

function home() {
  const { server } = places();
  if (!server) throw new Problem("Choose your server's folder first (the one with ArcaneMPServer.exe in it).");
  return server;
}

// What a broom's game files change in place, and what they redirect.
function claims(dir) {
  const U = require("../engine/ue.js"), out = [];
  for (const name of list(dir).filter((n) => n.endsWith(".utoc"))) {
    const file = path.join(dir, name), { entries, swaps } = U.places(file);
    out.push({ file, ids: new Set(entries.keys()), swaps: new Set(swaps.map(([a]) => a.toString("hex"))) });
  }
  return out;
}

function stock(ids) {                                        // the ones the game has too: only those can clash
  const U = require("../engine/ue.js"), has = new Set();
  for (const { t } of U.tocs) for (let i = 0; i < t.n; i++) { const o = t.ids + i * 12; if (t.b[o + 11] === 2) { const k = t.b.toString("hex", o, o + 8); if (ids.has(k)) has.add(k); } }
  return has;
}

// The game files that only this broom uses. Other brooms on the server may hang on one of them instead of the cloak: their sparkle, or their material.
function onlyIts(item) {
  if (!Object.hasOwn(CATALOG, item)) return [];              // the carrier of the new brooms
  const U = require("../engine/ue.js"), id = (p) => U.N.file(p).toString("hex");
  const links = (i) => { try { const { imports } = U.header.entry(i); return Array.from({ length: imports.length / 8 }, (_, k) => imports.toString("hex", k * 8, k * 8 + 8)); } catch { return []; } };
  const all = ({ cap, model }) => ["BP_FlyingBroomCapsule_", "BP_FlyingBroomProp_", "BP_FlyingBroom_VendorPreview_"].map((x) => id(cap.replace("BP_FlyingBroomCapsule_", x))).concat(id(model)).flatMap(links);
  const shared = new Set(Object.entries(CATALOG).filter(([k]) => k !== item).flatMap(([, b]) => all(b)));
  return all(CATALOG[item]).filter((i) => !shared.has(i));
}

const isNew = (dir) => { try { return Boolean(fresh(path.join(dir, "server", "broom.js")).fresh); } catch { return false; } };

function nameIn(dir, item) {                                 // what the other resource calls the broom in that place
  try { const b = fresh(path.join(dir, "server", "broom.js")); if (b.item === item) return { name: b.name, own: true }; } catch { /* not from this tool */ }
  try { const all = fresh(path.join(dir, "server", "brooms.js")); for (const [id, b] of Object.entries(all)) if (b.item === item) return { name: b.name, id }; } catch { /* another kind of resource */ }
  return { name: null };
}

// Who holds this broom's place on the server?
function holders(folder) {
  const server = home(), me = path.basename(folder), own = fresh(path.join(folder, "server", "broom.js")), { item } = own;
  const mine = claims(path.join(folder, "paks")), ids = stock(new Set(mine.flatMap((c) => [...c.ids]))), swaps = new Set([...mine.flatMap((c) => [...c.swaps]), ...onlyIts(item)]), found = [];
  for (const resource of list(path.join(server, "resources"))) {
    if (resource === me) continue;
    const dir = path.join(server, "resources", resource);
    if (own.fresh && isNew(dir)) continue;                   // new brooms share their carrier
    const clash = claims(path.join(dir, "paks")).filter((c) => [...ids].some((i) => c.ids.has(i)) || [...swaps].some((s) => c.swaps.has(s)));
    const who = nameIn(dir, item);
    if (clash.length || who.name) found.push({ resource, dir, item, files: clash.map((c) => c.file), ids, swaps, ...who });
  }
  return found;
}

const busy = (error) => (["EBUSY", "EPERM", "EACCES"].includes(error.code) ? new Problem("The server is using these files. Stop the server, then try again.") : error);

function makeRoom(server, h, by) {
  const U = require("../engine/ue.js"), keep = path.join(server, BACKUP, by, h.resource);
  fs.rmSync(keep, { recursive: true, force: true });
  fs.mkdirSync(keep, { recursive: true });
  if (h.own) {
    fs.cpSync(h.dir, path.join(keep, "all"), { recursive: true });
    fs.rmSync(h.dir, { recursive: true });
    fs.writeFileSync(path.join(keep, "note.json"), JSON.stringify({ resource: h.resource, whole: true }));
    return;
  }
  const changed = [], steps = [], scripts = path.join(h.dir, "server");
  for (const file of h.files) {
    const base = file.slice(0, -5), work = path.join(keep, "new");
    for (const x of ["pak", "utoc", "ucas"]) fs.copyFileSync(`${base}.${x}`, path.join(keep, path.basename(`${base}.${x}`)));
    U.trim(file, work, h.ids, h.swaps);
    for (const x of ["pak", "utoc", "ucas"]) steps.push([path.join(work, path.basename(`${base}.${x}`)), `${base}.${x}`]);
  }
  if (h.id) {
    const lists = path.join(scripts, "brooms.js");
    fs.copyFileSync(lists, path.join(keep, "brooms.js"));
    fs.writeFileSync(path.join(keep, "brooms.js.new"), `${fs.readFileSync(lists, "utf8").trimEnd()}\n\n${NOTE} "${by}" has the place of this one.\ndelete module.exports[${JSON.stringify(h.id)}];\n`);
    steps.push([path.join(keep, "brooms.js.new"), lists]);
    const settings = path.join(scripts, "config.js");
    try {
      const others = Object.keys(fresh(lists)).filter((id) => id !== h.id);
      if (fresh(settings).first === h.id && others.length) {
        fs.copyFileSync(settings, path.join(keep, "config.js"));
        fs.writeFileSync(path.join(keep, "config.js.new"), `${fs.readFileSync(settings, "utf8").trimEnd()}\n\n${NOTE} the first broom made room for "${by}".\nmodule.exports.first = ${JSON.stringify(others[0])};\n`);
        steps.push([path.join(keep, "config.js.new"), settings]);
      }
    } catch { /* it has no first broom */ }
  }
  try {
    for (const [from, to] of steps) { fs.copyFileSync(from, to); changed.push({ file: path.relative(h.dir, to), sum: sum(to), kept: path.basename(to) }); }
  } catch (error) {                                          // half changed is worse than not changed
    for (const c of changed) fs.copyFileSync(path.join(keep, c.kept), path.join(h.dir, c.file));
    throw busy(error);
  }
  fs.rmSync(path.join(keep, "new"), { recursive: true, force: true });
  for (const n of list(keep).filter((x) => x.endsWith(".js.new"))) fs.rmSync(path.join(keep, n));
  fs.writeFileSync(path.join(keep, "note.json"), JSON.stringify({ resource: h.resource, changed }));
}

const tell = (h) => ({ resource: h.resource, name: h.name, place: CATALOG[h.item]?.name ?? "House Broom" });

// agree: the names of the resources the person said may make room
function put(folder, agree = []) {
  const server = home(), me = path.basename(folder), to = path.join(server, "resources", me), who = holders(folder);
  const asked = who.filter((h) => !agree.includes(h.resource));
  if (asked.length) return { ask: asked.map(tell) };
  const next = path.join(server, BACKUP, `${me}.new`);
  try {
    for (const h of who) makeRoom(server, h, me);
    fs.rmSync(next, { recursive: true, force: true });
    fs.cpSync(folder, next, { recursive: true });
    if (fs.existsSync(path.join(to, "data"))) fs.cpSync(path.join(to, "data"), path.join(next, "data"), { recursive: true });   // what an admin set in the game stays
    fs.rmSync(to, { recursive: true, force: true });
    fs.renameSync(next, to);
  } catch (error) { throw busy(error); }
  return { in: me, moved: who.map(tell) };
}

function takeOut(me) {
  const server = home(), dir = path.join(server, "resources", me), kept = path.join(server, BACKUP, me), back = [], left = [];
  if (!/^broom-[a-z0-9-]+$/.test(me) || !fs.existsSync(path.join(dir, "server", "broom.js"))) throw new Problem("That broom is not on the server.");
  try {
    fs.rmSync(dir, { recursive: true });
    for (const r of list(kept)) {
      const keep = path.join(kept, r), note = JSON.parse(fs.readFileSync(path.join(keep, "note.json"), "utf8")), to = path.join(server, "resources", r);
      if (note.whole) { if (fs.existsSync(to)) { left.push(r); continue; } fs.cpSync(path.join(keep, "all"), to, { recursive: true }); } else {
        // somebody may have changed or updated the other resource since: then it is newer than what was kept
        if (note.changed.some((c) => !fs.existsSync(path.join(to, c.file)) || sum(path.join(to, c.file)) !== c.sum)) { left.push(r); continue; }
        for (const c of note.changed) fs.copyFileSync(path.join(keep, c.kept), path.join(to, c.file));
      }
      back.push(r);
      fs.rmSync(keep, { recursive: true });
    }
    if (!list(kept).length) fs.rmSync(kept, { recursive: true, force: true });
  } catch (error) { throw busy(error); }
  return { back, left };
}

const inside = () => { const { server } = places(); return server ? list(path.join(server, "resources")).filter((r) => fs.existsSync(path.join(server, "resources", r, "server", "broom.js"))) : []; };

module.exports = { holders, put, takeOut, inside, Problem };
