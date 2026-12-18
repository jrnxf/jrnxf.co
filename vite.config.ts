import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";
import preact from "@preact/preset-vite";
import tailwindcss from "@tailwindcss/vite";

// Writes the site's _headers file: the fixed rules in src/_headers, plus a Link header on the page that
// preloads the fonts, the app and the scene's code (the stylesheet is in the page: see inlineStyles). The browser starts them as soon as the
// headers arrive, and Cloudflare replays them as 103 Early Hints. The scene's code most of all: only a dynamic
// import asks for it, after hydration, so without this it starts seconds later. The hashed file names exist
// only once the bundle is built, so the file is made here and not kept in public/.
function headers(): Plugin {
  return {
    name: "headers",
    apply: "build",
    generateBundle(_, bundle) {
      const files = Object.values(bundle);
      const chunk = (test: (c: (typeof files)[number]) => boolean) => {
        const found = files.find((c) => c.type === "chunk" && test(c));
        if (found?.type !== "chunk") return this.error("a chunk the Link header needs is missing");
        return found;
      };
      // matched by module, not by isEntry: the prerender step adds an entry of its own that never ships
      const app = chunk((c) => c.type === "chunk" && !!c.facadeModuleId?.endsWith("/src/main.tsx"));
      const scene = chunk(
        (c) => c.type === "chunk" && !!c.facadeModuleId?.endsWith("/src/scene/deskapp.js"),
      );
      const named = (ext: string) =>
        files.filter((f) => f.fileName.endsWith(ext)).map((f) => "/" + f.fileName);
      // the scripts carry crossorigin to match the tags Vite writes, or the browser fetches
      // them twice; a font always fetches in cors mode
      const link = [
        ...named(".woff2").map(
          (f) => `<${f}>; rel=preload; as=font; type="font/woff2"; crossorigin`,
        ),
        ...[...new Set([app.fileName, scene.fileName, ...scene.imports])].map(
          (f) => `</${f}>; rel=preload; as=script; crossorigin`,
        ),
      ].join(", ");
      const rules = readFileSync(new URL("./src/_headers", import.meta.url), "utf8");
      this.emitFile({
        type: "asset",
        fileName: "_headers",
        source: `/\n  Link: ${link}\n\n${rules}`,
      });
    },
  };
}

// Puts the stylesheet into the page itself. Safari can paint a page before a stylesheet that is still on
// its way: for a moment the page showed with no styles, the still picture and the logo at their natural size.
// With the styles in the page, no paint comes before them. It runs after the page is prerendered.
function inlineStyles(): Plugin {
  return {
    name: "inline-styles",
    apply: "build",
    enforce: "post",
    generateBundle: {
      order: "post",
      handler(_, bundle) {
        const page = bundle["index.html"];
        if (page?.type !== "asset") return this.error("the page is missing");
        let html = String(page.source);
        for (const [name, file] of Object.entries(bundle)) {
          if (file.type !== "asset" || !name.endsWith(".css")) continue;
          const tag = new RegExp(`<link rel="stylesheet"[^>]*href="/${name}"[^>]*>`);
          if (!tag.test(html)) return this.error(`the page has no link to ${name}`);
          html = html.replace(tag, () => `<style>${String(file.source)}</style>`);
          delete bundle[name];
        }
        page.source = html;
      },
    },
  };
}

export default defineConfig({
  staged: { "*": "vp check --fix" },
  plugins: [
    preact({ prerender: { enabled: true, renderTarget: "#app" } }),
    tailwindcss(),
    inlineStyles(),
    headers(),
  ],
  // the scene's MagicaVoxel file, which src/scene/deskapp.js imports inline
  assetsInclude: ["**/*.vox"],
  resolve: {
    alias: {
      "@": new URL("./src", import.meta.url).pathname,
    },
  },
});
