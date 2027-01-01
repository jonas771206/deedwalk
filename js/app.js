// The screen: reads the game state, draws it, and passes taps and location to the rules.
import {
  NEAR_M, MAX_FUZZ_M, SWAP_COST, SET_COINS, LAP_COINS, makeBoard, newGame, replaceBoard, upgrade, roll, takeRoad, spin,
  wheelFor, choose, swap, collect, checkIn, waitLeft, targetPlace, placesOn, playable, owns, bearing, randomBelow,
} from "./game.js";
import { GROUPS, MEALS, mealAt, openAt, timeFor } from "./food.js";
import { SIZES, seedOf } from "./boards.js";
import { findPlaces, blur } from "./places.js";
import { demoTown, DEMO_START, DEMO_TOWNS, stepToward } from "./demo.js";
import { loadThree, createCity } from "./city.js";
import { space, island, bun, badge, icon, die, arrow, wheel } from "./art.js";

const $ = (s) => document.querySelector(s);
const app = $("#app"), box = $("#ask");
const ONLY_DEMO = document.documentElement.hasAttribute("data-only-demo");
const KEY = { real: "deedwalk.v2", demo: "deedwalk.demo.v2" };
const OLD_KEY = "deedwalk.v1";
const VIEW_KEY = "deedwalk.view";
const SPACE_NAMES = { start: "Start", wheel: "Wheel space", choice: "Your choice" };

// Names come from a public map anyone can edit, so they are always escaped.
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

let mode = "real"; // "real" or "demo"
let state = null;
let here = null; // latest location: {lat, lon, accuracy}
let watchId = null;
let mealChoice = null; // null follows the clock
let busy = "", error = "", note = "", noteBad = false, walking = false, saveFailed = false;
let demo = { skipped: 0, here: DEMO_START };
let flat = false; // the flat map instead of the 3D city
try { flat = localStorage.getItem(VIEW_KEY) === "flat"; } catch { /* storage is off */ }
let no3d = ""; // why 3D isn't available here, if it isn't
let city = null, cityBoard = null, loading = false;

const now = () => Date.now() + (mode === "demo" ? demo.skipped : 0);
const meal = () => mealChoice || mealAt(new Date(now()));
const good = () => playable(state.board, meal(), new Date(now()));

/* ---------- saving ---------- */

