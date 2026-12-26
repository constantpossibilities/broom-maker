// The tool without the page.
//   node tool/make.js list
//   node tool/make.js get "Wild Fire"
//   node tool/make.js broom <file> <choices.json> [fit]
const fs = require("fs");
const B = require("./build.js");

const [verb, ...rest] = process.argv.slice(2);
const hear = (kind, text) => console.log(`  ${text}`);

async function main() {
  if (verb === "list") return Object.values(B.CATALOG).forEach((b) => console.log(b.name));
  if (verb === "get") {
    const item = Object.keys(B.CATALOG).find((k) => [k, B.CATALOG[k].name].some((n) => n.toLowerCase() === String(rest[0]).toLowerCase()));
    if (!item) throw new B.Problem(`There is no "${rest[0]}". Try: node tool/make.js list`);
    return console.log(await B.give(item));
  }
  if (verb === "broom") {
    const choices = JSON.parse(fs.readFileSync(rest[1], "utf8")), t = await B.take(rest[0], { item: choices.item, shrink: rest[2] === "fit", hear });
    if (t.unknown) throw new B.Problem('This file does not say which broom it came from. Add "item" to the choices, for example "BroomWildFire".');
    for (const b of t.big) for (const o of b.over) console.log(`  ${b.shrunk ? "was " : ""}too big: ${b.names.join(", ")} sticks out ${o.cm} cm ${o.side} (limit ${o.limit} cm)${b.shrunk ? `, now ${b.fits} %` : ""}`);
    if (t.heavy) console.log(`  too many faces: ${t.heavy.faces}, limit ${t.heavy.limit}, ${t.heavy.over} over; thinned to ${t.heavy.used}`);
    for (const [what, names] of Object.entries(t.way)) console.log(`  goes through the rider's ${what}: ${names.join(", ")}`);
    t.notes.forEach((n) => console.log(`  ${n}`));
    const r = await B.finish(t.id, choices, { hear });
    return console.log(`${r.name}: ${r.folder} (${r.megabytes} MB)`);
  }
  console.log("list | get <broom> | broom <file> <choices.json> [fit]");
}

main().catch((e) => { console.error(e instanceof B.Problem ? e.message : e.stack); process.exit(1); });
