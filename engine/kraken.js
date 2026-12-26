// Unpacks the blocks of the game's containers. The game packs all of them the same way, called Kraken; this is a reader for that format in plain JavaScript,
// written for this tool, so nothing has to be built or passed on. Checked block by block against the real thing (test/kraken.js).
//
// A block holds pieces of 256 KB, those hold pieces of 128 KB, and each of these is a list of commands: "take so many new bytes, then repeat so many from further back".
// Bytes, commands, lengths and distances sit in streams of their own, each packed with whatever made it smallest.
"use strict";
class Broken extends Error {}
const must = (ok, what) => { if (!ok) throw new Broken(`This packed file is broken: ${what}`); };
const high = (v) => 31 - Math.clz32(v);                      // place of the highest bit

// Bits from the front, highest first. `back` reads the bytes from the end towards the front instead.
class Bits {
  constructor(b, from, to, back = false) { this.b = b; this.from = from; this.to = to; this.back = back; this.at = 0; }
  byte(i) { const p = this.back ? this.to - 1 - i : this.from + i; return p < this.from || p >= this.to ? 0 : this.b[p]; }
  peek() {                                                   // the next 32
    const i = this.at >>> 3, s = this.at & 7, w = (this.byte(i) << 24 | this.byte(i + 1) << 16 | this.byte(i + 2) << 8 | this.byte(i + 3)) >>> 0;
    return s ? ((w << s) | (this.byte(i + 4) >>> (8 - s))) >>> 0 : w;
  }
  read(n) { if (!n) return 0; const v = this.peek() >>> (32 - n); this.at += n; return v; }
  zeros() { const n = Math.clz32(this.peek()); this.at += n; return n; }           // stops in front of the 1
  get bytes() { return (this.at + 7) >>> 3; }                // how many were touched
}

// ---------------------------------------------------------------- which symbols there are, and how long their codes are
function fluffOf(bits, count) {
  if (count === 256) return 0;
  const x = Math.min(257 - count, count) * 2, y = high(x - 1) + 1, v = bits.peek() >>> (32 - y), z = (1 << y) - x;
  if (v >>> 1 >= z) { bits.at += y; return v - z; }
  bits.at += y - 1;
  return v >>> 1;
}
const unary = (bits, n) => { const out = new Uint8Array(n); for (let i = 0; i < n; i++) { const z = bits.zeros(); must(z < 32, "endless code"); out[i] = z; bits.at++; } return out; };
function ranges(bits, count, fluff, sizes) {                 // the symbols come in runs with gaps between them
  const out = [];
  let k = 0, sym = 0, used = 0;
  const gap = () => { const v = sizes[k++]; must(v < 8, "gap"); return bits.read(v + 1) + (1 << (v + 1)) - 1; };
  if (fluff & 1) sym = gap();
  for (let i = 0; i < fluff >> 1; i++) {
    const v = sizes[k++];
    must(v < 9, "run");
    const n = bits.read(v) + (1 << v);
    out.push([sym, n]);
    used += n;
    sym += n + gap();
  }
  must(sym < 256 && used < count && sym + count - used <= 256, "symbols");
  out.push([sym, count - used]);
  return out;
}
const signed = (v) => -(v & 1) ^ (v >>> 1);

