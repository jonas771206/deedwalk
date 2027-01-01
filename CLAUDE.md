# Deedwalk

"What should we eat?" as a party board game: roll the dice or spin a wheel every 3 hours, go to the real place it picks, collect it. Plain web files, no build step, no server, no accounts.

- Run: `npm start`, then open http://localhost:8080. Location works there and on https addresses only.
- Check: `npm run check` (rules, map reading, then a phone-sized browser). Needs Node 22 and Playwright. Screenshots go to `output/shots/`.
- Preview: `npm run preview` writes `output/preview.html`, one file that only plays pretend places.
- Publish: GitHub Pages serves the `main` branch, so merging to `main` puts it live. Any https host works too.

Turn and coin rules are in `js/game.js`, meals and opening hours in `js/food.js`, board shapes in `js/boards.js`, place search in `js/places.js`, the screen in `js/app.js`, flat drawings in `js/art.js`, the 3D city in `js/city.js`. Keep rules out of `app.js` so they stay testable.

`vendor/three.js` is three.js 0.187.0 (MIT), trimmed with esbuild to the parts `js/city.js` uses and exposed as `window.THREE`. If you need another part, bundle it again from the npm package with that export added. It loads only when the 3D view is shown.

Games are saved on players' phones under `deedwalk.v2`. If the saved shape changes, convert old saves and never reset the 3-hour wait.

Read before working: [product](docs/PRODUCT.md), [design](docs/DESIGN.md), [security](docs/SECURITY.md), [lessons](tasks/lessons.md). Verify with the `verify-deedwalk` skill.

## Only the owner decides
Publishing or merging; spending money or adding a paid service (including Google Places); collecting any new personal data, accounts or a server; deleting data; changing what the game is for; changing the 3-hour wait or how close counts; the final name. How the walk feels outdoors needs a person.
