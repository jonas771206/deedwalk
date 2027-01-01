// The 3D city: builds a walkable town from a board and follows the player with a camera behind them.
// It only draws. Every rule stays in game.js, and the flat map in app.js does the same job without 3D.
import { GROUPS } from "./food.js";
import { space } from "./art.js";

let T = null; // three.js, loaded only when the 3D view is first shown

export async function loadThree() {
  if (!window.THREE) await new Promise((ok, no) => {
    const s = document.createElement("script");
    s.src = "vendor/three.js"; s.onload = ok; s.onerror = () => no(new Error("three.js did not load"));
    document.head.append(s);
  });
  T = window.THREE;
}

const UNIT = 0.1; // one map step in 3D units
const SKY = {
  breakfast: { sky: "#FFD9B0", sun: "#FFD29A", power: 2.4, fill: 1.9, lit: 0.15, from: [-34, 26, 20] },
  lunch: { sky: "#8FD3FF", sun: "#FFF6E0", power: 2.8, fill: 2.1, lit: 0, from: [22, 46, 26] },
  dinner: { sky: "#3A3F7D", sun: "#FF9E6B", power: 1.3, fill: 1.35, lit: 1, from: [34, 20, -12] },
};
const WALLS = ["#F4C7A1", "#F2E3C6", "#E8A598", "#BFD4E6", "#D9CDEB", "#F7DD8F", "#C9E0C1"];
const TOWERS = ["#8EA4E8", "#A9B8C9", "#C5B3E6", "#E7EDF5", "#7FB3CF"];

const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const nearAngle = (from, to) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from));

function randomFrom(seed) {
  let r = seed || 1;
  return () => ((r = (Math.imul(r ^ (r >>> 15), 2246822519) + 1013904223) >>> 0) / 2 ** 32);
}

/* ---------- one big mesh from many small shapes, so phones draw it in a single step ---------- */

function pile() {
  const pos = [], normal = [], color = [], uv = [], c = new T.Color(), v = new T.Vector3();
  return {
    add(geometry, tint, matrix, uvFor) {
      const g = geometry.index ? geometry.toNonIndexed() : geometry;
      const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
      c.set(tint);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(matrix); pos.push(v.x, v.y, v.z);
        v.fromBufferAttribute(n, i).transformDirection(matrix); normal.push(v.x, v.y, v.z);
        color.push(c.r, c.g, c.b);
        uv.push(...(uvFor ? uvFor(n.getX(i), n.getY(i), u.getX(i), u.getY(i)) : [0.02, 0.02]));
      }
    },
    mesh(material) {
      const g = new T.BufferGeometry();
      for (const [name, list, size] of [["position", pos, 3], ["normal", normal, 3], ["color", color, 3], ["uv", uv, 2]])
        g.setAttribute(name, new T.Float32BufferAttribute(list, size));
      const m = new T.Mesh(g, material);
      m.castShadow = m.receiveShadow = true;
      return m;
    },
  };
}
const place = (x, y, z, turn = 0) => new T.Matrix4().makeRotationY(turn).setPosition(x, y, z);

/* ---------- pictures ---------- */

function picture(w, h, paint) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  paint(c.getContext("2d"), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}

// 4 by 4 windows. The same layout, with some lit, glows at dinner time.
function windows(glow) {
  const random = randomFrom(7);
  const t = picture(128, 128, (g) => {
    g.fillStyle = glow ? "#000" : "#fff"; g.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      g.fillStyle = glow ? (random() < 0.6 ? "#FFC860" : "#1A1A22") : "#5B7390";
      g.fillRect(x * 32 + 9, y * 32 + 7, 14, 18);
    }
  });
  t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
}

