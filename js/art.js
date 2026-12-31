// All drawings. Pure strings, no outside text ever goes in here.
import { GROUPS } from "./game.js";

const SIGN = {
  sweet: '<path d="M-6-4h9v6a4 4 0 0 1-9 0zM3-2h3v4H3" />',
  meals: '<path d="M-5-7v5a2 2 0 0 0 4 0v-5M-3-7V7M5 7V-7Q1-3 3 1h2" />',
  quick: '<path d="M-7-1Q-7-6 0-6T7-1zM-7 2H7M-6 5H6" />',
  bars: '<path d="M-6-6H6L0 1zM0 1v5M-4 6h8" />',
  food: '<path d="M-7-2H7L5 6H-5zM-4-2l3-5M4-2L1-7" />',
  shops: '<path d="M-6-3H6L7 7H-7zM-3-3a3 3 0 0 1 6 0" />',
};

// A storefront: grey and shut until collected, then painted, lit and flagged.
export function shop(group, lit) {
  const c = GROUPS[group].color;
  const stripes = [0, 1, 2, 3, 4, 5].map((i) =>
    `<path d="M${4 + i * 8.7} 27h8.7v9a4.35 4.35 0 0 1-8.7 0z" fill="${i % 2 ? "#fff" : c}"/>`).join("");
  return `<svg viewBox="0 0 60 60" aria-hidden="true">
<path d="M7 6h46v54H7z" fill="${lit ? c : "#C3CAE3"}"/>
<circle cx="30" cy="16" r="10.5" fill="#fff"/>
<g transform="translate(30 16)" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${SIGN[group]}</g>
<path d="M11 36h22v17H11z" fill="${lit ? "#FFD029" : "#77819F"}"/>
<path d="M37 36h12v24H37z" fill="${lit ? "#FFF1B8" : "#5D6787"}"/>
${stripes}<path d="M4 25h52v3H4z" fill="#121B45"/>
${lit ? '<path d="M47 8V0" stroke="#121B45" stroke-width="2"/><path d="M47 0l12 4-12 5z" fill="#FFD029" stroke="#121B45"/>' : ""}
</svg>`;
}

export const CORNER_NAMES = { start: "Start", lucky: "Lucky find", rest: "Park bench", choice: "Your choice" };
const CORNER_ART = {
  start: '<path d="M16 54V8" stroke="#121B45" stroke-width="4"/><path d="M16 8h34l-9 11 9 11H16z" fill="#FFD029"/>',
  lucky: '<circle cx="30" cy="31" r="20" fill="#FFD029"/><path d="M30 18l4 9 9 1-7 6 2 10-8-5-8 5 2-10-7-6 9-1z" fill="#121B45"/>',
  rest: '<circle cx="42" cy="17" r="12" fill="#1E8A4C"/><path d="M42 24v28" stroke="#6B3E1E" stroke-width="4"/><path d="M6 36h30M6 44h30M10 36v16M32 36v16" stroke="#121B45" stroke-width="4"/>',
  choice: '<path d="M30 8v46" stroke="#121B45" stroke-width="4"/><path d="M8 12h36l8 7-8 7H8z" fill="#FFD029"/><path d="M52 30H20l-8 6 8 6h32z" fill="#fff"/>',
};
export const corner = (type) => `<svg viewBox="0 0 60 60" aria-hidden="true" fill="none">${CORNER_ART[type]}</svg>`;

const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
export const die = (n) => `<svg viewBox="0 0 60 60" aria-hidden="true"><rect x="2" y="2" width="56" height="56" rx="12" fill="#1F3FBF"/>${
  PIPS[n].map((i) => `<circle cx="${15 + (i % 3) * 15}" cy="${15 + Math.floor(i / 3) * 15}" r="5.5" fill="#fff"/>`).join("")}</svg>`;

export const walker = '<svg viewBox="0 0 40 52" aria-hidden="true"><path d="M20 50C10 36 3 29 3 19a17 17 0 0 1 34 0c0 10-7 17-17 31z" fill="#121B45" stroke="#fff" stroke-width="3"/><circle cx="20" cy="19" r="7" fill="#FFD029"/></svg>';
export const arrow = (deg) => `<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="20" fill="#1F3FBF"/><path transform="rotate(${Number(deg)} 20 20)" d="M20 6l9 25-9-6-9 6z" fill="#fff"/></svg>`;
