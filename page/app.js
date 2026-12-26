// What the buttons do. Slow work answers line by line (see serve.js).
import { View } from "./view.js";
import { MOODS } from "./moods.js";

const $ = (id) => document.getElementById(id);
const panel = $("panel");
const MARK = { "x-broom-maker": "1" };
const TAKE = ["Looking which broom this was", "Reading your model", "Counting faces", "Laying out the pictures", "Painting: colours", "Painting: metal, roughness and glow", "Painting: bumps and shade", "Making the detail levels"];
const FINISH = ["Colouring the pictures", "Writing the game files", "Checking every link"];
const ALL_FACES = 36000;
let S;                                                       // what the tool knows: brooms, files, places, trails
let view;
let work = null;                                             // the broom on the bench
let C;                                                       // what was chosen for it
let shown = "home";
let tab = "size";

// ---- small helpers
function el(tag, set = {}, ...inside) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(set)) if (k === "class") e.className = v; else if (k === "aria") for (const [a, x] of Object.entries(v)) e.setAttribute(`aria-${a}`, x); else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (v !== undefined) e[k] = v;
  e.append(...inside.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}
const button = (text, act, cls = "soft") => el("button", { type: "button", class: cls, onclick: act }, el("span", {}, text));
const link = (text, act) => el("button", { type: "button", class: "link", onclick: act }, text);
const post = (what, data) => fetch(`/api/${what}`, { method: "POST", headers: MARK, body: JSON.stringify(data) });
async function quick(what, data) { const r = await post(what, data), j = await r.json(); if (!r.ok || j.error) throw new Error(j.error); return j; }

async function slow(what, data, hear = () => {}) {
  const r = await post(what, data);
  if (!r.ok) throw new Error((await r.json()).error);
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "", out;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const lines = (rest + value).split("\n");
    rest = lines.pop();
    for (const l of lines.map((x) => JSON.parse(x))) { if (l.step) hear(l.step); if (l.error) throw new Error(l.error); if ("done" in l) out = l.done; }
  }
  if (out === undefined) throw new Error("The tool stopped answering. Is its window still open?");
  return out;
}

const ask = (title, text, yes, other) => new Promise((done) => {      // other: a second thing one can do instead
  $("ask-title").textContent = title;
  $("ask-text").textContent = text;
  $("ask-yes").firstChild.textContent = yes;
  $("ask-other").firstChild.textContent = other ?? "";
  $("ask-other").hidden = !other;
  const d = $("ask"), end = (v) => { d.close(); done(v); };
  $("ask-yes").onclick = () => end(true);
  $("ask-other").onclick = () => end("other");
  $("ask-no").onclick = () => end(false);
  d.oncancel = () => done(false);
  d.showModal();
});
const count = (n) => Number(n).toLocaleString("en-US");
const nameOf = (item) => S.brooms.find((b) => b.item === item)?.name ?? item;
const and = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);

const side = () => (shown === "busy" || innerWidth <= 820 ? 0 : 372);   // how much of the window the slab on the right takes
addEventListener("resize", () => { if (view) view.aside = side(); });
function at(place) {
  document.body.dataset.at = place;
  shown = place;
  $("tabs").hidden = place !== "bench";
  $("work").hidden = place !== "busy";
  const first = view.aside === 0 && !view.model;
  view.aside = side();
  if (first) view.asideNow = view.aside;
  view.drop = place === "home" ? -76 : 0;
  view.quiet = place === "busy";
  if (place !== "bench") view.standStill(false);
}