// Names are painted onto a canvas, so map text can never become page code.
function signText(name) {
  return picture(512, 112, (g, w, h) => {
    g.fillStyle = "#121B45"; g.fillRect(0, 0, w, h);
    let size = 62;
    const font = () => { g.font = `800 ${size}px Overpass, "Trebuchet MS", sans-serif`; };
    font();
    while (size > 30 && g.measureText(name).width > w - 36) { size -= 3; font(); }
    let text = name;
    while (text.length > 1 && g.measureText(text).width > w - 36) text = `${text.slice(0, -2).trim()}…`;
    g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, w / 2, h / 2 + 5);
  });
}

function faceOf(spot, own, done) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="-19 -19 38 38">${space(spot, { own })}</svg>`;
  const image = new Image(), t = new T.Texture(image);
  t.colorSpace = T.SRGBColorSpace;
  image.onload = () => { t.needsUpdate = true; done(); };
  image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  return t;
}

/* ---------- planning: where everything stands (no three.js needed, so it can be tested) ---------- */

export function planCity(board, seed) {
  const random = randomFrom(seed);
  const at = ([x, y]) => [(x - board.w / 2) * UNIT, (y - board.h / 2) * UNIT];
  const roads = board.roads.map((r) => r.map(at));
  const spots = board.spots.map((s) => at([s.x, s.y]));
  const road = roads.flatMap((r) => r.filter((_, i) => i % 2 === 0));
  const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const toRoad = (p) => Math.min(...road.map((r) => gap(r, p)));
  const loop = roads[0];
  const inside = ([x, z]) => loop.reduce((hit, [ax, az], i) => {
    const [bx, bz] = loop[(i + 1) % loop.length];
    return (az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax ? !hit : hit;
  }, false);

  // Each space gets its own shop, on whichever side has the most room.
  const shops = [];
  spots.forEach((s, i) => {
    let best = null;
    for (let k = 0; k < 24; k++) for (const far of [3.9, 4.5]) {
      const a = (k / 24) * Math.PI * 2, p = [s[0] + Math.sin(a) * far, s[1] + Math.cos(a) * far];
      const room = Math.min(toRoad(p) - 2.9, ...shops.map((o) => gap(o.at, p) - 3.9), 0.4);
      if (!best || room > best.room + 0.01) best = { at: p, turn: Math.atan2(s[0] - p[0], s[1] - p[1]), room };
    }
    shops.push({ ...best, spot: i });
  });

  const buildings = [], trees = [];
  const half = [board.w * UNIT / 2 + 5, board.h * UNIT / 2 + 5];
  for (let n = 0; n < 1400; n++) {
    const p = [(random() * 2 - 1) * half[0], (random() * 2 - 1) * half[1]];
    const r = toRoad(p), within = inside(p);
    if (!within && r > 6.8) continue;
    const clear = (need) => shops.every((s) => gap(s.at, p) > need) && buildings.every((b) => gap(b.at, p) > need) && trees.every((t) => gap(t.at, p) > 1.5);
    const wantsTree = random() < { village: 0.72, town: 0.45, city: 0.3 }[board.size];
    if (wantsTree || r < 3.7) { if (r > 2.3 && clear(2.7)) trees.push({ at: p, size: 0.8 + random() * 0.6 }); continue; }
    if (!clear(3.5)) continue;
    const size = 2 + random() * 0.6, pick = random();
    const floors = board.size === "city" ? (within ? 3 + Math.floor(pick * 7 + Math.max(0, r - 5)) : 2 + Math.floor(pick * 2))
      : board.size === "town" ? 1 + Math.floor(pick * (within ? 4 : 2)) : 1;
    buildings.push({ at: p, size, floors, turn: Math.round(random() * 4) * (Math.PI / 2) + (random() - 0.5) * 0.3, hue: random() });
  }
  return { roads, spots, shops, buildings, trees };
}

/* ---------- the city ---------- */

export function createCity({ board, seed, calm, onTap, onLost }) {
  const plan = planCity(board, seed);
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // the town never moves, so its shadows are drawn once
  const canvas = renderer.domElement;
  canvas.id = "city";
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(52, 1, 0.1, 260);
  const hemi = new T.HemisphereLight("#fff", "#7C9A5B", 2), sun = new T.DirectionalLight("#fff", 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const reach = Math.max(board.w, board.h) * UNIT * 0.62 + 6;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 190 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05;
  scene.add(hemi, sun, sun.target);

  const mat = (color, more) => new T.MeshLambertMaterial({ color, ...more });
  const add = (mesh, x = 0, y = 0, z = 0) => { mesh.position.set(x, y, z); scene.add(mesh); return mesh; };

  /* ground: layers that follow the road, like the flat map's island */
  const sea = add(new T.Mesh(new T.PlaneGeometry(600, 600), mat("#35A7E8")), 0, -0.9);
  sea.rotation.x = -Math.PI / 2;
  function strip(line, width, y, material, closed) {
    const pos = [], n = line.length;
    for (let i = 0; i < n - 1; i++) {
      const dir = (k) => {
        const a = line[closed ? (k - 1 + n - 1) % (n - 1) : Math.max(0, k - 1)], b = line[closed ? (k + 1) % (n - 1) : Math.min(n - 1, k + 1)];
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [(-(b[1] - a[1]) / d) * width, ((b[0] - a[0]) / d) * width];
      };
      const [p, q] = [line[i], line[i + 1]], [dp, dq] = [dir(i), dir(closed ? (i + 1) % (n - 1) : i + 1)];
      const A = [p[0] + dp[0], y, p[1] + dp[1]], B = [p[0] - dp[0], y, p[1] - dp[1]], C = [q[0] + dq[0], y, q[1] + dq[1]], D = [q[0] - dq[0], y, q[1] - dq[1]];
      pos.push(...A, ...C, ...B, ...B, ...C, ...D);
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new T.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const m = new T.Mesh(g, material);
    m.receiveShadow = true;
    scene.add(m);
  }
  function land(width, y, color) {
    const m = mat(color); // one-sided: strips fold over on tight bends, and the folds must not show
    plan.roads.forEach((r, i) => strip(r, width, y, m, !i));
    const fill = new T.Mesh(new T.ShapeGeometry(new T.Shape(plan.roads[0].map(([x, z]) => new T.Vector2(x, -z)))), m);
    fill.rotation.x = -Math.PI / 2; fill.position.y = y; fill.receiveShadow = true;
    scene.add(fill);
  }
  land(10.2, -0.85, "#8AD4F7"); land(9, -0.5, "#F6DFA0"); land(8, 0, "#79C957");
  const pave = mat("#D9CDB4", { side: T.DoubleSide }), tar = mat("#6B7390", { side: T.DoubleSide });
  for (const r of plan.roads) strip(r, 1.95, 0.04 + (r === plan.roads[0] ? 0 : 0.01), pave, r === plan.roads[0]);
  for (const r of plan.roads) strip(r, 1.35, 0.08 + (r === plan.roads[0] ? 0 : 0.01), tar, r === plan.roads[0]);

  /* buildings and trees */
  const glow = windows(true);
  const wall = new T.MeshLambertMaterial({ vertexColors: true, map: windows(false), emissive: "#fff", emissiveMap: glow, emissiveIntensity: 0 });
  const plain = new T.MeshLambertMaterial({ vertexColors: true });
  const glass = new T.MeshLambertMaterial({ vertexColors: true, emissive: "#FFC860", emissiveIntensity: 0 });
  const walls = pile(), solids = pile(), panes = pile();
  const boxes = []; // for keeping the camera out of walls
  for (const b of plan.buildings) {
    const [x, z] = b.at, high = b.floors * 1.35 + 0.5, tall = b.floors > 4;
    const tint = tall ? TOWERS[Math.floor(b.hue * TOWERS.length)] : WALLS[Math.floor(b.hue * WALLS.length)];
    walls.add(new T.BoxGeometry(b.size, high, b.size), tint, place(x, high / 2, z, b.turn),
      (nx, ny, u, v) => (ny ? [0.02, 0.02] : [u * 0.5, v * (b.floors / 4)]));
    if (b.floors < 3) solids.add(new T.ConeGeometry(b.size * 0.86, 1.3, 4), b.hue < 0.5 ? "#D9512C" : "#8C4A3A", place(x, high + 0.65, z, b.turn + Math.PI / 4));
    else solids.add(new T.BoxGeometry(b.size + 0.2, 0.22, b.size + 0.2), "#F1ECE0", place(x, high + 0.1, z, b.turn));
    boxes.push({ x, z, r: b.size * 0.78, high: high + 1 });
  }
  for (const t of plan.trees) {
    const [x, z] = t.at, s = t.size;
    solids.add(new T.CylinderGeometry(0.12 * s, 0.16 * s, 0.9 * s, 5), "#7A4A21", place(x, 0.45 * s, z));
    solids.add(new T.IcosahedronGeometry(0.85 * s, 0), s > 1.1 ? "#2F8F43" : "#3FA650", place(x, 1.5 * s, z, s * 9));
    boxes.push({ x, z, r: 0.9 * s, high: 2.3 * s });
  }

  /* a shop, wheel, star or flag beside every space */
  const shopMat = (i) => board.spots[i].place && GROUPS[board.spots[i].place.group].color;
  for (const s of plan.shops) {
    const spot = board.spots[s.spot], [x, z] = s.at, front = [Math.sin(s.turn), Math.cos(s.turn)], side = [front[1], -front[0]];
    const put = (w, h, d, color, right, up, out, into = solids) => into.add(new T.BoxGeometry(w, h, d), color,
      place(x + side[0] * right + front[0] * out, up, z + side[1] * right + front[1] * out, s.turn));
    boxes.push({ x, z, r: 1.7, high: 4 });
    if (spot.place) {
      const c = shopMat(s.spot);
      put(3, 2.9, 2.2, "#FFF4E0", 0, 1.45, -0.2);
      put(3.2, 0.3, 2.4, c, 0, 3, -0.2);
      put(1.7, 1.1, 0.06, "#7FC4E8", -0.5, 1, 0.92, panes);
      put(0.75, 1.5, 0.06, "#7A4A21", 0.95, 0.75, 0.92);
      for (let k = 0; k < 6; k++) put(0.52, 0.12, 0.85, k % 2 ? "#FFFFFF" : c, -1.3 + k * 0.52, 1.85, 1.3);
      const sign = add(new T.Mesh(new T.PlaneGeometry(3.1, 0.68), new T.MeshBasicMaterial({ map: signText(spot.place.name) })),
        x + front[0] * 0.94, 2.42, z + front[1] * 0.94);
      sign.rotation.y = s.turn;
    } else if (spot.type === "wheel") {
      const colors = Object.values(GROUPS).map((g) => g.color);
      put(0.3, 2.6, 0.3, "#121B45", 0, 1.3, -0.3); put(1.8, 0.25, 1, "#121B45", 0, 0.12, 0);
      const ring = new T.Group();
      colors.forEach((c, k) => {
        const slice = new T.Mesh(new T.CylinderGeometry(1.5, 1.5, 0.3, 8, 1, false, (k / 6) * Math.PI * 2, Math.PI / 3), new T.MeshLambertMaterial({ color: c, side: T.DoubleSide }));
        slice.rotation.x = Math.PI / 2; slice.castShadow = true; ring.add(slice);
      });
      add(ring, x, 2.5, z).rotation.y = s.turn;
    } else if (spot.type === "choice") {
      put(0.2, 1.8, 0.2, "#121B45", 0, 0.9, 0); put(1.4, 0.25, 1.4, "#121B45", 0, 0.12, 0);
      const star = add(new T.Mesh(starShape(1.25), mat("#FFD029")), x, 2.7, z);
      star.rotation.y = s.turn; star.castShadow = true;
    } else {
      put(0.2, 4.2, 0.2, "#121B45", -0.8, 2.1, 0); put(1.9, 1.1, 0.08, "#F0503C", 0.2, 3.6, 0);
    }
  }
  scene.add(walls.mesh(wall), solids.mesh(plain), panes.mesh(glass));

  function starShape(r) {
    const s = new T.Shape();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5, q = i % 2 ? r * 0.48 : r;
      s[i ? "lineTo" : "moveTo"](Math.sin(a) * q, Math.cos(a) * q);
    }
    s.closePath();
    const g = new T.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false });
    g.translate(0, 0, -0.15);
    return g;
  }

  /* spaces */
  const faces = {};
  const face = (spot, own) => (faces[`${spot.place?.group || spot.type}${own}`] ||= faceOf(spot, own, () => wake(50)));
  const discs = board.spots.map((spot, i) => {
    const [x, z] = plan.spots[i], g = new T.Group();
    const rim = new T.Mesh(new T.CylinderGeometry(1.5, 1.6, 0.3, 28), mat(shopMat(i) || (spot.type === "start" ? "#F0503C" : "#121B45")));
    const top = new T.Mesh(new T.CircleGeometry(1.5, 28), new T.MeshBasicMaterial({ color: "#fff" }));
    top.rotation.x = -Math.PI / 2; top.position.y = 0.16;
    rim.receiveShadow = true;
    g.add(rim, top);
    add(g, x, 0.2, z);
    rim.userData.spot = top.userData.spot = i;
    const star = new T.Mesh(starShape(0.5), mat("#FFD029", { emissive: "#7A5B00" }));
    star.position.set(1.15, 0.75, -0.9); star.visible = false;
    g.add(star);
    return { group: g, rim, top, star };
  });
  const rings = board.spots.map((_, i) => {
    const [x, z] = plan.spots[i];
    const r = add(new T.Mesh(new T.TorusGeometry(1.75, 0.16, 8, 36), new T.MeshBasicMaterial({ color: "#FFD029" })), x, 0.34, z);
    r.rotation.x = Math.PI / 2; r.visible = false;
    return r;
  });
  const pointer = add(new T.Mesh(new T.ConeGeometry(0.55, 1.1, 4), new T.MeshBasicMaterial({ color: "#FFD029" })));
  pointer.rotation.x = Math.PI; pointer.visible = false;

  /* the player: a steamed bun */
  const bun = new T.Group(), body = new T.Group();
  const dough = mat("#FFFDF6", { emissive: "#55504A" }), ink = mat("#121B45");
  const outline = [[0, 0], [0.55, 0.02], [0.86, 0.3], [0.92, 0.62], [0.78, 0.98], [0.5, 1.25], [0.2, 1.44], [0.07, 1.62], [0, 1.66]].map(([x, y]) => new T.Vector2(x, y));
  body.add(new T.Mesh(new T.LatheGeometry(outline, 24), dough));
  for (let k = 0; k < 7; k++) {
    const pleat = new T.Mesh(new T.CylinderGeometry(0.02, 0.05, 0.62, 4), mat("#D9C9B0")), a = (k / 7) * Math.PI * 2;
    pleat.position.set(Math.sin(a) * 0.36, 1.34, Math.cos(a) * 0.36);
    pleat.rotation.set(Math.cos(a) * -0.95, 0, Math.sin(a) * 0.95);
    body.add(pleat);
  }
  for (const s of [-1, 1]) {
    const eye = new T.Mesh(new T.SphereGeometry(0.085, 10, 8), ink); eye.position.set(s * 0.27, 0.74, 0.86); body.add(eye);
    const cheek = new T.Mesh(new T.SphereGeometry(0.11, 10, 8), mat("#FF9E9E")); cheek.position.set(s * 0.5, 0.55, 0.74); cheek.scale.z = 0.35; body.add(cheek);
    const foot = new T.Mesh(new T.SphereGeometry(0.2, 10, 8), ink); foot.position.set(s * 0.32, -0.02, 0.1); foot.scale.set(1, 0.7, 1.4); bun.add(foot);
  }
  const smile = new T.Mesh(new T.TorusGeometry(0.12, 0.028, 6, 12, Math.PI), ink);
  smile.position.set(0, 0.62, 0.92); smile.rotation.z = Math.PI; body.add(smile);
  body.position.y = 0.08;
  bun.add(body);
  scene.add(bun);
  const blob = add(new T.Mesh(new T.CircleGeometry(0.85, 20), new T.MeshBasicMaterial({ color: "#121B45", transparent: true, opacity: 0.35, depthWrite: false })));
  blob.rotation.x = -Math.PI / 2;

  /* ---------- movement and camera ---------- */

  const FLOOR = 0.42;
  let now = { pos: 0, target: null, picks: new Set(), phase: null };
  let view = "street", turn = 0, face0 = 0, yaw = 0, zoomed = null, swoop = null, hop = null, frame = 0, awake = 0, last = 0, gone = false;
  const eye = new T.Vector3(), look = new T.Vector3(), wantEye = new T.Vector3(), wantLook = new T.Vector3();
  const stand = new T.Vector3();

  const heading = (from, to) => Math.atan2(plan.spots[to][0] - plan.spots[from][0], plan.spots[to][1] - plan.spots[from][1]);
  const shopAt = (i) => plan.shops[i].turn + Math.PI;

  function setSpot(i) { stand.set(plan.spots[i][0], FLOOR, plan.spots[i][1]); }

  // Where the player faces when standing still: the shop they are going to, or down the road.
  function restHeading() {
    if (now.target === now.pos && now.target != null) return shopAt(now.pos);
    const ways = board.spots[now.pos].next.map((n) => heading(now.pos, n));
    return ways.length > 1 ? Math.atan2(ways.reduce((s, a) => s + Math.sin(a), 0), ways.reduce((s, a) => s + Math.cos(a), 0)) : ways[0];
  }

  function blocked(a, b) {
    for (const o of boxes) for (let t = 0.25; t <= 1; t += 0.125) {
      const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t;
      if (y < o.high + 0.3 && Math.hypot(x - o.x, z - o.z) < o.r + 0.35) return true;
    }
    return false;
  }

  let mapFar = 60;
  function fitMap() {
    const c = camera.clone(), v = new T.Vector3();
    for (mapFar = 25; mapFar < 160; mapFar += 2) {
      c.position.set(0, mapFar * 0.94, mapFar * 0.34); c.lookAt(0, 0, 0); c.updateMatrixWorld();
      if (plan.spots.every(([x, z]) => { v.set(x, 1, z).project(c); return Math.abs(v.x) < 0.9 && v.y < 0.9 && v.y > -0.68; })) return;
    }
  }

  function aim() {
    if (view === "map") {
      wantLook.set(0, 0, 0);
      wantEye.set(0, mapFar * 0.94, mapFar * 0.34);
      return;
    }
    const a = face0 + yaw, far = now.picks.size ? 11 : 8.6;
    wantLook.set(stand.x + Math.sin(a) * 2.6, 1.7, stand.z + Math.cos(a) * 2.6);
    // Start low behind the player; step aside or climb until no wall is in the way.
    const from = new T.Vector3(stand.x, 2, stand.z);
    for (const lift of [now.picks.size ? 0.72 : 0.42, 0.62, 0.85, 1.1, 1.3]) for (const aside of hop ? [0] : [0, 0.35, -0.35]) {
      const flat = Math.cos(lift) * far;
      wantEye.set(stand.x - Math.sin(a + aside) * flat, FLOOR + 1 + Math.sin(lift) * far, stand.z - Math.cos(a + aside) * flat);
      if (!blocked(from, wantEye)) return;
    }
  }

  function wake(ms) {
    if (gone) return;
    awake = Math.max(awake, performance.now() + ms);
    if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick); }
  }

  function tick(t) {
    frame = 0;
    if (gone) return;
    const dt = Math.min(0.05, (t - last) / 1000); last = t;
    let lift = 0;
    if (hop) {
      const k = clamp((t - hop.at) / hop.ms, 0, 1);
      stand.lerpVectors(hop.a, hop.b, ease(k));
      lift = Math.sin(k * Math.PI) * 1.1;
      if (k === 1) { const { done } = hop; hop = null; done(); }
    }
    const facing = !hop && now.target != null && now.target === now.pos ? face0 + 2.5 : face0;
    turn += (nearAngle(turn, facing) - turn) * (calm() ? 1 : 1 - Math.exp(-9 * dt));
    bun.position.set(stand.x, stand.y + lift, stand.z);
    bun.rotation.y = turn;
    const squash = hop ? 1 + lift * 0.07 : 1;
    body.scale.set(2 - squash, squash, 2 - squash);
    blob.position.set(stand.x, FLOOR + 0.02, stand.z);
    blob.scale.setScalar(1 - lift * 0.3);

    aim();
    if (swoop) {
      const k = clamp((t - swoop.at) / swoop.ms, 0, 1), e = ease(k);
      eye.lerpVectors(swoop.eye, wantEye, e); look.lerpVectors(swoop.look, wantLook, e);
      if (k === 1) swoop = null;
    } else {
      const f = calm() ? 1 : 1 - Math.exp(-(hop ? 3.6 : 4.2) * dt);
      eye.lerp(wantEye, f); look.lerp(wantLook, f);
    }
    const beat = calm() ? 0 : Math.sin(t / 260);
    pointer.position.y = (view === "map" ? 4.5 : 3.4) + beat * 0.25;
    pointer.rotation.y = calm() ? 0 : t / 700;
    for (const r of rings) if (r.visible) r.scale.setScalar(1 + beat * 0.05);

    if (scene.fog) { const far = view === "map" || swoop ? 4 : 1; scene.fog.near = 45 * far; scene.fog.far = 150 * far; }
    camera.position.copy(eye); camera.lookAt(look);
    renderer.render(scene, camera);
    const settled = eye.distanceTo(wantEye) < 0.01 && look.distanceTo(wantLook) < 0.01 && Math.abs(nearAngle(turn, facing) - turn) < 0.01;
    // Stop drawing when nothing moves, to spare the battery.
    if (hop || swoop || !settled || t < awake) frame = requestAnimationFrame(tick);
  }

  // Icons read upright down the road in street view, and straight up in the whole-city view.
  function turnFaces() {
    discs.forEach(({ top }, i) => { top.rotation.z = view === "map" ? 0 : heading(i, board.spots[i].next[0]) + Math.PI; });
  }

  function resize() {
    const box = canvas.parentElement;
    if (!box?.clientWidth) return;
    renderer.setSize(box.clientWidth, box.clientHeight, false);
    camera.aspect = box.clientWidth / box.clientHeight;
    camera.updateProjectionMatrix();
    fitMap();
    wake(60);
  }
  const watcher = new ResizeObserver(resize);

  /* touch: drag sideways to look around, tap a space to use it */
  let drag = null;
  canvas.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, yaw, moved: false }; });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) return;
    if (Math.abs(e.clientX - drag.x) > 8) { if (!drag.moved) canvas.setPointerCapture(e.pointerId); drag.moved = true; }
    if (drag.moved && view === "street") { yaw = drag.yaw - (e.clientX - drag.x) * 0.008; wake(60); }
  });
  canvas.addEventListener("pointercancel", () => { drag = null; });
  canvas.addEventListener("pointerup", (e) => {
    const was = drag; drag = null;
    if (!was || was.moved || Math.abs(e.clientY - was.y) > 8) return;
    const i = spotAt(e.clientX, e.clientY);
    if (i != null) onTap(i);
  });
  // Forgiving for fingers: the nearest space within 26 px of the tap.
  const onScreen = (i) => {
    const v = new T.Vector3(plan.spots[i][0], 0.4, plan.spots[i][1]).project(camera), r = canvas.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, front: v.z < 1 };
  };
  function spotAt(x, y) {
    const r = canvas.getBoundingClientRect(), ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), camera);
    const hit = ray.intersectObjects(discs.flatMap((d) => [d.rim, d.top]), false)[0];
    if (hit) return hit.object.userData.spot;
    const near = plan.spots.map((_, i) => ({ i, ...onScreen(i) })).filter((p) => p.front)
      .map((p) => ({ i: p.i, d: Math.hypot(p.x - x, p.y - y) })).sort((a, b) => a.d - b.d)[0];
    return near?.d < 26 ? near.i : null;
  }
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); if (!gone) onLost(); });

  canvas.spotOnScreen = onScreen; // lets the tests tap a space
  const city = {
    canvas,
    attach(box) { watcher.disconnect(); box.prepend(canvas); watcher.observe(box); resize(); },

    // Show a game state: own, lit and picks are sets of space numbers.
    show(next, meal) {
      const moved = next.pos !== now.pos;
      now = next;
      if (!hop) { setSpot(now.pos); face0 = restHeading(); if (moved) yaw = 0; }
      discs.forEach(({ top, star }, i) => {
        const own = now.own.has(i), off = board.spots[i].place && !now.lit.has(i);
        top.material.map = face(board.spots[i], own);
        top.material.color.set(off ? "#7C8296" : "#ffffff");
        top.material.needsUpdate = true;
        star.visible = own;
        rings[i].visible = now.picks.has(i) || i === now.target;
      });
      pointer.visible = now.target != null;
      if (now.target != null) { const s = plan.shops[now.target].at; pointer.position.set(s[0], 3.4, s[1]); pointer.position.y = 4.4; }
      const sky = SKY[meal];
      if (sky !== zoomed) {
        zoomed = sky;
        scene.background = new T.Color(sky.sky); scene.fog = new T.Fog(sky.sky, 45, 150);
        hemi.intensity = sky.fill; sun.color.set(sky.sun); sun.intensity = sky.power; sun.position.set(...sky.from).multiplyScalar(1.5);
        wall.emissiveIntensity = sky.lit; glass.emissiveIntensity = sky.lit * 0.85;
        renderer.shadowMap.needsUpdate = true;
      }
      wake(now.target != null || now.picks.size ? 5000 : 60);
    },

    // The opening shot: fly down from above to just behind the player.
    enter() {
      view = "map"; aim(); eye.copy(wantEye); look.copy(wantLook);
      view = "street"; turnFaces(); turn = face0;
      if (calm()) { aim(); eye.copy(wantEye); look.copy(wantLook); }
      else swoop = { at: performance.now(), ms: 2600, eye: eye.clone(), look: look.clone() };
      wake(60);
    },

    setView(v) { view = v; yaw = 0; turnFaces(); if (!calm()) swoop = { at: performance.now(), ms: 900, eye: eye.clone(), look: look.clone() }; wake(60); },
    get view() { return view; },

    stepFrom(i) { setSpot(i); view = "street"; turnFaces(); yaw = 0; face0 = heading(i, board.spots[i].next[0]); wake(60); },
    hopTo(from, to) {
      face0 = heading(from, to);
      const a = new T.Vector3(plan.spots[from][0], FLOOR, plan.spots[from][1]), b = new T.Vector3(plan.spots[to][0], FLOOR, plan.spots[to][1]);
      return new Promise((done) => {
        const end = () => { clearTimeout(late); stand.copy(b); done(); };
        // A hidden tab draws no frames, so never wait on them alone.
        const late = setTimeout(() => { hop = null; end(); }, 1500);
        hop = { a, b, at: performance.now(), ms: 420, done: end };
        wake(60);
      });
    },

    dispose() {
      gone = true; cancelAnimationFrame(frame); watcher.disconnect();
      scene.traverse((o) => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } });
      renderer.dispose(); renderer.forceContextLoss(); canvas.remove();
    },
  };
  return city;
}
