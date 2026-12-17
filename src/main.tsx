import { hydrate, render } from "preact";
import "@/index.css";
import { DeskScene } from "@/components/desk-scene";

// The page is one static HTML file: the build renders the desk scene's words into it (prerender below), and
// the browser hydrates that markup. The scene itself is drawn by three.js after hydration. The dev server
// prerenders nothing, so there the page renders from scratch: hydrating an empty #app crashes preact/debug
// 11.3.0, whose mismatch report reads a list that is null when nothing was prerendered
if (typeof window !== "undefined") {
  const app = document.getElementById("app")!;
  // the still picture is in the prerendered page only: the dev server shows none
  const still = app.querySelector<HTMLImageElement>("[data-still]")?.src;
  (app.firstElementChild ? hydrate : render)(<DeskScene still={still} />, app);
}

// Called once at build time by @preact/preset-vite. Its imports load only here, so none of them reach the
// browser's bundle.
export async function prerender() {
  const [{ renderToString }, { HEAD }, { default: still }] = await Promise.all([
    import("preact-render-to-string"),
    import("@/head"),
    import("@/scene/still.webp?inline"),
  ]);
  return { html: renderToString(<DeskScene still={still} />), head: HEAD };
}
