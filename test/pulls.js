// Plays the bursts a broom comes out of, step by step like the game does, and looks up the game's own ones and their sounds.   node test/pulls.js
const F = require("../engine/fxkit.js");
const T = require("../engine/trails.js");

let bad = 0;
const ok = (good, text) => { if (!good) bad++; console.log(`${good ? "ok  " : "FAIL"} ${text}`); };
const sounds = new Set(F.all.filter((p) => /Wwise/i.test(p) && p.endsWith(".uasset")).map((p) => p.split("/").pop().slice(0, -7).toLowerCase()));

for (const [name, p] of Object.entries(T.PULLS)) {
  if (name === "none") continue;
  ok(sounds.has(p.sound.toLowerCase()), `${name}: the game has the sound ${p.sound}`);
  const { files, pull } = T.pullOut({ effect: name, colour: "#ff2080" }, "Test");
  if (!files.length) { ok(F.all.includes(`${pull.path.split(".")[0]}.uasset`), `${name}: the game has ${pull.path.split(".")[1]}`); continue; }
  const kind = files[0].path.split("/").pop().slice(0, -7), r = F.play(kind, { b: files[0].data, time: pull.seconds, path: () => [0, 0, 0] });
  const many = r.frames.map((f) => f.ems[0].length), most = Math.max(...many), when = many.indexOf(most) / many.length * pull.seconds;
  const mid = r.frames[Math.round(many.length * .3)].ems[0].map((x) => Math.hypot(...r.get(r.ems[0], x, "Position")));
  ok(most > p.make.count * .7 && most < p.make.count * 1.4, `${name}: ${most} at once (wanted ${p.make.count})`);
  ok(when < .3, `${name}: all there after ${when.toFixed(2)} s`);
  ok(many.at(-1) === 0, `${name}: gone after ${pull.seconds.toFixed(1)} s (${many.at(-1)} left)`);
  ok(Math.max(...mid) > 60 && Math.max(...mid) < 600, `${name}: flies ${Math.max(...mid).toFixed(0)} cm out`);
}
if (F.unknown.size) console.log("not understood:", [...F.unknown].join(", "));
console.log(bad ? `${bad} wrong` : "all good");
process.exit(bad ? 1 : 0);
