import { FONT_FILES } from "@/fonts";
import { JSON_LD, SITE } from "@/seo";

type Element = { type: string; props: Record<string, string>; children?: string };

const meta = (key: "name" | "property", value: string, content: string): Element => ({
  type: "meta",
  props: { [key]: value, content },
});

// What the build writes into the page's <head> (see prerender in main.tsx): the font preloads first, so they
// start with the stylesheet, then what search engines, answer engines and link previews read.
export const HEAD = {
  lang: "en",
  title: SITE.title,
  elements: new Set<Element>([
    ...FONT_FILES.map((href) => ({
      type: "link",
      props: { rel: "preload", href, as: "font", type: "font/woff2", crossorigin: "" },
    })),
    meta("name", "description", SITE.description),
    meta("name", "author", "Colby Thomas"),
    meta("name", "theme-color", SITE.themeColor),
    meta("property", "og:type", "profile"),
    meta("property", "og:site_name", SITE.name),
    meta("property", "og:title", SITE.title),
    meta("property", "og:description", SITE.description),
    meta("property", "og:url", SITE.url),
    meta("property", "og:locale", "en_US"),
    meta("property", "og:image", SITE.image.url),
    meta("property", "og:image:type", "image/png"),
    meta("property", "og:image:width", String(SITE.image.width)),
    meta("property", "og:image:height", String(SITE.image.height)),
    meta("property", "og:image:alt", SITE.image.alt),
    meta("property", "profile:first_name", "Colby"),
    meta("property", "profile:last_name", "Thomas"),
    meta("property", "profile:username", "jrnxf"),
    meta("name", "twitter:card", "summary_large_image"),
    meta("name", "twitter:site", SITE.twitter),
    meta("name", "twitter:creator", SITE.twitter),
    meta("name", "twitter:title", SITE.title),
    meta("name", "twitter:description", SITE.description),
    meta("name", "twitter:image", SITE.image.url),
    meta("name", "twitter:image:alt", SITE.image.alt),
    { type: "link", props: { rel: "canonical", href: `${SITE.url}/` } },
    {
      type: "script",
      props: { type: "application/ld+json" },
      children: JSON.stringify(JSON_LD),
    },
  ]),
};
