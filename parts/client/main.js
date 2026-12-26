// Watches whether the player rides this broom, gets them on and off it, and opens its settings page.
const ID = "%ID%";
const RESOURCE = "%RESOURCE%";
const KEY = "%KEY%";                                         // to get on and off, empty for none
const LOOK_MS = 100;
const PROP = "bm:%ID%";
let settings = null;                                         // { item, name, recharge, mine, fresh }
let last = { riding: false, turbo: false, here: false };
let meter = null;
let sinceDrop = 99;                                          // looks since the boost meter last went down
let sentAt = 0;

const tell = (name, payload = {}) => Events.emitServer(`${ID}:${name}`, payload);
const inHand = () => Broom.inventory()?.equippedId ?? null;

Events.on(`${ID}:settings`, (data) => {
  if (!data) return;
  settings = data;
  if (held && !moving) LocalPlayer.setPropOffset(PROP, place({}));   // an admin moved it
});
Events.on(`${ID}:quiet`, () => LocalPlayer.muteNotifications(10000));

//%MOVES%
// ---- a new broom under its rider. The game flies its House Broom, of which nothing can be seen, and the model is held to the rider where that one is
let held = false;
let moving = null;
let refused = false;

// Where to hold it, for the game: the rider's bone lies on its back, so what is up for us is ahead for it.
function place(move) {
  const { fresh } = settings, size = (move.size ?? 1) * fresh.size;
  const turn = times(turnOf(move), about(0, fresh.tilt)), at = turned(turn, [0, fresh.seat[0] * size, fresh.seat[1] * size]);
  const x = at[0] + (move.x ?? 0), y = at[1] + (move.y ?? 0) + fresh.along, z = at[2] + (move.z ?? 0) + fresh.up;
  const [a, b, c, d] = times([Math.SQRT1_2, 0, 0, Math.SQRT1_2], turn), steep = c * a - d * b, deg = 180 / Math.PI;
  const yaw = Math.atan2(2 * (d * c + a * b), 1 - 2 * (b * b + c * c)) * deg;
  if (Math.abs(steep) > 0.4999995) return { x, y: -z, z: y, pitch: Math.sign(steep) * 90, yaw, roll: Math.sign(steep) * yaw - 2 * Math.atan2(a, d) * deg, scale: size };
  return { x, y: -z, z: y, pitch: Math.asin(2 * steep) * deg, yaw, roll: Math.atan2(-2 * (d * a + b * c), 1 - 2 * (a * a + b * b)) * deg, scale: size };
}

function run(seconds, at, done) {
  clearInterval(moving);
  const from = Date.now();
  moving = setInterval(() => {
    const t = seconds > 0 ? Math.min(1, (Date.now() - from) / (seconds * 1000)) : 1;
    LocalPlayer.setPropOffset(PROP, place(at(t)));
    if (t < 1) return;
    clearInterval(moving);
    moving = null;
    done?.();
  }, 16);
}

function hold() {
  const { fresh, name } = settings, move = Object.hasOwn(MOVES, fresh.move) ? MOVES[fresh.move] : MOVES.none;
  held = LocalPlayer.equipProp(fresh.model, { key: PROP, socket: fresh.socket, offset: place(move.at(0)) });
  if (held) return run(move.seconds, move.at);
  if (!refused) Game.notify(`${name} cannot be shown yet. Restart your game once: it reads new files when it starts.`);
  refused = true;
}

function letGo(slowly) {
  held = false;
  if (slowly) return run(0.2, (t) => ({ size: Math.max(0.02, 1 - t) }), () => LocalPlayer.clearProp(PROP));
  clearInterval(moving);
  moving = null;
  LocalPlayer.clearProp(PROP);
}

let sat = false;                                             // they were in the saddle, so what comes next is getting off
let tried = 0;

const watch = setInterval(() => {
  if (!settings) return;
  const broom = Broom.state();
  const mounted = inHand() === settings.item, riding = mounted && Boolean(broom.mountSettled), around = riding || (mounted && broom.mountedOrTransitioning === true);
  if (riding) sat = true;
  else if (!around) sat = false;
  const here = settings.mine && (riding || (around && !sat));
  if (settings.fresh && here && !held && Date.now() - tried > 1000) { tried = Date.now(); hold(); }
  else if (held && !here) { tried = 0; letGo(settings.mine); }
  // The game's own word for a boost, or the meter being spent when the game does not say.
  sinceDrop = riding && meter !== null && broom.boost !== null && broom.boost < meter ? 0 : sinceDrop + 1;
  meter = riding ? broom.boost : null;
  const turbo = riding && (broom.turbo === true || sinceDrop < 4);
  if (riding && settings.mine && !turbo && settings.recharge > 0) Broom.addBoost((settings.recharge * LOOK_MS) / 1000);
  const now = Date.now();
  if (riding === last.riding && turbo === last.turbo && here === last.here && !(riding && now - sentAt > 2000)) return;
  tell("ride", { riding, turbo, here });
  last = { riding, turbo, here };
  sentAt = now;
}, LOOK_MS);

// ---- getting on and off
let job = null;

function finish() {
  clearInterval(job);
  job = null;
}

function toggle() {
  if (!settings) return;
  const { item, name } = settings;
  if (Broom.state().mountSettled && inHand() === item) {
    finish();
    if (!Broom.dismount(true)) Game.notify("You cannot land here. Fly lower and try again.");
    return;
  }
  finish();
  let tries = 0;
  job = setInterval(() => {
    if (Broom.state().mountSettled && inHand() === item) return finish();
    if (++tries > 40) {
      finish();
      Game.notify(Broom.canMount() === false ? "Brooms are not allowed here. Go outside." : `${name} did not come. Try again.`);
      return;
    }
    if (inHand() !== item) {                                 // the game only changes brooms on foot
      if (!Broom.isMounted()) Broom.equip(item);
      else if (tries % 8 === 1) Broom.dismount(true);
    } else if (tries % 2 === 1 && !Broom.isMounted()) Broom.mount();
  }, 250);
}

Events.on(`${ID}:toggle`, toggle);
if (KEY) {
  Keybinds.define("ride", { label: "%NAME%: on and off", category: "Brooms", key: KEY });
  Events.on("keybindPressed", (id) => { if (id === "ride") tell("call"); });
}

// ---- the settings page
let page = null;
let heard = false;

function close() {
  if (page !== null) Web.destroyView(page);
  page = null;
  heard = false;
}

Events.on(`${ID}:page`, () => {
  if (page !== null) return close();
  const mine = Web.createView(`fw://resources/${RESOURCE}/ui/index.html`, { focus: true, zIndex: 40 });
  page = mine;
  Web.on(mine, "ready", () => { heard = true; tell("admin", { act: "open" }); });
  Web.on(mine, "admin", (data) => tell("admin", data ?? {}));
  Web.on(mine, "close", close);
  setTimeout(() => { if (page === mine && !heard) close(); }, 8000);   // a page that never answers would keep the player's controls
});
Events.on(`${ID}:state`, (state) => { if (page !== null && heard) Web.emit(page, "state", state); });
Events.on(`${ID}:say`, (data) => Game.notify(data.text));
Events.on("browserLoadingFailed", (event) => { if (event.viewId === page) close(); });

Events.on("resourceStop", (resource) => {
  if (resource !== RESOURCE) return;
  clearInterval(watch);
  if (held) letGo(false);
  finish();
  close();
});

tell("hello");