// The whole page takes the colour of the trail
function paint(hexed) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hexed.slice(i, i + 2), 16)), light = Math.max(r, g, b), lift = light < 150 ? (150 - light) / 255 : 0, c = [r, g, b].map((v) => Math.min(255, Math.round(v + lift * 255)));
  const lum = c.map((v) => ((v / 255) <= .04045 ? v / 255 / 12.92 : ((v / 255 + .055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
  document.documentElement.style.setProperty("--hot", `rgb(${c})`);
  document.documentElement.style.setProperty("--on-hot", lum > .2 ? "#0b0f16" : "#ffffff");
  view.accent(hexed);
}
const wear = (item) => { const [colour, ribbon, bits] = MOODS[item]; return { ribbon, colour, fade: colour, width: 1, glow: 1, bits, bitsColour: colour, amount: 1 }; };

// ---- the list of brooms and GET BROOM MODEL
let chosen;
async function choose(item, options) {
  chosen = item;
  const name = nameOf(item);
  $("title").textContent = name;
  $("got").hidden = true;
  const facts = $("facts"), wait = setTimeout(() => { if (chosen === item) facts.textContent = `Taking ${name} out of the game`; }, 500);
  facts.textContent = "";
  for (const b of $("strip").children) { const on = b.dataset.item === item; b.setAttribute("aria-selected", String(on)); if (on) b.scrollIntoView({ block: "nearest", inline: "nearest" }); }
  view.name(name);
  paint(MOODS[item][0]);
  let failed;
  try { await view.game(item, options); } catch (e) { console.error(e); failed = e; }
  clearTimeout(wait);
  if (chosen !== item || shown !== "home") return;
  if (failed) return void (facts.textContent = `${name} did not load. ${failed.message}`);
  facts.textContent = "";
  view.trail.set(wear(item));
  const faces = view.model?.userData.faces;
  if (faces) facts.textContent = `Room for ${count(Math.max(0, Math.round((ALL_FACES - faces) / 100) * 100))} faces of your own things`;
}
const turn = (by) => { const i = S.brooms.findIndex((b) => b.item === chosen); choose(S.brooms[(i + by + S.brooms.length) % S.brooms.length].item); };
$("before").onclick = () => turn(-1);
$("after").onclick = () => turn(1);
addEventListener("keydown", (e) => { if (shown === "home" && !e.target.closest("input, select, dialog") && ["ArrowLeft", "ArrowRight"].includes(e.key)) { e.preventDefault(); turn(e.key === "ArrowLeft" ? -1 : 1); } });

$("get").onclick = async () => {
  const b = $("get"), got = $("got"), item = chosen;
  b.disabled = true;
  b.firstChild.textContent = "Making the file";
  view.scan(true);
  try {
    const { name } = await slow("get", { item });
    view.lightning(true);
    got.replaceChildren(el("b", {}, `${name} is ready`), button("Open in Blender", () => open(name, "blender"), "go"), button("Show the file", () => open(name, "folder")), el("span", { class: "quiet" }, "Add your things, save, then load it on the right."));
    await refresh();
  } catch (e) { got.replaceChildren(e.message); }
  view.scan(false);
  got.hidden = chosen !== item;
  b.disabled = false;
  b.firstChild.textContent = "Get broom model";
};
const open = (name, how, of) => quick("open", { name, how, of }).catch((e) => alert(e.message));

// ---- the start
function files() {
  const input = el("input", { type: "file", accept: S.files.join(","), hidden: true, onchange: () => input.files[0] && send(input.files[0]) });
  const missing = [!S.places.game && "Hogwarts Legacy", !S.places.blender && "Blender"].filter(Boolean);
  panel.replaceChildren(el("div", { class: "body" }, ...[
    missing.length > 0 && el("div", { class: "note stop", style: "margin:0 0 22px" }, el("h3", {}, `${and(missing)} not found`), el("p", {}, "Broom Maker needs it to work."), el("div", { class: "row" }, button("Choose the folder", places))),
    el("button", { type: "button", class: "zone", onclick: () => input.click() }, el("strong", {}, "Drop your broom"), el("span", { class: "quiet small" }, "The .blend you saved. Also .glb and .fbx")), input,
    S.given.length > 0 && el("h3", {}, "From Blender"),
    S.given.length > 0 && el("ul", { class: "list" }, S.given.slice(0, 5).map((g) => el("li", {}, el("div", {}, el("b", { title: g.name }, g.name), el("span", { class: "quiet small" }, g.worked ? `saved ${ago(g.at)}` : "not changed yet")), el("div", { class: "row" }, button("Open", () => open(g.name, "blender")), button("Load", () => load({ given: g.name, name: g.name }), g.worked ? "go" : "soft"))))),
    S.made.length > 0 && el("h3", {}, "Your brooms"),
    S.made.length > 0 && el("ul", { class: "list shots" }, S.made.map(madeRow)),
    el("div", { style: "margin-top:26px" }, link("Places: game, Blender, server", places)),
  ].filter(Boolean)));
}
async function home() {
  at("home");
  view.scan(false);
  view.to("home");
  files();
  await choose(chosen ?? S.brooms[0].item);
}
function madeRow(m) {
  const on = S.inside.includes(m.resource);
  return el("li", {}, m.picture ? el("img", { src: `/api/shot/${m.resource}`, alt: "" }) : el("span"), el("div", {}, el("b", {}, m.name), el("span", { class: "quiet small" }, on ? "On your server" : m.fresh ? "New broom" : `In place of ${m.placeName}`)),
    el("div", { class: "row full" }, on ? button("Take off my server", () => takeOut(m)) : button("Put on my server", () => putIn(m)), button("Show the folder", () => open(m.resource, "folder", "out"))));
}
function ago(ms) { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; }
async function refresh() {
  const next = await (await fetch("/api/given")).json(), same = JSON.stringify([S.given, S.made, S.inside]) === JSON.stringify([next.given, next.made, next.inside]);
  Object.assign(S, next);
  if (!same && shown === "home") files();
}

// ---- loading a file
function busy(title, steps) {
  at("busy");
  $("work-title").textContent = title;
  $("step").textContent = "Starting Blender";
  $("bar").replaceChildren(...steps.map(() => el("b")));
  $("bar").firstChild.className = "now";
  view.to("busy");
  view.scan(true);
  return (text) => { const i = steps.indexOf(text); $("step").textContent = text; if (i >= 0) [...$("bar").children].forEach((b, k) => { b.className = k < i ? "full" : k === i ? "now" : ""; }); };
}
async function send(file) {
  busy("Loading your file", TAKE);
  try {
    const r = await fetch(`/api/upload?name=${encodeURIComponent(file.name)}`, { method: "POST", headers: MARK, body: file }), j = await r.json();
    if (!r.ok) throw new Error(j.error);
    await load(j);
  } catch (e) { failed(e); }
}
let lastFile;
async function load(from, more = {}) {
  lastFile = from;
  const hear = busy(more.shrink ? "Shrinking your broom" : "Reading your broom", TAKE);
  try {
    const t = await slow("take", { ...from, ...more }, hear);
    if (t.unknown) return which(from);
    const before = work;
    work = t;
    if (!before || before.item !== t.item || !more.shrink) C = fresh(t);
    tab = "size";
    await bench();
  } catch (e) { failed(e); }
}
function failed(e) {
  at("failed");
  view.scan(false);
  panel.replaceChildren(el("div", { class: "body" }, el("div", { class: "note stop", style: "margin:0" }, el("h3", {}, "That did not work"), el("p", {}, e.message), el("div", { class: "row" }, button("Back", () => (work && view.parts.size ? bench(true) : home()), "go")))));
}
function which(from) {                                       // a file that lost its mark
  at("which");
  view.scan(false);
  const s = el("select", {}, S.brooms.map((b) => el("option", { value: b.item, selected: b.item === chosen }, b.name)));
  panel.replaceChildren(el("div", { class: "body" }, el("h2", {}, "Which broom did you start from?"), el("p", { class: "quiet", style: "margin-top:12px" }, "This file does not say."), el("label", { class: "field" }, "Broom", s), el("div", { class: "row", style: "margin-top:20px" }, button("Go on", () => load(from, { item: s.value }), "go"), button("Back", home))));
}

// ---- the bench: a broom being made
const fresh = (t) => { const own = t.file.replace(/\.[^.]+$/, ""); return { name: own.replace(/ \d+$/, "") === t.base || own.length > S.longest ? "" : own, parts: {}, trail: wear(t.item), pull: { effect: "sparks", colour: MOODS[t.item][0], size: 1, sound: true, away: false, move: "grow" }, light: { on: false, colour: MOODS[t.item][0], strength: 1 }, speed: 1.3, boostSpeed: 2.2, linger: 2, recharge: .06, place: null, key: "", giveOnJoin: true }; };
const slug = (n) => n.normalize("NFKD").replace(/[^\w\s-]/g, "").trim().toLowerCase().replace(/[\s_]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32);
const keep = () => { try { localStorage.setItem("bench", JSON.stringify({ id: work.id, C, lastFile })); } catch { /* full */ } };
const TABS = { size: ["Size", size], colour: ["Colour", colours], trail: ["Trail", trail], pull: ["Pull out", pullOut], fly: ["Flying", flight], server: ["Server", server] };
function bigs(shrunk) {                                      // two wings of one name are one line
  const all = new Map();
  for (const b of work.big.filter((x) => Boolean(x.shrunk) === shrunk)) {
    const key = `${b.names}|${b.fits}`, one = all.get(key) ?? { ...b, over: [] };
    one.over.push(...b.over.filter((o) => !one.over.some((x) => x.side === o.side && x.cm >= o.cm)));
    all.set(key, one);
  }
  return [...all.values()];
}
const tooBig = () => bigs(false);

async function bench(again = false) {
  if (!again) { await view.load(`/api/model/${work.id}`, work.parts, { swoop: false }); view.reveal(); }
  view.scan(false);
  at("bench");
  view.name(C.name || work.base);
  view.colours(C.parts);
  view.trail.set(C.trail);
  paint(C.trail.ribbon === "none" ? C.trail.bitsColour : C.trail.colour);
  view.boxed(tooBig().flatMap((b) => b.over));
  if (!again) view.lightning();
  keep();
  const make = button("Make my broom", naming, "go big");
  make.disabled = tooBig().length > 0;
  panel.replaceChildren(
    el("div", { class: "head" }, link("Back to the brooms", home), el("h2", { style: "margin-top:14px" }, C.name || "Your broom"), el("p", { class: "quiet small", style: "margin-top:8px" }, `Made from ${work.base}`)),
    el("div", { class: "body", id: "tab", role: "tabpanel" }), el("div", { class: "foot" }, make, tooBig().length > 0 && el("p", { class: "wrong small", role: "alert" }, "Shrink the parts that are too big first.")));
  $("tabs").replaceChildren(...Object.entries(TABS).map(([k, [title]]) => el("button", { type: "button", role: "tab", id: `tab-${k}`, onclick: () => pick(k) }, title, k === "size" && tooBig().length > 0 && el("i", { title: "Too big" }, "!"))));
  pick(tab);
}
function pick(k) {
  tab = k;
  for (const b of $("tabs").children) b.setAttribute("aria-selected", String(b.id === `tab-${k}`));
  $("tab").replaceChildren(...[TABS[k][1]()].flat().filter(Boolean));
  $("tab").scrollTop = 0;
  view.hot(null);
  view.standStill(k === "pull");
  if (k === "pull") again();
  view.to(k === "size" && tooBig().length ? "over" : k);
}

// Too big: what, which way, by how much
const WAY = { up: "up", down: "down", forward: "forward", back: "to the back" };
function size() {
  const big = tooBig(), shrunk = bigs(true), way = Object.entries(work.way ?? {}).filter(([, n]) => n.length), out = [];
  if (big.length) out.push(el("div", { class: "note stop", role: "alert", style: "margin:0" }, el("h3", {}, "Too big for the game"), el("ul", {}, big.flatMap((b) => b.over.map((o) => el("li", {}, `${b.names.join(", ")} sticks out `, el("b", {}, `${o.cm} cm too far ${WAY[o.side] ?? o.side}`), `. The limit is ${o.limit} cm.`)))), el("div", { class: "row" }, button(`Shrink it to ${Math.min(...big.map((b) => b.fits))} %`, () => load(lastFile, { shrink: true, item: work.item }), "go")), el("p", { class: "small" }, "Or make it smaller in Blender, save, and load it again.")));
  else out.push(el("p", { class: "fits" }, shrunk.length ? "Now it fits" : "It fits"));
  if (shrunk.length) out.push(el("ul", { style: "padding-left:18px" }, shrunk.map((b) => el("li", {}, `${b.names.join(", ")}: ${b.fits} % of its old size. It was ${and(b.over.map((o) => `${o.cm} cm too far ${WAY[o.side] ?? o.side}`))}.`))));
  out.push(el("h3", {}, "Faces"), el("div", { class: "gauge" }, el("b", { style: `width:${Math.min(100, (work.faces / ALL_FACES) * 100)}%` })), el("p", { class: "quiet" }, `${count(Math.min(work.faces, ALL_FACES))} of ${count(ALL_FACES)}. More than that makes the game slow.`));
  if (work.heavy) out.push(el("div", { class: "note" }, el("h3", {}, "Thinned out for you"), el("p", {}, `The things you added have ${count(work.heavy.faces)} faces, and there is room for ${count(work.heavy.limit)}. That is ${count(work.heavy.over)} too many, so they now use ${count(work.heavy.used)}.`)));
  if (way.length) out.push(el("div", { class: "note" }, el("h3", {}, "In the rider's way"), el("ul", {}, way.map(([what, names]) => el("li", {}, `${and(names)} ${names.length > 1 ? "go" : "goes"} through the rider's ${what}.`))), el("p", { class: "small" }, "Move it in Blender, or leave it.")));
  for (const n of work.notes) out.push(el("div", { class: "note" }, n));
  return out;
}

const toHex = (c) => `#${c.map((v) => Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * Math.min(1, v) ** (1 / 2.4) - .055)).toString(16).padStart(2, "0")).join("")}`;
function slide(title, value, low, high, step, set, say = (v) => v) {
  const out = el("output", {}, say(value));
  return el("label", { class: "slide" }, el("span", {}, title), out, el("input", { type: "range", min: low, max: high, step, value, oninput: (e) => { const v = Number(e.target.value); out.textContent = say(v); set(v); keep(); } }));
}
const chips = (name, list, value, set) => el("div", { class: "chips", role: "radiogroup" }, list.map(([v, title]) => el("label", {}, el("input", { type: "radio", name, value: v, checked: v === value, onchange: () => { set(v); keep(); } }), el("span", {}, title))));
const colour = (title, value, set) => el("label", {}, el("input", { type: "color", value, oninput: (e) => { set(e.target.value); keep(); } }), title);
const percent = (v) => `${Math.round(v * 100)} %`;

// ---- colours: pick a part in the list, or click it on the broom
let open_ = null;
function colours() {
  const list = el("div", { class: "parts" });
  for (const p of work.parts) {
    const own = toHex(p.colour), c = () => (C.parts[p.id] ??= {}), swatch = el("i"), state = el("span", { class: "quiet small" }), body = el("div", { class: "in", hidden: open_ !== p.id });
    const put = () => { view.colours(C.parts); swatch.style.background = C.parts[p.id]?.colour ?? own; state.textContent = Object.keys(C.parts[p.id] ?? {}).length ? "changed" : ""; };
    const fill = () => {
      const now = C.parts[p.id] ?? {};
      body.replaceChildren(...[
        el("div", { class: "pair" }, colour("Colour", now.colour ?? own, (v) => { c().colour = v; put(); }), colour("Glow", now.glowColour ?? toHex(p.glow > .02 ? p.light : p.colour), (v) => { c().glowColour = v; if (c().glow === undefined) { c().glow = Math.max(p.glow, 2); fill(); } put(); })),
        slide("How much colour", now.strength ?? 1, 0, 1, .05, (v) => { c().strength = v; c().colour ??= own; put(); }, percent),
        slide("How much glow", now.glow ?? +p.glow.toFixed(1), 0, 10, .1, (v) => { c().glow = v; put(); }),
        p.lines && chips(`where${p.id}`, [["lines", "Glow in the grooves"], ["all", "All over"]], now.where ?? (p.game ? "lines" : "all"), (v) => { c().where = v; put(); }),
        chips(`finish${p.id}`, [["", "As it is"], ["matte", "Matte"], ["shiny", "Shiny"], ["metal", "Metal"]], now.finish ?? "", (v) => { if (v) c().finish = v; else delete c().finish; put(); }),
        el("div", { style: "margin-top:14px" }, link("Put back", () => { delete C.parts[p.id]; fill(); put(); keep(); }))].filter(Boolean));
    };
    fill();
    put();
    const row = el("button", { type: "button", aria: { expanded: open_ === p.id }, onclick: () => part(open_ === p.id ? null : p.id), onpointerenter: () => view.hot(p.id), onpointerleave: () => view.hot(null) }, swatch, el("span", {}, p.name), state);
    row.dataset.part = p.id;
    list.append(row, body);
  }
  return [el("p", { class: "quiet" }, "Click a part of the broom to paint it."), list];
}
function part(id) {
  open_ = id;
  for (const b of document.querySelectorAll(".parts > button")) { const on = Number(b.dataset.part) === id; b.setAttribute("aria-expanded", String(on)); b.nextSibling.hidden = !on; if (on) b.scrollIntoView({ block: "nearest" }); }
}
let pressed = null, looked = 0;
$("view").addEventListener("pointermove", (e) => {
  if (shown !== "bench" || e.buttons || performance.now() - looked < 40) return;
  looked = performance.now();
  const id = view.under(e.clientX, e.clientY);
  $("view").classList.toggle("on-part", id !== null);
  if (tab === "colour") view.hot(id);
  for (const b of document.querySelectorAll(".parts > button")) b.classList.toggle("hot", Number(b.dataset.part) === id);
});
$("view").addEventListener("pointerleave", () => { if (tab === "colour") view.hot(null); });
$("view").addEventListener("pointerdown", (e) => { pressed = [e.clientX, e.clientY]; });
$("view").addEventListener("click", (e) => {
  if (shown !== "bench" || !pressed || Math.hypot(e.clientX - pressed[0], e.clientY - pressed[1]) > 5) return;
  const id = view.under(e.clientX, e.clientY);
  if (id === null) return;
  open_ = id;
  if (tab !== "colour") pick("colour"); else part(id);
});

function trail() {
  const t = C.trail, box = el("div"), set = (k) => (v) => { if (k === "colour" && C.pull.colour === t.colour) C.pull.colour = v; t[k] = v; view.trail.set(t); paint(t.ribbon === "none" ? t.bitsColour : t.colour); };
  const fill = () => {
    const bits = S.bits[t.bits];
    box.replaceChildren(...[
      el("h3", {}, "Behind you"),
      chips("ribbon", [["none", "Nothing"], ...Object.entries(S.ribbons).map(([k, r]) => [k, r.title])], t.ribbon, (v) => { set("ribbon")(v); fill(); }),
      t.ribbon !== "none" && el("div", { class: "pair" }, colour("Start", t.colour, set("colour")), colour("End", t.fade, set("fade"))),
      t.ribbon !== "none" && slide("Width", t.width, .4, 2, .05, set("width"), percent),
      el("h3", { style: "margin-top:30px" }, "What flies off"),
      chips("bits", [["none", "Nothing"], ...Object.entries(S.bits).map(([k, b]) => [k, b.title])], t.bits, (v) => { set("bits")(v); fill(); }),
      bits?.glow && el("div", { class: "pair" }, colour("Their colour", t.bitsColour, set("bitsColour"))),
      bits && slide("How many", t.amount, .25, 1.75, .05, set("amount"), percent),
      (t.ribbon !== "none" || bits?.glow) && slide("Brightness", t.glow, .3, 2, .05, set("glow"), percent),
      el("p", { class: "quiet small", style: "margin-top:18px" }, "Close to the game, not exact: the game uses its own effects."),
    ].filter(Boolean));
  };
  fill();
  return box;
}

// ---- pulling it out
let later;
const again = (wait = 0) => { clearTimeout(later); later = setTimeout(() => { if (shown === "bench" && tab === "pull") view.pull(C.pull); }, wait); };
function pullOut() {
  const p = C.pull, box = el("div"), set = (k) => (v) => { p[k] = v; again(k === "colour" || k === "size" ? 350 : 0); };
  const fill = () => {
    const own = S.pulls[p.effect]?.bits, tinted = own && S.bits[own].glow, any = p.effect !== "none";
    box.replaceChildren(...[
      button("Play it again", () => again()),
      el("h3", { style: "margin-top:26px" }, "Out of"),
      chips("effect", Object.entries(S.pulls).map(([k, x]) => [k, x.title]), p.effect, (v) => { set("effect")(v); fill(); }),
      tinted && el("div", { class: "pair" }, colour("Its colour", p.colour, set("colour"))),
      any && slide("How big", p.size, .4, 2, .05, set("size"), percent),
      any && el("label", { class: "check" }, el("input", { type: "checkbox", checked: p.sound, onchange: (e) => { p.sound = e.target.checked; keep(); } }), "With a sound of the game"),
      any && el("label", { class: "check" }, el("input", { type: "checkbox", checked: p.away, onchange: (e) => { set("away")(e.target.checked); keep(); } }), "Also when you get off"),
      el("h3", { style: "margin-top:30px" }, "How it comes"),
      chips("move", Object.entries(S.moves), p.move, set("move")),
      el("p", { class: "quiet small", style: "margin-top:18px" }, any && !own ? "This is one of the game's own effects. Here you see a drawing of it." : "Close to the game, not exact."),
      el("p", { class: "quiet small", style: "margin-top:8px" }, "A broom that replaces one of the game's keeps the game's way of coming out."),
    ].filter(Boolean));
  };
  fill();
  return box;
}

function flight() {
  const more = el("div"), light = () => more.replaceChildren(...(C.light.on ? [el("div", { class: "pair" }, colour("Its colour", C.light.colour, (v) => { C.light.colour = v; })), slide("Strength", C.light.strength, .1, 3, .1, (v) => { C.light.strength = v; }, percent)] : []));
  light();
  return [slide("Speed", C.speed, .25, 3, .05, (v) => { C.speed = v; }, (v) => `${v} × a normal broom`), slide("Speed in a boost", C.boostSpeed, .25, 3, .05, (v) => { C.boostSpeed = v; }, (v) => `${v} ×`),
    slide("Glide after a boost", C.linger, 0, 10, .5, (v) => { C.linger = v; }, (v) => `${v} s`), slide("Boost is full again after", Math.min(60, Math.round(1 / C.recharge)), 2, 60, 1, (v) => { C.recharge = +(1 / v).toFixed(3); }, (v) => `${v} s`),
    el("label", { class: "check" }, el("input", { type: "checkbox", checked: C.light.on, onchange: (e) => { C.light.on = e.target.checked; light(); keep(); } }), "A light on the broom"), more];
}

function server() {
  const keys = [["", "None"], ...["f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8", "f10", "f11", ..."bghjklnoptuvxyz"].map((k) => [k, k.toUpperCase()])];
  return [el("label", { class: "field", style: "margin-top:0" }, "Key to get on and off", el("select", { onchange: (e) => { C.key = e.target.value; keep(); } }, keys.map(([v, t]) => el("option", { value: v, selected: v === C.key }, t)))),
    el("label", { class: "check" }, el("input", { type: "checkbox", checked: C.giveOnJoin, onchange: (e) => { C.giveOnJoin = e.target.checked; keep(); } }), "Everyone gets it when they join")];
}

// ---- making it: a name first, then next to the others or in place of one
function naming() {
  const d = $("name"), input = $("name-text"), go = $("name-go"), list = $("name-place"), say = $("name-say"), kinds = [...d.querySelectorAll("[name=kind]")];
  input.maxLength = S.longest;
  input.value = C.name.slice(0, S.longest);
  list.replaceChildren(...S.brooms.map((b) => el("option", { value: b.item, selected: b.item === (C.place ?? work.item) }, b.name)));
  for (const k of kinds) k.checked = (k.value === "replace") === Boolean(C.place);
  const look = () => {
    const name = input.value.trim(), id = slug(name), replace = kinds.find((k) => k.checked).value === "replace", ok = /[a-z]/.test(id), old = S.made.find((m) => m.command === id);
    $("name-count").textContent = `${input.value.length} / ${S.longest}`;
    $("name-count").classList.toggle("full", input.value.length >= S.longest);
    $("name-which").hidden = !replace;
    go.disabled = !ok;
    say.replaceChildren(...(!name ? [""] : !ok ? ["Use at least one letter from A to Z."] : ["In the game, type ", el("code", {}, `/${id}`), old ? `. You made a broom called ${old.name} before. This one is saved over it.` : ""]));
    C.name = name;
    C.place = replace ? list.value : null;
    view.name(name || work.base);
    keep();
  };
  input.oninput = list.onchange = look;
  for (const k of kinds) k.onchange = look;
  $("name-form").onsubmit = (e) => { e.preventDefault(); if (go.disabled) return; d.close(); finish(); };
  $("name-no").onclick = () => d.close();
  d.onclose = () => { if (shown === "bench") bench(true); };
  look();
  d.showModal();
  input.select();
}
async function finish() {
  const picture = await view.shot(), hear = busy("Making your broom", FINISH);
  try {
    const r = await slow("finish", { id: work.id, choices: C, picture }, hear);
    await refresh();
    done(r);
  } catch (e) { failed(e); }
}
function done(r) {
  at("done");
  view.scan(false);
  view.to("home");
  view.idle = false;
  view.launch();
  const m = S.made.find((x) => x.resource === r.resource), on = S.inside.includes(r.resource);
  panel.replaceChildren(el("img", { class: "done-picture", src: `/api/shot/${r.resource}?${Date.now()}`, alt: r.name }),
    el("div", { class: "body" }, el("h2", {}, `${r.name} is ready`), el("p", { class: "quiet", style: "margin-top:8px" }, r.fresh ? "A new broom, next to all the others" : `In place of ${r.placeName}`), el("p", { style: "margin-top:12px" }, "In the game, type ", el("code", {}, `/${r.command}`), r.key ? ` or press ${r.key.toUpperCase()}` : "", " to get on and off."),
      el("div", { style: "margin-top:24px" }, button(on ? "Update my server" : "Put on my server", () => putIn(m), "go big")), el("p", { id: "said", class: "said", role: "status" }),
      el("div", { class: "row", style: "margin-top:22px" }, button("Download .zip", () => { location.href = `/api/zip/${r.resource}.zip`; }), button("Show the folder", () => open(r.resource, "folder", "out"))), el("p", { class: "quiet small", style: "margin-top:12px" }, `${r.megabytes} MB. The folder goes into "resources" on any ArcaneMP server.`)),
    el("div", { class: "foot row" }, button("Change something", () => bench(true)), button("Make another", home)));
}

async function putIn(m) {
  if (!S.places.server) { await places(); if (!S.places.server) return; }
  const say = (t) => { const s = $("said"); if (s) s.textContent = t; else if (t) alert(t); };
  try {
    let r = await slow("server", { act: "in", resource: m.resource });
    if (r.ask) {
      const who = r.ask.map((a) => a.name ?? `The resource "${a.resource}"`);
      const mine = shown === "done" && work && slug(C.name) === m.command, yes = await ask(`${and(who)} ${who.length > 1 ? "have" : "has"} this place`, `On your server, the place of ${r.ask[0].place} is taken. Put ${m.name} there instead? ${and(who)} will be off your server until you take ${m.name} off again. A copy is kept in the folder "broom-maker-backup".`, `Replace ${and(who)}`, mine && "Make it a new broom");
      if (yes === "other") { C.place = null; keep(); return finish(); }
      if (!yes) return;
      r = await slow("server", { act: "in", resource: m.resource, agree: r.ask.map((a) => a.resource) });
    }
    await refresh();
    say(`${m.name} is on your server. Start the server again, then type /${m.command} in the game.`);
  } catch (e) { say(e.message); }
}
async function takeOut(m) {
  if (!(await ask(`Take ${m.name} off your server?`, "The broom that had the place before comes back. Your copy here stays.", "Take it off"))) return;
  try {
    const r = await slow("server", { act: "out", resource: m.resource });
    await refresh();
    alert(`${m.name} is off your server.${r.back.length ? ` ${and(r.back)} is as it was before.` : ""}${r.left.length ? ` ${and(r.left)} was changed since, so nothing was put back there. The old files are in "broom-maker-backup".` : ""} Start the server again.`);
  } catch (e) { alert(e.message); }
}

// ---- places
function places() {
  const d = $("places"), rows = [["game", "Hogwarts Legacy folder"], ["blender", "blender.exe"], ["server", "ArcaneMP server folder"]], inputs = {};
  $("places-wrong").hidden = true;
  $("places-list").replaceChildren(...rows.map(([k, t]) => el("label", { class: "field" }, t, (inputs[k] = el("input", { type: "text", value: S.places[k] ?? "", placeholder: "Not found. Paste its place here" })))));
  d.showModal();
  return new Promise((over) => {
    d.onclose = () => over();
    $("places-save").onclick = async (e) => {
      e.preventDefault();
      try { S.places = await quick("places", Object.fromEntries(rows.map(([k]) => [k, inputs[k].value.trim().replace(/^"|"$/g, "")]).filter(([k, v]) => v && v !== S.places[k]))); d.close(); if (shown === "home") files(); } catch (x) { $("places-wrong").textContent = x.message; $("places-wrong").hidden = false; }
    };
  });
}

// ---- start
let deep = 0;
addEventListener("dragenter", (e) => { e.preventDefault(); deep++; $("drop").hidden = false; });
addEventListener("dragleave", () => { if (--deep <= 0) { deep = 0; $("drop").hidden = true; } });
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", (e) => { e.preventDefault(); deep = 0; $("drop").hidden = true; const f = e.dataTransfer.files[0]; if (f && shown !== "busy") send(f); });
addEventListener("focus", () => { if (S && shown === "home") refresh().catch(() => {}); });

const boost = $("boost"), press = (on) => { view.boosting = on; boost.classList.toggle("on", on); };
boost.addEventListener("pointerdown", (e) => { boost.setPointerCapture(e.pointerId); press(true); });
for (const n of ["pointerup", "pointercancel", "blur"]) boost.addEventListener(n, () => press(false));
boost.addEventListener("keydown", (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); press(true); } });
boost.addEventListener("keyup", () => press(false));

S = await (await fetch("/api/start")).json();
if (S.error) { panel.replaceChildren(el("div", { class: "note stop" }, el("h3", {}, "Broom Maker did not start"), el("p", {}, S.error))); throw new Error(S.error); }
view = new View($("view"), S);
$("strip").append(...S.brooms.map((b) => { const e = el("button", { type: "button", role: "option", onclick: () => choose(b.item) }, el("img", { ...(b.pictured && { src: `/api/picture/${b.item}` }), alt: "" }), b.name); e.dataset.item = b.item; return e; }));
document.querySelector(".skies").append(...[["storm", "Storm"], ["night", "Night"], ["dusk", "Dusk"], ["day", "Day"]].map(([v, t]) => el("label", {}, el("input", { type: "radio", name: "sky", checked: v === "storm", onchange: () => view.sky(v) }), el("span", {}, t))));
window.bench = { view, load, pick, choose, get work() { return work; }, get choices() { return C; } };
const last = JSON.parse(localStorage.getItem("bench") ?? "null"), kept = last && new URLSearchParams(location.search).has("last") && (await fetch(`/api/result/${last.id}`));
if (kept?.ok) { work = await kept.json(); C = { ...fresh(work), ...last.C }; lastFile = last.lastFile; chosen = work.item; await bench(); } else await home();
// The first time there are no small pictures yet. They come after the big broom, one at a time, so nothing has to wait for them.
for (const b of S.brooms) if (!b.pictured) try { const picture = await view.small(b.item); $("strip").querySelector(`[data-item="${b.item}"] img`).src = picture; await post("picture", { item: b.item, picture }); } catch (e) { console.error(e); }
