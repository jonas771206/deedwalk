# Design

The board is a bright island with a winding road of chunky, pressable spaces. The player is a steamed bun. Collecting a place paints its space and gives it a star.

- Colours: street-sign blue ground, sea blue and grass for the map, white panels, yellow for the main action. The six food colours are only for food types.
- Type: Overpass, a typeface drawn from road signs, shipped in `fonts/`.
- Never show a state by colour alone: food types have icons, collected spaces have stars, sets have filled circles with a spoken label.
- The turn panel stays above the map on phones, because the answer to "what should we eat?" matters more than the map.
- Buttons at least 48 px high. Map spaces are about 40 px on phones, and each has a spoken name.
- Words: plain, sentence case. Errors say what happened and what to do next.
- Movement only answers a tap, and is off when the phone asks for reduced motion.
- Mario Party is a reference for structure only: winding paths, side roads, special spaces. Do not copy Nintendo's characters, boards, names, sounds or art.

## The 3D city
- The game opens with the camera flying down to just behind the bun. It follows each hop, and turns to the shop when the bun arrives.
- Every space has its own shop with the place's real name on the sign. Buildings grow from village to city. The light follows the meal, and windows glow at dinner.
- The camera must never sit inside a wall: it steps aside or climbs. Draw only while something moves, to spare the battery.
- The flat map stays. It is the version for screen readers and keyboards, and the fallback when a phone can't show 3D. Anything you can do in 3D must also work there.
- With reduced motion the camera jumps instead of flying.
