# Deedwalk

A location board game: roll every 3 hours, walk to the real shop you land on, collect it. Plain web files, no build step, no server, no accounts.

- Run: `npm start`, then open http://localhost:8080. Location works there and on https addresses only.
- Check: `npm run check` (rules, map reading, then a phone-sized browser). Needs Node 22 and Playwright. Screenshots go to `output/shots/`.
- Preview: `npm run preview` writes `output/preview.html`, one file that only plays the pretend town.
- Publish: GitHub Pages serves the `main` branch, so merging to `main` puts it live. Any https host works too.

Rules live in `js/game.js`, place search in `js/places.js`, the screen in `js/app.js`, drawings in `js/art.js`. Keep rules out of `app.js` so they stay testable.

Read before working: [product](docs/PRODUCT.md), [design](docs/DESIGN.md), [security](docs/SECURITY.md), [lessons](tasks/lessons.md). Verify with the `verify-deedwalk` skill.

## Only the owner decides
Publishing or merging; spending money or adding a paid service (including Google Places); collecting any new personal data, accounts or a server; deleting data; changing what the game is for; changing the 3-hour wait or how close counts; the final name. How the walk feels outdoors needs a person.