function read(key) {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    if (v?.state?.v === 2 && (v.state.board === null || Array.isArray(v.state.board?.spots))) return v;
    if (key !== KEY.real) return null;
    const old = JSON.parse(localStorage.getItem(OLD_KEY));
    return old?.state?.v === 1 ? { state: upgrade(old.state) } : null;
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
  empty: "There aren't enough places to eat mapped near here for a board. Try again closer to a town centre.",
};
const distanceText = (m) => (m < 1000 ? `${Math.round(m / 5) * 5} m` : `${(m / 1000).toFixed(1)} km`);
const POINTS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
const compass = (deg) => POINTS[Math.round(deg / 45) % 8];
const short = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trim()}…` : s);

// Cut a name to fit a wheel slice. Chinese, Japanese and Korean letters are twice as wide.
function fitSlice(name, room = 14) {
  let used = 0, out = "";
  for (const c of name) {
    used += /[\u1100-\u11ff\u2e80-\ud7af\uf900-\ufaff\uff00-\uff60]/.test(c) ? 1.9 : 1;
    if (used > room) return `${out.trim()}…`;
    out += c;
  }
  return out;
}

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

function mapHtml() {
  const { board } = state, lit = good();
  const open = walking ? [] : ways();
  return `<svg class="map" id="map" viewBox="0 0 ${board.w} ${board.h}" role="group" aria-label="Board of ${esc(board.city)}">
    ${island(board, seedOf(board.city))}
    ${board.spots.map((s, i) => {
      const own = Boolean(s.place && owns(state, s.place.id)), off = Boolean(s.place && !lit.has(i));
      const pick = !walking && ((state.phase === "choose" && s.place && !off) || open.includes(i));
      const label = `${s.place ? `${s.place.name}, ${GROUPS[s.place.group].name}` : SPACE_NAMES[s.type]}${own ? ", collected" : ""}${off ? `, not for ${meal()}` : ""}${i === state.target ? ", your destination" : ""}`;
      return `<g class="spot${pick ? " pick" : ""}" data-spot="${i}" role="button" tabindex="0" aria-label="${esc(label)}" transform="translate(${s.x} ${s.y})">
        ${i === state.target && !walking || pick ? '<circle class="ring" cy="2" r="24"/>' : ""}${space(s, { own, off })}</g>`;
    }).join("")}
    <g id="me">${bun.replace("<svg", '<svg x="-15" y="-32" width="30" height="33"')}</g></svg>`;
}

/* ---------- the 3D city ---------- */

const stageHtml = () => `<section class="stage" id="stage" aria-label="3D view of ${esc(state.board.city)}"><p class="loading" id="loading" ${city && cityBoard === state.board ? "hidden" : ""}>Building your city…</p>
  <div class="views"><button id="overview">${city?.view === "map" ? "Back to street" : "See whole map"}</button><button id="flat">Flat map</button></div></section>`;

function dropCity() { city?.dispose(); city = cityBoard = null; }

function give3dUp(why) {
  no3d = why; dropCity(); flat = true;
  if (!walking) draw();
}

const ways = () => (state.phase === "fork" ? state.board.spots[state.pos].next : []);

function showCity(at = state.pos) {
  const lit = good();
  const own = new Set(state.board.spots.flatMap((s, i) => (s.place && owns(state, s.place.id) ? [i] : [])));
  const picks = new Set(walking ? [] : state.phase === "choose" ? lit : ways());
  city.show({ pos: at, target: walking ? null : state.target, own, lit, picks }, meal());
  if (!walking && state.phase === "choose" && city.view !== "map") { city.setView("map"); $("#overview").textContent = "Back to street"; }
}

async function drawCity(at) {
  if (cityBoard !== state.board) {
    if (loading) return;
    loading = true;
    try {
      await loadThree();
      await document.fonts?.load('800 20px Overpass').catch(() => {});
      await sleep(30); // let the page show its words before the heavy part
      if (!state?.board || flat) return;
      dropCity();
      city = createCity({ board: state.board, seed: seedOf(state.board.city), calm, onTap: tapSpot,
        onLost: () => give3dUp("The 3D city stopped working, so here is the flat map.") });
      cityBoard = state.board;
      city.attach($("#stage")); showCity(at); city.enter();
      $("#loading").hidden = true;
    } catch { return give3dUp("This phone can't show the 3D city, so here is the flat map."); }
    finally { loading = false; }
    return;
  }
  city.attach($("#stage"));
  showCity(at);
}

function setFlat(on) {
  flat = on; no3d = "";
  try { localStorage.setItem(VIEW_KEY, on ? "flat" : "3d"); } catch { /* storage is off */ }
  if (on) dropCity();
  draw();
}

function placeMe(i) {
  const s = state.board.spots[i];
  $("#me").style.transform = `translate(${s.x}px,${s.y}px)`;
}

const waitHtml = () => {
  const left = waitLeft(state, now());
  return left ? `<p class="wait">Next turn in <b id="clock">${clockText(left)}</b></p>` : "";
};
const noteHtml = () => `<p id="note" class="note${noteBad ? " bad" : ""}" ${note ? "" : "hidden"}>${esc(note)}</p>`;
const lapHtml = () => (state.news?.lap ? `<p class="note">You passed Start: ${LAP_COINS} coins.</p>` : "");

function turnHtml() {
  const name = MEALS[meal()].name.toLowerCase(), lit = good();
  const panel = (html) => `<section class="panel turn" aria-label="Your turn">${html}${noteHtml()}</section>`;
  if (walking) return panel(`<div class="rolled">${die(state.die)}<h2>You rolled ${state.die}</h2></div>`);

  if (state.phase === "fork") {
    const { spots } = state.board, ways = spots[state.pos].next;
    const ahead = (i) => spots[i].place?.name || SPACE_NAMES[spots[i].type];
    return panel(`<div class="rolled">${die(state.die)}<h2>Which way?</h2></div><p class="muted">${state.steps} ${state.steps === 1 ? "step" : "steps"} left. Both roads meet again later.</p>
      <div class="two">${ways.map((i) => `<button data-way="${i}"><span>${spots[i].side ? "Side street" : "Main road"}<small>past ${esc(short(ahead(i), 24))}</small></span></button>`).join("")}</div>`);
  }
  if (state.phase === "choose") return panel(lit.size
    ? `<h2>Your choice</h2><p>Tap any place on the map that looks good for ${name}.</p>${lapHtml()}`
    : `<h2>Your choice</h2><p>Nothing here is listed as open for ${name}. Pick another meal above.</p>`);
  if (state.phase === "wheel") return panel(`<h2>${state.news?.kind === "swap" ? "Try another" : "Free spin"}</h2>${lapHtml()}${lit.size
    ? '<button id="wheel" class="wide">Open the wheel</button>'
    : `<p>Nothing here is listed as open for ${name}. Pick another meal above.</p>`}`);

  const p = targetPlace(state);
  if (p) return goalHtml(p);

  const n = state.news;
  const told = n?.kind === "collected" || n?.kind === "again" ? `<h2>${esc(n.name)} ${n.kind === "again" ? "again, nice" : "is yours"}</h2>
    <p>${n.coins} coins${n.set ? `, and ${SET_COINS} more for finishing ${GROUPS[n.set].name}` : ""}.</p>` : "";
  if (waitLeft(state, now())) return panel(`${told || "<h2>Enjoy your meal</h2>"}${waitHtml()}`);
  return panel(lit.size ? `<h2>What's for ${name}?</h2><div class="two"><button id="roll">Roll the dice</button><button id="wheel">Spin the wheel</button></div>
      <p class="muted">${lit.size} ${lit.size === 1 ? "place fits" : "places fit"}. One turn every 3 hours.</p>`
    : `<h2>Nothing for ${name}</h2><p>No place on this board is listed as open for ${name}. Pick another meal above, or build a new board somewhere else.</p>`);
}

function closedNow(p) {
  const t = new Date(now());
  return openAt(p.hours, t) === false && openAt(p.hours, timeFor(meal(), t)) === false;
}

function goalHtml(p) {
  const about = [p.kind, p.street].filter(Boolean).map(esc).join(", ");
  const open = openAt(p.hours, new Date(now())), closed = closedNow(p);
  const broke = !closed && state.coins < SWAP_COST;
  return `<section class="panel turn" aria-label="Your destination">
    <div class="goal">${badge(p.group)}<div><h2>${esc(p.name)}</h2><p class="muted">${about}</p></div></div>${lapHtml()}
    <p class="${open === false ? "note bad" : "muted"}">${open === true ? "Listed as open now" : open === false ? "Listed as closed now" : "Opening hours not known, so check before you go"}${p.hours ? `<br><span class="muted">${esc(p.hours)}</span>` : ""}</p>
    <div class="away" id="away"></div>${noteHtml()}
    <div class="two"><button id="collect">Collect this place</button>
    ${mode === "real" ? `<a class="button plain" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/dir/?api=1&amp;travelmode=walking&amp;destination=${Number(p.lat)},${Number(p.lon)}">Directions</a>` : ""}</div>
    <div class="row"><button class="link" id="swap" ${broke ? "disabled" : ""}>Not in the mood? Spin again ${closed ? "for free" : `for ${SWAP_COST} coins`}</button></div>${waitHtml() || `<p class="wait">Your next turn is ready. It replaces this place.</p>
      <div class="two"><button class="plain" id="roll">Roll the dice</button><button class="plain" id="wheel">Spin the wheel</button></div>`}
  </section>`;
}

function drawAway() {
  const el = $("#away"), p = state?.board && targetPlace(state);
  if (!el || !p) return;
  if (!here) { el.innerHTML = "<div>Finding you…</div>"; return; }
  const c = checkIn(state, here), deg = bearing(here, p);
  el.innerHTML = `${arrow(deg)}<div>${c.ok ? "You're here" : distanceText(c.distance)}<small>${
    c.ok ? "Collect it now." : c.why === "fuzzy" ? `Your phone is only sure to within ${distanceText(here.accuracy)}.`
      : `Head ${compass(deg)}. North is up.`}</small></div>`;
}

const mealsHtml = () => `<div class="meals" role="group" aria-label="Meal">${Object.entries(MEALS).map(([k, m]) =>
  `<button data-meal="${k}" aria-pressed="${k === meal()}" ${walking ? "disabled" : ""}>${m.name}</button>`).join("")}</div>`;

function setsHtml() {
  const all = placesOn(state.board);
  return `<section class="panel"><h3>Food types on this board</h3><ul class="sets">${Object.entries(GROUPS).map(([g, { name, color }]) => {
    const mine = all.filter((p) => p.group === g);
    if (!mine.length) return "";
    const have = mine.filter((p) => owns(state, p.id)).length;
    return `<li style="--c:${color}">${badge(g)}<span>${name}</span><span class="pips" role="img" aria-label="${have} of ${mine.length} collected">${
      mine.map((_, i) => `<i class="${i < have ? "on" : ""}"></i>`).join("")}</span></li>`;
  }).join("")}</ul><p class="muted">Collect every place of one type for ${SET_COINS} coins.</p></section>`;
}

function deedsHtml() {
  if (!state.deeds.length) return "";
  const day = (t) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  return `<section class="panel"><h3>Places you've eaten</h3><ul class="deeds">${[...state.deeds].reverse().map((d) =>
    `<li><span>${esc(d.name)}<br><span class="muted">${esc(d.city)}</span></span><span class="muted">${d.meal && MEALS[d.meal] ? `${MEALS[d.meal].name}, ` : ""}${esc(day(d.at))}</span></li>`).join("")}</ul></section>`;
}

const demoHtml = () => mode !== "demo" ? "" : `<section class="demo"><h3>Pretend walking</h3>
  <p>These places are made up. In the real game you walk there and wait 3 hours.</p>
  <div class="two"><button class="plain" id="walk" ${state.target == null || walking ? "disabled" : ""}>Walk 250 m closer</button>
  <button class="plain" id="skip" ${waitLeft(state, now()) && !walking ? "" : "disabled"}>Skip 3 hours</button></div></section>`;

const demoPicks = () => `<div class="three">${Object.entries(DEMO_TOWNS).map(([k]) =>
  `<button class="plain" data-demo="${k}" ${busy || walking ? "disabled" : ""}>${SIZES[k].name}</button>`).join("")}</div>`;

let poster = null;
function hello() {
  poster ||= makeBoard({ ...demoTown("town"), center: DEMO_START, now: 0, random: () => 0.4 });
  const start = poster.spots[0];
  app.innerHTML = `<div class="hello"><div class="poster"><svg viewBox="0 0 ${poster.w} ${poster.h}" aria-hidden="true">${island(poster, 7)}${
    poster.spots.map((s, i) => `<g transform="translate(${s.x} ${s.y})">${space(s, { own: i % 4 === 1 && s.place })}</g>`).join("")}
    <g transform="translate(${start.x} ${start.y})">${bun.replace("<svg", '<svg x="-26" y="-56" width="52" height="57"')}</g></svg></div><div class="pitch">
    <h1>Deedwalk</h1>
    <p class="lead">Can't decide what to eat? Roll the dice or spin the wheel, go where it sends you, and collect every place you visit.</p>
    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ""}
    ${state ? '<p class="error ok">Boards are now all about food. Build a new one to carry on. Your wait and the food places you collected are kept.</p>' : ""}
    ${ONLY_DEMO ? "" : `<button id="start" ${busy ? "disabled" : ""}>${esc(busy || "Build a board near me")}</button>
    <p class="small">This sends your location, rounded to about 100 m, to the public OpenStreetMap search service. Your exact location stays on your phone.</p>`}
    <h2>${ONLY_DEMO ? "Pick a pretend place to play" : "Or try a pretend place"}</h2>${demoPicks()}
    ${ONLY_DEMO ? '<p class="small">This preview can\'t read your location, so its restaurants are made up. Bigger places get bigger boards.</p>' : ""}
  </div></div>`;
}

function draw(at = state?.pos) {
  if (!state?.board) { dropCity(); return hello(); }
  const active = document.activeElement;
  const focus = active?.id ? `#${active.id}` : active?.dataset?.spot ? `[data-spot="${active.dataset.spot}"]` : active?.dataset?.meal ? `[data-meal="${active.dataset.meal}"]` : null;
  app.innerHTML = `<div class="game ${flat ? "is-flat" : ""}">
    <header class="top"><div><h1>${esc(state.board.city)}</h1><p>${SIZES[state.board.size].name} board</p></div>
      <div class="purse"><span>${icon("star")}<b>${state.deeds.length}</b><span class="sr"> places collected</span></span><span>${icon("coin")}<b>${state.coins}</b><span class="sr"> coins</span></span></div></header>
    <div class="now">${mealsHtml()}${turnHtml()}</div>
    ${flat ? `<div class="flat">${mapHtml()}${no3d ? `<p class="small">${no3d}</p>` : '<button id="threed" class="plain">Show the 3D city</button>'}</div>` : stageHtml()}
    <div class="side">${demoHtml()}${setsHtml()}${deedsHtml()}</div>
    ${saveFailed ? '<p class="error" role="alert">This browser is not saving your game. Turn off private browsing to keep it.</p>' : ""}
    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ""}
    <footer class="foot"><button class="link" id="again" ${busy || walking ? "disabled" : ""}>${esc(busy || (mode === "demo" ? "Leave pretend place" : "New board where I am"))}</button>
    ${mode === "demo" ? "" : '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">Places © OpenStreetMap contributors</a>'}</footer></div>`;
  if (flat) placeMe(at); else drawCity(at);
  drawAway();
  follow();
  if (focus) $(focus)?.focus({ preventScroll: true });
}

