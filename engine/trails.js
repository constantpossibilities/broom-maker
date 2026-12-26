// Makes a broom's trail out of the game's own effects, with the colours, sizes and amounts somebody chose.
//
// The game's effects are made for moths and flying keys: far too small to see behind a broom. Copies of four of them are rewritten here:
//   ribbon  a band of light, smoke or flame     (Leviosa's ribbon)
//   sparks  a stream of glowing points          (dragon fire)
//   pieces  a stream of real things             (bursting papers)
// Two rules came out of flying them (2026-12-25). The camera follows 3.5 m behind, so whatever stands still in the air is past it in a sixth of a second:
// pieces are carried along with the broom at first and fall behind little by little. And seen from the saddle everything looks twice as big, so sizes stay
// modest, and all of it fades out while the broom hangs in the air.
// Sizes in centimetres, times in seconds, colours above 1 glow.
const F = require("./fxkit.js");
const { Effect } = F;

const HOME = "/Game/VFX/Mechanics/Broom/Trail/BroomMaker/VFX_NS_";
const SPEED = 496, WAY = 512, SIZE = 560;                    // where an effect finds the broom's speed, its direction, and its own size

const between = (stops) => (t) => {
  let i = 1;
  while (i < stops.length - 1 && t > stops[i][0]) i++;
  const [a, p] = stops[i - 1], [b, q] = stops[i], k = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return Array.isArray(p) ? p.map((x, j) => x + (q[j] - x) * k) : p + (q - p) * k;
};

const slot = (e, s) => ["r", e.reg(s)];
const op = (name, to, ...a) => ({ op: name, a, d: [to[1]] });

// How fast the broom flies, as a share: 0 up to 3 m/s, 1 from 12 m/s. low: what is left at rest.
function pace(e, id, low = 0) {
  const s = e.script(id), n = (x) => e.lit(s, x), v = slot(e, s), V = (i) => ["c", SPEED + i * 4];
  e.more(id, op("mul", v, V(0), V(0)), op("mad", v, V(1), V(1), v), op("mad", v, V(2), V(2), v), op("sqrt", v, v), op("mad", v, v, n(1 / 900), n(-1 / 3)), op("clamp", v, v, n(low), n(1)));
  return v;
}

// Carried along: the broom's own speed is added to what a piece got, also for the bit of a frame it has already lived.
function carry(e, share) {
  const s = e.script("start"), k = e.lit(s, share), age = e.out("start", "Age")[0].a[1];
  for (let i = 0; i < 3; i++) {
    const v = slot(e, s);
    e.more("start", op("mul", v, ["c", SPEED + i * 4], k));
    for (const name of ["Velocity", "Previous.Velocity"]) {
      const o = e.out("start", name)[i], x = slot(e, s);
      e.more("start", op("add", x, o.a[1], v));
      o.a[1] = x;
    }
    const o = e.out("start", "Position")[i], p = slot(e, s);
    e.more("start", op("mad", p, v, age, o.a[1]));
    o.a[1] = p;
  }
}

// Nothing flies ahead: when the broom brakes, whatever it carried along brakes with it instead of shooting past the rider.
function stayBehind(e) {
  const s = e.script("move"), n = (x) => e.lit(s, x), o = e.out("move", "Velocity"), X = (i) => ["c", WAY + i * 4], V = (i) => ["c", SPEED + i * 4], f = slot(e, s), b = slot(e, s);
  e.more("move", op("mul", f, o[0].a[1], X(0)), op("mad", f, o[1].a[1], X(1), f), op("mad", f, o[2].a[1], X(2), f),
    op("mul", b, V(0), X(0)), op("mad", b, V(1), X(1), b), op("mad", b, V(2), X(2), b),
    op("max", b, b, n(0)), op("sub", f, f, b), op("max", f, f, n(0)), op("neg", f, f));
  for (let i = 0; i < 3; i++) {
    const r = slot(e, s);
    e.more("move", op("mad", r, X(i), f, o[i].a[1]));
    o[i].a[1] = r;
  }
}

