// The screen: reads the game state, draws it, and passes taps and location to the rules.
import {
  GROUPS, TILES, NEAR_M, MAX_FUZZ_M, SET_BONUS, makeBoard, newGame, replaceBoard, roll, choose, collect, checkIn,
  waitLeft, targetPlace, placesOn, owns, bearing,
} from "./game.js";
import { findPlaces, blur } from "./places.js";
import { demoTown, DEMO_START, stepToward } from "./demo.js";
import { shop, corner, CORNER_NAMES, die, walker, arrow } from "./art.js";

const $ = (s) => document.querySelector(s);
const app = $("#app"), ask = $("#ask");
const ONLY_DEMO = document.documentElement.hasAttribute("data-only-demo");
const KEY = { real: "deedwalk.v1", demo: "deedwalk.demo.v1" };

// Names come from a public map anyone can edit, so they are always escaped.
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (n) => n.toLocaleString("en");

let mode = "real"; // "real" or "demo"
let state = null;
let here = null; // latest location: {lat, lon, accuracy}
let watchId = null;
let busy = "", error = "", note = "", noteBad = false, walking = false, saveFailed = false;
let demo = { skipped: 0, here: DEMO_START };

const now = () => Date.now() + (mode === "demo" ? demo.skipped : 0);

/* ---------- saving ---------- */

function read(key) {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    return v?.state?.v === 1 && v.state.board?.tiles?.length === TILES ? v : null;
  } catch { return null; }
}
function save() {
  try {
    localStorage.setItem(KEY[mode], JSON.stringify(mode === "demo" ? { state, demo } : { state }));
    saveFailed = false;
  } catch { saveFailed = true; }
}

/* ---------- location ---------- */

const LOCATION_HELP = {
  1: "Location is turned off for this page. Allow it in your browser's site settings, then try again.",
  2: "Your phone can't find its location right now. Step outside or turn on Wi-Fi, then try again.",
  3: "Finding your location took too long. Try again with a clear view of the sky.",
};
const fix = (p) => ({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy });

function locate() {
  if (mode === "demo") return Promise.resolve(demo.here);
  return new Promise((ok, no) => {
    if (!isSecureContext || !navigator.geolocation)
      return no(new Error("Browsers only share location with secure (https) pages. Open the https address."));
    navigator.geolocation.getCurrentPosition((p) => ok(fix(p)), (e) => no(new Error(LOCATION_HELP[e.code])),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 5000 });
  });
}

// Follow the phone only while there is somewhere to go and the page is showing.
function follow() {
  const want = mode === "real" && state?.target != null && !document.hidden && navigator.geolocation;
  if (want && watchId == null) {
    watchId = navigator.geolocation.watchPosition((p) => { here = fix(p); drawAway(); },
      (e) => { say(LOCATION_HELP[e.code], true); }, { enableHighAccuracy: true, maximumAge: 5000 });
  } else if (!want && watchId != null) {
    navigator.geolocation.clearWatch(watchId);
    watchId = null;
    here = null;
  }
}

/* ---------- words ---------- */

const PLACE_ERRORS = {
  busy: "The map service is busy. Wait a minute, then try again.",
  down: "Can't reach the map service. Check your connection, then try again.",
  empty: "There aren't enough named shops or restaurants mapped near here for a board. Try again closer to a town centre.",
};

function newsText(n) {
  if (!n) return "Roll the dice to find out where you're going.";
  const pass = n.passed ? ` You passed Start: ${n.passed} points.` : "";
  return ({
    target: `Go to ${n.name} and collect it.`,
    rent: `You already own ${n.name}. It pays you ${n.points} points.`,
    lucky: `Lucky find: ${n.points} points.`,
    choice: "Your choice: tap any shop on the board you don't own yet.",
    rest: "Park bench. Nothing to collect this time.",
    start: "You landed on Start. Nothing to collect this time.",
    collected: `${n.name} is yours: ${n.points} points.` +
      (n.set ? ` You finished ${GROUPS[n.set].name}: ${SET_BONUS} more.` : ""),
  })[n.kind] + pass;
}

const distanceText = (m) => (m < 1000 ? `${num(Math.round(m / 5) * 5)} m` : `${(m / 1000).toFixed(1)} km`);
const POINTS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
const compass = (deg) => POINTS[Math.round(deg / 45) % 8];

