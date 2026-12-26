// Broom Maker's own small web server. Only this computer can reach it.   node serve.js [--quiet | --app]   --app: started by Broom Maker.exe, ends with it
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");
const B = require("./tool/build.js");
const V = require("./tool/server.js");
const PLACES = require("./tool/places.js");

const PAGE = path.join(__dirname, "page"), IN = path.join(B.WORK, "in");
const FIRST_PORT = 4600, MOST_BYTES = 2 ** 30;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".webp": "image/webp", ".glb": "model/gltf-binary", ".svg": "image/svg+xml", ".zip": "application/zip" };
let port = FIRST_PORT;

const json = (res, data, code = 200) => { res.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); res.end(JSON.stringify(data)); };
const say = (error) => (error instanceof B.Problem || error instanceof V.Problem ? error.message : `Something went wrong inside the tool: ${error.message}`);

function file(res, name, more = {}) {
  if (!fs.existsSync(name) || !fs.statSync(name).isFile()) return json(res, { error: "not here" }, 404);
  res.writeHead(200, { "content-type": TYPES[path.extname(name)] ?? "application/octet-stream", "content-length": fs.statSync(name).size, "cache-control": "no-cache", ...more });
  fs.createReadStream(name).pipe(res);
}

function body(req, most) {
  return new Promise((done, fail) => {
    const all = [];
    let n = 0;
    req.on("data", (d) => { n += d.length; if (n > most) { fail(new B.Problem("That is too much at once.")); req.destroy(); } else all.push(d); });
    req.on("end", () => done(Buffer.concat(all)));
    req.on("error", fail);
  });
}

