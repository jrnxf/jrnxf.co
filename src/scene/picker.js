// The projects view on the monitor: an fzf-style picker in a terminal window. The list sits on the left and
// draws from the bottom up, the best match next to the prompt, as fzf does. The preview pane on the right
// shows the project under the cursor: its voxel logo, a README-like blurb, how to install it and its links.
//
// The state lives in the page (desk-scene.tsx); this module only paints it, on the 640x360 layout the
// terminals use. While it paints, it notes where each row and link landed, so a click on the monitor can be
// matched to what is under it (hitPicker).

import { paintLogo } from "./logos.js";

const MONO = "Geist Mono, ui-monospace, monospace";
const W = 640,
  H = 360;

// the same Cursor Dark colours the terminals use
const T = {
  bg: "#141414",
  chrome: "#181818",
  border: "#e4e4e413",
  fg: "#e4e4e4eb",
  faint: "#e4e4e442",
  comment: "#e4e4e45e",
  pane: "#e4e4e42a",
  rule: "#e4e4e422",
  selection: "#2a2a2a",
  red: "#fc6b83",
  green: "#70b489",
  greenOn: "#8fe0a8",
  yellow: "#f1b467",
  blue: "#87a6c4",
  keyword: "#82d2ce",
  string: "#e394dc",
  func: "#efb080",
};

const FONT = 11,
  LH = 17,
  CHROME = 22,
  PAD = 16,
  LIST_X0 = PAD,
  LIST_X1 = 254,
  PANE_X0 = 270,
  PANE_X1 = W - PAD,
  TOP = CHROME + 14,
  BOTTOM = H - 12;

let hits = [];

// what is at (x, y) on the 640x360 layout, as last painted: a row of the list, a link, or nothing
export function hitPicker(x, y) {
  for (const h of hits) if (x >= h.x && x < h.x + h.w && y >= h.y && y < h.y + h.h) return h.hit;
  return null;
}

const font = (px, bold = false) => `${bold ? "bold " : ""}${px}px ${MONO}`;

// text in runs of one colour each, from x along one baseline; returns where it ended
function runs(x, list, px, y) {
  for (const [text, col, bold] of list) {
    x.font = font(FONT, bold);
    x.fillStyle = col;
    x.fillText(text, px, y);
    px += x.measureText(text).width;
  }
  return px;
}

