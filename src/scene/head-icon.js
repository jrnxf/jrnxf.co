// The tab icon: my voxel head on its cream plate, drawn live from jrnxf.vox, swaying the way the
// desk scene's camera sways. The hand-built favicon.svg is the first frame and the fallback.
import { parseVox, splitParts } from "./voxel.js";
import VOX_URL from "./jrnxf.vox?url";

const S = 0.4; // one voxel in scene units, as in voxel.js
const SIZE = 32; // the icon, in pixels
const DRAW = 128; // drawn this big first, then scaled down, so the edges stay clean
const EVERY = 250; // ms between two icon updates; the sway moves under 4 degrees a second
// the same sway as the desk scene: sin(t / 6000) * 0.4 rad, so ±23 degrees and a 38 s swing
const SWAY_MS = 6000,
  SWAY_DEG = (0.4 * 180) / Math.PI;
const ZOOM = 1.5; // the head as big as in favicon.svg, so the first live frame does not shrink
const PLATE = "#ebe6de"; // the cream of the page and of favicon.svg

// each face of a voxel and how much light it gets: sides, top, bottom, front, back
const FACES = [
  [[1, 0, 0], 0.8],
  [[-1, 0, 0], 0.8],
  [[0, 1, 0], 1.12],
  [[0, -1, 0], 0.6],
  [[0, 0, 1], 0.9],
  [[0, 0, -1], 1],
];
const shade = (hex, k) =>
  "rgb(" +
  [1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k))).join(",") +
  ")";
const corners = (x, y, z, [a, b, c]) =>
  a
    ? [
        [x + (a > 0), y, z],
        [x + (a > 0), y + 1, z],
        [x + (a > 0), y + 1, z + 1],
        [x + (a > 0), y, z + 1],
      ]
    : b
      ? [
          [x, y + (b > 0), z],
          [x + 1, y + (b > 0), z],
          [x + 1, y + (b > 0), z + 1],
          [x, y + (b > 0), z + 1],
        ]
      : [
          [x, y, z + (c > 0)],
          [x + 1, y, z + (c > 0)],
          [x + 1, y + 1, z + (c > 0)],
          [x, y + 1, z + (c > 0)],
        ];

