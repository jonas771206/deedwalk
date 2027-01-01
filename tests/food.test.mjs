import test from "node:test";
import assert from "node:assert/strict";
import { groupOf, mealAt, openAt, suits, timeFor } from "../js/food.js";
const when = (day, h, m = 0) => new Date(2026, 5, day, h, m); // 1 June 2026 is a Monday

test("only places to eat a meal count, in the right food type", () => {
  const cases = [[{ amenity: "cafe" }, "cafe"], [{ shop: "bakery" }, "cafe"], [{ amenity: "restaurant", cuisine: "ramen" }, "asian"],
    [{ amenity: "fast_food", cuisine: "burger" }, "grill"], [{ amenity: "restaurant", cuisine: "pizza;pasta" }, "pizza"],
    [{ amenity: "restaurant" }, "table"], [{ amenity: "fast_food" }, "quick"], [{ amenity: "pub", food: "yes" }, "table"],
    [{ amenity: "pub" }, null], [{ amenity: "bar" }, null], [{ shop: "books" }, null], [{ shop: "supermarket" }, null]];
  for (const [tags, want] of cases) assert.equal(groupOf(tags), want, JSON.stringify(tags));
});

test("the clock picks the meal", () => {
  assert.deepEqual([[3], [8], [10, 29], [10, 30], [15], [16], [23]].map((t) => mealAt(when(1, ...t))),
    ["dinner", "breakfast", "breakfast", "lunch", "lunch", "dinner", "dinner"]);
  assert.equal(timeFor("dinner", when(1, 9)).getHours(), 18);
  assert.equal(timeFor("breakfast", when(1, 9)).getHours(), 9);
});

test("opening hours", () => {
  const split = "Mo-Fr 08:00-14:00,17:00-22:00; Sa 10:00-23:00; Su off";
  const cases = [["24/7", when(1, 3), true], [split, when(1, 9), true], [split, when(1, 15), false], [split, when(6, 11), true],
    [split, when(7, 11), false], ["18:00-02:00", when(2, 1), true], ["18:00-02:00", when(2, 2), false],
    ["Fr 18:00-02:00", when(6, 1), true], ["Fr 18:00-02:00", when(5, 1), false], ["Fr-Mo 09:00-17:00", when(7, 10), true],
    ["Mo-Su 08:00-22:00; We off", when(3, 10), false], ["Mo-Su,PH 08:00-22:00", when(3, 10), true],
    ["Mo-Su 08:00-22:00; PH off", when(3, 10), true], ["", when(1, 9), null], ["sunrise-sunset", when(1, 9), null],
    ["Mo-Fr 08:00+", when(1, 9), null], ["Apr-Oct 08:00-20:00", when(1, 9), null]];
  for (const [text, t, want] of cases) assert.equal(openAt(text, t), want, `${text} at ${t}`);
});

test("closed places drop out; unknown hours stay in", () => {
  const cafe = { group: "cafe", cuisine: "", hours: "" }, diner = { group: "table", cuisine: "", hours: "Mo-Su 07:00-22:00" };
  assert.ok(suits(cafe, "breakfast", when(1, 8)) && suits(cafe, "lunch", when(1, 12)));
  assert.ok(!suits(cafe, "dinner", when(1, 19)));
  assert.ok(suits(diner, "breakfast", when(1, 8)) && !suits({ ...diner, hours: "" }, "breakfast", when(1, 8)));
  assert.ok(!suits({ ...diner, hours: "Mo-Su 11:00-15:00" }, "dinner", when(1, 12)));
});
