// A small voxel logo for each project, drawn flat on the monitor's canvas beside the picker. They are tiny
// hand-placed models, not .vox files: a few dozen to a few hundred voxels each. paintLogo draws one with
// lambert shading from the same light direction for all, turned to `th` radians, so a slow sway shows depth.
// A project with no model shows nothing there.

const INK = "#2a2622",
  PAPER = "#ebe6dd",
  CAP = "#cfc9bf",
  ACCENT = "#fb9890",
  GREEN = "#70b489",
  DEEP_GREEN = "#3fa266",
  BLUE = "#87a6c4",
  GREY = "#9a948a",
  DARK = "#2f2f2f";

const model = (build) => {
  const m = new Map();
  const put = (x, y, z, c) => m.set(`${x},${y},${z}`, { x, y, z, c });
  const box = (x0, x1, y0, y1, z0, z1, c) => {
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) put(x, y, z, c);
  };
  // a body of revolution: one disc of voxels per layer, radii from the bottom up
  const lathe = (radii, colour) =>
    radii.forEach((r, i) => {
      const R = Math.ceil(r);
      for (let x = -R; x <= R; x++)
        for (let z = -R; z <= R; z++) if (x * x + z * z <= r * r) put(x, i, z, colour(x, i));
    });
  build({ put, box, lathe });
  return m;
};

// rows of a little pattern: "#" is a voxel, rows run from the back to the front
const pattern = (rows, each) =>
  rows.forEach((row, r) => [...row].forEach((ch, c) => ch === "#" && each(c, r)));

export const LOGOS = {
  // a keycap with a raised t
  thokr: model(({ put, box }) => {
    box(0, 8, 0, 1, 0, 8, CAP);
    box(1, 7, 2, 2, 1, 7, PAPER);
    pattern([".#...", "###..", ".#...", ".#.#.", "..#.."], (c, r) => put(c + 2, 3, r + 2, ACCENT));
  }),
  // a contribution graph, its columns as tall as their level
  "gh-eco": model(({ box }) => {
    const shades = ["#1f4d33", "#2e6e47", DEEP_GREEN, GREEN, "#a3d9b5"];
    const levels = [
      0, 2, 1, 3, 4, 2, 1, 0, 3, 2, 4, 1, 2, 0, 3, 1, 4, 2, 3, 1, 0, 2, 4, 3, 1, 2, 0, 4, 3, 2, 1,
      3, 0, 2, 4, 1, 3, 2, 0, 4, 2, 1, 3, 4, 2,
    ];
    for (let x = 0; x < 9; x++)
      for (let z = 0; z < 5; z++) {
        const lv = levels[x * 5 + z];
        box(x, x, 0, lv, z, z, shades[lv]);
      }
  }),
  // a page whose lines start bold
  fsrx: model(({ box }) => {
    box(0, 10, 0, 13, -1, 0, PAPER);
    [
      [3, 5],
      [2, 6],
      [3, 4],
      [2, 5],
      [3, 3],
    ].forEach(([bold, rest], i) => {
      const y = 11 - i * 2;
      box(1, bold, y, y, 1, 1, INK);
      box(bold + 2, Math.min(9, bold + 1 + rest), y, y, 1, 1, GREY);
    });
  }),
  // a water drop with a highlight
  drip: model(({ lathe }) =>
    lathe([2.2, 3.2, 3.8, 4.1, 4.1, 3.9, 3.4, 2.8, 2.1, 1.5, 1, 0.6], (x, y) =>
      x === -2 && y > 2 && y < 6 ? "#cfe0ee" : BLUE,
    ),
  ),
  // a unicycle: tyre, spokes, hub, post and seat
  "une.haus": model(({ put, box }) => {
    for (let x = -5; x <= 5; x++)
      for (let y = -5; y <= 5; y++) {
        const d = Math.hypot(x, y);
        if (d >= 3.6 && d <= 4.9) box(x, x, y + 5, y + 5, -1, 1, DARK);
      }
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      for (let r = 1; r < 3.6; r += 0.35)
        put(Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r) + 5, 0, GREY);
    }
    put(0, 5, 0, ACCENT);
    for (let y = 6; y < 16; y++) put(0, y, 0, "#b9b3a9");
    box(-2, 2, 16, 16, -1, 1, ACCENT);
  }),
};

const DIRS = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];
const LIGHT = [-0.45, 0.8, 0.55];
const PITCH = 0.5;

// the faces with no neighbour, centred on the model, worked out once per model
const cache = new Map();
function facesOf(m) {
  let f = cache.get(m);
  if (f) return f;
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (const v of m.values())
    [v.x, v.y, v.z].forEach((a, i) => {
      lo[i] = Math.min(lo[i], a);
      hi[i] = Math.max(hi[i], a + 1);
    });
  const mid = lo.map((a, i) => (a + hi[i]) / 2);
  const faces = [];
  for (const v of m.values())
    for (const d of DIRS) {
      if (m.has(`${v.x + d[0]},${v.y + d[1]},${v.z + d[2]}`)) continue;
      const axes = d[0]
        ? [
            [0, 1, 0],
            [0, 0, 1],
          ]
        : d[1]
          ? [
              [1, 0, 0],
              [0, 0, 1],
            ]
          : [
              [1, 0, 0],
              [0, 1, 0],
            ];
      const o = [0, 1, 2].map((i) => [v.x, v.y, v.z][i] + (d[i] > 0 ? 1 : 0) - mid[i]);
      const corners = [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ].map(([a, b]) => [0, 1, 2].map((i) => o[i] + axes[0][i] * a + axes[1][i] * b));
      faces.push({ d, c: v.c, corners });
    }
  f = { faces, extent: Math.max(...hi.map((a, i) => a - lo[i])) };
  cache.set(m, f);
  return f;
}

const shade = (hex, k) => {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
};

// draws a project's logo centred in the square at (x, y) of side `size`, turned th radians about its upright axis
export function paintLogo(ctx, name, x, y, size, th) {
  const m = LOGOS[name];
  if (!m) return;
  const { faces, extent } = facesOf(m);
  const s = size / (extent * 1.35),
    cp = Math.cos(PITCH),
    sp = Math.sin(PITCH),
    ct = Math.cos(th),
    st = Math.sin(th);
  const turn = ([px, py, pz]) => {
    const xr = px * ct - pz * st,
      zr = px * st + pz * ct;
    return [xr, py * cp - zr * sp, zr * cp + py * sp];
  };
  const shown = [];
  for (const f of faces) {
    const n = turn(f.d);
    if (n[2] <= 0) continue;
    const pts = f.corners.map(turn);
    const lit = 0.62 + 0.48 * Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
    shown.push({ pts, depth: pts.reduce((a, p) => a + p[2], 0) / 4, col: shade(f.c, lit) });
  }
  shown.sort((a, b) => a.depth - b.depth);
  const cx = x + size / 2,
    cy = y + size / 2;
  ctx.lineWidth = 0.6;
  ctx.lineJoin = "round";
  for (const f of shown) {
    ctx.beginPath();
    f.pts.forEach((p, i) => ctx[i ? "lineTo" : "moveTo"](cx + p[0] * s, cy - p[1] * s));
    ctx.closePath();
    ctx.fillStyle = ctx.strokeStyle = f.col;
    ctx.fill();
    ctx.stroke();
  }
}
