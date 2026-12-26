// Runs the made trails the way the game runs them (its own small programs, step by step) and looks at what comes out.   node test/trails.js
const F = require("../engine/fxkit.js");
const T = require("../engine/trails.js");

let bad = 0;
const ok = (good, text) => { if (!good) bad++; console.log(`${good ? "ok  " : "FAIL"} ${text}`); };
const ribbons = Object.keys(T.RIBBONS), bits = Object.keys(T.BITS);
const colour = "#ff2080", fade = "#2040ff", other = "#40ff80";
const hue = (c) => { const m = Math.max(...c); return c.map((v) => +(v / m).toFixed(2)); };
const like = (a, b) => hue(a).every((v, i) => Math.abs(v - hue(b)[i]) < .12);

const seen = new Set();
for (const [i, name] of [...bits, ...ribbons.map(() => null)].entries()) {
  const ribbon = name ? null : ribbons[i - bits.length];
  const made = T.trail({ ribbon, colour, fade, bits: name, bitsColour: other }, "Test");
  for (const f of made.files) {
    const kind = f.path.split("/").pop().slice(0, -7), what = `${name ?? ribbon} ${kind.endsWith("Fast") ? "in a boost" : "cruising"}`;
    if (seen.has(what)) continue;
    seen.add(what);
    const fly = F.play(kind, { b: f.data, time: 3, path: (t) => [t * 2500, 0, 0] }), rest = F.play(kind, { b: f.data, time: 1.5, path: () => [0, 0, 0] });
    const get = (r, p, k) => r.get(r.ems[0], p, k), end = fly.frames.at(-1), all = end.ems[0];
    const size = ribbon ? "RibbonWidth" : T.BITS[name].glow ? "SpriteSize" : "Scale";
    const big = (r) => Math.max(0, ...r.frames.at(-1).ems[0].map((p) => Math.abs(get(r, p, size)[0])));
    const far = all.map((p) => end.pos[0] - get(fly, p, "Position")[0]);
    ok(all.length > 5, `${what}: ${all.length} at once, the last one ${(Math.max(...far) / 100).toFixed(0)} m behind, largest ${big(fly).toFixed(2)}`);
    ok(Math.min(...far) > -60, `${what}: nothing flies ahead of the rider`);
    ok(big(rest) <= big(fly) * .5, `${what}: calm while the broom hangs still`);
    if (ribbon || T.BITS[name].glow) {
      const young = all.reduce((a, b) => (get(fly, a, "NormalizedAge")?.[0] < get(fly, b, "NormalizedAge")?.[0] ? a : b)), c = get(fly, young, "Color") ?? get(fly, young, "RibbonColor");
      ok(like(c.slice(0, 3), T.light(ribbon ? colour : other, 1)), `${what}: has the chosen colour (${c.slice(0, 3).map((v) => v.toFixed(1))})`);
    }
  }
}
if (F.unknown.size) console.log("not understood:", [...F.unknown].join(", "));
console.log(bad ? `${bad} wrong` : "all good");
process.exit(bad ? 1 : 0);
