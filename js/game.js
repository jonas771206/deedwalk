// The rules. Nothing here touches the screen, the network or the real clock.
import { layout, seedOf, sizeFor } from "./boards.js";
import { GROUPS, suits } from "./food.js";

export const WAIT_MS = 3 * 60 * 60 * 1000; // one turn every 3 hours
export const NEAR_M = 40; // how close counts as "there"
export const MAX_FUZZ_M = 50; // the phone's own error must be under this
export const START_COINS = 10;
export const LAP_COINS = 10;
export const NEW_COINS = 10;
export const AGAIN_COINS = 5;
export const SET_COINS = 20;
export const SWAP_COST = 5;
export const WHEEL_SLICES = 8;

/* ---------- distance ---------- */

const rad = (d) => (d * Math.PI) / 180;

export function metres(a, b) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Large places are mapped as an outline. Measure to the nearest edge, so the door counts.
function nearestPoint(here, place) {
  if (!place.box) return place;
  const [south, west, north, east] = place.box;
  return { lat: Math.min(north, Math.max(south, here.lat)), lon: Math.min(east, Math.max(west, here.lon)) };
}
export const distanceTo = (here, place) => metres(here, nearestPoint(here, place));

export function bearing(a, b) {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) -
    Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/* ---------- board ---------- */

