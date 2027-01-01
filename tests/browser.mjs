// Plays the real page in a phone-sized browser, with a fake location and fake map answers.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { serve } from "../scripts/serve.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");

const shots = fileURLToPath(new URL("../output/shots/", import.meta.url));
await mkdir(shots, { recursive: true });
const server = await serve(0);
const url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch();
const HOME = { latitude: 40.70012, longitude: -73.99034, accuracy: 10 };
const HOUR = 3600e3;
let bad = 0;
const running = [];
const run = (name, play) => running.push(check(name, play)); // each scenario has its own browser profile

const kinds = [{ amenity: "cafe", opening_hours: "24/7" }, { amenity: "restaurant", cuisine: "ramen" }, { amenity: "fast_food", cuisine: "burger" },
  { amenity: "restaurant", cuisine: "pizza" }, { amenity: "fast_food" }, { amenity: "restaurant", opening_hours: "Mo-Su 00:00-23:59" }];
const elementsFor = (n, population) => [{ type: "area", id: 1, tags: { name: "Testville", admin_level: "8", population } },
  ...Array.from({ length: n }, (_, i) => ({ type: "node", id: i, lat: 40.704 + i * 2e-4, lon: -73.99,
    tags: { ...kinds[i % 6], name: i === 0 ? "<img src=x onerror=window.hacked=1>" : i % 7 === 2 ? `老張牛肉麵館子第${i}號店鋪` : `${i} Very Long Named Eating House` } }))];

async function phone({ places = 11, people = "900", at = "2026-06-01T12:30:00", size = { width: 390, height: 844 }, answer, permissions = ["geolocation"], motion = "reduce", view = "flat" } = {}) {
  const ctx = await browser.newContext({ viewport: size, timezoneId: "UTC", permissions, geolocation: HOME, reducedMotion: motion });
  if (view === "flat") await ctx.addInitScript(() => localStorage.setItem("deedwalk.view", "flat"));
  const page = await ctx.newPage();
  page.sent = [];
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/status of|ERR_FAILED/.test(m.text()) && page.errors.push(m.text()));
  await ctx.route(/^https:/, (r) => {
    page.sent.push(`${r.request().url()} ${decodeURIComponent(r.request().postData() || "")}`);
    return answer ? answer(r) : r.fulfill({ json: { elements: elementsFor(places, people) }, headers: { "access-control-allow-origin": "*" } });
  });
  await page.clock.install({ time: new Date(`${at}Z`) });
  await page.goto(url);
  return page;
}
const saved = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("deedwalk.v2"))?.state);
// The next random picks: 0 is the first choice, so a die shows pick + 1.
const fix = (p, ...picks) => p.evaluate((list) => {
  let n = 0; crypto.getRandomValues = (arr) => { arr[0] = list[n++ % list.length]; return arr; };
}, picks);
const start = async (p) => { await p.click("#start"); await p.waitForSelector("#map"); };
const edit = async (p, change) => {
  await p.evaluate((c) => { const v = JSON.parse(localStorage["deedwalk.v2"]); Object.assign(v.state, c); localStorage["deedwalk.v2"] = JSON.stringify(v); }, change);
  await p.reload(); await p.waitForSelector("#map");
};
// Which slice is really under the pointer, and does it carry the name in the title?
const pointerAgrees = (p) => p.evaluate(() => {
  const r = document.querySelector("#ask svg").getBoundingClientRect(), disc = document.querySelector("#disc");
  const slice = document.elementsFromPoint(r.left + r.width / 2 + 3, r.top + r.height * 0.3).find((e) => e.tagName === "path" && disc.contains(e));
  const label = slice.nextElementSibling.textContent.replace("…", "");
  return document.querySelector("#ask-title").textContent.startsWith(label);
});
const go = (p, t, accuracy = 10) => p.context().setGeolocation({ latitude: t.lat, longitude: t.lon, accuracy }).then(() => p.clock.runFor(6000));