function clockText(ms) {
  const s = Math.ceil(ms / 1000);
  return [s / 3600, (s / 60) % 60, s % 60].map((n) => String(Math.floor(n)).padStart(2, "0")).join(":");
}

function say(text, bad = false) {
  note = text; noteBad = bad;
  const el = $("#note");
  if (el) { el.textContent = text; el.className = `note${bad ? " bad" : ""}`; el.hidden = !text; }
  $("#live").textContent = text;
}

/* ---------- drawing ---------- */

// Tile 0 is the bottom-right corner; the walk goes clockwise.
function cell(i) {
  const side = Math.floor(i / 6), k = i % 6;
  return [[6, 6 - k], [6 - k, 0], [0, k], [k, 6]][side]; // [row, column]
}

const tileName = (t) => (t.type === "place" ? t.place.name : CORNER_NAMES[t.type]);

function boardHtml() {
  return state.board.tiles.map((t, i) => {
    const [r, c] = cell(i);
    const own = t.type === "place" && owns(state, t.place.id);
    const pick = state.choosing && !walking && t.type === "place" && !own;
    const label = `${tileName(t)}${t.type === "place" ? `, ${GROUPS[t.place.group].name}, ${own ? "yours" : "not collected"}` : ""}${i === state.target ? ", your destination" : ""}`;
    return `<button class="tile ${t.type === "place" ? "" : "corner"} ${i === state.target && !walking ? "target" : ""} ${pick ? "pick" : ""}" data-tile="${i}" style="grid-area:${r + 1}/${c + 1}" aria-label="${esc(label)}">${
      t.type === "place" ? shop(t.place.group, own) : corner(t.type)}</button>`;
  }).join("");
}

function placeWalker(i) {
  const [r, c] = cell(i);
  $(".walker").style.transform = `translate(${c * 100}%,${r * 100}%)`;
}

function middleHtml() {
  const left = waitLeft(state, now());
  const dice = (state.dice || [3, 4]).map(die).join("");
  return `<div class="dice" role="img" aria-label="${state.dice ? `You rolled ${state.dice.join(" and ")}` : "Two dice"}">${dice}</div>
    <button id="roll" ${left || walking ? "hidden" : ""}>Roll the dice</button>
    <div id="wait" ${left && !walking ? "" : "hidden"}><div class="clock" id="clock">${clockText(left)}</div><p>until your next roll</p></div>`;
}

