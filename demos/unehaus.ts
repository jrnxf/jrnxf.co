// Records the une.haus clip: a signed-in walk from a user page to ask, in dark mode, with the
// owner-only admin link hidden. Playwright is not a dependency of this site, so run it from an empty folder that has it:
//
//   bun add playwright@1.57.0
//   bun unehaus.ts login <profile-dir>    opens Chrome at the sign-in page: sign in, then close the window
//   bun unehaus.ts record <profile-dir> <frames-dir>
//   demos/render.sh unehaus <frames-dir>  (from the repo root) joins the frames into src/clips/unehaus.mp4
//
// Each frame is a DevTools screenshot of a 16:9 layout (WIDTH px wide) drawn at 1920/WIDTH, so 1920x1080, taken about 27 times a
// second, with its time in frames.json. Playwright's own video and the DevTools screencast both come out at the
// layout width in CSS px.
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";

const [mode, profile, out] = process.argv.slice(2);
// The layout width in CSS px, set with WIDTH. A wider layout shows more of the page at a smaller size.
const width = Number(process.env.WIDTH ?? 1280);
const height = (width * 9) / 16;
const scale = 1920 / width;
if (mode === "login") {
  const ctx = await chromium.launchPersistentContext(profile, {
    channel: "chrome",
    headless: false,
    viewport: { width, height },
    colorScheme: "dark",
  });
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  await page.goto("https://une.haus/auth");
  await new Promise((r) => ctx.on("close", r));
  process.exit(0);
}
if (mode !== "record" || !out)
  throw new Error("usage: bun unehaus.ts login <profile> | record <profile> <frames>");
mkdirSync(out, { recursive: true });
const ctx = await chromium.launchPersistentContext(profile, {
  channel: "chrome",
  headless: true,
  viewport: { width, height },
  deviceScaleFactor: scale,
  colorScheme: "dark",
});
// hide the owner-only admin link in the sidebar
await ctx.addInitScript(() => {
  const hide = () => {
    for (const a of document.querySelectorAll<HTMLElement>('a[href="/admin"]'))
      (a.closest("li") ?? a).style.display = "none";
  };
  addEventListener("DOMContentLoaded", hide);
  new MutationObserver(hide).observe(document, {
    subtree: true,
    childList: true,
  });
});
const page = ctx.pages()[0] ?? (await ctx.newPage());
await page.goto("https://une.haus/users/1", { waitUntil: "networkidle" });
await page.waitForTimeout(1500);
const cdp = await ctx.newCDPSession(page);
// A DevTools screenshot drops Playwright's emulated height. The page then gets the real headless window, less
// its frame, and the page's h-dvh layout ends short of the frame with a grey band under it. So take one screenshot,
// measure the frame, and size the real window to give the page the full height.
const shot = () =>
  cdp.send("Page.captureScreenshot", {
    format: "jpeg",
    quality: 95,
    optimizeForSpeed: true,
    clip: { x: 0, y: 0, width, height, scale },
  });
await shot();
const frame = await page.evaluate(() => outerHeight - innerHeight);
const { windowId } = await cdp.send("Browser.getWindowForTarget");
await cdp.send("Browser.setWindowBounds", { windowId, bounds: { width, height: height + frame } });
await page.waitForTimeout(500);
const inner = await page.evaluate(() => [innerWidth, innerHeight]);
if (inner[0] !== width || inner[1] !== height)
  throw new Error(`the page is ${inner.join("x")}, not ${width}x${height}`);
const frames: { t: number; f: string }[] = [];
let run = true;
const capture = (async () => {
  let n = 0;
  while (run) {
    const t = performance.now();
    const r = await shot();
    const f = `f${String(n++).padStart(5, "0")}.jpg`;
    writeFileSync(`${out}/${f}`, Buffer.from(r.data, "base64"));
    frames.push({ t: t / 1000, f });
  }
})();
await page.waitForTimeout(3500);
await page.getByRole("link", { name: "ask", exact: true }).first().click();
await page.waitForTimeout(1500);
const box = page.getByRole("textbox", { name: "question" }).first();
await box.click();
await box.pressSequentially("what is a crankflip?", { delay: 75 });
await page.waitForTimeout(400);
await page.keyboard.press("Enter");
await page.waitForTimeout(14000);
run = false;
await capture;
writeFileSync(`${out}/frames.json`, JSON.stringify(frames));
console.log("frames", frames.length, "seconds", (frames.at(-1)!.t - frames[0].t).toFixed(1));
await ctx.close();