// Slow work answers line by line: {"step": "..."} while it runs, then {"done": ...} or {"error": "..."}
async function slow(res, work) {
  res.writeHead(200, { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" });
  const line = (x) => res.write(`${JSON.stringify(x)}\n`);
  try { line({ done: await work((kind, text) => { if (kind === "step") line({ step: text }); }) }); } catch (error) {
    if (!(error instanceof B.Problem || error instanceof V.Problem)) console.error(error);
    line({ error: say(error) });
  }
  res.end();
}

const inside = (dir, name) => { const to = path.join(dir, path.basename(String(name))); if (!fs.existsSync(to)) throw new B.Problem("That file is not there any more."); return to; };
const catalog = () => Object.entries(B.CATALOG).map(([item, b]) => ({ item, name: b.name, pictured: fs.existsSync(B.pictureOf(item)) }));

const bytes = (url) => Buffer.from(String(url).split(",").pop(), "base64");

const posts = {
  async picture(req, res, q) { fs.writeFileSync(path.join(B.base(q.item), "list.webp"), bytes(q.picture)); json(res, {}); },
  async get(req, res, q) { return slow(res, async (hear) => { hear("step", "Making the Blender file"); return { name: path.basename(await B.give(q.item)) }; }); },
  async take(req, res, q) {
    return slow(res, (hear) => {
      const from = q.given ? inside(B.GIVEN, q.given) : inside(path.join(IN, path.basename(String(q.upload))), q.name);
      return B.take(from, { item: q.item, shrink: q.shrink === true, hear });
    });
  },
  async finish(req, res, q) { return slow(res, (hear) => B.finish(q.id, q.choices, { hear, picture: q.picture ? bytes(q.picture) : undefined })); },
  async open(req, res, q) {
    if (q.how === "blender") {
      const exe = PLACES.places().blender;
      if (!exe) throw new B.Problem("Blender was not found. Choose blender.exe under Places.");
      spawn(exe, [inside(B.GIVEN, q.name)], { detached: true, stdio: "ignore" }).unref();
    } else spawn("explorer.exe", [`/select,"${inside(q.of === "out" ? B.OUT : B.GIVEN, q.name)}"`], { detached: true, stdio: "ignore", windowsVerbatimArguments: true }).unref();
    json(res, {});
  },
  async places(req, res, q) {
    try { json(res, PLACES.keep({ ...(q.game && { game: q.game }), ...(q.blender && { blender: q.blender }), ...(q.server && { server: q.server }) })); } catch (error) { json(res, { error: error.message }, 400); }
  },
  async server(req, res, q) {
    const folder = q.act === "out" ? null : inside(B.OUT, q.resource);
    return slow(res, async (hear) => { hear("step", q.act === "out" ? "Taking it out" : "Looking at your server"); await new Promise((r) => setTimeout(r, 30)); return q.act === "out" ? V.takeOut(String(q.resource)) : V.put(folder, Array.isArray(q.agree) ? q.agree : []); });
  },
};

const gets = {
  start: (res) => json(res, { brooms: catalog(), ...require("./engine/trails.js").lists(), moves: Object.fromEntries(Object.entries(B.MOVES).map(([k, m]) => [k, m.title])), longest: B.LONGEST, places: PLACES.places(), given: B.given(), made: B.made(), inside: V.inside(), files: B.FILES }),
  moves: (res) => { res.writeHead(200, { "content-type": TYPES[".js"], "cache-control": "no-cache" }); res.end(`${fs.readFileSync(path.join(__dirname, "parts", "client", "moves.js"), "utf8")}export { MOVES, turnOf };\n`); },
  given: (res) => json(res, { given: B.given(), made: B.made(), inside: V.inside() }),
  picture: (res, item) => file(res, B.pictureOf(item)),
  base: (res, what) => { const [item, name = ""] = what.split("~"); return file(res, path.join(B.base(item), path.basename(name))); },
  model: (res, id) => file(res, path.join(B.MADE, id, "broom.glb")),
  result: (res, id) => file(res, path.join(B.MADE, id, "result.json"), { "content-type": "application/json" }),
  zip: (res, name) => file(res, path.join(B.OUT, name), { "content-disposition": `attachment; filename="${name}"` }),
  shot: (res, name) => file(res, path.join(B.OUT, name, "ui", "picture.webp")),
};

async function answer(req, res) {
  const url = new URL(req.url, `http://localhost:${port}`), [, api, what, arg = ""] = url.pathname.split("/");
  // Other websites can send requests to this computer too. They cannot fake these two.
  if (![`localhost:${port}`, `127.0.0.1:${port}`].includes(req.headers.host)) return json(res, { error: "only from this computer" }, 403);
  if (req.method === "POST") {
    if (req.headers["x-broom-maker"] !== "1") return json(res, { error: "only from the tool's own page" }, 403);
    if (what === "upload") {
      const name = path.basename(url.searchParams.get("name") ?? "").replace(/[^\w .()-]/g, "_");
      if (!B.FILES.includes(path.extname(name).toLowerCase())) throw new B.Problem(`Broom Maker reads ${B.FILES.join(", ")} files. In Blender, just save the file.`);
      const id = crypto.randomBytes(6).toString("hex"), to = path.join(IN, id, name);
      B.tidy(IN);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      let n = 0;
      req.on("data", (d) => { n += d.length; if (n > MOST_BYTES) req.destroy(); });
      await require("stream/promises").pipeline(req, fs.createWriteStream(to));
      return json(res, { upload: id, name });
    }
    if (!Object.hasOwn(posts, what)) return json(res, { error: "no such thing" }, 404);
    return posts[what](req, res, JSON.parse((await body(req, 2 ** 25)).toString() || "{}"));
  }
  if (api === "api") {
    const name = decodeURIComponent(arg);
    if (!Object.hasOwn(gets, what) || !/^[\w.~-]*$/.test(name) || name.includes("..")) return json(res, { error: "no such thing" }, 404);
    return gets[what](res, name);
  }
  const wanted = path.join(PAGE, decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname));
  if (!wanted.startsWith(PAGE + path.sep)) return json(res, { error: "not here" }, 404);
  return file(res, wanted);
}

const server = http.createServer((req, res) => answer(req, res).catch((error) => {
  if (!(error instanceof B.Problem || error instanceof V.Problem)) console.error(error);
  if (!res.headersSent) json(res, { error: say(error) }, 400); else res.end();
}));
server.on("error", (error) => {
  if (error.code !== "EADDRINUSE" || port > FIRST_PORT + 20) throw error;
  server.listen(++port, "127.0.0.1");
});
const quit = () => { B.stop(); process.exit(); };
server.on("listening", () => {
  const at = `http://localhost:${port}`;
  console.log(`Broom Maker is open at ${at}\nClose this window to stop it.`);
  if (process.argv.includes("--app")) { process.stdin.resume(); process.stdin.on("error", quit).on("end", quit).on("close", quit); } else if (!process.argv.includes("--quiet")) spawn("cmd", ["/c", "start", "", at], { detached: true, stdio: "ignore", windowsHide: true }).unref();
});
server.listen(port, "127.0.0.1");