/* ---------- actions ---------- */

function confirmBox(title, text, yes) {
  box.className = "";
  box.innerHTML = `<form method="dialog"><h2 id="ask-title">${esc(title)}</h2><p>${esc(text)}</p>
    <div class="row"><button value="yes">${esc(yes)}</button><button class="plain" value="no" autofocus>Cancel</button></div></form>`;
  box.returnValue = "no";
  box.showModal();
  return new Promise((r) => box.addEventListener("close", () => r(box.returnValue === "yes"), { once: true }));
}

async function build() {
  error = ""; busy = "Finding you…"; draw();
  try {
    const me = await locate();
    if (me.accuracy > 3000) throw new Error("Your location is too rough to build a board. Turn on precise location, then try again.");
    busy = "Looking for places to eat…"; draw();
    const board = makeBoard({ ...(await findPlaces(me)), center: { lat: blur(me.lat), lon: blur(me.lon) }, now: now() });
    state = state ? replaceBoard(state, board) : newGame(board);
    note = "";
    save();
  } catch (e) { error = PLACE_ERRORS[e.message] || e.message; }
  busy = ""; draw();
}

function startDemo(size) {
  mode = "demo"; error = note = ""; mealChoice = null;
  const old = read(KEY.demo);
  if (old?.demo && (!size || old.state.board.size === size)) ({ state, demo } = old);
  else {
    demo = { skipped: 0, here: DEMO_START };
    state = newGame(makeBoard({ ...demoTown(size || "town"), center: DEMO_START, now: now() }));
  }
  here = demo.here;
  save(); draw(); scrollTo(0, 0);
}

