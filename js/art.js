// All drawings. Numbers and fixed words only: outside text goes through esc() in app.js.
import { GROUPS } from "./food.js";

const INK = "#121B45";
const ICON = {
  cafe: '<path d="M-7-4H4v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM4-3h2a2.5 2.5 0 0 1 0 5H4M-4-9v2M1-9v2"/>',
  asian: '<path d="M-8 0H8a8 7 0 0 1-16 0zM-4 0L3-9M0 0l7-8"/>',
  pizza: '<path d="M-8-5Q0-10 8-5L0 9zM-6-1Q0-4 6-1M-1 3h.1M1-4h.1"/>',
  grill: '<path d="M-8-2Q-8-8 0-8T8-2zM-8 2H8M-8 5H8Q7 8 4 8H-4Q-7 8-8 5"/>',
  quick: '<path d="M-7-5H7L4 9H-4zM-7-1H6M-3-5v-4M1-5v-4M4-5v-3"/>',
  table: '<path d="M-5-9v6a2.5 2.5 0 0 0 5 0v-6M-2.5-9V9M6 9V-9Q2-4 4 2h2"/>',
};
const WHEEL_ICON = `<g stroke="${INK}" stroke-width="1.5"><circle r="10" fill="#FFD029"/><path d="M0 0V-10A10 10 0 0 1 8.7 5zM0 0L-8.7 5A10 10 0 0 1-8.7-5z" fill="#F0503C"/><circle r="2.5" fill="#fff"/></g>`;
const STAR = "M0-10l3 6.5 7 .8-5.2 4.800L6.2 9 0 5.5-6.2 9l1.4-6.900L-10-2.700l7-.8z";
const CHOICE_ICON = `<path d="${STAR}" fill="#FFD029" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>`;
const START_ICON = `<path d="M-5 10V-10" stroke="${INK}" stroke-width="2.5"/><path d="M-5-10H9L5-5l4 5H-5z" fill="#F0503C"/>`;

const lines = (group, color) =>
  `<g fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ICON[group]}</g>`;

// A space: a thick button you could press. Collected ones are painted and wear a star.
export function space(spot, { own, off }) {
  const color = spot.place ? GROUPS[spot.place.group].color : spot.type === "start" ? "#F0503C" : INK;
  const face = own ? color : spot.place ? "#fff" : spot.type === "start" ? "#fff" : "#FFF3C4";
  const icon = spot.place ? lines(spot.place.group, own ? "#fff" : color)
    : { start: START_ICON, wheel: WHEEL_ICON, choice: CHOICE_ICON }[spot.type];
  return `<g ${off ? 'opacity=".42"' : ""}><circle cy="4" r="19" fill="${INK}"/><circle r="19" fill="${color}"/><circle r="15" fill="${face}"/>
    <g transform="scale(.9)">${icon}</g>${own ? `<path d="${STAR}" transform="translate(13 -14) scale(.85)" fill="#FFD029" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>` : ""}</g>`;
}

const tree = '<ellipse cy="9" rx="9" ry="3" fill="#2E8B3D"/><path d="M0 8V0" stroke="#7A4A21" stroke-width="3"/><circle cy="-5" r="8.5" fill="#1F7A35"/><circle cx="-2.5" cy="-7.5" r="4" fill="#3E9F4B"/>';
const house = '<path d="M-9-2H9V9H-9z" fill="#FFF7E8"/><path d="M-12-1L0-11 12-1z" fill="#E4572E"/><path d="M-3 2h6v7h-6z" fill="#7A4A21"/>';
const block = '<path d="M-9-9H9V11H-9z" fill="#F7B267"/><path d="M-11-12H11v4H-11z" fill="#B4530F"/><path d="M-6-5h4v4h-4zM2-5h4v4H2zM-6 2h4v4h-4zM2 2h4v4H2z" fill="#fff"/>';
const tower = '<path d="M-8-22H4V11H-8z" fill="#5B6FD6"/><path d="M4-12h7V11H4z" fill="#3D4FB0"/><path d="M-5-18h3v3h-3zM0-18h2v3H0zM-5-11h3v3h-3zM0-11h2v3H0zM-5-4h3v3h-3zM0-4h2v3H0zM-5 3h3v3h-3zM0 3h2v3H0zM6-8h3v3H6zM6-1h3v3H6z" fill="#FFE98A"/>';
const SCENERY = { village: [tree, house, tree, tree], town: [tree, block, house, tree], city: [tower, block, tree, tower] };

const d = (line, closed) => `M${line.map((p) => p.join(" ")).join("L")}${closed ? "Z" : ""}`;

