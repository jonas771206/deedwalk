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

const kinds = [{ amenity: "cafe" }, { amenity: "restaurant" }, { amenity: "fast_food" }, { amenity: "bar" }, { shop: "supermarket" }, { shop: "books" }];
const elements = [{ type: "area", id: 1, tags: { name: "Testville", admin_level: "8" } },
  ...Array.from({ length: 30 }, (_, i) => ({ type: "node", id: i, lat: 40.704 + i * 2e-4, lon: -73.99,
    tags: { ...kinds[i % 6], name: i === 0 ? "<img src=x onerror=window.hacked=1>" : `The Very Long Named Establishment ${i}`, opening_hours: "Mo-Su 08:00-22:00" } }))];

async function phone({ size = { width: 390, height: 844 }, answer, permissions = ["geolocation"], motion = "reduce" } = {}) {
  const ctx = await browser.newContext({ viewport: size, permissions, geolocation: HOME, reducedMotion: motion });
  const page = await ctx.newPage();
  page.sent = [];
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/status of|ERR_FAILED/.test(m.text()) && page.errors.push(m.text()));
  await ctx.route(/^https:/, (r) => {
    page.sent.push(`${r.request().url()} ${decodeURIComponent(r.request().postData() || "")}`);
    return answer ? answer(r) : r.fulfill({ json: { elements }, headers: { "access-control-allow-origin": "*" } });
  });
  await page.clock.install({ time: new Date("2026-06-01T10:00:00Z") });
  await page.goto(url);
  return page;
}
const saved = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("deedwalk.v1"))?.state);
const fixDice = (p, a, b) => p.evaluate(([x, y]) => {
  let n = 0; crypto.getRandomValues = (arr) => { arr[0] = (n++ % 2 ? y : x) - 1; return arr; };
}, [a, b]);

async function check(name, play) {
  try { await play(); console.log(`ok    ${name}`); }
  catch (e) { bad++; console.log(`FAIL  ${name}\n      ${e.message.split("\n").slice(0, 6).join("\n      ")}`); }
}

run("build a board, roll, walk there, collect, wait 3 hours", async () => {
  const p = await phone();
  await p.screenshot({ path: `${shots}1-hello.png` });
  await p.click("#start");
  await p.waitForSelector(".board");
  assert.equal(await p.textContent("h1"), "Testville");
  assert.ok(!(await p.evaluate(() => localStorage["deedwalk.v1"])).includes("40.7001"), "the exact position is not saved");
  assert.ok(p.sent.every((s) => s.startsWith("https://overpass-api.de/")), "only the map service is contacted");
  assert.ok(!p.sent.join().includes("40.7001"), "the exact position is not sent");
  await fixDice(p, 1, 2);
  await p.click("#roll");
  await p.waitForSelector("#collect");
  const target = (await saved(p)).board.tiles[3].place;
  await p.waitForFunction(() => /km|\d m/.test(document.querySelector("#away").textContent));
  await p.click("#collect");
  await p.waitForSelector(".note.bad:not([hidden])");
  assert.match(await p.textContent("#note"), /Get within 40 m/);
  await p.screenshot({ path: `${shots}2-far.png`, fullPage: true });

  await p.context().setGeolocation({ latitude: target.lat, longitude: target.lon, accuracy: 300 });
  await p.clock.runFor(6000);
  await p.click("#collect");
  await p.waitForFunction(() => /Step outside/.test(document.querySelector("#note").textContent));
  assert.equal((await saved(p)).deeds.length, 0);

  await p.context().setGeolocation({ latitude: target.lat, longitude: target.lon, accuracy: 10 });
  await p.clock.runFor(6000);
  await p.click("#collect");
  await p.waitForSelector(".deeds");
  assert.equal((await saved(p)).deeds[0].id, target.id);
  await p.screenshot({ path: `${shots}3-collected.png`, fullPage: true });

  assert.ok(await p.isHidden("#roll"));
  await p.reload();
  await p.waitForSelector(".board");
  assert.ok(await p.isHidden("#roll"), "reloading does not give a new roll");
  await p.clock.runFor(3 * HOUR);
  await p.waitForSelector("#roll:not([hidden])");
  assert.equal(await p.evaluate(() => window.hacked), undefined);
  assert.deepEqual(p.errors, []);
});

run("a new board keeps places and the wait", async () => {
  const p = await phone();
  await p.click("#start"); await p.waitForSelector(".board");
  await fixDice(p, 1, 2); await p.click("#roll"); await p.waitForSelector("#collect");
  await p.click("#again"); await p.click('dialog button[value="yes"]');
  await p.waitForFunction(() => !document.querySelector("#collect"));
  assert.ok(await p.isHidden("#roll"));
});

run("your choice lets you pick a place", async () => {
  const p = await phone();
  await p.click("#start"); await p.waitForSelector(".board");
  await p.evaluate(() => { const v = JSON.parse(localStorage["deedwalk.v1"]); v.state.pos = 12; localStorage["deedwalk.v1"] = JSON.stringify(v); });
  await p.reload(); await p.waitForSelector(".board");
  await fixDice(p, 3, 3); await p.click("#roll");
  await p.waitForSelector(".tile.pick");
  await p.click('[data-tile="8"]');
  await p.waitForSelector("#collect");
  assert.equal((await saved(p)).target, 8);
});

run("clear messages when location or the map fails", async () => {
  const no = await phone({ permissions: [] });
  await no.click("#start");
  await no.waitForSelector(".error");
  assert.match(await no.textContent(".error"), /Location is turned off/);
  const busy = await phone({ answer: (r) => r.fulfill({ status: 429, headers: { "access-control-allow-origin": "*" } }) });
  await busy.click("#start");
  await busy.waitForSelector(".error");
  assert.match(await busy.textContent(".error"), /busy/);
});

run("the pretend town plays through, with movement on", async () => {
  const p = await phone({ motion: "no-preference" });
  await p.click("#demo"); await p.waitForSelector(".board");
  await fixDice(p, 1, 1); await p.click("#roll");
  await p.clock.runFor(5000);
  await p.waitForSelector("#collect");
  for (let i = 0; i < 6; i++) await p.click("#walk");
  assert.match(await p.textContent("#away"), /You're here/);
  await p.click("#collect"); await p.waitForSelector(".deeds");
  await p.click("#skip"); await p.waitForSelector("#roll:not([hidden])");
  assert.deepEqual(p.sent, [], "nothing leaves the phone");
  assert.equal(await saved(p), undefined, "the real game is untouched");
  assert.deepEqual(p.errors, []);
});

run("fits small phones and desktops", async () => {
  for (const [width, height] of [[320, 568], [360, 640], [1280, 860]]) {
    const p = await phone({ size: { width, height } });
    const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    assert.ok(await fits(), `hello ${width}`);
    await p.click("#start"); await p.waitForSelector(".board");
    await fixDice(p, 1, 2); await p.click("#roll"); await p.waitForSelector("#collect");
    assert.ok(await fits(), `game ${width}`);
    const inside = await p.evaluate(() => { const m = document.querySelector(".middle"); return m.scrollHeight <= m.clientHeight + 1; });
    assert.ok(inside, `board middle ${width}`);
    await p.screenshot({ path: `${shots}4-${width}.png`, fullPage: true });
  }
});

await Promise.all(running);
await browser.close();
server.close();
console.log(bad ? `${bad} browser check(s) failed` : "All browser checks passed");
process.exit(bad ? 1 : 0);
