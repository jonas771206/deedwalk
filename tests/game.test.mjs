import test from "node:test";
import assert from "node:assert/strict";
import * as g from "../js/game.js";
import { demoTown, DEMO_START, stepToward } from "../js/demo.js";

const HOUR = 3600e3, T = 1e12;
const board = (places = demoTown().places) =>
  g.makeBoard({ places, city: "X", center: DEMO_START, now: T, random: () => 0.5 });
const at = (p, north = 0, accuracy = 10) => ({ lat: p.lat + north / 111195, lon: p.lon, accuracy });

test("a board has 24 tiles, 4 corners and 20 different places", () => {
  const b = board();
  assert.equal(b.tiles.length, 24);
  assert.deepEqual([0, 6, 12, 18].map((i) => b.tiles[i].type), ["start", "lucky", "rest", "choice"]);
  assert.equal(new Set(g.placesOn(b).map((p) => p.id)).size, 20);
});

test("a small town keeps all its places and fills the rest", () => {
  assert.equal(g.placesOn(board(demoTown().places.slice(0, 7))).length, 7);
});

test("one roll every 3 hours, to the millisecond", () => {
  const s = g.roll(g.newGame(board()), T, [1, 2]);
  assert.equal(s.pos, 3);
  assert.equal(g.roll(s, T + 3 * HOUR - 1, [1, 1]), s);
  assert.equal(g.roll(s, T + 3 * HOUR, [1, 1]).pos, 5);
});

test("a new board does not reset the wait, and keeps deeds and score", () => {
  let s = g.roll(g.newGame(board()), T, [1, 2]);
  s = g.collect(s, at(g.targetPlace(s)), T);
  const n = g.replaceBoard(s, board());
  assert.equal(g.waitLeft(n, T + HOUR), 2 * HOUR);
  assert.equal(n.deeds.length, 1);
  assert.equal(n.score, s.score);
});

test("moving the clock back never adds more than 3 hours", () => {
  const s = g.roll(g.newGame(board()), T, [1, 2]);
  assert.equal(g.waitLeft(s, T - 100 * HOUR), 3 * HOUR);
});

test("collecting needs you within 40 m", () => {
  const s = g.roll(g.newGame(board()), T, [1, 2]);
  const p = g.targetPlace(s);
  assert.equal(g.checkIn(s, at(p, 45)).why, "far");
  assert.equal(g.collect(s, at(p, 45), T), s);
  const c = g.collect(s, at(p, 35), T);
  assert.ok(g.owns(c, p.id));
  assert.equal(c.score, p.points);
  assert.equal(c.target, null);
  assert.equal(g.collect(c, at(p), T), c, "cannot collect twice");
});

test("a vague or missing location does not count", () => {
  const s = g.roll(g.newGame(board()), T, [1, 2]);
  const p = g.targetPlace(s);
  assert.equal(g.checkIn(s, at(p, 0, 400)).why, "fuzzy");
  assert.equal(g.checkIn(s, { lat: p.lat, lon: p.lon }).why, "fuzzy");
  assert.equal(g.checkIn(s, null).why, "unknown");
});

test("a big shop is measured from its edge", () => {
  const p = { lat: 0, lon: 0, box: [-0.001, -0.001, 0.001, 0.001] };
  assert.ok(Math.abs(g.distanceTo({ lat: 0.0012, lon: 0 }, p) - 22) < 1);
  assert.equal(g.distanceTo({ lat: 0.0005, lon: 0 }, p), 0);
});

test("owned places pay, passing start pays, corners do their job", () => {
  const s = g.newGame(board());
  const p = s.board.tiles[3].place;
  assert.equal(g.roll({ ...s, deeds: [{ id: p.id }] }, T, [1, 2]).score, p.points);
  assert.equal(g.roll({ ...s, pos: 20 }, T, [1, 3]).score, g.START_BONUS);
  assert.equal(g.roll(s, T, [3, 3]).score, g.LUCKY_BONUS);
  const c = g.roll({ ...s, pos: 12 }, T, [3, 3]);
  assert.ok(c.choosing);
  assert.equal(g.choose(c, 0), c);
  assert.equal(g.choose(c, 5).target, 5);
});

test("a full colour set pays its bonus once", () => {
  let s = g.newGame(board());
  const idx = s.board.tiles.flatMap((t, i) => (t.place?.group === "bars" ? [i] : []));
  for (const i of idx) s = g.collect({ ...s, target: i }, at(s.board.tiles[i].place), T);
  const sum = idx.reduce((n, i) => n + s.board.tiles[i].place.points, 0);
  assert.equal(s.score, sum + g.SET_BONUS);
  assert.deepEqual(s.sets, ["bars"]);
});

test("dice stay between 1 and 6", () => {
  const seen = new Set(Array.from({ length: 2000 }, g.rollDie));
  assert.deepEqual([...seen].sort(), [1, 2, 3, 4, 5, 6]);
});

test("pretend walking arrives", () => {
  const p = demoTown().places[6];
  let h = DEMO_START;
  for (let i = 0; i < 10; i++) h = stepToward(h, p);
  assert.ok(g.metres(h, p) < 1);
});