function wrap(x, text, width) {
  const lines = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && x.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function chromeBar(x) {
  x.fillStyle = T.chrome;
  x.fillRect(0, 0, W, CHROME);
  x.fillStyle = T.border;
  x.fillRect(0, CHROME, W, 1);
  for (let k = 0; k < 3; k++) {
    x.fillStyle = "#3a3a3a";
    x.beginPath();
    x.arc(14 + k * 13, CHROME / 2, 3.6, 0, 7);
    x.fill();
  }
  x.font = font(10);
  x.fillStyle = T.comment;
  x.textAlign = "center";
  x.fillText("jrnxf — fzf — ~/projects", W / 2, 15);
  x.textAlign = "left";
}

// one row of the list: a pointer, the name and the language with the matched letters lit, the stars on the right
function row(x, r, y, on, cw) {
  if (on) {
    x.fillStyle = T.selection;
    x.fillRect(LIST_X0, y - 12, LIST_X1 - LIST_X0, LH);
    x.fillStyle = T.red;
    x.fillRect(LIST_X0, y - 12, 3, LH);
  }
  const lit = new Set(r.positions);
  const line = `${r.name}  ${r.lang}`;
  let px = LIST_X0 + cw * 1.6;
  const stars = `★ ${r.stars}`;
  x.font = font(FONT);
  const sw = x.measureText(stars).width;
  const room = LIST_X1 - 8 - sw - 10;
  for (let i = 0; i < line.length && px + cw <= room; i++) {
    const hit = lit.has(i);
    x.font = font(FONT, hit);
    x.fillStyle = hit
      ? on
        ? T.greenOn
        : T.green
      : i < r.name.length
        ? on
          ? "#ffffff"
          : T.fg
        : T.faint;
    x.fillText(line[i], px, y);
    px += cw;
  }
  x.font = font(FONT);
  x.fillStyle = T.faint;
  x.fillText(stars, LIST_X1 - 8 - sw, y);
}

function list(x, v, t, cw) {
  // from the bottom: the prompt, the count, a key hint, then the rows going up
  let y = BOTTOM - 4;
  // a long query or note is cut at the list column's edge, so it never runs into the preview pane
  x.save();
  x.beginPath();
  x.rect(LIST_X0, y - 14, LIST_X1 - LIST_X0, LH + 4);
  x.clip();
  const end = runs(x, [["projects> ", T.keyword]], LIST_X0, y);
  const before = v.query.slice(0, v.caret),
    at = v.query[v.caret] ?? " ",
    after = v.query.slice(v.caret + 1);
  let px = runs(x, [[before, T.fg]], end, y);
  const blink = Math.floor(t / 0.53) % 2 === 0;
  if (blink) {
    x.fillStyle = T.fg;
    x.fillRect(px, y - 10, cw, 13);
  }
  px = runs(x, [[at, blink ? T.bg : T.fg]], px, y);
  px = runs(x, [[after, T.fg]], px, y);
  if (v.flash) runs(x, [[`   ${v.flash}`, T.green]], px, y);
  x.restore();

  y -= LH;
  const count = `  ${v.rows.length}/${v.total}`;
  px = runs(x, [[count, T.yellow]], LIST_X0, y);
  x.fillStyle = T.rule;
  x.fillRect(px + 8, y - 4, LIST_X1 - px - 8, 1);

  y -= LH;
  runs(x, [["↑↓ move · enter open · esc back", T.faint]], LIST_X0, y);

  y -= LH + 2;
  const fit = Math.max(1, Math.floor((y - TOP) / LH) + 1),
    first = Math.max(0, v.cursor - fit + 1);
  for (let k = first; k < v.rows.length && k < first + fit; k++, y -= LH) {
    row(x, v.rows[k], y, k === v.cursor, cw);
    hits.push({
      x: LIST_X0,
      y: y - 12,
      w: LIST_X1 - LIST_X0,
      h: LH,
      hit: { kind: "row", index: k },
    });
  }
}

function preview(x, v, t) {
  const top = TOP + 2;
  x.strokeStyle = T.pane;
  x.lineWidth = 1;
  x.beginPath();
  x.roundRect(PANE_X0 + 0.5, top + 0.5, PANE_X1 - PANE_X0 - 1, BOTTOM - top - 1, 6);
  x.stroke();
  const p = v.project;
  const title = ` ${p ? `${p.name}/` : ""}README.md `;
  x.font = font(FONT);
  x.fillStyle = T.bg;
  x.fillRect(PANE_X0 + 14, top - 6, x.measureText(title).width, 12);
  runs(x, [[title, T.comment]], PANE_X0 + 14, top + 4);
  if (!p) {
    x.textAlign = "center";
    runs(x, [["no match", T.faint]], (PANE_X0 + PANE_X1) / 2, (top + BOTTOM) / 2);
    x.textAlign = "left";
    return;
  }
  const x0 = PANE_X0 + 16,
    width = PANE_X1 - 16 - x0;
  // the logo turns slowly back and forth, so its depth reads
  const size = 84;
  paintLogo(x, p.name, x0 - 4, top + 12, size, 0.45 + 0.6 * Math.sin(t * 0.9));
  const hx = x0 + size + 10;
  let y = top + 12 + size / 2 - 14;
  x.font = font(20, true);
  x.fillStyle = T.fg;
  x.fillText(p.name, hx, y);
  y += 20;
  runs(
    x,
    [
      [p.lang, T.keyword],
      [" · ", T.comment],
      [`★ ${p.stars}`, T.yellow],
    ],
    hx,
    y,
  );
  y += LH;
  runs(x, [[`pushed ${p.pushed}`, T.comment]], hx, y);

  y = top + 12 + size + 14;
  x.font = font(FONT);
  for (const line of wrap(x, p.blurb, width)) {
    runs(x, [[line, T.fg]], x0, y);
    y += LH;
  }
  if (p.install) {
    y += 8;
    runs(x, [["## Install", T.func, true]], x0, y);
    y += LH;
    runs(
      x,
      [
        ["$ ", T.faint],
        [p.install, T.string],
      ],
      x0,
      y,
    );
    y += LH;
  }
  if (p.links.length) {
    y += 8;
    runs(x, [["## Links", T.func, true]], x0, y);
    y += LH;
    for (const href of p.links) {
      const label = href.replace("https://", "");
      const end = runs(x, [[label, T.blue]], x0, y);
      if (v.hover === href) {
        x.fillStyle = T.blue;
        x.fillRect(x0, y + 2, end - x0, 1);
      }
      hits.push({ x: x0 - 2, y: y - 12, w: end - x0 + 4, h: LH, hit: { kind: "link", href } });
      y += LH;
    }
  }
}

// v: { query, caret, flash, cursor, total, rows: [{ name, lang, stars, positions }], hover,
//      project: { name, lang, stars, pushed, blurb, install, links } | null }; t is seconds, for the blink and sway
export function paintPicker(x, v, t) {
  hits = [];
  x.fillStyle = T.bg;
  x.fillRect(0, 0, W, H);
  chromeBar(x);
  x.textBaseline = "alphabetic";
  x.font = font(FONT);
  const cw = x.measureText("M").width;
  list(x, v, t, cw);
  preview(x, v, t);
}