// The island follows the road, so its outline changes with the board. Trees and buildings fill the gaps.
export function island(board, seed) {
  const [loop, ...sides] = board.roads;
  const every = [loop, ...sides].map((r, i) => `<path d="${d(r, !i)}"/>`).join("");
  const road = [loop, ...sides].flatMap((r) => r.filter((_, i) => i % 4 === 0));
  const inside = (x, y) => loop.reduce((hit, [ax, ay], i) => {
    const [bx, by] = loop[(i + 1) % loop.length];
    return (ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !hit : hit;
  }, false);
  let r = seed || 1;
  const random = () => ((r = Math.imul(r ^ (r >>> 15), 2246822519) + 1013904223 >>> 0) / 2 ** 32);
  const put = [];
  for (let i = 0; i < 500 && put.length < 16; i++) {
    const x = 30 + random() * (board.w - 60), y = 30 + random() * (board.h - 60);
    if (!inside(x, y) || road.some(([a, b]) => Math.hypot(a - x, (b - y) * 0.85) < 34) || put.some((p) => Math.hypot(p.x - x, p.y - y) < 31)) continue;
    put.push({ x, y, art: SCENERY[board.size][Math.floor(random() * 4)] });
  }
  put.sort((a, b) => a.y - b.y);
  return `<g stroke-linejoin="round" stroke-linecap="round"><g fill="#7FD0F5" stroke="#7FD0F5" stroke-width="70">${every}</g>
    <g fill="#F6DFA0" stroke="#F6DFA0" stroke-width="58">${every}</g><g fill="#6CC24A" stroke="#6CC24A" stroke-width="46">${every}</g>
    <g fill="none" stroke="#4E9F34" stroke-width="18">${every}</g><g fill="none" stroke="#F4E9CF" stroke-width="13">${every}</g></g>
    ${put.map((p) => `<g transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})">${p.art}</g>`).join("")}`;
}

// The player: a steamed bun on a walk.
export const bun = `<svg viewBox="-20 -38 40 44" aria-hidden="true"><ellipse cy="2" rx="13" ry="3.5" fill="${INK}" opacity=".35"/>
<path d="M-6-3v5M6-3v5" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
<path d="M0-35C4-31 17-26 17-13 17-4 9-2 0-2S-17-4-17-13C-17-26-4-31 0-35z" fill="#fff" stroke="${INK}" stroke-width="2.5"/>
<path d="M0-33v8M-4-30l-4 6M4-30l4 6" stroke="#D9C9B0" stroke-width="2" stroke-linecap="round"/>
<circle cx="-6" cy="-14" r="2.2" fill="${INK}"/><circle cx="6" cy="-14" r="2.2" fill="${INK}"/><path d="M-3-10q3 3.5 6 0" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>
<circle cx="-11" cy="-10" r="2.5" fill="#FF9E9E"/><circle cx="11" cy="-10" r="2.5" fill="#FF9E9E"/></svg>`;

export const badge = (group) => `<svg viewBox="-20 -20 40 44" aria-hidden="true">${space({ place: { group } }, {})}</svg>`;
export const icon = (name) => `<svg class="icon" viewBox="-11 -11 22 22" aria-hidden="true">${name === "star" ? CHOICE_ICON
  : `<circle r="9.5" fill="#FFD029" stroke="${INK}" stroke-width="1.8"/><circle r="5.5" fill="none" stroke="#A87400" stroke-width="1.8"/>`}</svg>`;

const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
export const die = (n) => `<svg viewBox="0 0 60 64" aria-hidden="true"><rect x="2" y="6" width="56" height="56" rx="13" fill="${INK}"/><rect x="2" y="2" width="56" height="56" rx="13" fill="#F0503C"/>${
  PIPS[n].map((i) => `<circle cx="${15 + (i % 3) * 15}" cy="${15 + Math.floor(i / 3) * 15}" r="5.5" fill="#fff"/>`).join("")}</svg>`;

export const arrow = (deg) => `<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="20" fill="#1F3FBF"/><path transform="rotate(${Number(deg)} 20 20)" d="M20 6l9 25-9-6-9 6z" fill="#fff"/></svg>`;

// labels must already be escaped. Slice 0 starts at the top and they run clockwise.
export function wheel(slices) {
  const n = slices.length, turn = 360 / n;
  const edge = (deg) => `${(100 * Math.sin((deg * Math.PI) / 180)).toFixed(2)} ${(-100 * Math.cos((deg * Math.PI) / 180)).toFixed(2)}`;
  return `<svg viewBox="-112 -118 224 232" aria-hidden="true"><circle cy="4" r="107" fill="${INK}"/><circle r="107" fill="#FFD029"/>
    <g id="disc">${slices.map(({ group, label }, i) => `${n === 1 ? `<circle r="100" fill="${GROUPS[group].color}"/>`
      : `<path d="M0 0L${edge(i * turn)}A100 100 0 ${turn > 180 ? 1 : 0} 1 ${edge((i + 1) * turn)}z" fill="${GROUPS[group].color}" stroke="#fff" stroke-width="2"/>`}
      <text transform="rotate(${(i + 0.5) * turn - 90}) translate(95 0)" text-anchor="end" dominant-baseline="central" fill="#fff" font-size="10" font-weight="800">${label}</text>`).join("")}</g>
    <circle r="15" fill="#fff" stroke="${INK}" stroke-width="3"/><path d="M-11-117h22L0-92z" fill="#fff" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/></svg>`;
}