// Only at the very start: after `over` seconds nothing new begins, and what is there lives to its end.
function once(e, over) {
  const s = e.script("system"), at = s.ops.findIndex((o) => o.op === "floor") - 1, many = s.ops[at];
  // its age: what the time of this frame is added to, as long as nothing else is written over it afterwards
  const age = s.ops.slice(0, at).filter((o, i) => o.op === "add" && o.a[0][0] === "r" && o.a[1].join() === "c,0" && !s.ops.slice(i + 1, at).some((x) => x.d?.includes(o.d[0]))).at(-1);
  if (at < 1 || !age || many.op !== "mad") throw new Error("this effect counts its particles another way");
  const young = slot(e, s), none = e.lit(s, 0), rate = slot(e, s);
  s.ops.splice(at, 0, op("cmplt", young, ["r", age.d[0]], e.lit(s, over)), op("select", rate, young, many.a[0], none));
  many.a[0] = rate;
}

const done = (e, name) => ({ ...e.save(HOME + name), source: e.src.p });

// A band joined to the broom. It stays thin until it is past the camera and opens up behind it, for those who watch.
function ribbon(name, { width, life, look, colours, solid = [[0, .7], [.12, .4], [.3, .5], [1, 0]] }) {
  const e = new Effect("VFX_NS_Leviosa_PrepRibbon_V3"), rate = 30;
  e.num("system", "select", -.2, 0).num("system", "select", .25, 1e6).num("system", "mul", 12, rate).num("system", "outputdata_float", 12, rate);   // the original comes and goes
  e.num("start", "div", .5, life).num("start", "cmplt", .4999, life - 1e-4).num("start", "outputdata_float", .5, life);
  e.num("start", "mul", 1.5, width / 20).num("start", "outputdata_float", 1.5, width / 20);
  e.curve("move", "FloatFromCurve003.FloatCurve", between([[0, .1], [.04, .3], [.18, .36], [.45, 1], [1, .35]]));
  e.curve("move", "ColorFromCurve.ColorCurve", (t) => [...between(colours)(t), 1]).curve("move", "FloatCurve001", between(solid));
  e.sized("start", "RibbonWidth").sized("move", "RibbonWidth");
  for (const id of ["start", "move"]) {
    const share = pace(e, id), s = e.script(id);
    for (const o of e.out(id, "RibbonWidth")) {
      const r = slot(e, s);
      e.more(id, op("mul", r, o.a[1], share));
      o.a[1] = r;
    }
  }
  if (look) e.swapFile("VFX_MI_Flame_Ribbon_AMTentacula", look);
  return done(e, name);
}

// around: how far from the broom's tail they start, push: how fast they scatter, long: length against width
function sparks(name, { rate, size: [a, b], long = [3, 1.5], life: [l0, l1], around = 16, push = 70, lift = 0, swirl = 260, colours, solid = [[0, 0], [.06, 1], [.6, .8], [1, 0]], low = .35, over = 0 }) {
  const e = new Effect("VFX_NS_DragonFire_Impact");
  e.num("system", "select", 5, 1e6, 2).num("system", "mul", 1178.9, rate).num("start", "random", 4000, push * 2).num("start", "random", 3000, push * 2).num("start", "add", -2000, -push, 2).num("start", "mul", 24.832, around, 3);
  e.num("start", "random", .74843, l1 - l0).num("start", "add", .63636, l0);
  const s = e.script("start"), share = pace(e, "start", low), n = (x) => e.lit(s, x), X = slot(e, s), Y = slot(e, s), dice = slot(e, s), L = slot(e, s);
  e.more("start", op("random", dice, n(1)), op("mad", X, dice, n(b - a), n(a)), op("mul", X, X, ["c", SIZE]), op("mul", X, X, share), op("mad", L, dice, n(long[1]), n(long[0])), op("mul", Y, X, L));
  for (const what of ["SpriteSize", "Previous.SpriteSize"]) {
    const o = e.out("start", what);
    o[0].a[1] = X;
    o[1].a[1] = Y;
  }
  for (const id of ["start", "move"]) e.num(id, "mul", 1470.1, swirl, 2).num(id, "mad", 1470.1, swirl).num(id, "mad", 887.07, lift).num(id, "mad", 4.4852, .5);
  e.curve("move", "Color.ColorCurve", (t) => [...between(colours)(t), between(solid)(t)]);
  carry(e, .93);
  stayBehind(e);
  if (over) once(e, over);
  return done(e, name);
}

