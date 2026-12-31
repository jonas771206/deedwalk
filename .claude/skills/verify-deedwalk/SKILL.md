---
name: verify-deedwalk
description: Use after any change to Deedwalk, before saying it works or opening a pull request.
---
1. Run `npm run check`. Fix what it finds and run it again.
2. Look at every picture in `output/shots/`: cut-off text, overlaps, unclear state, a crowded board middle.
3. Run `npm start` and play the changed part in a browser as a player would. "Try a pretend town" needs no location.
4. If place search changed, ask the real map service once for a busy city and once for a small town.
5. After three failed tries at one problem, stop and report what was tried. Never weaken a test to pass.
6. Report what changed, the evidence, and what was not checked. Real GPS on a real phone outdoors always needs a person.
