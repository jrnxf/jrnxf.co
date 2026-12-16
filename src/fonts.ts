import geistMono from "@fontsource/geist-mono/files/geist-mono-latin-400-normal.woff2?url";
// the exact latin file Google Fonts serves for Fraunces at weight 300 with the optical size axis (OFL, see
// fonts/OFL-Fraunces.txt): half the size of the full variable font, and the page looks as it did
import fraunces from "@/fonts/fraunces-latin-opsz-300.woff2?url";

// The page's two typefaces: Geist Mono 400 for the UI text (the 500 the hint asks for falls back to it, as it
// always has) and Fraunces 300 for the lines in serif. Both are preloaded from the head and the Early Hints,
// so they arrive with the stylesheet. font-display block keeps the text back for the moment it takes them to
// land instead of painting a fallback face that later swaps over and settles.
export const FONT_FILES = [geistMono, fraunces];

export const FONT_FACES = `
@font-face {
  font-family: "Geist Mono";
  font-style: normal;
  font-weight: 400;
  font-display: block;
  src: url(${geistMono}) format("woff2");
}
@font-face {
  font-family: "Fraunces";
  font-style: normal;
  font-weight: 300;
  font-display: block;
  src: url(${fraunces}) format("woff2");
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}
`;
