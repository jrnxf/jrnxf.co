import { hydrate } from "preact";
import "@/index.css";
import { DeskScene } from "@/components/desk-scene";

// The page is one static HTML file: the build renders the desk scene's words into it (prerender below), and
// the browser hydrates that markup. The scene itself is drawn by three.js after hydration.
if (typeof window !== "undefined") hydrate(<DeskScene />, document.getElementById("app")!);

// Called once at build time by @preact/preset-vite. Its imports load only here, so none of them reach the
// browser's bundle.
export async function prerender() {
  const [{ renderToString }, { HEAD }] = await Promise.all([
    import("preact-render-to-string"),
    import("@/head"),
  ]);
  return { html: renderToString(<DeskScene />), head: HEAD };
}
