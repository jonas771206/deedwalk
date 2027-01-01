import test from "node:test";
import assert from "node:assert/strict";
import { buildQuery, readAnswer, findPlaces } from "../js/places.js";

const here = { lat: 51.501234, lon: -0.141987 };
const node = (id, tags, lat = 51.5, lon = -0.14) => ({ type: "node", id, lat, lon, tags });
const cafes = (n) => Array.from({ length: n }, (_, i) => node(i, { name: `Cafe ${i}`, amenity: "cafe" }));
const reply = (elements, extra = {}) => ({ ok: true, json: async () => ({ elements, ...extra }) });

test("only a rounded position is sent", () => {
  const q = buildQuery(here, 1000);
  assert.ok(q.includes("51.501,-0.142"));
  assert.ok(!q.includes("51.5012") && !q.includes("0.14198"));
});

test("the answer becomes a city and tidy places", () => {
  const r = readAnswer({ elements: [
    { type: "area", id: 1, tags: { name: "County", admin_level: "6" } },
    { type: "area", id: 2, tags: { name: "Town", admin_level: "8", population: "41000" } },
    node(1, { name: "Chain", amenity: "fast_food" }, 51.6),
    node(2, { name: "chain", amenity: "fast_food" }, 51.501),
    node(3, { amenity: "cafe" }), node(4, { name: "Books", shop: "books" }),
    { type: "way", id: 5, tags: { name: "Food hall", amenity: "food_court" },
      bounds: { minlat: 51, maxlat: 52, minlon: 0, maxlon: 1 } },
  ] }, here);
  assert.deepEqual([r.city, r.population], ["Town", 41000]);
  assert.deepEqual(r.places.map((p) => p.id), ["node/2", "way/5"]);
  assert.deepEqual(r.places[1].box, [51, 0, 52, 1]);
  assert.equal(r.places[1].lat, 51.5);
});

test("it looks further out only when it has to", async () => {
  let calls = 0;
  assert.equal((await findPlaces(here, async () => (calls++, reply(cafes(35))))).places.length, 35);
  assert.equal(calls, 1);
  calls = 0;
  assert.equal((await findPlaces(here, async () => reply(cafes(++calls * 4)))).places.length, 12);
  assert.equal(calls, 3);
});

test("failures say what went wrong", async () => {
  const why = (f) => findPlaces(here, f).then(() => "ok", (e) => e.message);
  assert.equal(await why(async () => ({ ok: false, status: 429 })), "busy");
  assert.equal(await why(async () => { throw new TypeError("offline"); }), "down");
  assert.equal(await why(async () => reply(cafes(2))), "empty");
  assert.equal(await why(async () => reply([], { remark: "timed out" })), "busy");
});
