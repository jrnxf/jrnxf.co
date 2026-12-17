// Makes the still picture the page shows until the scene is drawn: the first frame of the scene, with a clear
// background, cut to the voxels and their shadow. Run it again when the scene changes (the voxels, the camera
// of the opening move, the lights, the terminals). Playwright is not a dependency of this site, so run it
// from an empty folder that has it and a copy of this file, against a served build:
//
//   vp build && vp preview --port 4173        (in the repo)
//   bun add playwright-core@1.49.1            (in the empty folder)
//   bun still.ts http://localhost:4173/ <repo>
//
// It writes src/scene/still.webp and src/scene/still.json (where the picture sits, as shares of the
// viewport's height). It needs cwebp and ImageMagick on the PATH.
//
// The opening move starts at a fixed distance, centred, so the scene takes the same share of the viewport's
// height on every screen and one picture fits them all. HEIGHT is the viewport height in CSS px the picture is
// drawn for, at 2 device pixels each: it is sharp up to there, and the browser scales it for other sizes.
import { chromium } from "playwright-core";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { $ } from "bun";

const [url, repo] = process.argv.slice(2);
if (!url || !repo) throw new Error("usage: bun still.ts <url of a served build> <repo root>");
const height = Number(process.env.HEIGHT ?? 900);
const width = height * 2;
const SCALE = 2;

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: SCALE });
await page.addInitScript(() => {
  // the first draw call is the first frame with the voxels in it (the scene is empty before). No frame
  // runs after it, so the canvas keeps that frame
  let frozen = false;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (f) => (frozen ? 0 : raf((t) => frozen || f(t)));
  for (const C of [WebGLRenderingContext, WebGL2RenderingContext])
    for (const m of ["drawElements", "drawElementsInstanced"] as const) {
      const draw = C.prototype[m] as (...a: unknown[]) => void;
      (C.prototype[m] as unknown) = function (this: unknown, ...a: unknown[]) {
        frozen = true;
        (window as unknown as { still: boolean }).still = true;
        return draw.apply(this, a);
      };
    }
  // the canvas alone, on a clear page
  document.addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    style.textContent =
      "html,body,section{background:transparent!important} section>:not(.desk-stage){display:none!important}";
    document.head.append(style);
    document.documentElement.style.background = "transparent";
  });
});
// the scene's code waits a moment, so the monitor's typeface is loaded before the terminals are painted
await page.route(/deskapp-.*\.js$/, async (route) => {
  await new Promise((go) => setTimeout(go, 1000));
  await route.continue();
});
await page.goto(url);
// polled on a timer: the default poll runs on animation frames, which have stopped by then
await page.waitForFunction(() => (window as unknown as { still?: boolean }).still === true, null, {
  polling: 100,
});
await page.waitForTimeout(300);
const full = join(import.meta.dir, ".still-full.png");
await page.screenshot({ path: full, omitBackground: true });
await browser.close();

// the box of everything that is not clear, as "WxH+X+Y" in device pixels
const box = (await $`magick ${full} -format %@ info:`.text()).trim();
const [w0, h0, x0, y0] = box.split(/[x+]/).map(Number);
// the cut starts and ends on whole CSS pixels: a picture half a CSS pixel wide of that is drawn resampled,
// which smears its upright edges even at its own size
const down = (n: number) => n - (n % SCALE),
  up = (n: number) => down(n + SCALE - 1);
const [x, y] = [down(x0), down(y0)];
const [w, h] = [up(x0 + w0) - x, up(y0 + h0) - y];
const H = height * SCALE;
const cut = join(import.meta.dir, ".still.png");
await $`magick ${full} -crop ${w}x${h}+${x}+${y} +repage ${cut}`;
await $`cwebp -quiet -lossless -z 9 ${cut} -o ${join(repo, "src/scene/still.webp")}`;
await $`rm ${full} ${cut}`;
const share = (n: number) => Math.round((n / H) * 1e7) / 1e7;
writeFileSync(
  join(repo, "src/scene/still.json"),
  JSON.stringify(
    // top and height as shares of the viewport's height; left is the left edge's distance from the
    // viewport's middle, also as a share of the height (negative: to the left of the middle)
    { width: w, height: h, top: share(y), tall: share(h), left: share(x - (width * SCALE) / 2) },
    null,
    2,
  ) + "\n",
);
console.log(`still.webp ${w}x${h} at +${x}+${y} of ${width * SCALE}x${H}`);