function goalHtml() {
  const p = targetPlace(state);
  if (!p || walking) return `<section class="panel"><h2>${walking ? "Walking…" : esc(newsText(state.news))}</h2>
    <p id="note" class="note${noteBad ? " bad" : ""}" ${note ? "" : "hidden"}>${esc(note)}</p></section>`;
  const about = [p.kind, p.street].filter(Boolean).map(esc).join(", ");
  return `<section class="panel" aria-label="Your destination">
    <div class="goal">${shop(p.group, false)}<div><h2>${esc(p.name)}</h2><p class="muted">${about}</p><p class="muted">Worth ${p.points} points</p></div></div>
    ${state.news?.passed ? `<p class="note">You passed Start: ${state.news.passed} points.</p>` : ""}
    ${p.hours ? `<p class="muted">Listed hours: ${esc(p.hours)}</p>` : ""}
    <div class="away" id="away"></div>
    <p id="note" class="note${noteBad ? " bad" : ""}" ${note ? "" : "hidden"}>${esc(note)}</p>
    <div class="row"><button id="collect">Collect this place</button>
    ${mode === "real" ? `<a class="button plain" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/dir/?api=1&amp;travelmode=walking&amp;destination=${Number(p.lat)},${Number(p.lon)}">Directions</a>` : ""}</div>
  </section>`;
}

function drawAway() {
  const el = $("#away"), p = state && targetPlace(state);
  if (!el || !p) return;
  if (!here) { el.innerHTML = "<div>Finding you…</div>"; return; }
  const c = checkIn(state, here), deg = bearing(here, p);
  el.innerHTML = `${arrow(deg)}<div>${c.ok ? "You're here" : distanceText(c.distance)}<small>${
    c.ok ? "Collect it now." : c.why === "fuzzy" ? `Your phone is only sure to within ${distanceText(here.accuracy)}.`
      : `Head ${compass(deg)}. North is up.`}</small></div>`;
}

function setsHtml() {
  const all = placesOn(state.board);
  return `<section class="panel"><h3>Colour sets</h3><ul class="sets">${Object.entries(GROUPS).map(([g, { name, color }]) => {
    const mine = all.filter((p) => p.group === g);
    if (!mine.length) return "";
    const have = mine.filter((p) => owns(state, p.id)).length;
    return `<li style="--c:${color}"><span>${name}</span><span class="pips" role="img" aria-label="${have} of ${mine.length} collected">${
      mine.map((_, i) => `<i class="${i < have ? "on" : ""}"></i>`).join("")}</span></li>`;
  }).join("")}</ul><p class="muted">Finish a set for ${SET_BONUS} extra points.</p></section>`;
}

function deedsHtml() {
  if (!state.deeds.length) return "";
  return `<section class="panel"><h3>Your places</h3><ul class="deeds">${[...state.deeds].reverse().map((d) =>
    `<li><span>${esc(d.name)}<br><span class="muted">${esc(d.city)}</span></span><b>${num(d.points)}</b></li>`).join("")}</ul></section>`;
}

const demoHtml = () => mode !== "demo" ? "" : `<section class="demo"><h3>Pretend town</h3>
  <p>These places are made up. In the real game you walk there and wait 3 hours.</p>
  <div class="row"><button class="plain" id="walk" ${state.target == null || walking ? "disabled" : ""}>Walk 250 m closer</button>
  <button class="plain" id="skip" ${waitLeft(state, now()) && !walking ? "" : "disabled"}>Skip 3 hours</button></div></section>`;

function hello() {
  const street = ["food", "sweet", "bars", "meals", "shops", "quick", "sweet"].map((g, i) => shop(g, i % 3 !== 2)).join("");
  app.innerHTML = `<div class="hello"><div class="street">${street}</div><div class="pitch">
    <h1>Deedwalk</h1>
    <p>A board game made of the real shops and restaurants around you. Roll the dice every 3 hours, walk to the place you land on, and collect it.</p>
    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ""}
    <div class="row">${ONLY_DEMO ? "" : `<button id="start" ${busy ? "disabled" : ""}>${esc(busy || "Build my board")}</button>`}
    <button id="demo" class="${ONLY_DEMO ? "" : "plain"}" ${busy ? "disabled" : ""}>Try a pretend town</button></div>
    <p class="small">${ONLY_DEMO ? "This preview can't read your location, so it uses a made-up town."
      : "Building a board sends your location, rounded to about 100 m, to the public OpenStreetMap search service. Your exact location stays on your phone."}</p>
  </div></div>`;
}

function draw() {
  if (!state) return hello();
  const focus = document.activeElement?.id;
  app.innerHTML = `<div class="game">
    <header class="top"><div><h1>${esc(state.board.city)}</h1></div><div class="score"><b>${num(state.score)}</b>points</div></header>
    <div class="board">${boardHtml()}<div class="middle">${middleHtml()}</div><div class="walker">${walker}</div></div>
    <div class="side">${goalHtml()}${demoHtml()}${setsHtml()}${deedsHtml()}</div>
    ${saveFailed ? '<p class="error" role="alert">This browser is not saving your game. Turn off private browsing to keep it.</p>' : ""}
    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ""}
    <footer class="foot"><button class="link" id="again" ${busy || walking ? "disabled" : ""}>${esc(busy || (mode === "demo" ? "Leave pretend town" : "New board where I am"))}</button>
    ${mode === "demo" ? "" : '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">Places © OpenStreetMap contributors</a>'}</footer></div>`;
  placeWalker(state.pos);
  drawAway();
  follow();
  if (focus) document.getElementById(focus)?.focus();
}

/* ---------- actions ---------- */

function confirmBox(title, text, yes) {
  ask.innerHTML = `<form method="dialog"><h2 id="ask-title">${esc(title)}</h2><p style="margin:12px 0 18px">${esc(text)}</p>
    <div class="row"><button value="yes">${esc(yes)}</button><button class="plain" value="no" autofocus>Cancel</button></div></form>`;
  ask.returnValue = "no";
  ask.showModal();
  return new Promise((r) => ask.addEventListener("close", () => r(ask.returnValue === "yes"), { once: true }));
}

async function build() {
  error = ""; busy = "Finding you…"; draw();
  try {
    const me = await locate();
    if (me.accuracy > 3000) throw new Error("Your location is too rough to build a board. Turn on precise location, then try again.");
    busy = "Looking for places…"; draw();
    const { city, places } = await findPlaces(me);
    const board = makeBoard({ places, city, center: { lat: blur(me.lat), lon: blur(me.lon) }, now: now() });
    state = state ? replaceBoard(state, board) : newGame(board);
    note = "";
    save();
  } catch (e) { error = PLACE_ERRORS[e.message] || e.message; }
  busy = ""; draw();
}

function startDemo() {
  mode = "demo"; error = ""; note = "";
  const old = read(KEY.demo);
  if (old?.demo) ({ state, demo } = old);
  else {
    demo = { skipped: 0, here: DEMO_START };
    state = newGame(makeBoard({ ...demoTown(), center: DEMO_START, now: now() }));
  }
  here = demo.here;
  save(); draw(); scrollTo(0, 0);
}

async function doRoll() {
  if (walking || waitLeft(state, now())) return;
  const p = targetPlace(state);
  if (p && !(await confirmBox("Roll again?", `You haven't collected ${p.name}. Rolling again gives it up.`, "Roll again"))) return;
  // Another tab may have rolled since this one was drawn.
  const saved = read(KEY[mode]);
  if (saved && waitLeft(saved.state, now())) { state = saved.state; draw(); return; }
  const from = state.pos;
  state = roll(state, now());
  save(); // before the animation, so reloading can't undo a bad roll
  note = ""; walking = true; draw();
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    placeWalker(from);
    $(".dice").classList.add("rolling");
    await new Promise((r) => setTimeout(r, 750));
    for (let i = 1; i <= state.dice[0] + state.dice[1]; i++) {
      placeWalker((from + i) % TILES);
      await new Promise((r) => setTimeout(r, 180));
    }
  }
  walking = false; draw();
  $("#live").textContent = `You rolled ${state.dice[0] + state.dice[1]}. ${newsText(state.news)}`;
}

