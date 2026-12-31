// Finds real shops and restaurants in OpenStreetMap, through the free Overpass service.
import { metres } from "./game.js";

export const OVERPASS = "https://overpass-api.de/api/interpreter";
const RADII = [1000, 2500, 6000];
const ENOUGH = 20;
const FEWEST = 6;

const AMENITY = {
  cafe: "sweet", ice_cream: "sweet", restaurant: "meals", fast_food: "quick",
  food_court: "quick", bar: "bars", pub: "bars", biergarten: "bars",
};
const SHOP = {
  bakery: "sweet", pastry: "sweet", confectionery: "sweet", chocolate: "sweet", coffee: "sweet",
  supermarket: "food", convenience: "food", greengrocer: "food", deli: "food", butcher: "food",
  cheese: "food", seafood: "food", farm: "food",
};
const SKIP_SHOPS = /^(no|vacant|erotic|gambling|bookmaker|lottery|weapons|funeral_directors|pawnbroker|cannabis|tobacco|e-cigarette)$/;

export function groupOf(tags) {
  if (AMENITY[tags.amenity]) return AMENITY[tags.amenity];
  if (!tags.shop || SKIP_SHOPS.test(tags.shop)) return null;
  return SHOP[tags.shop] || "shops";
}

// About 100 m. The exact position never leaves the phone.
export const blur = (n) => Math.round(n * 1000) / 1000;

export function buildQuery(here, radius) {
  const at = `${blur(here.lat)},${blur(here.lon)}`;
  const kinds = Object.keys(AMENITY).join("|");
  return `[out:json][timeout:25];
is_in(${at})->.a;
area.a[boundary=administrative][admin_level~"^[678]$"];
out tags;
(
  nwr(around:${radius},${at})[amenity~"^(${kinds})$"][name];
  nwr(around:${radius},${at})[shop][name];
);
out bb 1500;`;
}

export function readAnswer(json, here) {
  const elements = json.elements || [];
  const city = elements
    .filter((e) => e.type === "area" && e.tags?.name)
    .sort((a, b) => b.tags.admin_level - a.tags.admin_level)[0]?.tags.name || "Your area";

  const byName = new Map();
  for (const e of elements) {
    if (e.type === "area" || !e.tags?.name) continue;
    const group = groupOf(e.tags);
    if (!group) continue;
    const b = e.bounds;
    const lat = b ? (b.minlat + b.maxlat) / 2 : e.lat;
    const lon = b ? (b.minlon + b.maxlon) / 2 : e.lon;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const place = { id: `${e.type}/${e.id}`, name: e.tags.name, group, lat, lon,
      kind: (e.tags.cuisine || e.tags.shop || e.tags.amenity).split(";")[0].replace(/_/g, " "),
      street: [e.tags["addr:housenumber"], e.tags["addr:street"]].filter(Boolean).join(" "),
      hours: e.tags.opening_hours || "" };
    if (b) place.box = [b.minlat, b.minlon, b.maxlat, b.maxlon];
    // One branch per chain: keep the nearest.
    const key = place.name.trim().toLowerCase();
    const old = byName.get(key);
    if (!old || metres(here, place) < metres(here, old)) byName.set(key, place);
  }
  return { city, places: [...byName.values()] };
}

export class PlacesError extends Error {}

export async function findPlaces(here, fetcher = fetch) {
  let best = null;
  for (const radius of RADII) {
    let json;
    try {
      const res = await fetcher(OVERPASS, {
        method: "POST",
        body: new URLSearchParams({ data: buildQuery(here, radius) }),
      });
      if (!res.ok) throw new PlacesError(res.status === 429 || res.status === 504 ? "busy" : "down");
      json = await res.json();
    } catch (e) {
      if (best?.places.length >= FEWEST) return best;
      throw e instanceof PlacesError ? e : new PlacesError("down");
    }
    const found = readAnswer(json, here);
    // Overpass reports a timeout inside a normal answer.
    if (json.remark && !found.places.length) throw new PlacesError("busy");
    if (!best || found.places.length > best.places.length) best = found;
    if (best.places.length >= ENOUGH) return best;
  }
  if (best.places.length < FEWEST) throw new PlacesError("empty");
  return best;
}
