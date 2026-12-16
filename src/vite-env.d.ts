/// <reference types="vite/client" />

// the scene chunk's files, from the scene-chunk plugin in vite.config.ts
declare module "virtual:scene-chunk" {
  const files: string[];
  export default files;
}
