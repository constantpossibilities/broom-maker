// How a new broom comes out. t runs from 0 to 1. What comes back says where the broom is, seen from its place under the rider:
// x to the left, y ahead, z up, in centimetres; pitch (nose up), yaw and roll (round its own handle) in degrees; size.
const ease = (t) => 1 - (1 - t) ** 3;
const spring = (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;
const MOVES = {
  none: { title: "Just there", seconds: 0, at: () => ({}) },
  grow: { title: "Snaps open", seconds: .45, at: (t) => ({ size: Math.max(.02, spring(t)) }) },
  spin: { title: "Spins in", seconds: .8, at: (t) => ({ size: Math.max(.02, ease(Math.min(1, t * 1.6))), roll: 900 * (1 - ease(t)) }) },
  race: { title: "Races in from behind", seconds: .6, at: (t) => ({ y: -1500 * (1 - ease(t)), z: 60 * (1 - ease(t)), roll: 200 * (1 - ease(t)) }) },
  rise: { title: "Shoots up from below", seconds: .6, at: (t) => ({ z: -450 * (1 - ease(t)), y: -120 * (1 - ease(t)), pitch: 85 * (1 - ease(t)) }) },
  circle: { title: "Circles you first", seconds: 1.2, at: (t) => { const left = 1 - ease(t), a = left * Math.PI * 3; return { x: Math.sin(a) * 260 * left, y: (Math.cos(a) - 1) * 130 * left, z: 40 * left, yaw: a * 57.3, roll: -35 * Math.sin(Math.PI * Math.min(1, t * 1.2)) }; } },
  flip: { title: "Flips over", seconds: .7, at: (t) => ({ size: Math.max(.02, ease(Math.min(1, t * 2))), pitch: -540 * (1 - ease(t)), z: 60 * Math.sin(Math.PI * t) }) },
};
const times = ([a, b, c, d], [x, y, z, w]) => [d * x + a * w + b * z - c * y, d * y - a * z + b * w + c * x, d * z + a * y - b * x + c * w, d * w - a * x - b * y - c * z];
const about = (axis, degrees) => { const h = (degrees * Math.PI) / 360, q = [0, 0, 0, Math.cos(h)]; q[axis] = Math.sin(h); return q; };
const turned = (q, v) => times(times(q, [...v, 0]), [-q[0], -q[1], -q[2], q[3]]).slice(0, 3);
const turnOf = ({ pitch = 0, yaw = 0, roll = 0 }) => times(times(about(2, yaw), about(0, pitch)), about(1, roll));
