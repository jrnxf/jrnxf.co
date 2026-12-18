import { hydrate, render } from "preact";
import "@/index.css";
import { DeskScene } from "@/components/desk-scene";

// The page is one static HTML file: the build renders the desk scene's words into it (prerender below), and
// the browser hydrates that markup. The scene itself is drawn by three.js after hydration. The dev server
// serves the page without that markup, and hydrating nothing crashes preact/debug, so there it renders.
if (typeof window !== "undefined") {
  const app = document.getElementById("app")!;
  (app.firstElementChild ? hydrate : render)(<DeskScene />, app);
}

// Called once at build time by @preact/preset-vite. Its imports load only here, so none of them reach the
// browser's bundle.
export async function prerender() {
  const [{ renderToString }, { HEAD }] = await Promise.all([
    import("preact-render-to-string"),
    import("@/head"),
  ]);
  return { html: renderToString(<DeskScene />), head: HEAD };
}