function lengthsOld(bits, put) {
  if (!bits.read(1)) {                                       // only a few symbols: each by name
    const n = bits.read(8);
    must(n, "no symbols");
    if (n === 1) { put(0, bits.read(8)); return 1; }
    const wide = bits.read(3);
    must(wide <= 4, "code length");
    for (let i = 0; i < n; i++) { const s = bits.read(8); put(bits.read(wide) + 1, s); }
    return n;
  }
  const forced = bits.read(2), most = 20 >> forced, many = () => { const z = Math.clz32(bits.peek()); must(z < 8, "run"); return bits.read(2 * (z + 1)) - 1; };
  let sym = 0, average = 32, count = 0, skip = bits.read(1);
  do {
    if (!skip) { sym += many(); if (sym >= 256) break; }
    skip = 0;
    let n = many();
    must(sym + n <= 256, "too many symbols");
    count += n;
    while (n--) {
      const z = Math.clz32(bits.peek());
      must(z <= most, "code length");
      const v = bits.read(z + forced + 1) + ((z - 1) << forced), len = signed(v) + ((average + 2) >> 2);
      average = len + ((3 * average + 2) >> 2);
      put(len, sym++);
    }
  } while (sym !== 256);
  must(sym === 256 && count >= 2, "symbols");
  return count;
}
function lengthsNew(bits, put) {
  const forced = bits.read(2), count = bits.read(8) + 1, fluff = fluffOf(bits, count), code = unary(bits, count + fluff), len = new Int32Array(count);
  for (let i = 0; i < count; i++) len[i] = (code[i] << forced) | bits.read(forced);
  let sum = 0x1e;
  for (let i = 0; i < count; i++) { const v = signed(len[i]); len[i] = v + (sum >> 2) + 1; sum += v; }
  let k = 0;
  for (const [from, n] of ranges(bits, count, fluff, code.subarray(count))) for (let s = from; s < from + n; s++) put(len[k++], s);
  return count;
}

const TURNED = new Uint16Array(2048);
for (let i = 0; i < 2048; i++) { let r = 0; for (let k = 0; k < 11; k++) if (i >> k & 1) r |= 1024 >> k; TURNED[i] = r; }

// ---------------------------------------------------------------- codes of 1 to 11 bits, in three or six streams side by side
function huffman(src, from, to, out, at, size, halves) {
  const bits = new Bits(src, from, to), groups = Array.from({ length: 12 }, () => []);
  let single = 0;
  const put = (len, sym) => { if (len === 0) single = sym; else { must(len >= 1 && len <= 11, "code length"); groups[len].push(sym); } };
  const count = !bits.read(1) ? lengthsOld(bits, put) : (must(!bits.read(1), "unknown table"), lengthsNew(bits, put));
  if (count === 1) return void out.fill(single || groups.flat()[0] || 0, at, at + size);
  const table = new Uint16Array(2048);                       // length and symbol, looked up with the next 11 bits
  let slot = 0;
  for (let len = 1; len <= 11; len++) for (const s of groups[len]) for (let k = 1 << (11 - len); k; k--) { must(slot < 2048, "codes"); table[TURNED[slot++]] = len << 8 | s; }
  must(slot === 2048, "codes");
  let p = from + bits.bytes;
  const run = (a, mid, end, o, stop) => {                    // the first from the front, the second from the end backwards, the third from the middle
    must(a <= mid && mid <= end && end <= to, "streams");
    let b0 = 0, n0 = 0, b1 = 0, n1 = 0, b2 = 0, n2 = 0, c = mid, e = end, t;
    while (o < stop) {
      while (n0 < 11) { b0 |= (a < mid ? src[a] : 0) << n0; a++; n0 += 8; }
      t = table[b0 & 2047]; out[o++] = t; t >>= 8; b0 >>>= t; n0 -= t;
      if (o >= stop) break;
      while (n1 < 11) { e--; b1 |= (e >= mid ? src[e] : 0) << n1; n1 += 8; }
      t = table[b1 & 2047]; out[o++] = t; t >>= 8; b1 >>>= t; n1 -= t;
      if (o >= stop) break;
      while (n2 < 11) { b2 |= (c < end ? src[c] : 0) << n2; c++; n2 += 8; }
      t = table[b2 & 2047]; out[o++] = t; t >>= 8; b2 >>>= t; n2 -= t;
    }
    must(a - (n0 >> 3) === mid && e + (n1 >> 3) === c - (n2 >> 3), "streams do not meet");
  };
  if (!halves) { const mid = src[p] | src[p + 1] << 8; p += 2; return run(p, p + mid, to, at, at + size); }
  const half = (size + 1) >> 1, second = p + 3 + (src[p] | src[p + 1] << 8 | src[p + 2] << 16);
  p += 3;
  must(second + 2 <= to, "streams");
  run(p + 2, p + 2 + (src[p] | src[p + 1] << 8), second, at, at + half);
  run(second + 2, second + 2 + (src[second] | src[second + 1] << 8), to, at + half, at + size);
}