async function check(name, play) {
  try { await play(); console.log(`ok    ${name}`); }
  catch (e) { bad++; console.log(`FAIL  ${name}\n      ${e.message.split("\n").slice(0, 6).join("\n      ")}`); }
}

run("build a board, roll, walk there, collect, wait 3 hours", async () => {
  const p = await phone();
  await p.screenshot({ path: `${shots}1-hello.png` });
  await start(p);
  assert.equal(await p.textContent("h1"), "Testville");
  assert.ok(p.sent.every((s) => s.startsWith("https://overpass-api.de/")), "only the map service is contacted");
  const kept = await p.evaluate(() => localStorage["deedwalk.v2"]);
  assert.ok(!(p.sent.join() + kept).includes("40.7001"), "the exact position is not sent or saved");
  await p.screenshot({ path: `${shots}2-ready.png`, fullPage: true });
  await fix(p, 1);
  await p.click("#roll");
  await p.waitForSelector("#collect");
  const target = (await saved(p)).board.spots[2].place;
  await p.waitForFunction(() => /km|\d m/.test(document.querySelector("#away").textContent));
  await p.click("#collect");
  await p.waitForSelector(".note.bad:not([hidden])");
  assert.match(await p.textContent("#note"), /Get within 40 m/);
  await p.screenshot({ path: `${shots}3-target.png`, fullPage: true });

  await go(p, target, 300);
  await p.click("#collect");
  await p.waitForFunction(() => /Step outside/.test(document.querySelector("#note").textContent));
  assert.equal((await saved(p)).deeds.length, 0);

  await go(p, target);
  await p.click("#collect");
  await p.waitForSelector(".deeds");
  const s = await saved(p);
  assert.deepEqual([s.deeds[0].id, s.deeds[0].meal, s.coins], [target.id, "lunch", 20]);
  await p.screenshot({ path: `${shots}4-collected.png`, fullPage: true });

  await p.reload();
  await p.waitForSelector("#map");
  assert.equal(await p.locator("#roll, #wheel").count(), 0, "reloading does not give a new turn");
  await p.clock.runFor(3 * HOUR);
  await p.waitForSelector("#roll");
  assert.equal(await p.evaluate(() => window.hacked), undefined);
  assert.deepEqual(p.errors, []);
});

run("the wheel picks a place, and a swap costs coins", async () => {
  const p = await phone();
  await start(p);
  await p.click("#wheel");
  await p.waitForSelector("#disc");
  const longest = await p.evaluate(() => Math.max(...[...document.querySelectorAll("#disc text")].map((t) => t.getComputedTextLength())));
  assert.ok(longest <= 76, `labels clear the hub (${longest})`);
  await p.screenshot({ path: `${shots}5-wheel.png` });
  await p.click("#shut");
  assert.equal((await saved(p)).lastRoll, null, "only looking does not spend the turn");
  await p.click("#wheel"); await p.click("#spin");
  await p.waitForSelector("#shut:not([hidden])");
  const named = await p.textContent("#ask-title");
  assert.ok(await pointerAgrees(p), "the pointer is on the place that was chosen");
  await p.click("#shut");
  const one = await saved(p);
  assert.equal(one.board.spots[one.target].place.name, named);
  await p.click("#swap"); await p.click("#spin"); await p.click("#shut");
  const two = await saved(p);
  assert.notEqual(two.target, one.target);
  assert.deepEqual([two.coins, two.lastRoll], [5, one.lastRoll]);
  assert.deepEqual(p.errors, []);
});

run("a big city has side streets, and you choose the road", async () => {
  const p = await phone({ places: 120, people: "900000" });
  await start(p);
  assert.equal(await p.locator(".spot").count(), 33);
  await edit(p, { pos: 2 });
  await fix(p, 3);
  await p.click("#roll");
  await p.waitForSelector("[data-way]");
  await p.screenshot({ path: `${shots}6-fork.png`, fullPage: true });
  await p.reload();
  await p.waitForSelector("[data-way]");
  await p.click("[data-way] >> nth=1");
  await p.waitForSelector("#collect");
  assert.ok((await saved(p)).board.spots[(await saved(p)).target].side);
});