// size: share of the thing's own size, rise and fall: up at first, down later, spin: [axis, turns a second, how differently they begin 0..2]
function pieces(name, { mesh, look, rate, size: [a, b], life: [l0, l1], around = 16, push = 70, rise = 0, fall = -40, noise = .35, drag = [.3, 1.2], spin: [axis, turns, begin], low = 0, over = 0 }) {
  const e = new Effect("VFX_NS_PaperBurst");
  e.num("start", "add", -50, fall);                          // first, before other numbers can become -50
  e.num("system", "select", 5, 1e6, 2).num("system", "select", .1, 0, 2).num("system", "mul", 500, rate).num("start", "random", 1600, push * 2, 2).num("start", "add", -800, -push, 2)
    .num("start", "random", 900, push * 2).num("start", "add", 100, rise - push).num("start", "mul", 10, around, 3);
  const isTwo = (i) => i.op === "random" && i.a[0][0] === "c" && Math.abs(e.script("start").lits[(i.a[0][1] - e.script("start").base) / 4].readFloatLE(0) - 2) < 1e-6;
  const lifetime = e.script("start").ops.find(isTwo);        // the first of the two is the length of its life
  e.num("start", "random", 2, l1 - l0, 1, (i) => i === lifetime).num("start", "add", 5, l0).num("start", "mul", 3, noise).num("move", "mul", 3, noise).num("move", "mad", -50, fall);
  e.curve("move", "Drag.FloatCurve001", between([[0, drag[0]], [1, drag[1]]]));
  const length = Math.hypot(...axis), along = axis.map((x) => x / length);
  for (const id of ["start", "move"]) {
    const s = e.script(id), n = (x) => e.lit(s, x), dice = e.out(id, "MaterialRandom")[0].a[1], age = e.out(id, "Age")[0].a[1], share = e.out(id, "NormalizedAge")[0].a[1];
    const S = slot(e, s), f = slot(e, s), h = slot(e, s), sn = slot(e, s), cs = slot(e, s), way = slot(e, s);
    // the same size all its life but for the first and last moments
    e.more(id, op("mad", S, dice, n(b - a), n(a)), op("mul", S, S, ["c", SIZE]), op("mul", S, S, pace(e, id, low)), op("mul", f, age, n(8)), op("add", f, f, n(.25)), op("clamp", f, f, n(0), n(1)), op("mul", S, S, f),
      op("sub", f, n(1), share), op("mul", f, f, n(6)), op("clamp", f, f, n(0), n(1)), op("mul", S, S, f));
    for (const what of id === "start" ? ["Scale", "Previous.Scale"] : ["Scale"]) e.out(id, what).forEach((o) => { o.a[1] = S; });
    // turning, half of them the other way round, each from its own angle
    e.more(id, op("mul", h, dice, n(97)), op("frac", h, h), op("mul", sn, dice, n(41)), op("frac", sn, sn), op("cmpgt", way, sn, n(.5)), op("select", way, way, n(Math.PI * turns), n(-Math.PI * turns)),
      op("mul", h, h, n(Math.PI * begin)), op("mad", h, age, way, h), op("sin", sn, h), op("cos", cs, h));
    const q = along.map((x) => { const r = slot(e, s); e.more(id, op("mul", r, sn, n(x))); return r; });
    for (const what of id === "start" ? ["MeshOrientation", "Previous.MeshOrientation"] : ["MeshOrientation"]) e.out(id, what).forEach((o, i) => { o.a[1] = i < 3 ? q[i] : cs; });
  }
  if (mesh !== "VFX_SM_Paper_Curled") e.swapFile("VFX_SM_Paper_Curled", mesh);
  if (look) e.cover(look);
  carry(e, .93);
  stayBehind(e);
  if (over) once(e, over);
  return done(e, name);
}

