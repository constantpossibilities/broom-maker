// A new broom is held to the rider by numbers the game turns back into a place. This does the same and looks where the broom ends up.   node test/moves.js
const fs = require("fs"), path = require("path"), assert = require("assert");
const text = (f) => fs.readFileSync(path.join(__dirname, "..", "parts", "client", f), "utf8");
const body = `${text("moves.js")}\nlet settings; ${text("main.js").match(/function place\(move\) \{[\s\S]*?\n\}/)[0]}\nreturn { MOVES, times, turned, turnOf, place, use: (f) => { settings = { fresh: f }; } };`;
const M = new Function(body)(), { SEAT } = require("../engine/broom.js");

// the game's own way from three angles to a turn (FRotator::Quaternion)
const quat = ({ pitch, yaw, roll }) => { const [p, y, r] = [pitch, yaw, roll].map((v) => (v * Math.PI) / 360), [sp, cp, sy, cy, sr, cr] = [Math.sin(p), Math.cos(p), Math.sin(y), Math.cos(y), Math.sin(r), Math.cos(r)]; return [cr * sp * sy - sr * cp * cy, -cr * sp * cy - sr * cp * sy, cr * cp * sy - sr * sp * cy, cr * cp * cy + sr * sp * sy]; };
const BONE = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];            // how SKT_Reference lies in every riding clip
const seen = (o, p) => { const q = quat(o), at = M.turned(q, p.map((v) => v * o.scale)).map((v, i) => v + [o.x, o.y, o.z][i]); return M.turned(BONE, at); };   // a point of the broom, seen from the rider
const near = (a, b, why) => assert(a.every((v, i) => Math.abs(v - b[i]) < 1e-3), `${why}: ${a.map((v) => v.toFixed(2))} should be ${b.map((v) => v.toFixed(2))}`);
const plain = { ...SEAT, up: 0, along: 0, tilt: 0, size: 1 }, seat = [0, -SEAT.seat[0], -SEAT.seat[1]];

M.use(plain);
for (const [name, m] of Object.entries(M.MOVES)) {
  const end = M.place(m.at(1));
  near(seen(end, seat), [0, 0, 0], `${name}: the seat is under the rider at the end`);
  near(seen(end, [0, 100, seat[2]]), [0, 100 + SEAT.seat[0], 0], `${name}: the nose points ahead`);
  near(seen(end, [10, seat[1], seat[2]]), [10, 0, 0], `${name}: left is left`);
  near(seen(end, [0, seat[1], seat[2] + 10]), [0, 0, 10], `${name}: up is up`);
  for (let t = 0; t <= 1; t += .01) {                        // and on the way there it is turned the way the page shows it
    const move = m.at(t), size = move.size ?? 1, at = [move.x ?? 0, move.y ?? 0, move.z ?? 0];
    for (const p of [[0, 90, 20], [12, -60, 5]]) near(seen(M.place(move), p), M.turned(M.turnOf(move), p.map((v, i) => (v - seat[i]) * size)).map((v, i) => v + at[i]), `${name} at ${t.toFixed(2)}`);
  }
}
M.use({ ...plain, up: 5, along: -8, tilt: 10, size: 1.2 });
const o = M.place({});
near(seen(o, seat), [0, -8, 5], "moved by an admin");
assert(seen(o, [0, 100, seat[2]])[2] > 15, "the nose goes up");
console.log(`all ${Object.keys(M.MOVES).length} moves good`);
