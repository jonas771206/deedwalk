// Packs the game into one file, output/preview.html, that only plays the pretend town.
import { readFile, writeFile, mkdir } from "node:fs/promises";
const file = (p) => new URL(`../${p}`, import.meta.url);
const text = (p) => readFile(file(p), "utf8");
const font = async (p) => `data:font/woff2;base64,${(await readFile(file(p))).toString("base64")}`;

let js = "";
for (const f of ["game", "places", "demo", "art", "app"])
  js += (await text(`js/${f}.js`)).replace(/^import [\s\S]*?;$/gm, "").replace(/^export /gm, "");
let css = await text("css/app.css");
css = css.replace("../fonts/overpass.woff2", await font("fonts/overpass.woff2")).replace(/@font-face\{[^}]*overpass-ext[^}]*\}\n/, "");
const about = "A location board game prototype, playing a made-up town. Roll the dice, walk to the shop you land on and collect it. A blue street-sign look with little striped storefronts around a square board. Similar to property-trading board games.";
const html = (await text("index.html"))
  .replace('<html lang="en">', '<html lang="en" data-only-demo>')
  .replace("<title>Deedwalk</title>", () => `<title>Deedwalk</title>\n<meta name="claude:search" content="${about}">`)
  .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\n/, "")
  .replace('<link rel="stylesheet" href="css/app.css">', () => `<style>${css}</style>`)
  .replace('<script type="module" src="js/app.js"></script>', () => `<script type="module">${js}</script>`);
await mkdir(file("output/"), { recursive: true });
await writeFile(file("output/preview.html"), html);
console.log(`output/preview.html, ${Math.round(html.length / 1024)} KB`);
