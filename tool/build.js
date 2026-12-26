// The three things the tool does. The page (serve.js) and the command line (make.js) both go through here.
//   give(item)             a broom of the game as a Blender file
//   take(file, options)    reads the edited file; returns what is in it, what is too big, and a number to go on with
//   finish(work, choices)  colours, glow, trail, speed -> a folder for the server and a .zip of it
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");
const { places, ROOT } = require("./places.js");
const CATALOG = require("./catalog.js");
const zip = require("./zip.js");
const { MOVES } = new Function(`${fs.readFileSync(path.join(ROOT, "parts", "client", "moves.js"), "utf8")}; return { MOVES };`)();   // the client script gets the same text

const WORK = path.join(ROOT, "work"), BASES = path.join(WORK, "base"), GIVEN = process.env.BROOM_MAKER_GIVEN ?? path.join(ROOT, "brooms"), OUT = process.env.BROOM_MAKER_OUT ?? path.join(ROOT, "out"), MADE = process.env.BROOM_MAKER_MADE ?? path.join(WORK, "made");   // the tests use folders of their own
const FILES = [".blend", ".glb", ".fbx", ".obj", ".stl", ".ply"];
const KEEP = 4;                                              // taken brooms are large, so only the last few stay

class Problem extends Error {}                               // something the person can do something about

// One Blender at a time: two would fight over the memory.
let queue = Promise.resolve();
function blender(script, args, hear = () => {}) {
  const run = () => new Promise((done, fail) => {
    const exe = places().blender;
    if (!exe) return fail(new Problem("Blender was not found. Install Blender 4.5, or choose blender.exe under Places."));
    const p = spawn(exe, ["-b", "--factory-startup", "--python-exit-code", "3", "-P", path.join(ROOT, script), "--", ...args], { windowsHide: true });
    let rest = "", tail = [], stopped = null;
    const read = (d) => {
      const lines = (rest + d).split(/\r?\n/);
      rest = lines.pop();
      for (const line of lines) {
        const m = line.match(/^OUT (\S+) ?(.*)$/);
        if (m) { if (m[1] === "stop") stopped = m[2]; else hear(m[1], m[2]); }
        else if (line.trim()) { tail.push(line); if (tail.length > 40) tail.shift(); }
      }
    };
    p.stdout.on("data", read);
    p.stderr.on("data", read);
    p.on("error", fail);
    p.on("close", (code) => {
      read("\n");
      if (stopped) return fail(new Problem(stopped));
      if (code === 0) return done();
      fs.mkdirSync(WORK, { recursive: true });
      fs.writeFileSync(path.join(WORK, "last-problem.log"), tail.join("\n"));
      fail(new Error(`Blender stopped (${code}). The last lines are in work/last-problem.log: ${tail.filter((l) => /Error/.test(l)).at(-1) ?? tail.at(-1) ?? ""}`));
    });
  });
  const mine = queue.then(run, run);
  queue = mine.catch(() => {});
  return mine;
}

const known = (item) => { if (!Object.hasOwn(CATALOG, item)) throw new Problem("There is no such broom."); return CATALOG[item]; };

// The game's own broom as plain numbers, read once from the installed game.
function base(item) {
  known(item);
  if (!places().game) throw new Problem("Hogwarts Legacy was not found. Choose its folder under Places.");
  const dir = path.join(BASES, item);
  if (!fs.existsSync(path.join(dir, "model.json"))) {
    fs.rmSync(`${dir}.new`, { recursive: true, force: true });
    require("./extract.js").extract(item, `${dir}.new`);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.renameSync(`${dir}.new`, dir);
  }
  return dir;
}

async function give(item) {
  const { name } = known(item), file = path.join(GIVEN, `${name.replace(/[^\w ]/g, "")}.blend`), made = `${file}.new.blend`;
  const from = base(item);
  fs.mkdirSync(GIVEN, { recursive: true });
  await blender("blender/give.py", [from, made]);
  let to = file;                                             // never over a file somebody may have worked in
  for (let i = 2; fs.existsSync(to); i++) to = file.replace(/\.blend$/, ` ${i}.blend`);
  fs.renameSync(made, to);
  return to;
}