// ---------------------------------------------------------------- codes of parts of bits (tANS), five states taking turns
function tans(src, from, to, out, at, size) {
  must(to - from >= 8 && size >= 5, "too short");
  const bits = new Bits(src, from, to), once = [], more = [];   // symbols that have one slot, and those with more
  must(!bits.read(1), "unknown table");
  const wide = bits.read(2) + 8, L = 1 << wide;
  if (bits.read(1)) {
    const Q = bits.read(3), count = bits.read(8) + 1, fluff = fluffOf(bits, count), rice = unary(bits, count + fluff);
    must(count >= 2, "symbols");
    let k = 0, average = 6, sum = 0;
    for (const [from_, n] of ranges(bits, count, fluff, rice.subarray(count))) for (let s = from_; s < from_ + n; s++) {
      const extra = Q + rice[k++];
      must(extra <= 15, "weight");
      let v = bits.read(extra) + (1 << extra) - (1 << Q);
      const quarter = average >> 2;
      let limit = 2 * quarter;
      if (v <= limit) v = quarter + signed(v);
      if (limit > v) limit = v;
      v++;
      average += limit - quarter;
      if (v === 1) once.push(s); else more.push([s, v]);
      sum += v;
    }
    must(sum === L, "weights");
  } else {
    let count = bits.read(3) + 1, weight = 0, sum = 0;
    const step = bits.read(high(wide) + 1);
    must(step && step <= wide, "weights");
    while (count--) { const s = bits.read(8); weight += bits.read(step); must(weight, "weights"); if (weight === 1) once.push(s); else more.push([s, weight]); sum += weight; }
    must(L - sum >= weight && L - sum > 1, "weights");
    more.push([bits.read(8), L - sum]);
    once.sort((a, b) => a - b);
    more.sort((a, b) => a[0] - b[0]);
  }
  // every slot: its symbol, how many bits it takes next, and where that leads
  const sym = new Uint8Array(L), take = new Uint8Array(L), base = new Uint16Array(L), left = L - once.length, q = left >> 2, r = left & 3, next = [0, 0, 0, 0];
  next[1] = q + (r > 0 ? 1 : 0);
  next[2] = next[1] + q + (r > 1 ? 1 : 0);
  next[3] = next[2] + q + (r > 2 ? 1 : 0);
  once.forEach((s, i) => { sym[left + i] = s; take[left + i] = wide; });
  let sum = 0;
  for (const [s, weight] of more) {
    const set = (j, z, w) => { const i = next[j]++; sym[i] = s; take[i] = z; base[i] = w; };
    if (weight > 4) {
      const top = high(weight);
      let z = wide - top, w = (L - 1) & (weight << z), X = (1 << (top + 1)) - weight;
      for (let j = 0; j < 4; j++) {
        const Y = (weight + ((sum - j - 1) & 3)) >> 2;
        if (X >= Y) { for (let n = Y; n; n--) { set(j, z, w); w += 1 << z; } X -= Y; } else {
          for (let n = X; n; n--) { set(j, z, w); w += 1 << z; }
          z--;
          w = 0;
          for (let n = Y - X; n; n--) { set(j, z, w); w += 1 << z; }
          X = weight;
        }
      }
    } else {
      let mask = ((1 << weight) - 1) << (sum & 3), w = weight;
      mask |= mask >> 4;
      for (let n = weight; n; n--) { const j = high(mask & -mask); mask &= mask - 1; const z = wide - high(w); set(j, z, (L - 1) & (w++ << z)); }
    }
    sum += weight;
  }
  // lowest bits first here, from both ends
  let f = from + bits.bytes, b = to, bf = 0, nf = 0, bb = 0, nb = 0;
  must(f < to, "too short");
  const front = (n) => { while (nf < n) { bf |= (f < to ? src[f] : 0) << nf; f++; nf += 8; } const v = bf & ((1 << n) - 1); bf >>>= n; nf -= n; return v; };
  const back = (n) => { while (nb < n) { b--; bb |= (b >= from ? src[b] : 0) << nb; nb += 8; } const v = bb & ((1 << n) - 1); bb >>>= n; nb -= n; return v; };
  const state = [0, 0, 0, 0, 0], stop = at + size - 5;
  state[0] = front(wide); state[1] = back(wide); state[2] = front(wide); state[3] = back(wide); state[4] = front(wide);
  for (let o = at, turn = 0; o < stop; turn = turn === 9 ? 0 : turn + 1) { const j = turn % 5, s = state[j]; out[o++] = sym[s]; state[j] = (turn < 5 ? front(take[s]) : back(take[s])) + base[s]; }
  must(b + (nb >> 3) === f - (nf >> 3), "streams do not meet");
  for (let j = 0; j < 5; j++) { must(state[j] < 256, "end"); out[stop + j] = state[j]; }
}

