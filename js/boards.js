// Board shapes. A bigger city gets a bigger island with more side streets.
// Each route is a curve through a few points; spaces are spread evenly along it.

export const SIZES = {
  village: { name: "Village", size: [360, 380], main: 14, food: 11,
    loop: [[180, 322], [70, 300], [52, 190], [95, 72], [190, 92], [290, 66], [312, 180], [290, 300]],
    sides: [], special: { 5: "wheel", 10: "choice" } },
  town: { name: "Town", size: [360, 500], main: 19, food: 19,
    loop: [[180, 446], [62, 430], [46, 320], [92, 228], [48, 128], [110, 52], [216, 76], [306, 50], [316, 168], [262, 256], [318, 350], [296, 440]],
    sides: [{ from: 4, to: 14, count: 4, via: [[140, 262], [182, 300], [226, 300]] }],
    special: { 6: "wheel", 10: "choice", 16: "wheel" } },
  city: { name: "City", size: [360, 660], main: 25, food: 27,
    loop: [[180, 608], [66, 596], [44, 490], [92, 404], [46, 310], [88, 214], [44, 120], [108, 48], [212, 74], [310, 48], [318, 158], [268, 248], [318, 340], [272, 430], [318, 520], [290, 600]],
    sides: [{ from: 4, to: 21, count: 4, via: [[140, 456], [182, 498], [228, 470]] },
      { from: 10, to: 17, count: 4, via: [[98, 116], [150, 172], [206, 178]] }],
    special: { 3: "wheel", 7: "choice", 12: "wheel", 15: "choice", 23: "wheel" } },
};

const curve = (p0, p1, p2, p3, t) => [0, 1].map((k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t +
  (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t ** 3));

function trace(points, closed) {
  const n = points.length, out = [];
  const at = (i) => closed ? points[(i + n) % n] : points[Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < (closed ? n : n - 1); i++)
    for (let s = 0; s < 24; s++) out.push(curve(at(i - 1), at(i), at(i + 1), at(i + 2), s / 24));
  out.push(closed ? points[0] : points[n - 1]);
  return out;
}

const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// `count` points at equal steps; `ends` leaves room before the first and after the last.
function spread(line, count, ends) {
  const total = line.reduce((sum, p, i) => sum + (i ? gap(line[i - 1], p) : 0), 0);
  const step = total / (count + (ends ? 1 : 0));
  const out = [];
  let gone = 0, want = ends ? step : 0;
  for (let i = 1; i < line.length && out.length < count; i++) {
    const d = gap(line[i - 1], line[i]);
    while (want <= gone + d && out.length < count) {
      const f = (want - gone) / d;
      out.push([0, 1].map((k) => line[i - 1][k] + (line[i][k] - line[i - 1][k]) * f));
      want += step;
    }
    gone += d;
  }
  return out;
}

// Same city, same island: its name decides which way round the map is drawn.
export function seedOf(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return h >>> 0;
}

export function layout(size, seed) {
  const plan = SIZES[size], [w, h] = plan.size;
  const turn = ([x, y]) => [seed & 1 ? w - x : x, seed & 2 ? h - y : y];
  const round = ([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
  const loop = trace(plan.loop.map(turn), true);
  const spots = spread(loop, plan.main, false).map(([x, y], i) =>
    ({ x, y, next: [(i + 1) % plan.main], type: i === 0 ? "start" : plan.special[i] || "food" }));
  const roads = [loop.map(round)];
  for (const side of plan.sides) {
    const a = spots[side.from], b = spots[side.to];
    const line = trace([[a.x, a.y], ...side.via.map(turn), [b.x, b.y]], false);
    const first = spots.length;
    spread(line, side.count, true).forEach(([x, y], i) => spots.push({ x, y, type: "food", side: true,
      next: [i === side.count - 1 ? side.to : first + i + 1] }));
    a.next.push(first);
    roads.push(line.map(round));
  }
  for (const s of spots) [s.x, s.y] = round([s.x, s.y]);
  return { w, h, spots, roads };
}

export function sizeFor({ population, count }) {
  const rank = Math.max(population >= 300000 ? 2 : population >= 30000 ? 1 : 0, count >= 90 ? 2 : count >= 30 ? 1 : 0);
  // Never pick a board with more food spaces than there are places to fill them.
  return ["village", "town", "city"].slice(0, rank + 1).reverse().find((s) => s === "village" || count >= SIZES[s].food);
}