export function shuffle(list, random = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function makeBoard({ places, city, population, center, now, random = Math.random }) {
  const size = sizeFor({ population, count: places.length });
  const map = layout(size, seedOf(city));
  const open = map.spots.flatMap((s, i) => (s.type === "food" ? [i] : []));
  const mixed = shuffle(places, random);
  // A third for breakfast, then take turns between the food types so there is variety.
  const picked = mixed.filter((p) => p.group === "cafe").slice(0, Math.ceil(open.length / 3));
  const piles = Object.keys(GROUPS).filter((g) => g !== "cafe").map((g) => mixed.filter((p) => p.group === g));
  while (picked.length < open.length && piles.some((p) => p.length))
    for (const pile of piles) if (pile.length && picked.length < open.length) picked.push(pile.pop());
  for (const p of mixed) if (picked.length < open.length && !picked.includes(p)) picked.push(p);

  const order = shuffle(picked, random);
  open.forEach((at, i) => {
    // A short list is spread over the whole board; gaps become extra wheel spaces.
    const k = Math.ceil((i * order.length) / open.length);
    const mine = Math.floor((k * open.length) / Math.max(1, order.length)) === i && order[k];
    if (mine) map.spots[at].place = order[k];
    else map.spots[at].type = "wheel";
  });
  return { ...map, size, city, center, madeAt: now };
}

export const placesOn = (board) => board.spots.filter((s) => s.place).map((s) => s.place);

// Spaces that count for this meal. The others stay on the map but are hopped over.
export const playable = (board, meal, date) =>
  new Set(board.spots.flatMap((s, i) => (s.place && suits(s.place, meal, date) ? [i] : [])));

/* ---------- game ---------- */

// phase: null, "fork" (choose a road), "wheel" (a free spin) or "choose" (pick any place)
const fresh = { pos: 0, die: null, steps: 0, phase: null, target: null, sets: [], news: null };

export const newGame = (board) =>
  ({ v: 2, ...fresh, board, lastRoll: null, coins: START_COINS, deeds: [] });

// A new board keeps the collection, the coins and, above all, the 3-hour wait.
export const replaceBoard = (state, board) => ({ ...state, ...fresh, board });

// Games saved by the first version had shops and a square board.
export const upgrade = (old) => ({ ...newGame(null), lastRoll: old.lastRoll ?? null,
  deeds: (old.deeds || []).filter((d) => ["sweet", "meals", "quick"].includes(d.group)) });

export const owns = (state, id) => state.deeds.some((d) => d.id === id);

export function waitLeft(state, now) {
  if (state.lastRoll == null) return 0;
  // If the clock was moved back, never make someone wait longer than 3 hours.
  return Math.min(WAIT_MS, Math.max(0, state.lastRoll + WAIT_MS - now));
}

export function randomBelow(n) {
  const b = new Uint8Array(1), top = 256 - (256 % n);
  do crypto.getRandomValues(b); while (b[0] >= top);
  return b[0] % n;
}

const canStart = (state, now) => !state.phase && waitLeft(state, now) === 0;

function land(state, at) {
  const spot = state.board.spots[at];
  const s = { ...state, pos: at, steps: 0 };
  if (spot.place) return { ...s, phase: null, target: at, news: { ...s.news, kind: "target" } };
  const phase = spot.type === "wheel" ? "wheel" : "choose";
  return { ...s, phase, target: null, news: { ...s.news, kind: phase } };
}

// Walks until the steps run out or the road splits. `path` is for the animation.
function walk(state, good, firstWay) {
  const { spots } = state.board;
  const path = [];
  let s = { ...state, phase: null };
  let way = firstWay;
  while (s.steps > 0) {
    const { next } = spots[s.pos];
    if (next.length > 1 && way == null) return { state: { ...s, phase: "fork" }, path };
    const to = way ?? next[0];
    way = null;
    const counts = good.has(to) || !spots[to].place;
    s = { ...s, pos: to, steps: s.steps - (counts ? 1 : 0) };
    if (to === 0) s = { ...s, coins: s.coins + LAP_COINS, news: { ...s.news, lap: LAP_COINS } };
    path.push(to);
  }
  return { state: land(s, s.pos), path };
}

export function roll(state, now, good, die = randomBelow(6) + 1) {
  if (!canStart(state, now) || !good.size) return { state, path: [] };
  return walk({ ...state, die, steps: die, lastRoll: now, target: null, news: {} }, good);
}

export function takeRoad(state, to, good) {
  if (state.phase !== "fork" || !state.board.spots[state.pos].next.includes(to)) return { state, path: [] };
  return walk(state, good, to);
}

// New places first, so the wheel keeps showing somewhere you haven't been.
export function wheelFor(state, good, random = Math.random) {
  const list = shuffle([...good].filter((i) => i !== state.passed), random);
  const isNew = (i) => !owns(state, state.board.spots[i].place.id);
  return shuffle([...list.filter(isNew), ...list.filter((i) => !isNew(i))].slice(0, WHEEL_SLICES), random);
}

// The wheel is either your turn, or a free spin you already earned.
export function spin(state, now, slices, k = randomBelow(slices.length)) {
  const free = state.phase === "wheel";
  if (!slices.length || (!free && !canStart(state, now))) return state;
  return { ...land({ ...state, news: {} }, slices[k]), passed: null, lastRoll: free ? state.lastRoll : now };
}

export function choose(state, at, good) {
  if (state.phase !== "choose" || !good.has(at)) return state;
  return land({ ...state, news: {} }, at);
}

// Not in the mood? Trade this place for a free spin. Costs nothing if it is listed as closed.
export function swap(state, good, closed = false) {
  const cost = closed ? 0 : SWAP_COST;
  if (state.target == null || state.coins < cost || ![...good].some((i) => i !== state.target)) return state;
  return { ...state, coins: state.coins - cost, passed: state.target, target: null, phase: "wheel", news: { kind: "swap" } };
}

export const targetPlace = (state) => (state.target == null ? null : state.board.spots[state.target].place);

// here: {lat, lon, accuracy}
export function checkIn(state, here) {
  const place = targetPlace(state);
  if (!place) return { ok: false, why: "none" };
  if (!here) return { ok: false, why: "unknown" };
  const distance = distanceTo(here, place);
  if (!(here.accuracy <= MAX_FUZZ_M)) return { ok: false, why: "fuzzy", distance };
  if (distance > NEAR_M) return { ok: false, why: "far", distance };
  return { ok: true, distance };
}

export function collect(state, here, now, meal) {
  if (!checkIn(state, here).ok) return state;
  const p = targetPlace(state), again = owns(state, p.id);
  const coins = again ? AGAIN_COINS : NEW_COINS;
  const s = { ...state, target: null, coins: state.coins + coins,
    news: { kind: again ? "again" : "collected", name: p.name, coins } };
  if (again) return s;
  s.deeds = [...state.deeds, { id: p.id, name: p.name, group: p.group, city: state.board.city, meal, at: now }];
  const group = placesOn(s.board).filter((x) => x.group === p.group);
  if (group.length > 1 && !s.sets.includes(p.group) && group.every((x) => owns(s, x.id))) {
    s.sets = [...s.sets, p.group];
    s.coins += SET_COINS;
    s.news.set = p.group;
  }
  return s;
}