run("your choice lets you pick from the map, by touch or keyboard", async () => {
  const p = await phone();
  await start(p);
  await edit(p, { pos: 9 });
  await fix(p, 0);
  await p.click("#roll");
  await p.waitForSelector(".spot.pick");
  await p.focus('[data-spot="8"]'); await p.keyboard.press("Enter");
  await p.waitForSelector("#collect");
  assert.equal((await saved(p)).target, 8);
});

run("the meal follows the clock and can be changed", async () => {
  const p = await phone({ at: "2026-06-01T08:00:00" });
  await start(p);
  assert.match(await p.textContent(".turn h2"), /breakfast/);
  const fits = () => p.evaluate(() => parseInt(document.querySelector(".turn .muted").textContent));
  const morning = await fits();
  await p.click('[data-meal="dinner"]');
  assert.match(await p.textContent(".turn h2"), /dinner/);
  assert.ok(morning < (await fits()), "breakfast has fewer places");
});

run("a game from the first version keeps its wait and food places", async () => {
  const p = await phone();
  await p.evaluate(() => { localStorage["deedwalk.v1"] = JSON.stringify({ state: { v: 1, lastRoll: Date.now() - 3600e3, score: 90,
    deeds: [{ id: "node/1", name: "Old Cafe", group: "sweet", city: "Here", at: Date.now() }, { id: "node/2", name: "Old Books", group: "shops", city: "Here", at: Date.now() }] } }); });
  await p.reload(); await start(p);
  assert.match(await p.textContent(".deeds"), /Old Cafe/);
  assert.ok(!/Old Books/.test(await p.textContent(".deeds")));
  assert.match(await p.textContent("#clock"), /^0[12]:/);
});

run("a new board keeps the wait", async () => {
  const p = await phone();
  await start(p); await fix(p, 1); await p.click("#roll"); await p.waitForSelector("#collect");
  await p.click("#again"); await p.click('dialog button[value="yes"]');
  await p.waitForFunction(() => !document.querySelector("#collect"));
  assert.equal(await p.locator("#roll, #wheel").count(), 0);
});

run("clear messages when location or the map fails", async () => {
  const no = await phone({ permissions: [] });
  await no.click("#start"); await no.waitForSelector(".error");
  assert.match(await no.textContent(".error"), /Location is turned off/);
  const busy = await phone({ answer: (r) => r.fulfill({ status: 429, headers: { "access-control-allow-origin": "*" } }) });
  await busy.click("#start"); await busy.waitForSelector(".error");
  assert.match(await busy.textContent(".error"), /busy/);
});

