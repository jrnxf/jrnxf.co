import { ABOUT_LINKS, PROJECTS } from "@/components/projects";

// what search engines, answer engines and link previews read about the site. The structured data is built
// from the project list, so a project added there shows up here too. public/llms.txt says the same in plain
// text and is written by hand: change it when the projects change.
export const SITE = {
  url: "https://jrnxf.co",
  name: "jrnxf.co",
  title: "jrnxf.co",
  description:
    "Colby Thomas (jrnxf) makes fast tools for the terminal and the Mac: thokr, gh-eco, fsrx, drip and une.haus. Based in Vila Chã, Portugal.",
  image: {
    url: "https://jrnxf.co/og.png",
    width: 1200,
    height: 630,
    alt: "A voxel Colby at a desk, typing at a terminal, beside the jrnxf wordmark, the name Colby Thomas and the place Vila Chã, PT",
  },
  twitter: "@jrn_xf",
  themeColor: "#ebe6de",
} as const;

const SAME_AS = ABOUT_LINKS.map((l) => l.href).filter((h) => h.startsWith("https://"));

const person = {
  "@type": "Person",
  "@id": `${SITE.url}/#person`,
  name: "Colby Thomas",
  alternateName: "jrnxf",
  url: SITE.url,
  image: `${SITE.url}/avatar.webp`,
  jobTitle: "Software engineer",
  homeLocation: { "@type": "Place", name: "Vila Chã, Portugal" },
  sameAs: SAME_AS,
};

export const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${SITE.url}/#website`,
      url: SITE.url,
      name: SITE.name,
      description: SITE.description,
      publisher: { "@id": person["@id"] },
      inLanguage: "en",
    },
    {
      "@type": "ProfilePage",
      "@id": `${SITE.url}/#profile`,
      url: SITE.url,
      name: SITE.title,
      isPartOf: { "@id": `${SITE.url}/#website` },
      mainEntity: { "@id": person["@id"] },
      primaryImageOfPage: SITE.image.url,
    },
    person,
    ...PROJECTS.map((p) => ({
      "@type": "SoftwareSourceCode",
      name: p.name,
      description: p.blurb,
      author: { "@id": person["@id"] },
      ...(p.repo ? { codeRepository: `https://github.com/${p.repo}` } : {}),
      ...(p.demo ? { url: p.demo } : p.repo ? { url: `https://github.com/${p.repo}` } : {}),
    })),
  ],
};