// Before spending a turn: give up the old destination on purpose, and notice a turn taken in another tab.
async function mayStart() {
  if (walking || waitLeft(state, now())) return false;
  const p = targetPlace(state);
  if (p && !(await confirmBox("Take a new turn?", `You haven't collected ${p.name}. A new turn gives it up.`, "New turn"))) return false;
  const saved = read(KEY[mode]);
  if (saved?.state.board && waitLeft(saved.state, now())) { state = saved.state; draw(); return false; }
  return true;
}

async function animate(result, from) {
  const before = state;
  state = result.state;
  if (state === before) return;
  save(); // before the animation, so reloading can't undo a turn
  note = ""; walking = true; draw(from);
  if (!calm() && city && !flat && cityBoard === state.board) {
    const shown = city;
    shown.stepFrom(from);
    scrollTo({ top: 0, behavior: "smooth" });
    await sleep(650);
    let last = from;
    for (const i of result.path) {
      if (city !== shown) break; // switched away mid-walk
      await shown.hopTo(last, i);
      last = i;
    }
    await sleep(250);
  } else if (!calm() && flat) {
    await sleep(650);
    for (const i of result.path) {
      placeMe(i);
      const r = $(`[data-spot="${i}"]`).getBoundingClientRect();
      if (r.bottom > innerHeight - 20 || r.top < 20) $(`[data-spot="${i}"]`).scrollIntoView({ block: "center", behavior: "smooth" });
      await sleep(260);
    }
    await sleep(350);
  }
  walking = false; draw();
  if (flat && state.phase !== "choose") $(".now").scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });
  const p = targetPlace(state);
  $("#live").textContent = p ? `Go to ${p.name}.` : $(".turn h2").textContent;
}