// ---------------------------------------------------------------- long runs of one byte. The commands stand at the end and are read backwards
function runs(src, from, to, out, at, size) {
  if (to - from === 1) return void out.fill(src[from], at, at + size);
  let c = src, a = from + 1, e = to, same = 0, o = at;
  if (src[from]) { const [bytes, used] = stream(src, from, to, 1 << 20); c = new Uint8Array(bytes.length + to - from - used); c.set(bytes); c.set(src.subarray(from + used, to), bytes.length); a = 0; e = c.length; }
  const go = (copy, fill) => { must(o + copy + fill <= at + size && a + copy <= e, "runs"); for (let i = 0; i < copy; i++) out[o++] = c[a++]; out.fill(same, o, o + fill); o += fill; };
  while (a < e) {
    const k = c[e - 1], two = c[e - 2] | k << 8;
    if (k === 0 || k >= 0x30) { e--; go(~k & 15, k >> 4); } else if (k >= 0x10) { e -= 2; go((two - 4096) & 63, (two - 4096) >> 6); } else if (k === 1) { same = c[a++]; e--; } else if (k >= 9) { e -= 2; go(0, (two - 0x8ff) * 128); } else { e -= 2; go((two - 511) * 64, 0); }
  }
  must(a === e && o === at + size, "runs");
}

// ---------------------------------------------------------------- one packed stream of bytes: [the bytes, how much of src it took]
function head(src, p, to) {                                  // kind, where its bytes begin, how many there are, how many come out
  must(to - p >= 2, "too short");
  const a = src[p], kind = a >> 4 & 7;
  if (!kind) { const [n, h] = a >= 128 ? [(a << 8 | src[p + 1]) & 0xfff, 2] : [a << 16 | src[p + 1] << 8 | src[p + 2], 3]; return { kind, from: p + h, size: n, out: n }; }
  if (a >= 128) { const v = a << 16 | src[p + 1] << 8 | src[p + 2]; return { kind, from: p + 3, size: v & 1023, out: (v & 1023) + (v >> 10 & 1023) + 1 }; }
  const v = (src[p + 1] << 24 | src[p + 2] << 16 | src[p + 3] << 8 | src[p + 4]) >>> 0;
  return { kind, from: p + 5, size: v & 0x3ffff, out: ((v >>> 18 | a << 14) & 0x3ffff) + 1 };
}
function stream(src, p, to, most, into, at = 0) {
  const { kind, from, size, out: n } = head(src, p, to), end = from + size;
  must(end <= to && n <= most, "size");
  if (!kind) { const bytes = src.subarray(from, end); if (into) into.set(bytes, at); return [bytes, end - p]; }
  const out = into ?? new Uint8Array(n);
  if (kind === 2) huffman(src, from, end, out, at, n, false);
  else if (kind === 4) huffman(src, from, end, out, at, n, true);
  else if (kind === 1) tans(src, from, end, out, at, n);
  else if (kind === 3) runs(src, from, end, out, at, n);
  else if (kind === 5) several(src, from, end, out, at, n);
  else must(false, "unknown packing");
  return [into ? out.subarray(at, at + n) : out, end - p];
}

