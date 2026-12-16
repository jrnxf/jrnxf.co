import { defineConfig, type Plugin } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// The scene's code (three.js and the desk) loads with a dynamic import, so nothing in the page asks for it
// until the app has hydrated. Its hashed file name is known only once the client is built: the client build
// records it here, and the server reads it from virtual:scene-chunk to preload it with the page (src/server.ts).
const SCENE_CHUNK = "virtual:scene-chunk";
function sceneChunk(): Plugin {
  let files: string[] | null = null;
  return {
    name: "scene-chunk",
    sharedDuringBuild: true,
    resolveId: (id) => (id === SCENE_CHUNK ? "\0" + SCENE_CHUNK : undefined),
    load(id) {
      if (id !== "\0" + SCENE_CHUNK) return;
      // the dev server has no chunks to preload
      if (this.environment.mode === "dev") return "export default []";
      if (!files) this.error("the client build has to run before the server build");
      return `export default ${JSON.stringify(files)}`;
    },
    generateBundle(_, bundle) {
      if (this.environment.name !== "client") return;
      const chunk = Object.values(bundle).find(
        (c) => c.type === "chunk" && c.facadeModuleId?.endsWith("/src/scene/deskapp.js"),
      );
      if (chunk?.type !== "chunk") return this.error("no chunk for src/scene/deskapp.js");
      files = [chunk.fileName, ...chunk.imports].map((f) => "/" + f);
    },
  };
}

export default defineConfig({
  staged: { "*": "vp check --fix" },
  plugins: [
    // the Workers runtime plugin rejects the ssr settings Vitest needs, and the unit tests never touch it
    process.env.VITEST ? null : cloudflare({ viteEnvironment: { name: "ssr" } }),
    tanstackStart(),
    react(),
    tailwindcss(),
    sceneChunk(),
  ],
  // the scene's MagicaVoxel file, which src/scene/deskapp.js imports inline
  assetsInclude: ["**/*.vox"],
  resolve: {
    alias: {
      "@": new URL("./src", import.meta.url).pathname,
    },
  },
});
