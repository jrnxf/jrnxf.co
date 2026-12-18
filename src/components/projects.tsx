import { useEffect, useState } from "preact/hooks";

type LinkItem = { label: string; href: string };

// The projects, in the picker on the monitor. stars, lang and pushedAt are a snapshot from GitHub, shown until fresh
// values arrive (see useRepos). The list is ordered by the snapshot's stars, most first, and the order never
// changes when live counts arrive, so the cursor never jumps under the reader.
export type Project = {
  name: string;
  blurb: string;
  repo: string;
  demo?: string;
  // the demo link's word, "demo" when left out: a live app is linked as "app"
  demoLabel?: string;
  /** the shell command that installs it */
  install?: string;
  stars: number;
  /** GitHub's main language, lowercase */
  lang: string;
  /** the last push, as an ISO date */
  pushedAt: string;
};
// the snapshot is from 2026-12-17
const WRITTEN: Project[] = [
  {
    name: "thokr",
    blurb:
      "A sleek typing test for the terminal, with visualized results and a log of how you did over time.",
    demo: "https://thokr.jrnxf.co",
    repo: "jrnxf/thokr",
    install: "cargo install thokr",
    stars: 606,
    lang: "rust",
    pushedAt: "2026-12-17T14:50:59Z",
  },
  {
    name: "drip",
    blurb:
      "One command shows a brief native card from your Mac's notch when a build or a coding agent finishes, then gets out of the way.",
    demo: "https://drip.jrnxf.co",
    repo: "jrnxf/drip",
    install: "brew install jrnxf/tap/drip",
    stars: 24,
    lang: "swift",
    pushedAt: "2026-12-17T17:56:32Z",
  },
  {
    name: "gh-eco",
    blurb:
      "A GitHub CLI extension for exploring the ecosystem: look anyone up and browse their profile, contributions and repositories in the terminal.",
    repo: "jrnxf/gh-eco",
    install: "gh extension install jrnxf/gh-eco",
    stars: 485,
    lang: "go",
    pushedAt: "2026-12-11T05:33:33Z",
  },
  {
    name: "une.haus",
    blurb: "A home for unicyclists: a trick encyclopedia, games, tournaments and a video vault.",
    demo: "https://une.haus",
    demoLabel: "app",
    repo: "jrnxf/une.haus",
    stars: 4,
    lang: "typescript",
    pushedAt: "2026-12-17T17:50:04Z",
  },
  {
    name: "fsrx",
    blurb:
      "Flow state reading in the terminal: pipe in any text and the start of each word is bolded so your eyes glide.",
    demo: "https://fsrx.jrnxf.co",
    repo: "jrnxf/fsrx",
    install: "cargo install fsrx",
    stars: 310,
    lang: "rust",
    pushedAt: "2026-12-04T21:05:20Z",
  },
];
export const PROJECTS: Project[] = [...WRITTEN].sort((a, b) => b.stars - a.stars);
export const ABOUT_LINKS: LinkItem[] = [
  { label: "github", href: "https://github.com/jrnxf" },
  { label: "email", href: "mailto:colby@jrnxf.co" },
  { label: "instagram", href: "https://instagram.com/jrn.xf" },
  { label: "youtube", href: "https://www.youtube.com/@jrnxf" },
  { label: "twitter", href: "https://twitter.com/jrn_xf" },
];

// shared bits of the page's quiet style: monospace UI text, a hairline pill border, muted ink that darkens on hover.
// Each use adds its own side padding and border colour: classes are joined, not merged, so the pill leaves them out
export const pill =
  "cursor-pointer rounded-full border bg-transparent py-1.5 font-mono text-xs text-[rgba(42,38,34,0.7)] transition-colors hover:border-[rgba(42,38,34,0.4)] hover:text-[#2a2622] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#fb9890]";

// ---- GitHub: the mark, the star, and the star counts ----------------------------------------------

export function GithubIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="h-[18px] w-[18px] fill-current">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

export function StarIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="h-3 w-3 fill-current">
      <path d="M8 .25a.75.75 0 0 1 .67.42l1.88 3.8 4.2.61a.75.75 0 0 1 .42 1.28l-3.04 2.96.72 4.18a.75.75 0 0 1-1.09.79L8 12.3l-3.76 1.98a.75.75 0 0 1-1.09-.79l.72-4.18L.83 6.36a.75.75 0 0 1 .42-1.28l4.2-.61L7.33.67A.75.75 0 0 1 8 .25z" />
    </svg>
  );
}

const REPO_KEY = "jrnxf-repos";
const REPO_TTL = 6 * 60 * 60 * 1000;

export type RepoFacts = { stars: number; lang: string; pushedAt: string };

const snapshot = (): Record<string, RepoFacts> =>
  Object.fromEntries(
    PROJECTS.map((p) => [p.name, { stars: p.stars, lang: p.lang, pushedAt: p.pushedAt }]),
  );

// The stars, language and last push of every project, by name. It starts from the snapshot in PROJECTS (so the
// first paint has values and nothing jumps) and is replaced by fresh values from the GitHub API, cached in the
// browser for hours. If the API refuses (rate limit, offline) the snapshot stays: never an error, never a
// made-up zero.
export function useRepos(): Record<string, RepoFacts> {
  const [repos, setRepos] = useState(snapshot);
  useEffect(() => {
    let cancelled = false;
    try {
      const cached = JSON.parse(localStorage.getItem(REPO_KEY) ?? "null") as {
        at: number;
        repos: Record<string, RepoFacts>;
      } | null;
      if (cached && Date.now() - cached.at < REPO_TTL) {
        setRepos((cur) => ({ ...cur, ...cached.repos }));
        return;
      }
    } catch {
      // a blocked or empty store just means no cache
    }
    // each repo stands alone: one refusal keeps that project's snapshot, not every project's
    void Promise.allSettled(
      PROJECTS.map(async (p) => {
        const res = await fetch(`https://api.github.com/repos/${p.repo}`, {
          headers: { Accept: "application/vnd.github+json" },
        });
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as {
          stargazers_count?: number;
          language?: string | null;
          pushed_at?: string;
        };
        if (typeof body.stargazers_count !== "number") throw new Error("no count");
        const facts: RepoFacts = {
          stars: body.stargazers_count,
          lang: body.language?.toLowerCase() ?? p.lang,
          pushedAt: body.pushed_at ?? p.pushedAt,
        };
        return [p.name, facts] as const;
      }),
    ).then((results) => {
      if (cancelled) return;
      const pairs = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
      const fresh = Object.fromEntries(pairs);
      setRepos((cur) => ({ ...cur, ...fresh }));
      // cache only a full set, so a refused repo is asked again on the next visit
      if (pairs.length < PROJECTS.length) return;
      try {
        localStorage.setItem(REPO_KEY, JSON.stringify({ at: Date.now(), repos: fresh }));
      } catch {
        // no cache, fine
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return repos;
}

// how long ago a push was, in the words fzf's preview shows: "today", "yesterday", "6 days ago", "3 weeks ago"
export function ago(iso: string, now = Date.now()) {
  const days = Math.max(0, Math.floor((now - Date.parse(iso)) / 86_400_000));
  const say = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return say(days, "day");
  if (days < 60) return say(Math.floor(days / 7), "week");
  if (days < 365) return say(Math.floor(days / 30), "month");
  return say(Math.floor(days / 365), "year");
}