// ---------------------------------------------------------------- what people choose from. page/trail.js draws the same list
const RIBBONS = {
  light: { title: "Light", look: "VFX_MI_Ribbon_Smooth_Wand", width: 22, life: 1.1, glow: 8 },
  magic: { title: "Magic mist", look: "VFX_MI_RibbonLeviosa", width: 26, life: 1.2, glow: 6 },
  smoke: { title: "Smoke", look: "VFX_MI_RibbonSmokeWhisp", width: 34, life: 1.2, glow: 3.6 },
  flame: { title: "Flame", look: "VFX_MI_Flame_Ribbon", width: 36, life: 1, glow: 12 },
};
const PAGE = "VFX_SM_Paper_Curled", PLANE = "VFX_SM_FlatPlane_01";
const BITS = {
  sparks: { title: "Sparks", kind: sparks, glow: 18, calm: { rate: 46, size: [1.3, 3], life: [.5, 1.2], around: 20, push: 95 }, fast: { rate: 115, size: [1.8, 4.3], life: [.5, 1.3], around: 30, push: 190 } },
  embers: { title: "Embers", kind: sparks, glow: 18, calm: { rate: 52, size: [1.3, 3], life: [.6, 1.3], lift: 60, around: 20, push: 100 }, fast: { rate: 120, size: [1.8, 4.2], life: [.6, 1.4], lift: 90, around: 32, push: 200 } },
  dust: { title: "Stardust", kind: sparks, glow: 14, calm: { rate: 60, size: [1.5, 3.6], long: [1, .6], life: [.7, 1.6], around: 32, push: 95, swirl: 160 }, fast: { rate: 120, size: [2, 5], long: [1, .6], life: [.7, 1.7], around: 42, push: 200, swirl: 220 } },
  snow: { title: "Snow", kind: sparks, glow: 9, calm: { rate: 85, size: [.9, 2.1], long: [1, .3], life: [.9, 1.8], around: 34, push: 110, swirl: 140, lift: -25 }, fast: { rate: 132, size: [1.1, 2.4], long: [1, .4], life: [.9, 1.8], around: 46, push: 200, swirl: 200, lift: -25 } },
  coins: { title: "Gold coins", kind: pieces, calm: { rate: 9, size: [.8, 1.3], life: [1.8, 2.6], around: 18, push: 115 }, fast: { rate: 31, size: [.86, 1.5], life: [1.8, 2.8], around: 26, push: 190 }, both: { mesh: "SM_Loot_Goldcoin01", rise: 45, fall: -140, noise: .15, spin: [[.25, .2, 1], 1.1, 2] } },
  leaves: { title: "Leaves", kind: pieces, calm: { rate: 20, size: [6, 11], life: [1.8, 3], around: 28, push: 125 }, fast: { rate: 63, size: [6.6, 13], life: [1.8, 3], around: 40, push: 200 }, both: { mesh: PLANE, look: "VFX_MM_Masked_2Sided_Leaf_Autumn", rise: 20, fall: -45, noise: .6, spin: [[.35, .9, .3], .6, 2] } },
  pages: { title: "Book pages", kind: pieces, calm: { rate: 8, size: [.086, .14], life: [1.8, 3], around: 24, push: 120 }, fast: { rate: 22, size: [.086, .145], life: [1.8, 3], around: 36, push: 190 }, both: { mesh: PAGE, rise: 35, fall: -25, noise: .5, spin: [[0, .6, .8], .45, 2] } },
  moths: { title: "Moths of light", kind: pieces, calm: { rate: 14, size: [1, 1.85], life: [1.8, 3], around: 38, push: 110 }, fast: { rate: 43, size: [1.05, 2.05], life: [1.8, 3], around: 52, push: 190 }, both: { mesh: "SM_WE_Moth_MothCloud", rise: 30, fall: 15, noise: .8, drag: [.25, .9], spin: [[1, 0, 0], 0, .35] } },
  bubbles: { title: "Bubbles", kind: pieces, calm: { rate: 18, size: [.017, .05], life: [1.4, 2.4], around: 26, push: 85 }, fast: { rate: 54, size: [.02, .066], life: [1.4, 2.6], around: 38, push: 140 }, both: { mesh: "VFX_SM_Ball_LowPoly", look: "VFX_MI_FizzingWhizzbee_Bubble", rise: 35, fall: 45, noise: .35, spin: [[0, 0, 1], .1, 2] } },
};