// Several streams that make up one: one after another, or cut into pieces and mixed
function several(src, p, to, out, at, size) {
  let n = src[p] & 127, o = at;
  const stop = at + size, mixed = src[p++] >> 7;
  if (!mixed) {
    must(n >= 2, "parts");
    while (n--) { const [bytes, used] = stream(src, p, to, stop - o, out, o); o += bytes.length; p += used; }
    return void must(o === stop && p === to, "parts");
  }
  n &= 63;
  const parts = [];
  if (!n) { const [bytes, used] = stream(src, p, to, size, out, at); return void must(bytes.length === size && p + used === to, "parts"); }
  for (let i = 0; i < n; i++) { const [bytes, used] = stream(src, p, to, 1 << 20); parts.push({ bytes, at: 0 }); p += used; }
  const Q = src[p] | src[p + 1] << 8, both = Q >> 15;
  p += 2;
  const count = head(src, p, to).out, [first, used] = stream(src, p, to, count);
  p += used;
  let which = first, logs;
  if (both) { logs = first.map((v) => v >> 4); which = first.map((v) => v & 15); } else { const [second, took] = stream(src, p, to, count); must(second.length === count - 1, "parts"); logs = second; p += took; }
  const end = p + (Q & 0x3fff), front = new Bits(src, p, end), back = new Bits(src, p, end, true), long = new Uint32Array(logs.length);
  must(end === to, "parts");
  for (let i = 0; i < logs.length; i++) { must(logs[i] <= 16, "piece"); long[i] = (i & 1 ? back : front).read(logs[i]) + (1 << logs[i]); }
  if (logs.length & 1) { /* the last one came from the front, as i was even */ }
  let k = 0;
  for (let i = 0; i < count - 1; i++) {
    const part = parts[which[i] - 1], len = long[k++];
    must(part && part.at + len <= part.bytes.length && o + len <= stop, "piece");
    out.set(part.bytes.subarray(part.at, part.at + len), o);
    part.at += len;
    o += len;
  }
  must(which[count - 1] === 0 && o === stop && parts.every((x) => x.at === x.bytes.length), "pieces");
}