const pictureOf = (item) => path.join(BASES, item, "list.webp");
async function picture(item) {
  const to = pictureOf(item);
  if (!fs.existsSync(to)) {
    const spare = path.join(WORK, `picture-${item}.blend`);
    await blender("blender/give.py", [base(item), spare, to]);
    fs.rmSync(spare, { force: true });
  }
  return to;
}

function tidy(dir) {
  if (!fs.existsSync(dir)) return;
  const all = fs.readdirSync(dir).map((n) => path.join(dir, n)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  for (const old of all.slice(KEEP - 1)) fs.rmSync(old, { recursive: true, force: true });
}

// The files that were handed out, and whether somebody saved something in them since.
function given() {
  if (!fs.existsSync(GIVEN)) return [];
  return fs.readdirSync(GIVEN).filter((n) => n.endsWith(".blend") && !n.endsWith(".new.blend")).map((n) => { const s = fs.statSync(path.join(GIVEN, n)); return { name: n, at: s.mtimeMs, worked: s.mtimeMs - s.birthtimeMs > 20000 }; }).sort((a, b) => b.at - a.at);
}

async function take(file, { item, shrink = false, hear = () => {} } = {}) {
  if (!FILES.includes(path.extname(file).toLowerCase())) throw new Problem(`Broom Maker reads ${FILES.join(", ")} files.`);
  if (!item) {
    hear("step", "Looking which broom this was");
    let mark = null;
    await blender("blender/take.py", ["look", file], (kind, text) => { if (kind === "mark") mark = text; });
    if (!Object.hasOwn(CATALOG, mark)) return { unknown: true };
    item = mark;
  }
  tidy(MADE);
  const from = base(item), id = crypto.randomBytes(6).toString("hex"), dir = path.join(MADE, id), seen = { notes: [] };
  fs.mkdirSync(dir, { recursive: true });
  await blender("blender/take.py", ["make", file, from, dir, ...(shrink ? ["fit"] : [])], (kind, text) => {
    if (kind === "step") hear("step", text);
    else if (kind === "note") seen.notes.push(text);
    else seen[kind] = JSON.parse(text);
  });
  const result = { id, item, base: CATALOG[item].name, file: path.basename(file), notes: seen.notes, found: seen.found, big: seen.big ?? [], way: seen.way ?? {}, heavy: seen.heavy ?? null, ...seen.done };
  fs.writeFileSync(path.join(dir, "result.json"), JSON.stringify(result));
  return result;
}

// ---------------------------------------------------------------- the server folder
const number = (v, low, high, other) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Math.min(high, Math.max(low, Number(v))) : other);
const colour = (v, other) => (/^#[0-9a-f]{6}$/i.test(v ?? "") ? v.toLowerCase() : other);
const slug = (name) => name.normalize("NFKD").replace(/[^\w\s-]/g, "").trim().toLowerCase().replace(/[\s_]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32);
const LONGEST = 9;                                           // letters in a broom's name
const TAKEN = new Set(["broom", "brooms", "look", "help", "smoke", "go", "wardrobe", "stormthorn"]);

function settle(choices) {                             // nothing from the page is used as it comes
  const c = choices ?? {}, t = c.trail ?? {}, p = c.pull ?? {}, name = String(c.name ?? "").replace(/[\u0000-\u001f\u2028\u2029"\\<>%]/g, "").trim(), id = slug(name);
  if (!id || !/[a-z]/.test(id)) throw new Problem("Give your broom a name first.");
  if ([...name].length > LONGEST) throw new Problem("Keep the name under 10 characters.");
  if (TAKEN.has(id)) throw new Problem(`"${name}" is already a command on many servers. Choose another name.`);
  const key = /^(f[1-8]|f1[01]|[a-z0-9])$/.test(String(c.key ?? "").toLowerCase()) ? c.key.toLowerCase() : "";
  return {
    name, id, key, place: Object.hasOwn(CATALOG, c.place) ? c.place : null,   // none: a new broom, next to all others
    pull: { effect: p.effect ?? "none", colour: colour(p.colour, colour(t.colour, "#66aaff")), size: number(p.size, .4, 2, 1), sound: p.sound !== false, away: p.away === true, move: Object.hasOwn(MOVES, p.move ?? "") ? p.move : "none" },
    speed: number(c.speed, .25, 3, 1.3), boostSpeed: number(c.boostSpeed, .25, 3, 2.2), linger: number(c.linger, 0, 10, 2), recharge: number(c.recharge, 0, 1, .06), giveOnJoin: c.giveOnJoin !== false,
    light: c.light?.on ? { colour: colour(c.light.colour, "#ffd9a0"), strength: number(c.light.strength, .1, 3, 1) } : null,
    trail: { ribbon: t.ribbon ?? "none", colour: colour(t.colour, "#66aaff"), fade: colour(t.fade, colour(t.colour, "#66aaff")), width: number(t.width, .4, 2, 1), glow: number(t.glow, .3, 2, 1), bits: t.bits ?? "none", bitsColour: colour(t.bitsColour, "#ffffff"), amount: number(t.amount, .25, 1.75, 1) },
    parts: Object.fromEntries(Object.entries(c.parts ?? {}).filter(([k]) => /^\d+$/.test(k)).map(([k, p]) => [k, {
      ...(colour(p.colour) && { colour: colour(p.colour), strength: number(p.strength, 0, 1, 1) }), ...(p.glow !== undefined && p.glow !== null && { glow: number(p.glow, 0, 12, 0) }),
      ...(colour(p.glowColour) && { glowColour: colour(p.glowColour) }), ...(["matte", "shiny", "metal"].includes(p.finish) && { finish: p.finish }),
    }])),
  };
}


async function finish(work, choices, { hear: told = () => {}, picture: shot } = {}) {
  const hear = async (kind, text) => { told(kind, text); await new Promise((r) => setTimeout(r, 30)); };   // the writing below holds everything up, so let the line out first
  if (!/^[0-9a-f]{12}$/.test(work)) throw new Problem("This broom is not here any more. Drop the file again.");
  const dir = path.join(MADE, work);
  if (!fs.existsSync(path.join(dir, "result.json"))) throw new Problem("This broom is not here any more. Drop the file again.");
  const made = JSON.parse(fs.readFileSync(path.join(dir, "result.json"))), c = settle(choices);
  const U = require("../engine/ue.js"), { broom, fresh: add, tagOf, FRESH, SEAT } = require("../engine/broom.js"), { trail, pullOut } = require("../engine/trails.js"), { check } = require("../engine/check.js");
  if (made.big.some((b) => !b.shrunk)) throw new Problem("Parts of this broom are too big. Shrink them first.");
  await hear("step", "Colouring the pictures");
  fs.writeFileSync(path.join(dir, "choices.json"), JSON.stringify(c));
  await blender("engine/pictures.py", [dir, path.join(dir, "choices.json")]);
  await hear("step", "Writing the game files");
  const resource = `broom-${c.id}`, tag = tagOf(`${c.id} ${work} ${JSON.stringify(c)}`), to = path.join(OUT, resource), fresh = `${to}.new`;
  fs.rmSync(fresh, { recursive: true, force: true });
  const own = { folder: dir, base: base(made.item), tag }, b = c.place ? broom({ ...own, place: c.place }) : add({ ...own, shell: base("BroomMoonTrimmer") });
  const t = trail(c.trail, tag.slice(0, 10)), p = pullOut(c.pull, tag.slice(0, 10));
  U.container(path.join(fresh, "paks"), `Broom_${tag.slice(0, 10)}_P`, [...b.files, ...t.files, ...p.files], b.swaps, true);
  await hear("step", "Checking every link");
  const wrong = check(path.join(fresh, "paks"), { folder: dir, made: b.model, from: { ...b.from, ...t.from, ...p.from } });
  if (wrong.length) {
    fs.writeFileSync(path.join(WORK, "last-problem.log"), wrong.join("\n"));
    throw new Error(`The finished files did not pass the check: ${wrong[0]}`);
  }
  const light = c.light && { color: c.light.colour, low: +(7 * c.light.strength).toFixed(1), high: +(28 * c.light.strength).toFixed(1), radius: 700, at: { x: -95, y: 0, z: 8 } };
  const data = {
    id: c.id, resource, name: c.name, item: c.place ?? FRESH, speed: c.speed, boostSpeed: c.boostSpeed, linger: c.linger, recharge: c.recharge, giveOnJoin: c.giveOnJoin,
    admins: [], localAdmin: true, light, flight: t.flight, turbo: t.turbo, pull: p.pull,
    fresh: c.place ? null : { model: `${b.model}.${b.model.split("/").pop()}`, ...SEAT, move: c.pull.move },
  };
  const put = (file, text) => { fs.mkdirSync(path.dirname(path.join(fresh, file)), { recursive: true }); fs.writeFileSync(path.join(fresh, file), text); };
  const part = (file) => fs.readFileSync(path.join(ROOT, "parts", file), "utf8");
  put("package.json", `${JSON.stringify({ name: resource, version: "1.0.0", description: `${c.name}, a custom broom made with Broom Maker.`, mafiahub: { serverScripts: ["server/main.js"], clientScripts: ["client/main.js"], files: ["client/main.js", "ui/**"], errorBehavior: "restart" } }, null, 2)}\n`);
  put("server/broom.js", `// ${c.name}. ${c.place ? `It takes the place of the game's ${CATALOG[c.place].name}.` : "A new broom, next to all of the game's own."}
// speed and boostSpeed: 0.25 to 3 times a normal broom. linger: seconds a boost takes to fade. recharge: share of the boost refilled each second.
// admins: accountIds allowed to use /${c.id} settings. localAdmin: whoever plays on the server's own computer is an admin too.
module.exports = ${JSON.stringify(data, null, 2)};\n`);
  put("server/main.js", part("server/main.js"));
  put("client/main.js", part("client/main.js").replace("//%MOVES%", () => (c.place ? "" : part("client/moves.js"))).replaceAll("%ID%", c.id).replaceAll("%RESOURCE%", resource).replaceAll("%KEY%", c.key).replaceAll("%NAME%", c.name));
  put("ui/index.html", part("ui/index.html"));
  if (shot) put("ui/picture.webp", shot);
  put("READ ME.txt", [
    `${c.name}`, "", `1. Put this whole folder (${resource}) into the "resources" folder of your ArcaneMP server.`,
    `2. Start the server, or type these two lines in its window:`, "     refresh", `     start ${resource}`,
    `3. In the game, type /${c.id} to get on and off.${c.key ? ` Or press ${c.key.toUpperCase()}.` : ""}`, "",
    `Admins: /${c.id} settings opens the sliders for speed, boost, trail${c.place ? "" : ", pull-out and how the broom sits"}.`,
    ...(c.place ? [`This broom takes the place of the game's ${CATALOG[c.place].name}. Two custom brooms cannot take the same place.`]
      : ["This is a new broom. It replaces none of the brooms in the shops, and you can add as many new ones as you like.", "In the game's own broom menu all new brooms are called House Broom. The chat command picks which one comes."]),
    `If the model does not show, restart the game once: it only reads new files when it starts or joins.`, "",
  ].join("\r\n"));
  fs.rmSync(to, { recursive: true, force: true });
  fs.renameSync(fresh, to);
  zip(to, `${to}.zip`);
  const bytes = fs.readdirSync(path.join(to, "paks")).reduce((s, f) => s + fs.statSync(path.join(to, "paks", f)).size, 0);
  return { resource, folder: to, zip: `${to}.zip`, name: c.name, command: c.id, key: c.key, fresh: !c.place, place: c.place, placeName: CATALOG[c.place]?.name ?? null, megabytes: +(bytes / 1048576).toFixed(1) };
}

// Everything that was made, newest first.
function made() {
  if (!fs.existsSync(OUT)) return [];
  return fs.readdirSync(OUT).filter((n) => fs.existsSync(path.join(OUT, n, "server", "broom.js"))).map((n) => ({ n, at: fs.statSync(path.join(OUT, n)).mtimeMs })).sort((a, b) => b.at - a.at)
    .map(({ n }) => { const file = path.join(OUT, n, "server", "broom.js"); delete require.cache[file]; const b = require(file); return { resource: n, name: b.name, command: b.id, fresh: Boolean(b.fresh), place: b.fresh ? null : b.item, placeName: CATALOG[b.item]?.name ?? null, picture: fs.existsSync(path.join(OUT, n, "ui", "picture.webp")) }; });
}

module.exports = { MOVES, LONGEST, made, given, tidy, base, give, picture, pictureOf, take, finish, settle, slug, Problem, CATALOG, WORK, MADE, OUT, GIVEN, FILES };
