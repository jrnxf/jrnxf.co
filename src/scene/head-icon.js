// The tab icon: my voxel head, drawn live from jrnxf.vox, turns to look at the pointer. The browser has
// no API for where the tab sits, so the head follows the pointer from the middle of the page.
import { parseVox, splitParts } from "./voxel.js";
import VOX_URL from "./jrnxf.vox?url";

const S = 0.4; // one voxel in scene units, as in voxel.js
const SIZE = 32; // the icon, in pixels
const DRAW = 128; // drawn this big first, then scaled down, so the edges stay clean
const EVERY = 80; // ms between two icon updates; the tab strip needs no more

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

// a painter for the head cells: (ctx, yaw, el) draws the head with no background, at one fixed scale
// for every turn, so it never zooms. yaw 0 is face on, el below 0 looks down on it; both in degrees.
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

  return (ctx, yaw, el) => {
    const size = ctx.canvas.width,
      s = (size * 0.47) / HALF;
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
  };
}

// Starts the live icon and returns a function that stops it and puts the still icons back. It does
// nothing without a mouse or with reduced motion: the still favicon.svg then stays.
export function startHeadIcon() {
  const noop = () => {};
  if (typeof window === "undefined") return noop;
  if (!matchMedia("(pointer: fine)").matches) return noop;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return noop;

  let stopped = false,
    paint = null,
    link = null,
    raf = 0,
    timer = 0,
    last = -1e9;
  let yaw = 0,
    el = -10,
    toYaw = 0,
    toEl = -10;
  const big = document.createElement("canvas"),
    small = document.createElement("canvas");
  big.width = big.height = DRAW;
  small.width = small.height = SIZE;
  const bctx = big.getContext("2d"),
    sctx = small.getContext("2d");
  const still = [...document.querySelectorAll('link[rel~="icon"]')];

  const show = () => {
    timer = 0;
    last = performance.now();
    paint(bctx, yaw, el);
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
  };
  const queue = () => {
    if (timer) return;
    timer = window.setTimeout(show, Math.max(0, EVERY - (performance.now() - last)));
  };
  const step = () => {
    raf = 0;
    yaw += (toYaw - yaw) * 0.18;
    el += (toEl - el) * 0.18;
    queue();
    if (Math.abs(toYaw - yaw) > 0.3 || Math.abs(toEl - el) > 0.3) raf = requestAnimationFrame(step);
  };
  // right of the middle turns the face to its left, toward the pointer; low tilts it down
  const onMove = (e) => {
    const nx = (e.clientX / innerWidth) * 2 - 1,
      ny = (e.clientY / innerHeight) * 2 - 1;
    toYaw = Math.max(-65, Math.min(65, -nx * 65));
    toEl = Math.max(-28, Math.min(18, -ny * 24 - 4));
    if (paint && !raf) raf = requestAnimationFrame(step);
  };

  fetch(VOX_URL)
    .then((r) => {
      if (!r.ok) throw new Error(`jrnxf.vox: ${r.status}`);
      return r.arrayBuffer();
    })
    .then((buf) => {
      if (stopped) return;
      const { voxels, colour } = parseVox(buf);
      paint = headPainter(splitParts(voxels, colour).head);
      addEventListener("pointermove", onMove, { passive: true });
    })
    .catch(() => {}); // the still icon stays

  return () => {
    stopped = true;
    removeEventListener("pointermove", onMove);
    cancelAnimationFrame(raf);
    clearTimeout(timer);
    if (link) {
      link.remove();
      for (const l of still) document.head.appendChild(l);
    }
  };
}
