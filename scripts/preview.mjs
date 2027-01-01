// Packs the game into one file, output/preview.html, that only plays the pretend town.
import { readFile, writeFile, mkdir } from "node:fs/promises";
const file = (p) => new URL(`../${p}`, import.meta.url);
const text = (p) => readFile(file(p), "utf8");
const font = async (p) => `data:font/woff2;base64,${(await readFile(file(p))).toString("base64")}`;

const three = (await text("vendor/three.js")).replace(/<\/script/gi, "<\\/script");
let js = "";
for (const f of ["food", "boards", "game", "places", "demo", "art", "city", "app"])
  js += (await text(`js/${f}.js`)).replace(/^import [\s\S]*?;$/gm, "").replace(/^export /gm, "");
let css = await text("css/app.css");
css = css.replace("../fonts/overpass.woff2", await font("fonts/overpass.woff2")).replace(/@font-face\{[^}]*overpass-ext[^}]*\}\n/, "");
const about = "A food-picking board game prototype with made-up restaurants. Choose breakfast, lunch or dinner, roll the dice around a winding island board or spin a wheel, then visit the place to collect it. A third-person 3D city with shops, towers and trees, where the player is a steamed bun; a flat map is there too. Boards come in village, town and city sizes.";
const html = (await text("index.html"))
  .replace('<html lang="en">', '<html lang="en" data-only-demo>')
  .replace("<title>Deedwalk</title>", () => `<title>Deedwalk</title>\n<meta name="claude:search" content="${about}">`)
  .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\n/, "")
  .replace('<link rel="stylesheet" href="css/app.css">', () => `<style>${css}</style>`)
  .replace('<script type="module" src="js/app.js"></script>', () => `<script>${three}</script>\n<script type="module">${js}</script>`);
await mkdir(file("output/"), { recursive: true });
await writeFile(file("output/preview.html"), html);
console.log(`output/preview.html, ${Math.round(html.length / 1024)} KB`);