// a painter for the head cells: (ctx, yaw, el, zoom) draws the head on the cream plate, at one fixed
// scale for every turn, so it never zooms. yaw 0 is face on, el below 0 looks down on it; both in
// degrees. zoom 1 fits the head at every turn; more fills the plate and lets a wide turn touch its edge.
export function headPainter(cells) {
  // whole voxel cells; the head faces +z, toward the viewer at yaw 0
  const v = cells.map(({ at, c }) => [
    Math.round(at[0] / S),
    Math.round(at[1] / S),
    Math.round(at[2] / S),
    c,
  ]);
  const key = (x, y, z) => x + "," + y + "," + z;
  const has = new Set(v.map((p) => key(p[0], p[1], p[2])));
  let cx = 0,
    cz = 0,
    y0 = Infinity,
    y1 = -Infinity;
  for (const p of v) {
    cx += p[0] + 0.5;
    cz += p[2] + 0.5;
    y0 = Math.min(y0, p[1]);
    y1 = Math.max(y1, p[1] + 1);
  }
  cx /= v.length;
  cz /= v.length;
  const cy = (y0 + y1) / 2;
  let R = 0;
  for (const p of v)
    for (const dx of [0, 1])
      for (const dz of [0, 1]) R = Math.max(R, Math.hypot(p[0] + dx - cx, p[2] + dz - cz));
  const HALF = Math.max(R, (y1 - y0) / 2 + 1);

  return (ctx, yaw, el, zoom = 1) => {
    const size = ctx.canvas.width,
      s = (size * 0.47 * zoom) / HALF;
    const cyw = Math.cos((yaw * Math.PI) / 180),
      syw = Math.sin((yaw * Math.PI) / 180),
      ce = Math.cos((el * Math.PI) / 180),
      se = Math.sin((el * Math.PI) / 180);
    const rot = (x, y, z) => {
      x -= cx;
      y -= cy;
      z -= cz;
      const X = x * cyw + z * syw,
        Z = -x * syw + z * cyw;
      return [X, y * ce - Z * se, y * se + Z * ce];
    };
    const polys = [];
    for (const [x, y, z, hex] of v)
      for (const [n, k] of FACES) {
        if (has.has(key(x + n[0], y + n[1], z + n[2]))) continue;
        // only the faces that point at the viewer after the turn
        if (-n[0] * syw * ce + n[1] * se + n[2] * cyw * ce >= 0) continue;
        const pts = corners(x, y, z, n).map((p) => rot(p[0], p[1], p[2]));
        polys.push([pts.reduce((a, p) => a + p[2], 0) / 4, pts, shade(hex, k)]);
      }
    polys.sort((a, b) => b[0] - a[0]); // far faces first
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(0, 0, size, size, size * 0.1875); // the corner of favicon.svg: 3 of 16
    ctx.fillStyle = PLATE;
    ctx.fill();
    ctx.clip();
    ctx.lineWidth = Math.max(0.6, s * 0.04); // a thin stroke in the face colour hides the seams
    ctx.lineJoin = "round";
    for (const [, pts, col] of polys) {
      ctx.beginPath();
      pts.forEach((p, i) => ctx[i ? "lineTo" : "moveTo"](size / 2 + p[0] * s, size / 2 - p[1] * s));
      ctx.closePath();
      ctx.fillStyle = ctx.strokeStyle = col;
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  };
}

// Starts the swaying icon and returns a function that stops it and puts the still icons back. It
// does nothing on touch screens, which show no tab strip, or with reduced motion: the still
// favicon.svg then stays.
export function startHeadIcon() {
  const noop = () => {};
  if (typeof window === "undefined") return noop;
  if (!matchMedia("(pointer: fine)").matches) return noop;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return noop;

  let stopped = false,
    link = null,
    timer = 0,
    shown = 0; // the hand-built icon already shows yaw 0
  const big = document.createElement("canvas"),
    small = document.createElement("canvas");
  big.width = big.height = DRAW;
  small.width = small.height = SIZE;
  const bctx = big.getContext("2d"),
    sctx = small.getContext("2d");
  const still = [...document.querySelectorAll('link[rel~="icon"]')];
  const t0 = performance.now();

  // the angle comes from the clock, so a hidden tab, whose timers the browser slows, keeps the pace
  const show = (paint) => {
    if (stopped) return;
    const yaw = Math.round(Math.sin((performance.now() - t0) / SWAY_MS) * SWAY_DEG);
    if (yaw === shown) return (timer = window.setTimeout(show, EVERY, paint));
    shown = yaw;
    paint(bctx, yaw, -10, ZOOM);
    sctx.clearRect(0, 0, SIZE, SIZE);
    sctx.imageSmoothingQuality = "high";
    sctx.drawImage(big, 0, 0, SIZE, SIZE);
    if (!link) {
      // the browser picks among the icons it was given, so the still ones step aside
      for (const l of still) l.remove();
      link = document.createElement("link");
      link.rel = "icon";
      link.type = "image/png";
      document.head.appendChild(link);
    }
    link.href = small.toDataURL("image/png");
    timer = window.setTimeout(show, EVERY, paint);
  };

  fetch(VOX_URL)
    .then((r) => {
      if (!r.ok) throw new Error(`jrnxf.vox: ${r.status}`);
      return r.arrayBuffer();
    })
    .then((buf) => {
      const { voxels, colour } = parseVox(buf);
      show(headPainter(splitParts(voxels, colour).head));
    })
    .catch(() => {}); // the still icon stays

  return () => {
    stopped = true;
    clearTimeout(timer);
    if (link) {
      link.remove();
      for (const l of still) document.head.appendChild(l);
    }
  };
}
