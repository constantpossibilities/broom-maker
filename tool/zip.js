// Packs a folder into a .zip, the plain way every computer opens.
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

function walk(dir, base = "") {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name), `${base}${e.name}/`) : [{ name: base + e.name, file: path.join(dir, e.name) }]));
}

module.exports = function zip(dir, out) {
  const top = `${path.basename(dir)}/`, now = new Date(), files = [], index = [];
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate(), time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  let at = 0;
  for (const { name, file } of walk(dir)) {
    const data = fs.readFileSync(file), small = zlib.deflateRawSync(data, { level: 6 }), n = Buffer.from(top + name), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0);
    [[4, 20], [6, 0x800], [8, 8], [10, time], [12, date]].forEach(([o, v]) => h.writeUInt16LE(v, o));
    [[14, zlib.crc32(data)], [18, small.length], [22, data.length]].forEach(([o, v]) => h.writeUInt32LE(v, o));
    h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    h.copy(c, 6, 4, 30);
    c.writeUInt32LE(at, 42);
    files.push(h, n, small);
    index.push(c, n);
    at += 30 + n.length + small.length;
  }
  const list = Buffer.concat(index), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(index.length / 2, 8);
  end.writeUInt16LE(index.length / 2, 10);
  end.writeUInt32LE(list.length, 12);
  end.writeUInt32LE(at, 16);
  fs.writeFileSync(out, Buffer.concat([...files, list, end]));
};
