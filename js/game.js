// The rules. Nothing here touches the screen, the network or the real clock.

export const WAIT_MS = 3 * 60 * 60 * 1000; // one roll every 3 hours
export const NEAR_M = 40; // how close counts as "there"
export const MAX_FUZZ_M = 50; // the phone's own error must be under this
export const TILES = 24;
export const START_BONUS = 50;
export const LUCKY_BONUS = 100;
export const SET_BONUS = 200;

export const GROUPS = {
  sweet: { name: "Coffee and sweets", color: "#C2571A" },
  meals: { name: "Restaurants", color: "#C8203F" },
  quick: { name: "Quick bites", color: "#E0A100" },
  bars: { name: "Bars and pubs", color: "#7A3DB8" },
  food: { name: "Groceries", color: "#1E8A4C" },
  shops: { name: "Shops", color: "#0E8FA8" },
};

const CORNERS = { 0: "start", 6: "lucky", 12: "rest", 18: "choice" };

/* ---------- distance ---------- */

const rad = (d) => (d * Math.PI) / 180;

export function metres(a, b) {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Large shops are mapped as an outline. Measure to its nearest edge, so that
// standing at the door of a supermarket counts.
function nearestPoint(here, place) {
  if (!place.box) return place;
  const [south, west, north, east] = place.box;
  return {
    lat: Math.min(north, Math.max(south, here.lat)),
    lon: Math.min(east, Math.max(west, here.lon)),
  };
}

export const distanceTo = (here, place) => metres(here, nearestPoint(here, place));

export function bearing(a, b) {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x =
    Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) -
    Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/* ---------- board ---------- */

export function pointsFor(metresAway) {
  return Math.min(300, 50 + Math.round(metresAway / 100) * 10);
}

const shuffle = (list, random) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// 24 tiles: 4 corners and up to 20 real places, neighbours sharing a colour.
export function makeBoard({ places, city, center, now, random = Math.random }) {
  const piles = Object.keys(GROUPS).map((g) =>
    shuffle(places.filter((p) => p.group === g), random));
  const picked = [];
  while (picked.length < 20 && piles.some((p) => p.length)) {
    for (const pile of piles) if (pile.length && picked.length < 20) picked.push(pile.pop());
  }
  const order = Object.keys(GROUPS);
  picked.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));

  const spots = [];
  for (let i = 0; i < TILES; i++) if (!CORNERS[i]) spots.push(i);
  const tiles = Array.from({ length: TILES }, (_, i) => ({ type: CORNERS[i] || "rest" }));
  picked.forEach((p, i) => {
    // Spread a short list around the whole board.
    const at = spots[Math.floor((i * spots.length) / picked.length)];
    tiles[at] = { type: "place", place: { ...p, points: pointsFor(metres(center, p)) } };
  });
  return { tiles, city, center, madeAt: now };
}

/* ---------- game ---------- */

export function newGame(board) {
  return { v: 1, board, pos: 0, dice: null, lastRoll: null, target: null, choosing: false,
    score: 0, deeds: [], sets: [], news: null };
}

// A new board keeps deeds, score and, above all, the 3-hour wait.
export function replaceBoard(state, board) {
  return { ...state, board, pos: 0, dice: null, target: null, choosing: false, sets: [], news: null };
}

export const owns = (state, id) => state.deeds.some((d) => d.id === id);

export function waitLeft(state, now) {
  if (state.lastRoll == null) return 0;
  // If the clock was moved back, never make someone wait longer than 3 hours.
  return Math.min(WAIT_MS, Math.max(0, state.lastRoll + WAIT_MS - now));
}

export function rollDie() {
  const b = new Uint8Array(1);
  do crypto.getRandomValues(b); while (b[0] >= 252);
  return (b[0] % 6) + 1;
}

export const placesOn = (board) => board.tiles.filter((t) => t.type === "place").map((t) => t.place);

export function roll(state, now, dice = [rollDie(), rollDie()]) {
  if (waitLeft(state, now) > 0) return state;
  const steps = dice[0] + dice[1];
  const passed = state.pos + steps >= TILES;
  const pos = (state.pos + steps) % TILES;
  const tile = state.board.tiles[pos];
  const s = { ...state, pos, dice, lastRoll: now, target: null, choosing: false,
    score: state.score + (passed ? START_BONUS : 0) };
  const extra = passed ? { passed: START_BONUS } : {};

  if (tile.type === "place") {
    if (owns(s, tile.place.id)) {
      s.score += tile.place.points;
      s.news = { kind: "rent", name: tile.place.name, points: tile.place.points, ...extra };
    } else {
      s.target = pos;
      s.news = { kind: "target", name: tile.place.name, ...extra };
    }
  } else if (tile.type === "lucky") {
    s.score += LUCKY_BONUS;
    s.news = { kind: "lucky", points: LUCKY_BONUS, ...extra };
  } else if (tile.type === "choice" && placesOn(s.board).some((p) => !owns(s, p.id))) {
    s.choosing = true;
    s.news = { kind: "choice", ...extra };
  } else {
    s.news = { kind: tile.type === "start" ? "start" : "rest", ...extra };
  }
  return s;
}

export function choose(state, index) {
  const tile = state.board.tiles[index];
  if (!state.choosing || tile?.type !== "place" || owns(state, tile.place.id)) return state;
  return { ...state, target: index, choosing: false, news: { kind: "target", name: tile.place.name } };
}

export const targetPlace = (state) =>
  state.target == null ? null : state.board.tiles[state.target].place;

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

export function collect(state, here, now) {
  if (!checkIn(state, here).ok) return state;
  const p = targetPlace(state);
  const deeds = [...state.deeds, { id: p.id, name: p.name, group: p.group, points: p.points,
    city: state.board.city, at: now }];
  const s = { ...state, deeds, target: null, score: state.score + p.points,
    news: { kind: "collected", name: p.name, points: p.points } };
  const group = placesOn(s.board).filter((x) => x.group === p.group);
  if (group.length > 1 && !s.sets.includes(p.group) && group.every((x) => owns(s, x.id))) {
    s.sets = [...s.sets, p.group];
    s.score += SET_BONUS;
    s.news.set = p.group;
  }
  return s;
}