async function doCollect() {
  const button = $("#collect");
  button.disabled = true;
  try { here = await locate(); } catch (e) { button.disabled = false; return say(e.message, true); }
  if (!state || state.target == null) return;
  const c = checkIn(state, here);
  if (!c.ok) {
    say(c.why === "fuzzy"
      ? `Your phone is only sure to within ${distanceText(here.accuracy)}; it needs ${MAX_FUZZ_M} m. Step outside and try again.`
      : `You're ${distanceText(c.distance)} away. Get within ${NEAR_M} m to collect it.`, true);
    button.disabled = false;
    return drawAway();
  }
  state = collect(state, here, now());
  note = ""; save(); draw();
  $("#live").textContent = newsText(state.news);
}

async function doAgain() {
  if (mode === "demo") { mode = "real"; state = read(KEY.real)?.state || null; here = null; note = ""; error = ""; return draw(); }
  const lost = state.target != null ? ` You'll give up ${targetPlace(state).name}.` : "";
  if (await confirmBox("Build a new board?", `Your points and places stay, and so does the wait for your next roll.${lost}`, "Build board")) build();
}

function tapTile(i) {
  const t = state.board.tiles[i];
  if (walking) return;
  if (state.choosing && t.type === "place" && !owns(state, t.place.id)) {
    state = choose(state, i); note = ""; save(); return draw();
  }
  say(t.type === "place"
    ? `${t.place.name}: ${GROUPS[t.place.group].name}, ${t.place.points} points${owns(state, t.place.id) ? ", yours" : ""}.`
    : `${CORNER_NAMES[t.type]}.`);
}

app.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.tile) return tapTile(Number(b.dataset.tile));
  const act = { start: build, demo: startDemo, roll: doRoll, collect: doCollect, again: doAgain,
    walk() { demo.here = here = stepToward(demo.here, targetPlace(state)); note = ""; save(); draw(); },
    skip() { demo.skipped += waitLeft(state, now()); save(); draw(); } }[b.id];
  act?.();
});

setInterval(() => {
  if (!state || walking || !$("#wait")) return;
  const left = waitLeft(state, now());
  $("#clock").textContent = clockText(left);
  if (!left && $("#roll").hidden) draw();
}, 1000);
document.addEventListener("visibilitychange", follow);
addEventListener("storage", (e) => {
  if (e.key !== KEY[mode] || walking) return;
  const v = read(e.key);
  if (v) { state = v.state; if (v.demo) { demo = v.demo; here = demo.here; } draw(); }
});

state = ONLY_DEMO ? null : read(KEY.real)?.state || null;
if (ONLY_DEMO && read(KEY.demo)) startDemo(); else draw();
