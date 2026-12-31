// A made-up town, so the game can be tried without a phone or a walk.
import { metres } from "./game.js";

export const DEMO_START = { lat: 10, lon: -140, accuracy: 8 };

const TOWN = [
  ["sweet", "Paper Boat Coffee", "coffee shop"], ["sweet", "Nana Plum Bakery", "bakery"],
  ["sweet", "Two Scoops Down", "ice cream"], ["sweet", "The Slow Drip", "coffee shop"],
  ["meals", "Lantern Noodle House", "noodle"], ["meals", "Osteria Gatto", "italian"],
  ["meals", "Blue Tagine", "moroccan"], ["meals", "Harbour Table", "seafood"],
  ["quick", "Big Lou's Burgers", "burger"], ["quick", "Taco Window", "mexican"],
  ["quick", "Golden Fry", "chicken"], ["bars", "The Crooked Oar", "pub"],
  ["bars", "Moth and Lamp", "bar"], ["bars", "Tidewater Taps", "bar"],
  ["food", "Fern Street Market", "supermarket"], ["food", "Corner Basket", "convenience"],
  ["food", "Ripe and Ready", "greengrocer"], ["shops", "Inkwell Books", "books"],
  ["shops", "Second Spin Records", "music"], ["shops", "Pedal and Chain", "bicycle"],
];

export const demoTown = () => ({
  city: "Maple Harbour",
  places: TOWN.map(([group, name, kind], i) => {
    const angle = i * 2.4;
    const far = 0.0025 + (i % 7) * 0.0012;
    return { id: `demo/${i}`, group, name, kind, street: `${12 + i * 7} Quay Street`, hours: "",
      lat: DEMO_START.lat + Math.cos(angle) * far, lon: DEMO_START.lon + Math.sin(angle) * far };
  }),
});

export function stepToward(here, place, stride = 250) {
  const d = metres(here, place);
  const f = d <= stride ? 1 : stride / d;
  return { ...here, lat: here.lat + (place.lat - here.lat) * f, lon: here.lon + (place.lon - here.lon) * f };
}