// A colour from the page as light: the strongest part reaches `glow`. Nearly black stays black, which only smoke can show.
function light(hexed, glow) {
  const c = [1, 3, 5].map((i) => parseInt(hexed.slice(i, i + 2), 16) / 255).map((v) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)), top = Math.max(...c);
  return top < .02 ? c.map((v) => v * .5 + .004) : c.map((v) => (Math.max(v, top * .03) / top) * glow * Math.min(1, .35 + top));
}

// ---------------------------------------------------------------- pulling the broom out
// What it comes out of. Some are the game's own, used as they are (path); the others are bursts of the things above, in the colours somebody chose.
// seconds: when the server takes it away again. The sounds are the game's own too.
const VFX = "/Game/VFX/Particles/";
const PULLS = {
  none: { title: "Nothing" },
  dark: { title: "Dark smoke", path: `${VFX}Magic/Apparition/VFX_NS_Apparate_Corrupt_Master_Med_In`, seconds: 4, sound: "Dark_Wizard_Fast_Travel_Appear_Play", light: "#7a1020" },
  crack: { title: "Crack of light", path: `${VFX}Magic/Apparition/VFX_NS_Apparate_Universal_Master_Med_Out_V1`, seconds: 3, sound: "Spell_Apparate_In" },
  lightning: { title: "Lightning", path: `${VFX}Magic/Finisher3_Lightning/VFX_NS_Finisher3_Lightning_Impact_Elec`, seconds: 2, sound: "DW_Lightning_AOE_Impact", light: "#9fc4ff" },
  fire: { title: "Fire", path: `${VFX}Magic/Incendio/Impacts/VFX_NS_Incendo_Impact_AOE`, seconds: 2.5, sound: "incendio_impact", light: "#ff7a20" },
  green: { title: "Green fire", path: `${VFX}Magic/FlooPowder/VFX_NS_Floo_Flash`, seconds: 1.2, sound: "incendio_impact", light: "#30ff70" },
  ice: { title: "Ice", path: `${VFX}Magic/Glacius/VFX_NS_Glacius_Impact_AncMag`, seconds: 2.5, sound: "glacius_finisher_explosion", light: "#a8e4ff" },
  feathers: { title: "Feathers", path: `${VFX}Creatures/VFX_NS_Diricawl_Blue_apparate_Feathers`, seconds: 2.8, sound: "Beast_Thestral_Foley_WingFlap_TakeOff_Play" },
  sparks: { title: "Sparks", bits: "sparks", make: { count: 170, size: [1.6, 4], life: [.35, 1.1], push: 420, around: 30, swirl: 180, lift: -40 }, sound: "MysteryCan_Firework" },
  dust: { title: "Stardust", bits: "dust", make: { count: 190, size: [1.8, 4.4], life: [.6, 1.8], push: 230, around: 45, swirl: 320 }, sound: "revelio_impact" },
  moths: { title: "Moths", bits: "moths", make: { count: 46, size: [1.05, 2], life: [1.2, 2.4], push: 230, around: 40 }, sound: "Beast_Thestral_Foley_WingFlap_TakeOff_Play" },
  pages: { title: "Book pages", bits: "pages", make: { count: 34, size: [.086, .15], life: [1.2, 2.4], push: 260, around: 30 }, sound: "Mission_SNC_01_FlyingBooks_Whoosh_Play" },
  leaves: { title: "Leaves", bits: "leaves", make: { count: 60, size: [9, 17], life: [1.2, 2.4], push: 250, around: 34 }, sound: "broom_summon" },
  coins: { title: "Gold coins", bits: "coins", make: { count: 44, size: [2, 3.4], life: [1, 2], push: 260, around: 24 }, sound: "broom_summon" },
};
const OVER = .12;                                            // a burst starts all its pieces within this many seconds

