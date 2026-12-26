// One custom broom, made with Broom Maker: hands it out, and gives its rider the speed, boost, trail and light it was made with.
// The numbers it was made with are in broom.js. What an admin changes in the game is kept in data/settings.json.
//
// A new broom (BROOM.fresh) stands next to the game's own ones: all new brooms ride on the same unseen carrier, the game's House Broom, and which of them a
// player gets on is written on the player, under SPOT, where the scripts of every new broom can read it. The model is put under the rider by client/main.js.
const fs = require("fs");
const path = require("path");
const BROOM = require("./broom.js");

const ID = BROOM.id;                                         // also the name of the chat command
const KEPT = path.join(__dirname, "..", "data", "settings.json");
const SLIDERS = {
  speed: { title: "Speed", low: 0.25, high: 3, step: 0.05 },
  boostSpeed: { title: "Boost speed", low: 0.25, high: 3, step: 0.05 },
  linger: { title: "Glide after a boost (seconds)", low: 0, high: 10, step: 0.5 },
  recharge: { title: "Boost refill each second", low: 0, high: 1, step: 0.01 },
  trail: { title: "Size of the trail", low: 0, high: 3, step: 0.1 },
  ...(BROOM.pull && { pull: { title: "Size of the pull-out effect", low: 0, high: 3, step: 0.1 } }),
  ...(BROOM.fresh && {
    up: { title: "Broom higher or lower (cm)", low: -40, high: 40, step: 0.5 },
    along: { title: "Broom ahead or back (cm)", low: -60, high: 60, step: 1 },
    tilt: { title: "Nose up or down (degrees)", low: -30, high: 30, step: 1 },
    size: { title: "Size of the broom", low: 0.5, high: 1.5, step: 0.01 },
  }),
};
const OWN = { speed: BROOM.speed, boostSpeed: BROOM.boostSpeed, linger: BROOM.linger, recharge: BROOM.recharge, trail: 1, pull: 1, up: 0, along: 0, tilt: 0, size: 1 };
const SPOT = "broom-maker:broom";
const DRAW_CM = 30000;
const FADE_MS = 250;
const SILENCE_MS = 7000;                                     // a rider who stops reporting gets their normal speed back
const riders = new Map();
let changed = {};
try { changed = JSON.parse(fs.readFileSync(KEPT, "utf8")); } catch { /* nothing was changed yet */ }

const log = (text) => console.log(`[${BROOM.name}] ${text}`);
const now = () => ({ ...OWN, ...changed });
const send = (player, name, payload = {}) => player.emit(`${ID}:${name}`, JSON.stringify(payload));
const isAdmin = (player) => BROOM.admins.includes(player.accountId) || (BROOM.localAdmin && /^(127\.|::1$|::ffff:127\.)/.test(player.ip ?? ""));

function rider(player) {
  let state = riders.get(player.id);
  if (!state) riders.set(player.id, state = { player, riding: false, turbo: false, on: false, here: false, fade: null, heard: 0, burst: 0, called: 0, light: null, fx: { flight: [], turbo: [] } });
  return state;
}

// ---- which of the new brooms a player rides
const mine = (player) => !BROOM.fresh || player.state.get(SPOT) === ID;
function choose(player) {
  if (BROOM.fresh && !mine(player)) player.state.set(SPOT, ID, { scope: "server" });
}

// ---- owning it
function give(player) {
  if (BROOM.fresh && !player.state.has(SPOT)) choose(player);
  if (player.inventory.has(BROOM.item)) return;
  send(player, "quiet");
  player.inventory.give(BROOM.item, 1, {}, (error) => {
    if (error) console.warn(`[${BROOM.name}] could not give it to ${player.nickname}: ${error.code} ${error.message}`);
    else log(`${player.nickname} has it`);
  });
}

function tell(player) {
  const { recharge, up, along, tilt, size } = now();
  send(player, "settings", { item: BROOM.item, name: BROOM.name, recharge, mine: mine(player), fresh: BROOM.fresh ? { ...BROOM.fresh, up, along, tilt, size } : null });
}

// ---- trail and light, only while somebody rides it
function clear(state, group) {
  for (const effect of state.fx[group]) effect.destroy();
  state.fx[group] = [];
}

function lay(state, group) {
  const { player } = state, size = now().trail;
  clear(state, group);
  if (size <= 0) return;
  const { x, y, z, areaId } = player.location() ?? {}, here = [x, y, z].every(Number.isFinite) && { x, y, z };   // or a band of light would reach here from the middle of the map
  for (const [i, layer] of BROOM[group].entries()) {
    try {
      const effect = Fx.create(`${ID}:${group}:${i}:${player.id}`, layer.path, { ...here, scale: layer.scale * size, drawDistance: DRAW_CM });
      if (!effect) continue;
      effect.setVirtualWorld(player.virtualWorld, areaId);
      effect.attachTo(player, layer.at);
      state.fx[group].push(effect);
    } catch (error) {
      console.warn(`[${BROOM.name}] the game refused ${layer.path}: ${error.message}`);
    }
  }
}

