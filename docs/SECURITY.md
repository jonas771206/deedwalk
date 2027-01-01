# Security and privacy

**Protect:** where the player is and has been.

- Exact location is used on the phone only. It is never saved or sent.
- Building a board sends the location rounded to 3 decimals (about 100 m) to overpass-api.de, which also sees the IP address. The first screen says so.
- Tapping Directions opens Google Maps with the destination.
- The list of places eaten at shows where someone has been. It stays in this browser only.
- `localStorage` holds the board (its centre rounded to about 100 m), collected places with meals and times, and coins. Anyone using that browser can read it.
- Place names come from a public map that anyone can edit. Always pass them through `esc()`. The content policy in `index.html` blocks outside scripts and any connection except the map service.

**Not a concern yet:** cheating. Changing the phone's clock or faking GPS works, because there is no server. Fix this before players compete or prizes exist.

**Never add without the owner's yes:** tracking, ads, a location history, sending exact location, keys in the page.
