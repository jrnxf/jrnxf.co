import geistMono from "@fontsource/geist-mono/files/geist-mono-latin-400-normal.woff2?url";
import fraunces from "@/fonts/fraunces-latin-opsz-300.woff2?url";

// The two font files that src/index.css declares, for the preload links in the page's head (src/head.ts),
// so they start with the stylesheet instead of after it.
export const FONT_FILES = [geistMono, fraunces];
