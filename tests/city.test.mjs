import test from "node:test";
import assert from "node:assert/strict";
import { planCity } from "../js/city.js";
import { SIZES, layout } from "../js/boards.js";

test("every space has a shop beside it, and nothing stands on the road", () => {
  const count = {};
  for (const size of Object.keys(SIZES)) for (const seed of [0, 1, 2, 3]) {
    const plan = planCity({ ...layout(size, seed), size }, seed + 1);
    const road = plan.roads.flat(), gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const clear = (p) => Math.min(...road.map((r) => gap(r, p)));
    assert.equal(plan.shops.length, plan.spots.length);
    for (const s of plan.shops) {
      assert.ok(gap(s.at, plan.spots[s.spot]) < 5, "the shop is next to its space");
      assert.ok(clear(s.at) > 2, `${size} ${seed}: shop ${s.spot} is on the road (${clear(s.at).toFixed(1)})`);
      for (const o of plan.shops) if (o !== s) assert.ok(gap(o.at, s.at) > 2.2, `${size} ${seed}: shops ${s.spot} and ${o.spot} overlap (${gap(o.at, s.at).toFixed(1)})`);
    }
    for (const b of plan.buildings) assert.ok(clear(b.at) > 3.5);
    count[size] = Math.max(...plan.buildings.map((b) => b.floors));
  }
  assert.ok(count.village < count.town && count.town < count.city, "bigger places have taller buildings");
});