function shine(state, share) {
  const { light } = BROOM;
  if (!light) return;
  const intensity = light.low + (light.high - light.low) * share;
  if (state.light) return void state.light.set({ intensity });
  try {
    state.light = Light.create(`${ID}:light:${state.player.id}`, "point", { color: light.color, intensity, radius: light.radius, drawDistance: 15000, fadeRange: 2000, shadows: false }) ?? null;
    state.light?.setVirtualWorld(state.player.virtualWorld, state.player.location()?.areaId);
    state.light?.attachTo(state.player, light.at);
  } catch (error) {
    console.warn(`[${BROOM.name}] no light: ${error.message}`);
  }
}

// ---- what it comes out of
function burst(state) {
  const { player } = state, { pull } = BROOM, size = now().pull, { x, y, z, areaId } = player.location() ?? {};
  if (!pull || size <= 0 || Date.now() - state.burst < 900 || ![x, y, z].every(Number.isFinite)) return;
  state.burst = Date.now();
  try {
    Fx.create(`${ID}:pull:${player.id}`, pull.path, { x, y, z, scale: pull.scale * size, ttl: pull.seconds, drawDistance: DRAW_CM })?.setVirtualWorld(player.virtualWorld, areaId);
    if (pull.sound) Audio.playSoundOnPlayer(player, pull.sound, { range: 5000, duration: Math.max(2, pull.seconds) });
    const flash = Light.create(`${ID}:flash:${player.id}`, "point", { x, y, z, color: pull.light, intensity: 90 * size, radius: 900, drawDistance: 15000, fadeRange: 2000, shadows: false, ttl: 2 });
    flash?.setVirtualWorld(player.virtualWorld, areaId);
    let left = 1;
    const dim = setInterval(() => {
      left -= 0.17;
      if (left > 0) flash?.set({ intensity: 90 * size * left * left });
      else { clearInterval(dim); flash?.destroy(); }
    }, 80);
  } catch (error) {
    console.warn(`[${BROOM.name}] the game refused ${pull.path}: ${error.message}`);
  }
}

// ---- riding
function start(state) {
  state.riding = true;
  state.player.setBroomUpgradeTier(3);
  state.player.setBroomSpeedMultiplier(now().speed);
  lay(state, "flight");
  shine(state, 0);
}

function boost(state) {
  const still = state.fade !== null;                         // the last boost has not faded yet, so its trail is still there
  clearInterval(state.fade);
  state.fade = null;
  state.turbo = true;
  state.player.setBroomSpeedMultiplier(now().boostSpeed);
  shine(state, 1);
  if (!still) lay(state, "turbo");
}

// After a boost, speed, trail and light fade together instead of stopping dead.
function calm(state) {
  state.turbo = false;
  const { speed, boostSpeed, linger } = now(), steps = Math.max(1, Math.round((linger * 1000) / FADE_MS));
  let step = 0;
  clearInterval(state.fade);
  state.fade = setInterval(() => {
    const left = ++step >= steps ? 0 : 1 - (step / steps) ** 2 * (3 - (2 * step) / steps);
    state.player.setBroomSpeedMultiplier(speed + (boostSpeed - speed) * left);
    shine(state, left);
    if (left > 0) return;
    clearInterval(state.fade);
    state.fade = null;
    clear(state, "turbo");
  }, FADE_MS);
}

function stop(state) {
  clearInterval(state.fade);
  state.fade = null;
  const passedOn = state.on && !mine(state.player);          // another new broom took over in the air, and its own speed must stay
  if (state.riding && state.player.connected && !passedOn) {
    state.player.setBroomUpgradeTier(null);
    state.player.setBroomSpeedMultiplier(null);
  }
  clear(state, "flight");
  clear(state, "turbo");
  state.light?.destroy();
  state.light = null;
  state.riding = state.turbo = false;
}

Events.onClient(`${ID}:hello`, (player) => {
  tell(player);
  player.sendChat(`${BROOM.name}: type /${ID} to get on and off${isAdmin(player) ? `, /${ID} settings to change it` : ""}.`);
});

Events.onClient(`${ID}:ride`, (player, payload) => {
  const state = rider(player);
  if (!payload || typeof payload.riding !== "boolean" || typeof payload.turbo !== "boolean" || Date.now() - state.heard < 40) return;
  state.heard = Date.now();
  const has = player.inventory.has(BROOM.item), here = has && payload.here === true;
  state.on = has && payload.riding;
  if (state.on && BROOM.fresh && !player.state.has(SPOT)) choose(player);
  if (here !== state.here && mine(player) && (here || BROOM.pull?.away)) burst(state);
  state.here = here;
  if (!settle(state)) return;
  if (payload.turbo && !state.turbo) boost(state);
  else if (!payload.turbo && state.turbo) calm(state);
});

