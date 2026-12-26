// Runs a finished broom's scripts with a pretend server, game and player.   node test/resource.js out/broom-<name> [folder with the ArcaneMP docs as text]
// With the docs, every call the scripts make must exist there. More folders after the docs run on the same server at the same time, for new brooms.
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const RES = path.resolve(process.argv[2]), DOCS = process.argv[3] === "-" ? null : process.argv[3], MORE = process.argv.slice(4).map((d) => path.resolve(d));
const BROOM = require(path.join(RES, "server/broom.js")), ID = BROOM.id, OTHER = MORE[0] && require(path.join(MORE[0], "server/broom.js"));

function strict(name, file, impl) {
  if (DOCS) {
    const text = [file, "server_types.txt", "client_types.txt", "types.txt"].map((f) => fs.readFileSync(path.join(DOCS, f), "utf8")).join("\n").replace(/<[^>]+>/g, "");
    for (const key of Object.keys(impl)) assert(new RegExp(`\\b${key}\\b\\??\\s*[(:]`).test(text), `${name}.${key} is not in the docs`);
  }
  return new Proxy(impl, { get(o, k) { if (typeof k === "string" && !(k in o) && k !== "then") throw new Error(`${name}.${k} is not provided`); return o[k]; } });
}

function world(kept, all = [RES]) {
  let now = 1e6;
  const timers = [], on = {}, fromPage = {}, onClient = {}, log = [], fx = new Map(), lights = new Map(), files = new Map(kept ? [["settings.json", kept]] : []), players = [];
  const set = (again) => (f, ms) => { const t = { f, ms, at: now + ms, again }; timers.push(t); return t; }, clear = (t) => { if (t) t.dead = true; };
  const tick = (ms) => {
    const end = now + ms;
    for (;;) {
      const t = timers.filter((x) => !x.dead && x.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!t) break;
      now = Math.max(now, t.at);
      if (t.again) t.at += t.ms; else t.dead = true;
      t.f();
    }
    now = end;
  };
  const clock = { setInterval: set(true), setTimeout: set(false), clearInterval: clear, clearTimeout: clear, Date: class extends Date { static now() { return now; } }, console: { log: (...a) => log.push(a.join(" ")), warn: (...a) => log.push(`WARN ${a.join(" ")}`) } };
  const fakeFs = { readFileSync: (f) => { if (!files.has(path.basename(f))) throw Object.assign(new Error("none"), { code: "ENOENT" }); return files.get(path.basename(f)); }, writeFileSync: (f, d) => files.set(path.basename(f), d), mkdirSync() {} };
  const run = (res, file, globals) => vm.runInNewContext(`(function(require,module,exports,__dirname){${fs.readFileSync(path.join(res, file), "utf8")}\n})`, globals)((r) => (r === "fs" ? fakeFs : r === "path" ? path : require(path.join(res, "server/broom.js"))), {}, {}, path.join(res, "server"));
  const thing = (map, key, o, more) => { const e = { key, o, on: null, setVirtualWorld() {}, attachTo(p, at) { assert(Number.isFinite(at.x + at.y + at.z)); e.on = p.id; return true; }, set(x) { Object.assign(e.o, x); }, destroy() { if (map.get(key) === e) map.delete(key); return true; }, ...more }; assert(!map.has(key) || /:(pull|flash):/.test(key), `${key} is made twice`); map.set(key, e); if (o.ttl) set(false)(() => { if (map.get(key) === e) map.delete(key); }, o.ttl * 1000); return e; };
  const sounds = [], steady = (map) => [...map.values()].filter((e) => !/:(pull|flash):/.test(e.key));
  for (const res of all) run(res, "server/main.js", {
    ...clock, Audio: strict("Audio", "server_Audio.txt", { playSoundOnPlayer: (p, name, o) => { assert(name && o.range > 0 && o.duration > 0); sounds.push(name); return 1; } }), Events: { on: (n, f) => (on[n] ??= []).push(f), onClient: (n, f) => (fromPage[n] ??= []).push(f) }, PlayerManager: { getAll: () => players.map((p) => p.api) },
    Fx: strict("Fx", "server_Fx.txt", { create: (key, p, o) => { assert(/^\/Game\/.+\/(\w+)\.\1$/.test(p), p); assert(o.scale > 0 && [o.x, o.y, o.z].every(Number.isFinite)); return thing(fx, key, o, { p }); } }),
    Light: { create: (key, kind, o) => { assert(kind === "point" && o.intensity > 0 && /^#/.test(o.color)); return thing(lights, key, { ...o }); } },
  });
  const w = { tick, log, files, on, sounds, bursts: () => fx.size - steady(fx).length, get fx() { return new Map(steady(fx).map((e) => [e.key, e])); }, get lights() { return new Map(steady(lights).map((e) => [e.key, e])); }, fire: (n, ...a) => (on[n] ?? []).forEach((f) => f(...a)) };
  w.join = (id, ip = "127.0.0.1") => {
    const bag = new Set(), p = { bag, chat: [], speed: null, tier: null, said: [], equipped: null, mounted: false, turbo: false, boost: 1, binds: {}, page: null, added: 0, hears: {}, held: new Map(), moves: [], around: false };
    const kept = new Map(), change = (k, v) => { const was = kept.get(k); if (was === v) return false; if (v === undefined) kept.delete(k); else kept.set(k, v); w.fire("entityStateChange", p.api, k, v, was); return true; };
    p.state = kept;
    const real = strict("player", "server_Player.txt", {
      nickname: `P${id}`, virtualWorld: 0, connected: true, location: () => ({ x: 1, y: 2, z: 3, areaId: "Overland" }), sendChat: (t) => p.chat.push(t),
      setBroomSpeedMultiplier: (v) => { assert(v === null || (v >= .25 && v <= 3), `speed ${v}`); p.speed = v; }, setBroomUpgradeTier: (v) => { p.tier = v; },
      emit: (n, json) => (p.hears[n] ?? []).forEach((f) => f(JSON.parse(json))),
      state: { get: (k) => kept.get(k), has: (k) => kept.has(k), set: (k, v, o) => { assert(k.length <= 64 && ["server", "owner", "broadcast"].includes(o.scope)); return change(k, v); }, remove: (k) => change(k, undefined) },
      inventory: { has: (i) => bag.has(i), give: (i, n, o, done) => { bag.add(i); done(null); } },
    });
    const every = { id, ip, accountId: `a${id}` };
    p.api = new Proxy({}, { get: (_, k) => (k in every ? every[k] : real[k]) });
    players.push(p);
    w.fire("loadingFinished", p.api);
    const prop = (o) => { for (const k of ["x", "y", "z", "pitch", "yaw", "roll", "scale"]) assert(Number.isFinite(o[k]), `${k} of the held broom`); return o; };
    for (const res of all) run(res, "client/main.js", {
      ...clock, Events: { on: (n, f) => (p.hears[n] ??= []).push(f), emitServer: (n, v) => (fromPage[n] ?? []).forEach((f) => f(p.api, JSON.parse(JSON.stringify(v)))) },
      LocalPlayer: strict("LocalPlayer", "client_LocalPlayer.txt", {
        muteNotifications() {},
        equipProp: (path_, o) => { assert(/^\/Game\/.+\/(\w+)\.\1$/.test(path_) && o.key.length <= 32); if (p.old) return false; p.held.set(o.key, { path: path_, socket: o.socket, at: prop(o.offset) }); assert(p.held.size <= 6); return true; },
        setPropOffset: (key, o) => { if (!p.held.has(key)) return false; p.held.get(key).at = prop(o); p.moves.push(o); return true; }, clearProp: (key) => p.held.delete(key),
      }), Game: strict("Game", "client_Game.txt", { notify: (t) => p.said.push(t) }),
      Keybinds: strict("Keybinds", "client_Keybinds.txt", { define: (k, o) => { p.binds[k] = o.key; } }),
      Broom: strict("Broom", "client_Broom.txt", { state: () => ({ mountSettled: p.mounted, mountedOrTransitioning: p.mounted || p.around, turbo: p.turbo, boost: p.boost }), inventory: () => ({ equippedId: p.equipped }), equip: (i) => { assert(bag.has(i)); p.equipped = i; }, mount: () => { p.mounted = true; }, dismount: () => { p.mounted = false; return true; }, addBoost: (v) => { assert(v > 0 && v < 1); p.added += v; }, isMounted: () => p.mounted, canMount: () => true }),
      Web: { createView: (url) => { assert(fs.existsSync(path.join(RES, url.replace(`fw://resources/${path.basename(res)}/`, ""))), url); p.page = { on: {}, got: [] }; return 5; }, destroyView: () => { p.page = null; }, on: (v, n, f) => { p.page.on[n] = f; }, emit: (v, n, d) => p.page.got.push([n, d]) },
    });
    p.type = (text) => { const [name, ...args] = text.slice(1).split(" "); w.fire("chatCommand", p.api, text, name, args); };
    tick(300);
    return p;
  };
  return w;
}

let count = 0;
const T = (name, f) => { f(); count++; console.log(`ok   ${name}`); };
const riding = (w) => { const p = w.join(1); p.type(`/${ID}`); w.tick(2000); return p; };

try {
  T("a player who joins gets the broom and hears how to use it", () => { const w = world(), p = w.join(1); assert.equal(p.bag.has(BROOM.item), BROOM.giveOnJoin); if (BROOM.giveOnJoin) assert.match(p.chat[0], new RegExp(`/${ID} `)); });
  BROOM.giveOnJoin = true;                                     // the rest is about riding, so everybody has one
  T("the command gets them on, with speed, trail and light", () => { const w = world(), p = riding(w); assert(p.mounted); assert.equal(p.equipped, BROOM.item); assert.equal(p.speed, BROOM.speed); assert.equal(p.tier, 3); assert.equal(w.fx.size, BROOM.flight.length); assert([...w.fx.values()].every((e) => e.on === 1)); assert.equal(w.lights.size, BROOM.light ? 1 : 0); });
  T("the command again gets them off, and everything is cleaned up", () => { const w = world(), p = riding(w); p.type(`/${ID}`); w.tick(500); assert(!p.mounted); assert.equal(p.speed, null); assert.equal(p.tier, null); assert.equal(w.fx.size + w.lights.size, 0); });
  T("another broom of the game stays as it is", () => { const w = world(), p = w.join(1); p.equipped = "SomethingElse"; p.mounted = true; w.tick(1000); assert.equal(p.speed, null); assert.equal(w.fx.size, 0); });
  T("a boost is faster and has the big trail, and fades back", () => { const w = world(), p = riding(w); p.turbo = true; w.tick(300); assert.equal(p.speed, BROOM.boostSpeed); assert.equal(w.fx.size, BROOM.flight.length + BROOM.turbo.length); p.turbo = false; w.tick(BROOM.linger * 500); if (BROOM.linger >= 1 && BROOM.speed !== BROOM.boostSpeed) assert(p.speed > Math.min(BROOM.speed, BROOM.boostSpeed) && p.speed < Math.max(BROOM.speed, BROOM.boostSpeed), `${p.speed}`); w.tick(BROOM.linger * 1000 + 600); assert.equal(p.speed, BROOM.speed); assert.equal(w.fx.size, BROOM.flight.length); });
  T("boost after boost without a gap leaves nothing behind", () => { const w = world(), p = riding(w); for (let i = 0; i < 8; i++) { p.turbo = true; w.tick(400); p.turbo = false; w.tick(300); } w.tick(12000); assert.equal(w.fx.size, BROOM.flight.length); assert.equal(p.speed, BROOM.speed); });
  T("the boost refills while cruising", () => { const w = world(), p = riding(w), a = p.added; w.tick(5000); assert(Math.abs(p.added - a - BROOM.recharge * 5) < BROOM.recharge * .2 + 1e-9); });
  T("the settings page opens for an admin, and a slider works at once and is kept", () => { const w = world(), p = riding(w); p.type(`/${ID} settings`); assert(p.page); p.page.on.ready(); assert.equal(p.page.got[0][1].sliders.length, 5 + (BROOM.pull ? 1 : 0) + (BROOM.fresh ? 4 : 0)); p.page.on.admin({ act: "set", key: "speed", value: 1.9 }); assert.equal(p.speed, 1.9); p.page.on.admin({ act: "set", key: "trail", value: 2 }); assert([...w.fx.values()].every((e, i) => e.o.scale === BROOM.flight[i].scale * 2)); assert.equal(JSON.parse(w.files.get("settings.json")).speed, 1.9); const again = world(w.files.get("settings.json")), q = riding(again); assert.equal(q.speed, 1.9); p.page.on.admin({ act: "reset" }); assert.equal(p.speed, BROOM.speed); p.page.on.close(); assert.equal(p.page, null); });
  T("a page that never answers gives the controls back", () => { const w = world(), p = w.join(1); p.type(`/${ID} settings`); w.tick(9000); assert.equal(p.page, null); });
  T("nobody else can change it", () => { const w = world(), p = w.join(2, "10.0.0.7"); p.type(`/${ID} set speed 3`); p.type(`/${ID} settings`); assert.equal(p.page, null); assert.equal(w.files.size, 0); });
  T("numbers that make no sense are refused", () => { const w = world(), p = w.join(1); for (const bad of ["set speed 99", "set speed x", "set constructor 1", "set"]) p.type(`/${ID} ${bad}`); assert.equal(w.files.size, 0); });
  T("two riders at once keep apart", () => { const w = world(), p = riding(w), q = w.join(2, "10.0.0.7"); q.type(`/${ID}`); w.tick(2000); assert.equal(w.fx.size, BROOM.flight.length * 2); q.type(`/${ID}`); w.tick(500); assert.equal(w.fx.size, BROOM.flight.length); assert(p.mounted); });
  T("somebody who drops out mid-flight leaves no trail hanging in the air", () => { const w = world(), p = riding(w); p.turbo = true; w.tick(300); w.fire("playerDisconnected", p.api); assert.equal(w.fx.size + w.lights.size, 0); });
  T("switching the resource off puts everything back", () => { const w = world(), p = riding(w); w.fire("resourceStop", BROOM.resource); assert.equal(p.speed, null); assert.equal(w.fx.size + w.lights.size, 0); });
  if (BROOM.pull) {
    T("getting on: it comes out of its effect, with a sound", () => { const w = world(), p = w.join(1); p.equipped = BROOM.item; p.around = true; w.tick(300); assert.equal(w.bursts(), 1); assert.equal(w.sounds.length, BROOM.pull.sound ? 1 : 0); p.mounted = true; w.tick(6000); assert.equal(w.bursts(), 0); assert.equal(w.sounds.length, BROOM.pull.sound ? 1 : 0); });
    T(`getting off: ${BROOM.pull.away ? "the same again" : "no effect"}`, () => { const w = world(), p = riding(w); w.tick(5000); p.type(`/${ID}`); w.tick(300); assert.equal(w.bursts(), BROOM.pull.away ? 1 : 0); });
    T("an admin can switch the effect off", () => { const w = world(), p = w.join(1); p.type(`/${ID} set pull 0`); p.type(`/${ID}`); w.tick(300); assert.equal(w.bursts(), 0); });
  }
  if (BROOM.fresh) {
    const key = `bm:${ID}`;
    T("a new broom is held under the rider, and ends in its place", () => { const w = world(), p = riding(w), h = p.held.get(key); w.tick(2000); assert.equal(h.path, BROOM.fresh.model); assert.equal(h.socket, "SKT_Reference"); assert(Math.abs(h.at.y - 17.43) < .01 && Math.abs(h.at.z - 17.24) < .01 && Math.abs(h.at.roll + 90) < .01 && h.at.scale === 1); });
    T("it goes when they get off, and does not come back while they climb down", () => { const w = world(), p = riding(w); p.around = true; p.mounted = false; w.tick(1500); assert.equal(p.held.size, 0); p.around = false; w.tick(500); assert.equal(p.held.size, 0); });
    T("an admin moves it while somebody sits on it", () => { const w = world(), p = riding(w); w.tick(2000); p.type(`/${ID} set up 6`); assert(Math.abs(p.held.get(key).at.y - 11.43) < .01); p.type(`/${ID} set size 1.2`); assert.equal(p.held.get(key).at.scale, 1.2); });
    T("a game that has not read the files yet says so once", () => { const w = world(), p = w.join(1); p.old = true; p.type(`/${ID}`); w.tick(5000); assert.equal(p.said.filter((t) => /Restart your game/.test(t)).length, 1); });
    T("switching the resource off takes it away", () => { const w = world(), p = riding(w); w.fire("resourceStop", BROOM.resource); (p.hears.resourceStop ?? []).forEach((f) => f(BROOM.resource)); assert.equal(p.held.size, 0); assert.equal(p.state.size, 0); });
  }
  if (OTHER?.fresh) {
    const two = () => world(null, [RES, ...MORE]), key = `bm:${ID}`, other = `bm:${OTHER.id}`, only = (w, p, b) => { assert.deepEqual([...p.held.keys()], [`bm:${b.id}`]); assert.equal(p.speed, b.speed); assert.equal(w.fx.size, b.flight.length); assert([...w.fx.keys()].every((k) => k.startsWith(`${b.id}:`))); };
    T("two new brooms on one server: each command brings its own", () => { const w = two(), p = w.join(1); p.type(`/${OTHER.id}`); w.tick(4000); assert(p.mounted); only(w, p, OTHER); });
    T("changing from one to the other in the air", () => { const w = two(), p = w.join(1); p.type(`/${ID}`); w.tick(4000); only(w, p, BROOM); p.type(`/${OTHER.id}`); w.tick(4000); assert(p.mounted); only(w, p, OTHER); p.type(`/${ID}`); w.tick(4000); only(w, p, BROOM); });
    T("changing in the middle of a boost", () => { const w = two(), p = w.join(1); p.type(`/${ID}`); w.tick(4000); p.turbo = true; w.tick(500); p.type(`/${OTHER.id}`); w.tick(500); assert.equal(p.speed, OTHER.boostSpeed); p.turbo = false; w.tick(12000); only(w, p, OTHER); });
    T("the one they ride is switched off: the other one takes over", () => { const w = two(), p = w.join(1); p.type(`/${ID}`); w.tick(4000); w.fire("resourceStop", BROOM.resource); w.tick(4000); only(w, p, OTHER); });
    T("two riders on different new brooms", () => { const w = two(), p = w.join(1), q = w.join(2, "10.0.0.7"); p.type(`/${ID}`); q.type(`/${OTHER.id}`); w.tick(4000); assert.deepEqual([[...p.held.keys()], [...q.held.keys()]], [[key], [other]]); assert.equal(p.speed, BROOM.speed); assert.equal(q.speed, OTHER.speed); });
  }
  console.log(`all ${count} good`);
} catch (e) { console.error(`FAIL ${e.stack}`); process.exit(1); }
