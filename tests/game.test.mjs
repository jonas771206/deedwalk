import test from "node:test";
import assert from "node:assert/strict";
import * as g from "../js/game.js";
import { SIZES, layout, sizeFor } from "../js/boards.js";
import { demoTown, DEMO_START, stepToward } from "../js/demo.js";

const HOUR = 3600e3, T = new Date(2026, 5, 1, 12, 30).getTime(), NOON = new Date(T);
const board = (size = "town", places) => {
  const t = demoTown(size);
  return g.makeBoard({ ...t, places: places || t.places, center: DEMO_START, now: T, random: () => 0.5 });
};
const all = (b) => new Set(b.spots.flatMap((s, i) => (s.place ? [i] : [])));
const at = (p, north = 0, accuracy = 10) => ({ lat: p.lat + north / 111195, lon: p.lon, accuracy });
const onTarget = (size) => { const b = board(size); return { ...g.newGame(b), target: [...all(b)][0], lastRoll: T }; };

test("bigger cities get bigger boards with more side streets", () => {
  const boards = ["village", "town", "city"].map((s) => board(s));
  assert.deepEqual(boards.map((b) => b.size), ["village", "town", "city"]);
  assert.deepEqual(boards.map((b) => b.spots.length), [14, 23, 33]);
  assert.deepEqual(boards.map((b) => b.spots.filter((s) => s.next.length > 1).length), [0, 1, 2]);
  for (const b of boards) assert.equal(g.placesOn(b).length, SIZES[b.size].food);
});

test("size follows population and food places, but never outgrows the places", () => {
  assert.equal(sizeFor({ population: 0, count: 200 }), "city");
  assert.equal(sizeFor({ population: 5e6, count: 40 }), "city");
  assert.equal(sizeFor({ population: 5e6, count: 22 }), "town");
  assert.equal(sizeFor({ population: 5e6, count: 8 }), "village");
  assert.equal(sizeFor({ population: 500, count: 25 }), "village");
});

test("every space fits on the map, clear of the others, and leads back to start", () => {
  for (const size of Object.keys(SIZES)) for (const seed of [0, 1, 2, 3]) {
    const { spots, w, h } = layout(size, seed);
    spots.forEach((a, i) => {
      assert.ok(a.x > 24 && a.y > 24 && a.x < w - 24 && a.y < h - 24, `${size} ${i} on the map`);
      spots.forEach((b, j) => j > i && assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 42, `${size} ${i} and ${j} overlap`));
      let at = i, n = 0;
      do at = spots[at].next.at(-1); while (at !== 0 && ++n < 99);
      assert.equal(at, 0);
    });
  }
});

test("a short list keeps every place and turns gaps into wheel spaces", () => {
  for (const n of [6, 7, 9, 10]) {
    const b = board("village", demoTown("village").places.slice(0, n));
    assert.equal(new Set(g.placesOn(b).map((p) => p.id)).size, n);
    assert.ok(b.spots.every((s) => s.type !== "food" || s.place));
  }
});

test("one turn every 3 hours, to the millisecond, by dice or by wheel", () => {
  const b = board("village"), good = all(b);
  const rolled = g.roll(g.newGame(b), T, good, 2).state;
  const spun = g.spin(g.newGame(b), T, [...good], 0);
  for (const s of [rolled, spun]) {
    assert.notEqual(s.target, null);
    assert.equal(g.roll(s, T + 3 * HOUR - 1, good, 1).state, s);
    assert.equal(g.spin(s, T + 3 * HOUR - 1, [...good], 1), s);
    assert.notEqual(g.roll(s, T + 3 * HOUR, good, 1).state, s);
  }
});

test("a new board and an old save both keep the wait", () => {
  const s = onTarget("village");
  assert.equal(g.waitLeft(g.replaceBoard(s, board("city")), T + HOUR), 2 * HOUR);
  const old = g.upgrade({ v: 1, lastRoll: T, score: 300, deeds: [{ id: "a", group: "meals" }, { id: "b", group: "shops" }] });
  assert.equal(g.waitLeft(old, T + HOUR), 2 * HOUR);
  assert.deepEqual(old.deeds.map((d) => d.id), ["a"]);
  assert.equal(g.waitLeft(s, T - 100 * HOUR), 3 * HOUR, "moving the clock back adds nothing");
});

test("the walk hops over places that don't fit the meal", () => {
  const b = board("village"), good = all(b);
  good.delete(1); good.delete(2);
  const r = g.roll(g.newGame(b), T, good, 1);
  assert.deepEqual(r.path, [1, 2, 3]);
  assert.equal(r.state.target, 3);
});