// ---------------------------------------------------------------- 128 KB: commands, new bytes, distances and lengths
function lz(src, p, to, out, at, size, mode) {
  must(mode <= 1 && to - p >= 13, "piece");
  const stop = at + size;
  let o = at, used, news, cmds, places, low = null, scale = 0, short;
  if (at === 0) { out.set(src.subarray(p, p + 8), 0); p += 8; o = 8; }
  must(!(src[p] & 128), "unknown flag");
  [news, used] = stream(src, p, to, size); p += used;
  [cmds, used] = stream(src, p, to, size); p += used;
  if (src[p] & 128) {
    scale = src[p++] - 127;
    [places, used] = stream(src, p, to, cmds.length); p += used;
    if (scale !== 1) { [low, used] = stream(src, p, to, places.length); must(low.length === places.length, "distances"); p += used; }
  } else { [places, used] = stream(src, p, to, cmds.length); p += used; }
  [short, used] = stream(src, p, to, size >> 2); p += used;
  // the rest is bits, read from both ends in turn
  const a = new Bits(src, p, to), b = new Bits(src, p, to, true), z = b.zeros(), longs = new Uint32Array(b.read(z + 1) - 1), far = new Int32Array(places.length);
  must(z < 19, "lengths");
  for (let i = 0; i < far.length; i++) {
    const bits = i & 1 ? b : a, v = places[i];
    if (scale) { const n = v >> 3; must(n <= 26, "distance"); far[i] = 8 - ((8 + (v & 7)) * 2 ** n + bits.read(n)); if (low) far[i] = far[i] * scale - low[i]; }
    else if (v < 0xf0) { const n = (v >> 4) + 4; far[i] = -(((bits.read(n) + (1 << n)) << 4) + (v & 15) - 248); }
    else { const n = v - 0xf0 + 4, w = bits.read(n) + (1 << n); far[i] = -(8322816 + w * 4096 + bits.read(12)); }
  }
  for (let i = 0; i < longs.length; i++) { const bits = i & 1 ? b : a, n = bits.zeros(); must(n <= 12, "length"); longs[i] = bits.read(n + 7) - 64; }
  must(a.bytes + b.bytes === to - p, "bits do not meet");
  let k = 0, l = 0, f = 0, n = 0, r0 = -8, r1 = -8, r2 = -8, last = -8;
  const length = () => { const v = short[l++]; return (v === 255 ? longs[k++] + 255 : v) + 3; };
  const fresh = (m) => { must(n + m <= news.length && o + m <= stop, "new bytes"); if (mode) for (const e = o + m; o < e;) out[o++] = news[n++]; else for (const e = o + m; o < e; o++) out[o] = news[n++] + out[o + last]; };
  for (let i = 0; i < cmds.length; i++) {
    const c = cmds[i], m = c & 3, which = c >> 6;
    if (m) fresh(m === 3 ? length() : m);
    let d;
    if (which === 0) d = r0; else if (which === 1) { d = r1; r1 = r0; } else { if (which === 2) d = r2; else d = far[f++]; r2 = r1; r1 = r0; }
    r0 = last = d;
    let t = (c >> 2) & 15;
    t = t === 15 ? 14 + length() : t + 2;
    must(d < 0 && o + d >= 0 && o + t <= stop, "distance");
    for (const e = o + t; o < e; o++) out[o] = out[o + d];
  }
  must(f === far.length && l === short.length && k === longs.length && news.length - n === stop - o, "end");
  fresh(stop - o);
}

// One block of a container: `size` bytes out of src
function unpack(src, size) {
  const out = new Uint8Array(size);
  let p = 0, plain = false, sums = false;
  for (let o = 0; o < size;) {
    const n = Math.min(size - o, 0x40000);
    must((src[p] & 0x3f) === 0x0c && (src[p + 1] & 127) === 6, "not Kraken");
    plain = Boolean(src[p] & 64);
    sums = Boolean(src[p + 1] & 128);
    p += 2;
    if (plain) { out.set(src.subarray(p, p + n), o); p += n; o += n; continue; }
    const v = src[p] << 16 | src[p + 1] << 8 | src[p + 2], packed = (v & 0x3ffff) + 1;
    if (packed === 0x40000) { must(v >> 18 === 1, "piece"); out.fill(src[p + 3], o, o + n); p += 4; o += n; continue; }
    p += sums ? 6 : 3;
    const end = p + packed;
    must(end <= src.length, "too short");
    if (packed === n) { out.set(src.subarray(p, end), o); p = end; o += n; continue; }
    for (const stop = o + n; o < stop;) {
      const m = Math.min(stop - o, 0x20000), h = src[p] << 16 | src[p + 1] << 8 | src[p + 2];
      if (!(h & 0x800000)) { const [bytes, used] = stream(src, p, end, m, out, o); must(bytes.length === m, "piece"); p += used; o += m; continue; }
      const len = h & 0x7ffff, mode = h >> 19 & 15;
      p += 3;
      must(p + len <= end && len <= m, "piece");
      if (len < m) lz(src, p, p + len, out, o, m, mode); else out.set(src.subarray(p, p + m), o);
      p += len;
      o += m;
    }
    must(p === end, "piece");
  }
  return out;
}

module.exports = { unpack };