async function doRoll() {
  if (await mayStart()) animate(roll(state, now(), good()), state.pos);
}

async function openWheel() {
  const free = state.phase === "wheel";
  if (!free && !(await mayStart())) return;
  const slices = wheelFor(state, good());
  const places = slices.map((i) => state.board.spots[i].place);
  if (!slices.length) return say(`Nothing else here is listed as open for ${meal()}. Pick another meal.`, true);
  box.className = "spin";
  box.innerHTML = `<h2 id="ask-title">${MEALS[meal()].name} wheel</h2>${wheel(places.map((p) => ({ group: p.group, label: esc(fitSlice(p.name)) })))}
    <p class="sr">On the wheel: ${places.map((p) => esc(p.name)).join(", ")}.</p>
    <div class="row"><button id="spin">Spin</button><button class="plain" id="shut">Not now</button></div>`;
  box.showModal();
  // Shrink any label that would slip under the hub.
  for (const t of box.querySelectorAll("text")) t.style.fontSize = `${10 * Math.min(1, 75 / t.getComputedTextLength())}px`;
  box.addEventListener("close", () => { if (city && state.target != null) city.setView("street"); draw(); scrollTo({ top: 0 }); }, { once: true });
  $("#shut").onclick = () => box.close();
  $("#spin").onclick = async () => {
    const k = randomBelow(slices.length);
    const next = spin(state, now(), slices, k);
    if (next === state) return box.close();
    state = next; note = ""; save();
    $("#spin").disabled = true; $("#shut").hidden = true;
    const disc = $("#disc");
    disc.style.transform = `rotate(${360 * 6 - ((k + 0.5) * 360) / slices.length}deg)`;
    if (!calm()) await sleep(3700);
    if (!box.open) return;
    $("#ask-title").textContent = places[k].name;
    $("#live").textContent = `The wheel chose ${places[k].name}.`;
    $("#spin").hidden = true; $("#shut").hidden = false;
    $("#shut").className = ""; $("#shut").textContent = "Let's go"; $("#shut").focus();
  };
}

