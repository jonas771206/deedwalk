// Made-up towns, so the game can be tried without a phone or a walk.
import { metres } from "./game.js";

export const DEMO_START = { lat: 10, lon: -140, accuracy: 8 };
export const DEMO_TOWNS = {
  village: { city: "Little Fennel", count: 11, population: 900 },
  town: { city: "Maple Harbour", count: 20, population: 60000 },
  city: { city: "Saffron City", count: 36, population: 2000000 },
};

const FOOD = [
  ["cafe", "Paper Boat Coffee", "coffee_shop"], ["asian", "Lantern Noodle House", "noodle"],
  ["pizza", "Osteria Gatto", "italian"], ["grill", "Big Lou's Burgers", "burger"],
  ["quick", "Taco Window", "mexican"], ["table", "Blue Tagine", "moroccan"],
  ["cafe", "Nana Plum Bakery", "bakery"], ["asian", "Nine Dumplings", "chinese"],
  ["grill", "Smoke and Ember", "barbecue"], ["cafe", "The Early Egg", "breakfast"],
  ["table", "Harbour Table", "seafood"], ["cafe", "Slow Drip", "coffee_shop"],
  ["asian", "Curry Lane", "indian"], ["pizza", "Two Brothers Pizza", "pizza"],
  ["quick", "The Sandwich Desk", "sandwich"], ["cafe", "Flip Side Pancakes", "pancake"],
  ["table", "Olive and Thyme", "greek"], ["asian", "Little Hanoi", "vietnamese"],
  ["cafe", "Butter Lane Bakery", "bakery"], ["grill", "Golden Fry", "chicken"],
  ["asian", "Sushi Kumo", "sushi"], ["cafe", "Morning Glory", "brunch"],
  ["pizza", "Pasta Porto", "pasta"], ["quick", "Soup Station", "soup"],
  ["table", "The Copper Pot", "french"], ["asian", "Seoul Kitchen", "korean"],
  ["cafe", "Bagel Yard", "bagel"], ["grill", "Kebab Corner", "kebab"],
  ["table", "Casa Lola", "spanish"], ["cafe", "Cloud Nine Cafe", "coffee_shop"],
  ["asian", "Ramen Alley", "ramen"], ["quick", "Salad Days", "salad"],
  ["table", "Green Fork", "vegetarian"], ["pizza", "Slice of Life", "pizza"],
  ["cafe", "Waffle Works", "waffle"], ["asian", "Thai Basil Garden", "thai"],
];

export function demoTown(size) {
  const { city, count, population } = DEMO_TOWNS[size];
  return { city, population, places: FOOD.slice(0, count).map(([group, name, cuisine], i) => {
    const angle = i * 2.4, far = 0.0025 + (i % 7) * 0.0012;
    return { id: `demo/${i}`, group, name, cuisine, kind: cuisine.replace(/_/g, " "), street: `${12 + i * 7} Quay Street`, hours: "",
      lat: DEMO_START.lat + Math.cos(angle) * far, lon: DEMO_START.lon + Math.sin(angle) * far };
  }) };
}

export function stepToward(here, place, stride = 250) {
  const d = metres(here, place), f = d <= stride ? 1 : stride / d;
  return { ...here, lat: here.lat + (place.lat - here.lat) * f, lon: here.lon + (place.lon - here.lon) * f };
}