// Starts and stops what belongs to a ride. True while this broom is the one being ridden.
function settle(state) {
  const ride = state.on && mine(state.player);
  if (ride && !state.riding) start(state);
  else if (!ride && state.riding) stop(state);
  return ride;
}

// Somebody changed to another new broom, perhaps in the air.
if (BROOM.fresh) Events.on("entityStateChange", (entity, key, value) => {
  const player = key === SPOT ? PlayerManager.getAll().find((p) => p.id === entity.id) : null;
  if (!player) return;
  const state = rider(player);
  if (value === undefined && state.on) choose(player);       // the one they were on is gone
  tell(player);
  if (settle(state) && value === ID) burst(state);
});

// The command and the key. A new broom swaps under a rider who is on another one; everything else is up to the client.
function call(player) {
  const state = rider(player), swap = BROOM.fresh && state.on && !mine(player);
  if (Date.now() - state.called < 300) return;
  state.called = Date.now();
  choose(player);
  give(player);
  tell(player);
  if (!swap) send(player, "toggle");
}
Events.onClient(`${ID}:call`, call);

setInterval(() => {
  for (const state of riders.values()) if (state.riding && Date.now() - state.heard > SILENCE_MS) stop(state);
}, 2000);

// ---- the settings page, for admins
const show = (player) => send(player, "state", { name: BROOM.name, sliders: Object.entries(SLIDERS).map(([key, s]) => ({ key, ...s, value: now()[key], own: OWN[key] })) });

function keep() {
  try {
    fs.mkdirSync(path.dirname(KEPT), { recursive: true });
    fs.writeFileSync(KEPT, JSON.stringify(changed, null, 1));
  } catch (error) {
    console.warn(`[${BROOM.name}] could not save the settings: ${error.message}`);
  }
  for (const state of riders.values()) {
    if (!state.player.connected) continue;
    tell(state.player);
    if (!state.riding) continue;
    if (!state.fade) state.player.setBroomSpeedMultiplier(state.turbo ? now().boostSpeed : now().speed);
  }
}

function change(key, value) {
  const s = Object.hasOwn(SLIDERS, key) ? SLIDERS[key] : null;
  if (!s) return `There is: ${Object.keys(SLIDERS).join(", ")}.`;
  if (!Number.isFinite(value) || value < s.low || value > s.high) return `${key} goes from ${s.low} to ${s.high}.`;
  changed[key] = value;
  keep();
  if (key === "trail") for (const state of riders.values()) if (state.riding) { lay(state, "flight"); if (state.turbo || state.fade) lay(state, "turbo"); }
  return `${s.title}: ${value}`;
}

function reset() {
  changed = {};
  keep();
  for (const state of riders.values()) if (state.riding) lay(state, "flight");
  return `${BROOM.name} is back to how it was made.`;
}

const everyone = (act) => PlayerManager.getAll().forEach(act);

Events.onClient(`${ID}:admin`, (player, payload) => {
  if (!payload || !isAdmin(player)) return;
  if (payload.act === "open") return show(player);
  if (payload.act === "set") return void change(String(payload.key), Number(payload.value));
  if (payload.act === "reset") send(player, "say", { text: reset() });
  if (payload.act === "give") { everyone(give); send(player, "say", { text: "Everyone here has it now." }); }
  show(player);
});

Events.on("chatCommand", (player, message, name, args) => {
  if (name.toLowerCase() !== ID) return;
  const [verb = "", key = "", value = ""] = args.map((a) => String(a).toLowerCase());
  if (!verb) return call(player);
  if (!isAdmin(player)) { log(`${player.nickname} tried /${ID} ${verb}. To allow it, add "${player.accountId}" to admins in server/broom.js`); return player.sendChat("Only an admin can change this broom."); }
  if (verb === "settings") return send(player, "page");
  if (verb === "give") { everyone(give); return player.sendChat("Everyone here has it now."); }
  if (verb === "reset") return player.sendChat(reset());
  if (verb === "set") return player.sendChat(change(Object.keys(SLIDERS).find((k) => k.toLowerCase() === key) ?? key, Number(value)));
  player.sendChat(`/${ID}, /${ID} settings, /${ID} give, /${ID} reset, /${ID} set <${Object.keys(SLIDERS).join("|")}> <number>`);
});

// ---- coming and going
Events.on("loadingFinished", (player) => { if (BROOM.giveOnJoin) give(player); });
Events.on("playerDisconnected", (player) => {
  const state = riders.get(player.id);
  if (state) stop(state);
  riders.delete(player.id);
});
Events.on("resourceStart", (resource) => {
  if (resource !== BROOM.resource) return;
  if (BROOM.giveOnJoin) everyone(give);
  log(`ready. In the game: /${ID}`);
});
Events.on("resourceStop", (resource) => {
  if (resource !== BROOM.resource) return;
  for (const state of riders.values()) {
    stop(state);
    state.on = false;
    if (BROOM.fresh && state.player.connected && mine(state.player)) state.player.state.remove(SPOT);   // another new broom may take over
  }
});