// pull: {effect, colour, size, sound, away}. Returns the files, and what the server plays when the broom comes out (away: also when it goes).
function pullOut(choice, tag) {
  const p = Object.hasOwn(PULLS, choice?.effect ?? "") ? PULLS[choice.effect] : PULLS.none;
  if (p === PULLS.none) return { files: [], pull: null, from: {} };
  const files = [], colour = choice.colour ?? "#66aaff";
  let { path, seconds } = p;
  if (p.bits) {
    const B = BITS[p.bits], { count, ...make } = p.make;
    const f = B.kind(`${tag}_Pull`, { ...B.both, ...make, rate: count / OVER, low: 1, over: OVER, ...(B.glow && { colours: [[0, light(colour, B.glow)], [1, light(colour, B.glow * .4)]] }) });
    files.push(f);
    path = f.path.slice(0, -7);
    seconds = make.life[1] + .6;
  }
  return {
    files, from: Object.fromEntries(files.map((f) => [f.path.slice(0, -7), f.source])),
    pull: { path: `${path}.${path.split("/").pop()}`, scale: choice.size ?? 1, seconds, sound: choice.sound === false ? "" : p.sound, light: p.light ?? colour, away: Boolean(choice.away) },
  };
}

// trail: {ribbon, colour, fade, width, glow, bits, bitsColour, amount}; tag: keeps the names of two brooms apart.
// Returns the files, and what the server lays behind the rider while flying and on top of it in a boost.
function trail(choice, tag) {
  const files = [], flight = [], turbo = [], at = { x: -105, y: 0, z: -15 };
  const add = (list, file, scale = 1, more = {}) => list.push({ path: `${file}.${file.split("/").pop()}`, scale, at: { ...at, ...more } });
  const shine = choice.glow ?? 1, R = RIBBONS[choice.ribbon];
  if (R) {
    const dark = parseInt(choice.colour.slice(1, 3), 16) + parseInt(choice.colour.slice(3, 5), 16) + parseInt(choice.colour.slice(5, 7), 16) < 60;
    const f = ribbon(`${tag}_Ribbon`, { width: R.width * (choice.width ?? 1), life: R.life, look: R.look, colours: [[0, light(choice.colour, R.glow * shine)], [1, light(choice.fade ?? choice.colour, R.glow * shine * .4)]], ...(dark && { solid: [[0, 1], [.4, .8], [1, 0]] }) });
    files.push(f);
    const p = f.path.slice(0, -7);
    add(flight, p);
    add(turbo, p, 1.3);
    for (const side of [1, -1]) add(turbo, p, .5, { x: -75, y: 48 * side });
  }
  const B = BITS[choice.bits];
  if (B) {
    const colours = [[0, light(choice.bitsColour ?? choice.colour ?? "#ffffff", (B.glow ?? 1) * shine)], [1, light(choice.bitsColour ?? choice.colour ?? "#ffffff", (B.glow ?? 1) * shine * .4)]];
    for (const [list, kind, name] of [[flight, B.calm, "Bits"], [turbo, B.fast, "BitsFast"]]) {
      const f = B.kind(`${tag}_${name}`, { ...B.both, ...kind, rate: kind.rate * (choice.amount ?? 1), ...(B.glow && { colours }) });
      files.push(f);
      add(list, f.path.slice(0, -7));
    }
  }
  return { files, flight, turbo, from: Object.fromEntries(files.map((f) => [f.path.slice(0, -7), f.source])) };
}

const lists = () => ({ ribbons: RIBBONS, pulls: PULLS, bits: Object.fromEntries(Object.entries(BITS).map(([k, { kind, ...b }]) => [k, b])) });

module.exports = { trail, pullOut, lists, RIBBONS, BITS, PULLS, HOME, light };