async function doCollect() {
  const button = $("#collect");
  button.disabled = true;
  try { here = await locate(); } catch (e) { button.disabled = false; return say(e.message, true); }
  if (state?.target == null) return;
  const c = checkIn(state, here);
  if (!c.ok) {
    say(c.why === "fuzzy"
      ? `Your phone is only sure to within ${distanceText(here.accuracy)}; it needs ${MAX_FUZZ_M} m. Step outside and try again.`
      : `You're ${distanceText(c.distance)} away. Get within ${NEAR_M} m to collect it.`, true);
    button.disabled = false;
    return drawAway();
  }
  state = collect(state, here, now(), meal());
  note = ""; save(); draw();
  $("#live").textContent = $(".turn h2").textContent;
}

async function doAgain() {
  if (mode === "demo") { mode = "real"; state = ONLY_DEMO ? null : read(KEY.real)?.state || null; here = null; note = error = ""; return draw(); }
  const lost = state.target != null ? ` You'll give up ${targetPlace(state).name}.` : "";
  if (await confirmBox("Build a new board?", `Your coins and places stay, and so does the wait for your next turn.${lost}`, "Build board")) build();
}

function tapSpot(i) {
  if (walking) return;
  const s = state.board.spots[i], lit = good();
  if (state.phase === "fork" && state.board.spots[state.pos].next.includes(i)) return animate(takeRoad(state, i, lit), state.pos);
  if (state.phase === "choose" && lit.has(i)) { state = choose(state, i, lit); note = ""; save(); if (city) city.setView("street"); draw(); return scrollTo({ top: 0 }); }
  say(s.place ? `${s.place.name}: ${s.place.kind}${owns(state, s.place.id) ? ", collected" : ""}${lit.has(i) ? "" : `. Not for ${meal()}, or listed as closed`}.`
    : { start: `Start: ${LAP_COINS} coins each time you pass. Land on it to pick any place.`, wheel: "Wheel space: land here for a free spin.", choice: "Your choice: land here to pick any place." }[s.type]);
}

