/// <reference types="vite/client" />
import { useEffect, type ReactNode } from "react";
import { Outlet, createRootRoute, HeadContent, Scripts } from "@tanstack/react-router";
import appCss from "@/index.css?url";
import { JSON_LD, SITE } from "@/seo";
import geistMono400 from "@fontsource/geist-mono/latin-400.css?url";
import geistMono700 from "@fontsource/geist-mono/latin-700.css?url";
import geistMono400Woff2 from "@fontsource/geist-mono/files/geist-mono-latin-400-normal.woff2?url";
import geistMono700Woff2 from "@fontsource/geist-mono/files/geist-mono-latin-700-normal.woff2?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: SITE.title },
      { name: "description", content: SITE.description },
      { name: "author", content: "Colby Thomas" },
      { name: "theme-color", content: SITE.themeColor },
      { property: "og:type", content: "profile" },
      { property: "og:site_name", content: SITE.name },
      { property: "og:title", content: SITE.title },
      { property: "og:description", content: SITE.description },
      { property: "og:url", content: SITE.url },
      { property: "og:locale", content: "en_US" },
      { property: "og:image", content: SITE.image.url },
      { property: "og:image:type", content: "image/png" },
      { property: "og:image:width", content: String(SITE.image.width) },
      { property: "og:image:height", content: String(SITE.image.height) },
      { property: "og:image:alt", content: SITE.image.alt },
      { property: "profile:first_name", content: "Colby" },
      { property: "profile:last_name", content: "Thomas" },
      { property: "profile:username", content: "jrnxf" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: SITE.twitter },
      { name: "twitter:creator", content: SITE.twitter },
      { name: "twitter:title", content: SITE.title },
      { name: "twitter:description", content: SITE.description },
      { name: "twitter:image", content: SITE.image.url },
      { name: "twitter:image:alt", content: SITE.image.alt },
    ],
    scripts: [{ type: "application/ld+json", children: JSON.stringify(JSON_LD) }],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "stylesheet", href: geistMono400 },
      { rel: "stylesheet", href: geistMono700 },
      {
        rel: "preload",
        href: geistMono400Woff2,
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous",
      },
      {
        rel: "preload",
        href: geistMono700Woff2,
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous",
      },
      { rel: "icon", href: "/favicon.ico", sizes: "48x48" },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "canonical", href: `${SITE.url}/` },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "manifest", href: "/manifest.json" },
    ],
  }),
  component: RootComponent,
});

function RootComponent() {
  return (
    <RootDocument>
      <Outlet />
    </RootDocument>
  );
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  // the tab icon sways the voxel head, as the desk scene sways its camera
  useEffect(() => {
    let stop = () => {};
    let gone = false;
    void import("@/scene/head-icon.js").then(({ startHeadIcon }) => {
      if (!gone) stop = startHeadIcon();
    });
    return () => {
      gone = true;
      stop();
    };
  }, []);
  return (
    <html lang="en" style={{ background: "#ebe6de" }}>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
