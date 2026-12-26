// Finds what the tool needs on this computer: the game (read only) and Blender. What it finds is kept in settings.json; edit that file if it picks the wrong one.
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const FILE = path.join(ROOT, "settings.json");
const read = (file) => { try { return fs.readFileSync(file, "utf8"); } catch { return null; } };
const list = (dir) => { try { return fs.readdirSync(dir); } catch { return []; } };
const PAKS = "Phoenix/Content/Paks";
const isGame = (dir) => Boolean(dir) && fs.existsSync(path.join(dir, PAKS, "pakchunk0-WindowsNoEditor.utoc"));
const isBlender = (file) => Boolean(file) && /blender\.exe$/i.test(file) && fs.existsSync(file);

function games() {
  const found = [];
  const epic = "C:/ProgramData/Epic/EpicGamesLauncher/Data/Manifests";
  for (const name of list(epic)) {
    try { found.push(JSON.parse(read(path.join(epic, name))).InstallLocation); } catch { /* not a game */ }
  }
  try { for (const app of JSON.parse(read("C:/ProgramData/Epic/UnrealEngineLauncher/LauncherInstalled.dat")).InstallationList) found.push(app.InstallLocation); } catch { /* no Epic launcher */ }
  for (const base of [require("os").homedir(), "C:", "C:/Program Files", "D:", "D:/Program Files", "E:", "F:", "D:/Games", "E:/Games"]) found.push(path.join(base, "Epic Games", "HogwartsLegacy"));
  for (const steam of ["C:/Program Files (x86)/Steam", "C:/Program Files/Steam", "D:/Steam"]) {
    const text = read(path.join(steam, "steamapps/libraryfolders.vdf")) ?? "";
    for (const [, dir] of text.matchAll(/"path"\s+"([^"]+)"/g)) found.push(path.join(dir.replace(/\\\\/g, "/"), "steamapps/common/Hogwarts Legacy"));
  }
  return found;
}

function blenders() {
  const found = [];
  for (const base of [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], path.join(process.env.LOCALAPPDATA ?? "", "Programs")].filter(Boolean)) {
    const home = path.join(base, "Blender Foundation");
    for (const name of list(home).sort().reverse()) found.push(path.join(home, name, "blender.exe"));
  }
  found.push("C:/Program Files (x86)/Steam/steamapps/common/Blender/blender.exe", ...(process.env.PATH ?? "").split(";").map((dir) => path.join(dir, "blender.exe")));
  return found;
}

const slash = (p) => p.replaceAll("\\", "/");
const saved = () => { try { return JSON.parse(read(FILE)); } catch { return {}; } };

function places() {
  const kept = saved();
  const game = isGame(kept.game) ? kept.game : games().find(isGame) ?? null;
  const blender = isBlender(kept.blender) ? kept.blender : blenders().find(isBlender) ?? null;
  const server = kept.server && fs.existsSync(path.join(kept.server, "resources")) ? kept.server : null;
  return { game: game && slash(game), blender: blender && slash(blender), server: server && slash(server) };
}

function keep(change) {
  const next = { ...saved() };
  if (change.game !== undefined) { if (!isGame(change.game)) throw new Error("Hogwarts Legacy is not in that folder."); next.game = slash(change.game); }
  if (change.blender !== undefined) { if (!isBlender(change.blender)) throw new Error("That is not blender.exe."); next.blender = slash(change.blender); }
  if (change.server !== undefined) { if (!fs.existsSync(path.join(change.server, "resources"))) throw new Error('That folder has no "resources" folder, so it is not an ArcaneMP server.'); next.server = slash(change.server); }
  fs.writeFileSync(FILE, JSON.stringify(next, null, 1));
  return places();
}

module.exports = { places, keep, ROOT, PAKS };