run("the pretend city plays through, with movement on", async () => {
  const p = await phone({ motion: "no-preference" });
  await p.click('[data-demo="city"]'); await p.waitForSelector("#map");
  await fix(p, 1); await p.click("#roll");
  for (let i = 0; i < 12 && !(await p.locator("#collect").count()); i++) await p.clock.runFor(500);
  for (let i = 0; i < 6; i++) await p.click("#walk");
  assert.match(await p.textContent("#away"), /You're here/);
  await p.click("#collect"); await p.waitForSelector(".deeds");
  await p.click("#skip"); await p.click("#wheel"); await p.click("#spin");
  await p.clock.runFor(4500);
  await p.waitForFunction(() => document.querySelector("#disc").getAnimations().length === 0);
  assert.ok(await pointerAgrees(p), "the pointer is on the place that was chosen");
  await p.screenshot({ path: `${shots}7-spun.png` });
  await p.click("#shut"); await p.waitForSelector("#collect");
  assert.deepEqual(p.sent, [], "nothing leaves the phone");
  assert.equal(await saved(p), undefined, "the real game is untouched");
  assert.deepEqual(p.errors, []);
});

const inCity = (p) => p.waitForFunction(() => document.querySelector("#city") && document.querySelector("#loading").hidden, null, { timeout: 60000 });
const settle = async (p) => { for (let i = 0; i < 8; i++) { await p.clock.runFor(500); } };

run("the 3D city opens, walks, and shows the shop", async () => {
  const p = await phone({ view: "3d", motion: "no-preference", places: 120, people: "900000" });
  await p.click("#start");
  await p.waitForSelector("#stage");
  await p.clock.runFor(200); await inCity(p); await settle(p);
  await p.screenshot({ path: `${shots}a-3d-start.png` });
  await fix(p, 1);
  await p.click("#roll");
  for (let i = 0; i < 24 && !(await p.locator("#collect").count()); i++) { await p.clock.runFor(250); if (i === 5) await p.screenshot({ path: `${shots}b-3d-walk.png` }); }
  await settle(p);
  assert.equal((await saved(p)).pos, 2);
  await p.screenshot({ path: `${shots}c-3d-shop.png` });
  await p.evaluate(() => { window.frames3d = 0; const raf = requestAnimationFrame; window.requestAnimationFrame = (f) => { window.frames3d++; return raf(f); }; });
  await settle(p); await settle(p);
  const drawn = await p.evaluate(() => window.frames3d);
  await settle(p);
  assert.equal(await p.evaluate(() => window.frames3d), drawn, "drawing stops when nothing moves");
  await p.click('[data-meal="dinner"]'); await settle(p);
  await p.screenshot({ path: `${shots}d-3d-dinner.png` });
  await p.click("#overview"); await settle(p);
  await p.screenshot({ path: `${shots}e-3d-map.png` });
  await p.click("#flat"); await p.waitForSelector("#map");
  assert.ok(p.sent.every((s) => s.startsWith("https://overpass-api.de/")), "3D loads nothing from outside");
  assert.deepEqual(p.errors, []);
});

run("in 3D, your choice is made by tapping a space", async () => {
  const p = await phone({ view: "3d" });
  await p.click("#start"); await p.waitForSelector("#stage");
  await p.evaluate(() => { const v = JSON.parse(localStorage["deedwalk.v2"]); v.state.pos = 9; localStorage["deedwalk.v2"] = JSON.stringify(v); });
  await p.reload(); await p.clock.runFor(200); await inCity(p); await settle(p);
  await fix(p, 0); await p.click("#roll"); await settle(p);
  assert.equal((await saved(p)).phase, "choose");
  const at = await p.evaluate(() => document.querySelector("#city").spotOnScreen(8));
  await p.mouse.click(at.x, at.y);
  await p.waitForSelector("#collect");
  assert.equal((await saved(p)).target, 8);
  assert.deepEqual(p.errors, []);
});

run("without 3D the flat map takes over", async () => {
  const p = await phone({ view: "3d" });
  await p.evaluate(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await p.click("#start"); await p.waitForSelector("#stage"); await p.clock.runFor(200);
  await p.waitForSelector("#map");
  await p.click("#roll"); await p.waitForSelector(".turn");
  assert.match(await p.textContent(".flat"), /can't show the 3D city/);
});

for (const [width, height] of [[320, 568], [360, 640], [1280, 860]]) run(`fits a ${width} px screen`, async () => {
  const p = await phone({ size: { width, height }, places: 40, people: "50000" });
  const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  await p.screenshot({ path: `${shots}8-hello-${width}.png` });
  assert.ok(await fits(), "opening screen");
  await start(p);
  await p.click("#wheel"); await p.waitForSelector("#disc");
  const wheelFits = await p.evaluate(() => { const r = document.querySelector("#ask").getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; });
  assert.ok(wheelFits, "wheel");
  await p.click("#spin"); await p.click("#shut"); await p.waitForSelector("#collect");
  assert.ok(await fits(), "game");
  await p.screenshot({ path: `${shots}9-${width}.png`, fullPage: true });
});

await Promise.all(running);
await browser.close();
server.close();
console.log(bad ? `${bad} browser check(s) failed` : "All browser checks passed");
process.exit(bad ? 1 : 0);
