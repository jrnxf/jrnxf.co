import handler, { createServerEntry } from "@tanstack/react-start/server-entry";
import sceneChunk from "virtual:scene-chunk";
import appCss from "@/index.css?url";
import { FONT_FILES } from "@/fonts";

// What the page needs first, as Link headers on the HTML. The browser starts these at once, and Cloudflare
// caches them and replays them as a 103 Early Hints response before the Worker answers the next request.
// The fonts and the stylesheet match the tags in the root route's head; the scene's code has no tag at all,
// since only a dynamic import asks for it after hydration, so without this it starts seconds later.
const LINK = [
  `<${appCss}>; rel=preload; as=style`,
  ...FONT_FILES.map((f) => `<${f}>; rel=preload; as=font; type="font/woff2"; crossorigin`),
  // a module script fetches in cors mode, so the preload needs crossorigin to be reused by the import
  ...sceneChunk.map((f) => `<${f}>; rel=preload; as=script; crossorigin`),
].join(", ");

export default createServerEntry({
  async fetch(request, opts) {
    const response = await handler.fetch(request, opts);
    if (!(response.headers.get("content-type") ?? "").includes("text/html")) return response;
    const out = new Response(response.body, response);
    out.headers.append("Link", LINK);
    return out;
  },
});