const ACTIONS = {
  flat: () => walking || setFlat(true), threed: () => setFlat(false),
  overview() { if (!city || walking) return; city.setView(city.view === "map" ? "street" : "map"); $("#overview").textContent = city.view === "map" ? "Back to street" : "See whole map"; },
  start: build, roll: doRoll, wheel: openWheel, collect: doCollect, again: doAgain,
  swap() { state = swap(state, good(), closedNow(targetPlace(state))); if (state.phase !== "wheel") return say("There's nothing else to swap to for this meal.", true); note = ""; save(); draw(); openWheel(); },
  walk() { demo.here = here = stepToward(demo.here, targetPlace(state)); note = ""; save(); draw(); },
  skip() { demo.skipped += waitLeft(state, now()); mealChoice = null; save(); draw(); },
};

app.addEventListener("click", (e) => {
  const spot = e.target.closest("[data-spot]");
  if (spot) return tapSpot(Number(spot.dataset.spot));
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.meal) { mealChoice = b.dataset.meal; note = ""; return draw(); }
  if (b.dataset.demo) return startDemo(b.dataset.demo);
  if (b.dataset.way) return animate(takeRoad(state, Number(b.dataset.way), good()), state.pos);
  ACTIONS[b.id]?.();
});
app.addEventListener("keydown", (e) => {
  const spot = e.target.closest("[data-spot]");
  if (spot && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); tapSpot(Number(spot.dataset.spot)); }
});

setInterval(() => {
  const el = $("#clock");
  if (!el || walking || box.open) return;
  const left = waitLeft(state, now());
  if (left) el.textContent = clockText(left); else draw();
}, 1000);
document.addEventListener("visibilitychange", follow);
addEventListener("storage", (e) => {
  if (e.key !== KEY[mode] || walking || box.open) return;
  const v = read(e.key);
  if (v) { state = v.state; if (v.demo) { demo = v.demo; here = demo.here; } draw(); }
});

state = ONLY_DEMO ? null : read(KEY.real)?.state || null;
if (ONLY_DEMO && read(KEY.demo)) startDemo(); else draw();