test("the road splits: you pick, then keep walking", () => {
  const b = board("town"), good = all(b);
  const r = g.roll({ ...g.newGame(b), pos: 2 }, T, good, 4);
  assert.equal(r.state.phase, "fork");
  assert.deepEqual([r.state.pos, r.state.steps], [4, 2]);
  assert.equal(g.takeRoad(r.state, 9, good).state, r.state, "only real roads");
  assert.equal(g.takeRoad(r.state, 19, good).state.target, 20);
  assert.equal(g.takeRoad(r.state, 5, good).state.phase, "wheel");
});

test("special spaces still end with somewhere to eat", () => {
  const b = board("village"), good = all(b);
  const w = g.roll({ ...g.newGame(b), pos: 4 }, T, good, 1).state;
  assert.equal(w.phase, "wheel");
  assert.ok(g.targetPlace(g.spin(w, T, [...good], 3)));
  const c = g.roll({ ...g.newGame(b), pos: 9 }, T, good, 1).state;
  assert.equal(c.phase, "choose");
  assert.equal(g.choose(c, 0, good), c);
  assert.equal(g.choose(c, 3, good).target, 3);
  const lap = g.roll({ ...g.newGame(b), pos: 13 }, T, good, 2).state;
  assert.equal(lap.coins, g.START_COINS + g.LAP_COINS);
});

test("swapping costs coins, is free when closed, and never offers the same place", () => {
  const s = onTarget("village"), good = all(s.board);
  const x = g.swap(s, good);
  assert.equal(x.coins, s.coins - g.SWAP_COST);
  assert.equal(x.phase, "wheel");
  for (let i = 0; i < 30; i++) assert.ok(!g.wheelFor(x, good).includes(s.target));
  assert.equal(g.spin(x, T + 1, g.wheelFor(x, good)).lastRoll, T, "the free spin does not restart the wait");
  assert.equal(g.swap({ ...s, coins: 4 }, good).coins, 4);
  assert.equal(g.swap({ ...s, coins: 0 }, good, true).phase, "wheel");
});

test("the wheel shows up to 8 different places, new ones first", () => {
  const b = board("city"), good = all(b), ids = [...good];
  const s = { ...g.newGame(b), deeds: ids.slice(0, 20).map((i) => ({ id: b.spots[i].place.id })) };
  const w = g.wheelFor(s, good);
  assert.equal(new Set(w).size, 8);
  assert.equal(w.filter((i) => ids.indexOf(i) >= 20).length, 7);
});

test("collecting needs you within 40 m and a sure location", () => {
  const s = onTarget(), p = g.targetPlace(s);
  assert.equal(g.checkIn(s, at(p, 45)).why, "far");
  assert.equal(g.checkIn(s, at(p, 0, 400)).why, "fuzzy");
  assert.equal(g.checkIn(s, { lat: p.lat, lon: p.lon }).why, "fuzzy");
  assert.equal(g.checkIn(s, null).why, "unknown");
  assert.equal(g.collect(s, at(p, 45), T, "lunch"), s);
  const c = g.collect(s, at(p, 35), T, "lunch");
  assert.ok(g.owns(c, p.id));
  assert.equal(c.coins, s.coins + g.NEW_COINS);
  assert.equal(g.collect(c, at(p), T, "lunch"), c, "cannot collect twice");
  const back = g.collect({ ...c, target: s.target }, at(p), T, "lunch");
  assert.equal(back.deeds.length, 1);
  assert.equal(back.coins, c.coins + g.AGAIN_COINS);
});

test("a large place is measured from its edge", () => {
  const p = { lat: 0, lon: 0, box: [-0.001, -0.001, 0.001, 0.001] };
  assert.ok(Math.abs(g.distanceTo({ lat: 0.0012, lon: 0 }, p) - 22) < 1);
  assert.equal(g.distanceTo({ lat: 0.0005, lon: 0 }, p), 0);
});

test("finishing a food type pays once", () => {
  const b = board(), idx = b.spots.flatMap((s, i) => (s.place?.group === "pizza" ? [i] : []));
  let s = g.newGame(b);
  for (const i of idx) s = g.collect({ ...s, target: i }, at(b.spots[i].place), T, "lunch");
  assert.deepEqual(s.sets, ["pizza"]);
  assert.equal(s.coins, g.START_COINS + idx.length * g.NEW_COINS + g.SET_COINS);
});

test("every demo board can serve every meal", () => {
  for (const size of Object.keys(SIZES)) for (const meal of ["breakfast", "lunch", "dinner"])
    assert.ok(g.playable(board(size), meal, NOON).size >= 3, `${size} ${meal}`);
});

test("the dice are fair and pretend walking arrives", () => {
  const seen = Array.from({ length: 6000 }, () => g.randomBelow(6));
  for (let n = 0; n < 6; n++) assert.ok(Math.abs(seen.filter((x) => x === n).length - 1000) < 200);
  const p = demoTown("town").places[6];
  let h = DEMO_START;
  for (let i = 0; i < 10; i++) h = stepToward(h, p);
  assert.ok(g.metres(h, p) < 1);
});
