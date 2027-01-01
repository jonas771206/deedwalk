// What kind of food a place serves, which meals it suits, and whether it is open.

export const GROUPS = {
  cafe: { name: "Cafes and bakeries", color: "#B4530F" },
  asian: { name: "Asian kitchens", color: "#C8203F" },
  pizza: { name: "Pizza and pasta", color: "#1E7F45" },
  grill: { name: "Burgers and grills", color: "#C27A00" },
  quick: { name: "Quick bites", color: "#0B7E98" },
  table: { name: "More restaurants", color: "#7A3DB8" },
};

export const MEALS = {
  breakfast: { name: "Breakfast", at: [8, 30] },
  lunch: { name: "Lunch", at: [12, 30] },
  dinner: { name: "Dinner", at: [18, 30] },
};

const ASIAN = /asian|chinese|taiwan|japan|sushi|ramen|udon|soba|noodle|thai|vietnam|pho|korean|indian|curry|dumpling|dim_?sum|hot_?pot|malay|indones|filipin|singapor|cantonese|sichuan|teppanyaki|izakaya|nepal|pakistan|rice|congee|beef_bowl|donburi|tonkatsu|tempura|yakiniku/;
const PIZZA = /pizza|italian|pasta/;
const GRILL = /burger|chicken|steak|barbecue|bbq|grill|kebab|american|hot_?dog|wings|fried/;
const CAFE = /coffee|cafe|bakery|pastry|breakfast|brunch|pancake|bagel|donut|doughnut|waffle|crepe/;
const MORNING = /coffee|breakfast|brunch|pancake|bagel|donut|doughnut|waffle|bakery|congee|soy_?milk/;

// null means "not a place to eat a meal".
export function groupOf(tags) {
  const cuisine = (tags.cuisine || "").toLowerCase();
  const a = tags.amenity, s = tags.shop;
  const eatIn = ["restaurant", "fast_food", "food_court"].includes(a) ||
    (a === "pub" && (cuisine || tags.food === "yes"));
  if (a === "cafe" || s === "bakery" || s === "coffee") return "cafe";
  if (s === "deli") return "quick";
  if (!eatIn) return null;
  if (ASIAN.test(cuisine)) return "asian";
  if (PIZZA.test(cuisine)) return "pizza";
  if (GRILL.test(cuisine)) return "grill";
  if (CAFE.test(cuisine)) return "cafe";
  return a === "restaurant" || a === "pub" ? "table" : "quick";
}

export function mealAt(date) {
  const h = date.getHours() + date.getMinutes() / 60;
  return h >= 4 && h < 10.5 ? "breakfast" : h >= 10.5 && h < 16 ? "lunch" : "dinner";
}

// The moment to check opening hours for: now, or the usual time of another meal today.
export function timeFor(meal, now) {
  if (mealAt(now) === meal) return now;
  const d = new Date(now);
  d.setHours(...MEALS[meal].at, 0, 0);
  return d;
}

/* ---------- opening hours ---------- */

const DAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function daySet(text) {
  const days = new Set();
  for (const part of text.split(",")) {
    const m = part.trim().match(/^(Su|Mo|Tu|We|Th|Fr|Sa)(?:-(Su|Mo|Tu|We|Th|Fr|Sa))?$/);
    if (!m) return null;
    let i = DAYS.indexOf(m[1]);
    const end = m[2] ? DAYS.indexOf(m[2]) : i;
    days.add(i);
    while (i !== end) { i = (i + 1) % 7; days.add(i); }
  }
  return days;
}

// true, false, or null when the hours are missing or written in a way we can't read.
// Reads the common forms: "24/7", "Mo-Fr 08:00-14:00,17:00-22:00; Sa off".
export function openAt(hours, date) {
  const text = (hours || "").trim();
  if (!text) return null;
  if (text === "24/7") return true;
  const week = Array.from({ length: 7 }, () => []);
  for (const raw of text.split(";")) {
    const rule = raw.trim();
    if (!rule || /^(PH|SH)\b[^,]*$/.test(rule)) continue; // holidays are not known here
    const m = rule.match(/^((?:Su|Mo|Tu|We|Th|Fr|Sa)[A-Za-z,\- ]*?)?\s*(off|closed|\d{1,2}:\d{2}.*)$/);
    if (!m) return null;
    const days = m[1] ? daySet(m[1].replace(/,\s*(PH|SH)\b/g, "").trim()) : new Set([0, 1, 2, 3, 4, 5, 6]);
    if (!days) return null;
    const spans = [];
    if (!/^(off|closed)$/.test(m[2])) {
      for (const span of m[2].split(",")) {
        const t = span.trim().match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/);
        if (!t) return null;
        const from = t[1] * 60 + +t[2];
        let to = t[3] * 60 + +t[4];
        if (to <= from) to += 1440; // past midnight
        spans.push([from, to]);
      }
    }
    for (const d of days) week[d] = spans; // a later rule replaces an earlier one
  }
  const day = date.getDay(), min = date.getHours() * 60 + date.getMinutes();
  return week[day].some(([a, b]) => min >= a && min < b) ||
    week[(day + 6) % 7].some(([a, b]) => min + 1440 >= a && min + 1440 < b);
}

// Could someone have this meal here? Unknown hours count as maybe, so they stay in.
export function suits(place, meal, now) {
  const open = openAt(place.hours, timeFor(meal, now));
  if (open === false) return false;
  if (meal === "breakfast") return place.group === "cafe" || MORNING.test(place.cuisine || "") || open === true;
  if (meal === "dinner" && place.group === "cafe") return Boolean(place.cuisine) && !MORNING.test(place.cuisine);
  return true;
}
