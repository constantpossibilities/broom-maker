// Every broom of the game through the whole path without a change: Blender file, read back, game files, check.   node test/all.js [folder for a look at each] [first letters of names]
const path = require("path");
const HERE = path.join(__dirname, "..", "work", `test-all-${process.pid}`);   // two of these can run side by side
process.env.BROOM_MAKER_GIVEN = path.join(HERE, "brooms");
process.env.BROOM_MAKER_OUT = path.join(HERE, "out");
process.env.BROOM_MAKER_MADE = path.join(HERE, "made");
const fs = require("fs"), B = require("../tool/build.js");
const look = process.argv[2], only = process.argv[3]?.split(",");

(async () => {
  let bad = 0;
  fs.rmSync(HERE, { recursive: true, force: true });
  for (const [item, b] of Object.entries(B.CATALOG)) {
    if (only && !only.some((o) => b.name.startsWith(o))) continue;
    const at = Date.now();
    try {
      const file = await B.give(item), t = await B.take(file), wrong = [];
      if (t.item !== item) wrong.push(`taken for ${t.item}`);
      if (t.big.length) wrong.push(`called too big: ${JSON.stringify(t.big)}`);
      if (t.heavy) wrong.push("called too heavy");
      if (Object.keys(t.way).length) wrong.push(`called in the way: ${JSON.stringify(t.way)}`);
      if (t.notes.length) wrong.push(t.notes.join(" "));
      if (t.parts.some((p) => !p.game)) wrong.push("finds parts nobody added");
      const n = Object.keys(B.CATALOG).indexOf(item) + 1;
      await B.finish(t.id, { name: `New ${n}`, pull: { effect: "sparks", move: "grow" } });   // once as a new broom, once in its own place
      const r = await B.finish(t.id, { name: `Same ${n}`, place: item });
      if (look) { fs.mkdirSync(look, { recursive: true }); fs.writeFileSync(path.join(look, `${item}.json`), JSON.stringify({ made: path.join(B.MADE, t.id), out: r.folder })) }
      if (process.env.AFTER) require("child_process").execFileSync(process.execPath, [process.env.AFTER, path.join(B.MADE, t.id), r.folder, item], { stdio: "ignore" });
      if (wrong.length) bad++;
      console.log(`${wrong.length ? "FAIL" : "ok  "} ${b.name}: ${t.faces} faces, ${t.parts.length} parts, ${r.megabytes} MB, ${Math.round((Date.now() - at) / 1000)} s ${wrong.join("; ")}`);
      fs.rmSync(r.folder, { recursive: true });
    } catch (e) { bad++; console.log(`FAIL ${b.name}: ${e.message}`); }
    await new Promise((r) => setTimeout(r, 1500));
  }
  fs.rmSync(HERE, { recursive: true, force: true });
  console.log(bad ? `${bad} wrong` : "all good");
  process.exit(bad ? 1 : 0);
})();
