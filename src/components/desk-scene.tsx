import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { DeskHandle, PickerView, ScreenHit } from "@/scene/deskapp.js";
import { markSVG } from "@/scene/mark.js";
import { cn } from "@/lib/utils";
import { filter, type Match } from "@/lib/fuzzy";
import {
  ABOUT_LINKS,
  GithubIcon,
  PROJECTS,
  StarIcon,
  ago,
  pill,
  useRepos,
  type Project,
  type RepoFacts,
} from "@/components/projects";

const MARK = markSVG();

// below this width a landscape screen (a tablet, a small laptop) also shows the project under the cursor in a
// card, since the monitor's type gets too small to read
const LIST_MIN_W = 1200;
// The camera for the projects view: over his right shoulder and above his head, about 24 degrees off the
// monitor's axis. Nearer the axis his head covers the list; further off, the rows slant too much to read. It backs off until a w-unit wide span (the
// monitor is 20) fits across the screen and h units fit down it, and `lift` of the visible height moves the
// monitor up, clear of the card.
// demo only: the straight-on framings to compare, picked with ?framing=, as [fov, w, h, y]
const FRAMINGS = {
  a: { label: "A · edge to edge", v: [64, 19.6, 11.8, 22.7] },
  b: { label: "B · thin bezel", v: [64, 21, 13.2, 22.9] },
  c: { label: "C · monitor on the desk", v: [72, 26, 16.5, 21.6] },
  d: { label: "D · desk corner", v: [80, 34, 21, 21] },
} as const;
type Framing = keyof typeof FRAMINGS;
const isFraming = (s: string | null): s is Framing => !!s && s in FRAMINGS;

function monitorPose(aspect: number, card: boolean, framing: Framing = "b") {
  if (!card) {
    // straight at the monitor, close up: the camera sits just in front of his head, with a wide lens so the
    // whole screen still fits. The screen is 20 by 12 units, its middle at (31, 23)
    const [fov0, w, h, y] = FRAMINGS[framing].v;
    // the camera must stay in the pocket of air under his chin, in front of his chest (its z at most 18.3,
    // so r at most 12.5), so a narrow window widens the lens rather than backing off into him
    const need = (t: number) => Math.max(w / (2 * t * aspect), h / (2 * t));
    const r = Math.min(need(Math.tan((fov0 / 2) * (Math.PI / 180))), 12.5);
    const fov = Math.max(
      fov0,
      (2 * Math.atan(Math.max(w / (2 * r * aspect), h / (2 * r))) * 180) / Math.PI,
    );
    return {
      th: 0,
      ph: Math.PI / 2,
      r,
      fov,
      look: [31, y, 5.8] as [number, number, number],
      // around his right side and in front of his face, never through him: each point clears every voxel
      // by at least 1.2 units, checked against the model
      via: [
        [48, 28, 30],
        [40, 22, 13],
        [33, 21.5, 14],
      ] as [number, number, number][],
    };
  }
  const [w, h, lift, th, x, ph] =
    aspect >= 1.1 ? [32, 27, 0.17, 0.6, 35, 1.4] : [26, 15, 0.08, 0.75, 33.5, 1.4];
  const t = Math.tan((16 * Math.PI) / 180);
  const r = Math.max(w / (2 * t * aspect), h / (2 * t));
  const visible = 2 * r * t;
  return { th, ph, r, look: [x, 21.5 - visible * lift, 5.8] as [number, number, number] };
}
const WHEEL_STEP = 50; // wheel delta that moves the cursor one row
const WHEEL_PAUSE = 120; // ms before the wheel can move it again

const serif = "font-['Fraunces',serif] font-light";
// a quiet link: muted ink that darkens on hover, with the page's focus ring
const quiet =
  "text-[rgba(42,38,34,0.6)] transition-colors hover:text-[#2a2622] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#fb9890]";
const muted = "text-[rgba(42,38,34,0.55)]";

const github = (p: Project) => `https://github.com/${p.repo}`;
// enter opens the live project when there is one, else its repo
const target = (p: Project) => p.demo ?? github(p);

// ------------------------------------------------------------------------------------------------
// the picker on the monitor: fzf in a terminal. The page keeps its state; the scene paints it.
// ------------------------------------------------------------------------------------------------

type PickerState = { query: string; caret: number; cursor: number; flash: string };
const START: PickerState = { query: "", caret: 0, cursor: 0, flash: "" };

function usePicker(open: boolean, repos: Record<string, RepoFacts>) {
  const [s, setS] = useState(START);
  const line = (p: Project) => `${p.name}  ${repos[p.name].lang}`;
  const results = useMemo(() => filter(PROJECTS, s.query, line), [s.query, repos]);
  useEffect(() => {
    if (open) setS(START);
  }, [open]);
  const last = Math.max(0, results.length - 1);
  // fzf puts the cursor on the best match at each change; an emptied query keeps the project it was on
  const setQuery = (query: string, caret = query.length) => {
    const next = filter(PROJECTS, query, line);
    const keep = results[s.cursor]?.item;
    const at = !query && keep ? next.findIndex((m) => m.item === keep) : 0;
    setS({
      query,
      caret: Math.max(0, Math.min(query.length, caret)),
      cursor: Math.max(0, at),
      flash: "",
    });
  };
  const select = (cursor: number) =>
    setS((cur) => ({ ...cur, cursor: Math.max(0, Math.min(last, cursor)), flash: "" }));
  const move = (d: number) => select(s.cursor + d);
  const caretTo = (caret: number) =>
    setS((cur) => ({ ...cur, caret: Math.max(0, Math.min(cur.query.length, caret)) }));
  const accept = (index = s.cursor) => {
    const m = results[index];
    if (!m) return;
    const url = target(m.item);
    window.open(url, "_blank", "noopener");
    setS((cur) => ({ ...cur, cursor: index, flash: `open ${url.replace("https://", "")}` }));
  };
  return { ...s, results, setQuery, select, move, caretTo, accept };
}
type Picker = ReturnType<typeof usePicker>;

// fzf's keys: ↑ and ctrl-p/k move up the list (away from the prompt), ↓ and ctrl-n/j down, enter opens, esc
// clears the query and then leaves, and the readline keys edit the query
function onPickerKey(e: KeyboardEvent, p: Picker, close: () => void) {
  if (e.metaKey || e.altKey) return false;
  const { query: q, caret: c } = p;
  if (e.ctrlKey) {
    const act: Record<string, () => void> = {
      p: () => p.move(1),
      k: () => p.move(1),
      n: () => p.move(-1),
      j: () => p.move(-1),
      u: () => p.setQuery(q.slice(c), 0),
      w: () => {
        const head = q.slice(0, c).replace(/\S+\s*$/, "");
        p.setQuery(head + q.slice(c), head.length);
      },
      a: () => p.caretTo(0),
      e: () => p.caretTo(q.length),
      c: () => p.setQuery(""),
      g: () => p.setQuery(""),
    };
    const f = act[e.key.toLowerCase()];
    if (!f) return false;
    f();
    return true;
  }
  const act: Record<string, () => void> = {
    ArrowUp: () => p.move(1),
    ArrowDown: () => p.move(-1),
    PageUp: () => p.move(5),
    PageDown: () => p.move(-5),
    Enter: () => p.accept(),
    Escape: () => (q ? p.setQuery("") : close()),
    Backspace: () => c && p.setQuery(q.slice(0, c - 1) + q.slice(c), c - 1),
    Delete: () => p.setQuery(q.slice(0, c) + q.slice(c + 1), c),
    ArrowLeft: () => p.caretTo(c - 1),
    ArrowRight: () => p.caretTo(c + 1),
    Home: () => p.caretTo(0),
    End: () => p.caretTo(q.length),
  };
  const f = act[e.key];
  if (f) f();
  else if (e.key.length === 1) p.setQuery(q.slice(0, c) + e.key + q.slice(c), c + 1);
  else return false;
  return true;
}

function pickerView(
  p: Picker,
  repos: Record<string, RepoFacts>,
  hover: string | null,
  now: number,
): PickerView {
  const facts = (m: Match<Project>) => repos[m.item.name];
  const cur = p.results[p.cursor];
  return {
    query: p.query,
    caret: p.caret,
    flash: p.flash,
    cursor: p.cursor,
    total: PROJECTS.length,
    hover,
    rows: p.results.map((m) => ({
      name: m.item.name,
      lang: facts(m).lang,
      stars: facts(m).stars,
      positions: m.positions,
    })),
    project: cur
      ? {
          name: cur.item.name,
          lang: facts(cur).lang,
          stars: facts(cur).stars,
          pushed: ago(facts(cur).pushedAt, now),
          blurb: cur.item.blurb,
          install: cur.item.install,
          links: [github(cur.item), ...(cur.item.demo ? [cur.item.demo] : [])],
        }
      : null,
  };
}

// for screen readers, which cannot read the monitor: the matching projects as links, and the one under the cursor
function SpokenPicker({ p }: { p: Picker }) {
  const cur = p.results[p.cursor]?.item;
  return (
    <>
      <nav aria-label="Projects" className="sr-only">
        <ul>
          {p.results.map(({ item }) => (
            <li key={item.name}>
              <a href={target(item)} target="_blank" rel="noopener">
                {item.name}
              </a>
              : {item.blurb}
            </li>
          ))}
        </ul>
      </nav>
      <p aria-live="polite" className="sr-only">
        {cur ? `${cur.name}: ${cur.blurb}` : "no match"}
      </p>
    </>
  );
}

// portrait screens and smaller landscape ones: the project under the cursor in a bottom card, stepped with the
// arrows, the dots or a swipe
function CarouselCard({
  p,
  repos,
  close,
}: {
  p: Picker;
  repos: Record<string, RepoFacts>;
  close: () => void;
}) {
  const start = useRef<number | null>(null);
  const cur = p.results[p.cursor]?.item ?? PROJECTS[0];
  const last = p.results.length - 1;
  const arrow = cn(
    quiet,
    "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full font-mono text-lg disabled:opacity-25",
  );
  return (
    <nav
      aria-label="Projects"
      onPointerDown={(e) => (start.current = e.clientX)}
      onPointerUp={(e) => {
        const dx = start.current === null ? 0 : e.clientX - start.current;
        start.current = null;
        if (Math.abs(dx) > 40) p.select(p.cursor - Math.sign(dx));
      }}
      className="absolute inset-x-0 bottom-0 z-[4] mx-auto flex w-full max-w-[560px] touch-pan-y flex-col gap-2 rounded-t-2xl bg-[rgba(235,230,222,0.94)] px-[max(16px,env(safe-area-inset-left))] pb-[max(14px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-12px_30px_-18px_rgba(42,38,34,0.35)] backdrop-blur-sm"
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label="Previous project"
          className={arrow}
          disabled={p.cursor <= 0}
          onClick={() => p.select(p.cursor - 1)}
        >
          ‹
        </button>
        <div className="flex flex-1 items-center justify-center gap-3 font-mono text-[13px]">
          <span className={muted}>{String(p.cursor + 1).padStart(2, "0")}</span>
          <span>{cur.name}</span>
          <span className="flex items-center gap-1 tabular-nums text-[rgba(42,38,34,0.6)]">
            <StarIcon />
            {repos[cur.name].stars}
          </span>
        </div>
        <button
          type="button"
          aria-label="Next project"
          className={arrow}
          disabled={p.cursor >= last}
          onClick={() => p.select(p.cursor + 1)}
        >
          ›
        </button>
      </div>
      <p
        className={cn(
          serif,
          "min-h-[3lh] text-center text-[17px] leading-snug text-[rgba(42,38,34,0.88)]",
        )}
      >
        {cur.blurb}
      </p>
      <div className="flex min-h-11 items-center justify-center gap-1 font-mono text-xs">
        <a
          href={github(cur)}
          target="_blank"
          rel="noopener"
          aria-label={`${cur.name} on GitHub`}
          className={cn(quiet, "inline-flex h-11 w-11 items-center justify-center rounded-full")}
        >
          <GithubIcon />
        </a>
        {cur.demo && (
          <a
            href={cur.demo}
            target="_blank"
            rel="noopener"
            className={cn(quiet, "inline-flex h-11 items-center rounded-full px-2.5")}
          >
            demo ↗
          </a>
        )}
      </div>
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={close}
          className={cn(pill, "min-h-11 border-[rgba(42,38,34,0.18)] px-4")}
        >
          back to the desk
        </button>
        <div className="flex gap-1.5" aria-hidden="true">
          {p.results.map((m, i) => (
            <button
              key={m.item.name}
              type="button"
              tabIndex={-1}
              onClick={() => p.select(i)}
              className={cn(
                "h-2 w-2 rounded-full",
                i === p.cursor ? "bg-[#2a2622]" : "bg-[rgba(42,38,34,0.22)]",
              )}
            />
          ))}
        </div>
      </div>
    </nav>
  );
}

// The homepage hero: me at my desk in a soft white void, terminals on the screen; "projects" leans in on the
// monitor, which turns into a project picker. The scene is drawn by three.js, which only loads in the browser,
// so the build renders the words around it into the page.
export function DeskScene() {
  const stageRef = useRef<HTMLDivElement>(null);
  const deskRef = useRef<DeskHandle | null>(null);
  const [ready, setReady] = useState(false);
  const [phone, setPhone] = useState(false);
  const [open, setOpen] = useState(false); // the projects view, with the picker on the monitor
  const [framing, setFraming] = useState<Framing>("b");
  useEffect(() => {
    const f = new URLSearchParams(location.search).get("framing");
    if (isFraming(f)) setFraming(f);
  }, []);
  const repos = useRepos();
  const picker = usePicker(open, repos);
  const [hover, setHover] = useState<string | null>(null);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    let cancelled = false;
    void import("@/scene/deskapp.js").then(({ startDesk }) => {
      if (cancelled) return;
      deskRef.current = startDesk({ stage, backdrop: "white" });
      setReady(true);
    });
    return () => {
      cancelled = true;
      deskRef.current?.destroy();
      deskRef.current = null;
    };
  }, []);

  useEffect(() => {
    const media = matchMedia("(max-width: 719px)");
    const onMedia = () => setPhone(media.matches);
    onMedia();
    media.addEventListener("change", onMedia);
    return () => {
      media.removeEventListener("change", onMedia);
    };
  }, []);

  // portrait or landscape, so the camera refits when a phone turns, and whether the card shows under the monitor
  const [shape, setShape] = useState("");
  const [card, setCard] = useState(false);
  useEffect(() => {
    const onResize = () => {
      const wide = innerWidth / innerHeight >= 1.1;
      setShape(wide ? "wide" : "tall");
      setCard(!wide || innerWidth < LIST_MIN_W);
    };
    onResize();
    addEventListener("resize", onResize);
    return () => removeEventListener("resize", onResize);
  }, []);
  const close = () => setOpen(false);

  // the camera leans in on the monitor while the picker is up, and the scene stops taking drags and zoom
  useEffect(() => {
    const desk = deskRef.current;
    if (!desk) return;
    if (!open) desk.flyTo();
    else desk.flyTo(monitorPose(innerWidth / innerHeight, card, framing));
    desk.setLocked(open);
  }, [open, ready, shape, card, framing]);

  // the monitor shows the picker's state as it changes
  useEffect(() => {
    deskRef.current?.setScreen(
      open ? { view: pickerView(picker, repos, hover, Date.now()) } : null,
    );
  }, [
    ready,
    open,
    picker.query,
    picker.caret,
    picker.cursor,
    picker.flash,
    picker.results,
    repos,
    hover,
  ]);

  // the keys and the wheel drive the picker while it is up
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target;
      if (
        t instanceof HTMLInputElement ||
        t instanceof HTMLTextAreaElement ||
        t instanceof HTMLSelectElement
      )
        return;
      // a focused button or link keeps its own enter and space
      if ((e.key === "Enter" || e.key === " ") && t instanceof Element && t.closest("a,button"))
        return;
      if (!onPickerKey(e, picker, close)) return;
      e.preventDefault();
      deskRef.current?.press(e.code);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });
  const wheel = useRef({ acc: 0, until: 0 });
  useEffect(() => {
    if (!open) return;
    const onWheel = (e: WheelEvent) => {
      deskRef.current?.press("pointer");
      const w = wheel.current,
        now = performance.now();
      if (now < w.until) return;
      w.acc += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      if (Math.abs(w.acc) < WHEEL_STEP) return;
      // the list grows upward, so the wheel pulls it the way a scroll would
      picker.move(w.acc > 0 ? -1 : 1);
      w.acc = 0;
      w.until = now + WHEEL_PAUSE;
    };
    addEventListener("wheel", onWheel, { passive: true });
    return () => removeEventListener("wheel", onWheel);
  });

  // a click on a row picks it, a double click opens it, a click on a link follows it
  const hitAt = (e: MouseEvent): ScreenHit | null =>
    open ? (deskRef.current?.screenHit(e.clientX, e.clientY) ?? null) : null;
  const onStageClick = (e: MouseEvent) => {
    const hit = hitAt(e);
    if (hit) deskRef.current?.press("pointer");
    if (hit?.kind === "row") {
      if (e.detail >= 2 && hit.index === picker.cursor) picker.accept(hit.index);
      else picker.select(hit.index);
    } else if (hit?.kind === "link") window.open(hit.href, "_blank", "noopener");
  };
  const onStageMove = (e: PointerEvent) => {
    if (!open || e.pointerType !== "mouse") return;
    const hit = hitAt(e);
    if (hit) deskRef.current?.press("pointer");
    const href = hit?.kind === "link" ? hit.href : null;
    if (href !== hover) setHover(href);
    const stage = stageRef.current;
    if (stage) stage.style.cursor = hit && hit.kind !== "screen" ? "pointer" : "";
  };
  useEffect(() => {
    if (open) return;
    setHover(null);
    if (stageRef.current) stageRef.current.style.cursor = "";
  }, [open]);

  return (
    <section
      aria-label="Colby at a desk, in voxels"
      className="relative z-10 h-dvh overflow-hidden bg-[#ebe6de] text-[#2a2622]"
    >
      <div
        ref={stageRef}
        onClick={onStageClick}
        onPointerMove={onStageMove}
        className="desk-stage absolute inset-0 [&>canvas]:block [&>canvas]:h-full [&>canvas]:w-full"
      />
      <div
        className={cn(
          "pointer-events-none absolute left-[max(16px,env(safe-area-inset-left))] top-[max(16px,env(safe-area-inset-top))] z-[3] max-w-[min(420px,calc(100vw-32px))] transition-opacity",
          open && "opacity-0",
        )}
      >
        <h1 className="m-0">
          <span className="sr-only">Colby Thomas (jrnxf)</span>
          <span
            aria-hidden="true"
            className="block w-[110px] sm:w-[150px] [&>svg]:block [&>svg]:h-auto [&>svg]:w-full"
            dangerouslySetInnerHTML={{ __html: MARK }}
          />
        </h1>
        <p className="mt-2.5 font-['Fraunces',serif] text-base font-light leading-[1.35] text-[rgba(42,38,34,0.9)] sm:text-[clamp(17px,2vw,21px)]">
          fast tools, slow mornings
          <br />
          vila chã, portugal
        </p>
      </div>

      {!open && (
        <>
          {/* the projects as plain text for screen readers and crawlers, which never open the projects view */}
          <nav aria-label="Projects list" className="sr-only">
            <ul>
              {PROJECTS.map((p) => (
                <li key={p.name}>
                  <a href={target(p)}>{p.name}</a>: {p.blurb}
                </li>
              ))}
            </ul>
          </nav>
          <div
            className={cn(
              "pointer-events-none absolute bottom-[max(60px,calc(env(safe-area-inset-bottom)+42px))] left-1/2 z-[3] -translate-x-1/2 whitespace-nowrap font-mono text-[11px] font-medium sm:text-xs",
              muted,
            )}
          >
            {phone ? "swipe to look · pinch to zoom" : "drag to look · scroll to zoom"}
          </div>
          <div className="absolute bottom-[max(14px,env(safe-area-inset-bottom))] left-1/2 z-[3] flex -translate-x-1/2 items-center gap-3">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className={cn(pill, "border-[rgba(42,38,34,0.3)] px-3 max-sm:min-h-11 max-sm:px-5")}
            >
              projects →
            </button>
            <ul className="hidden gap-3 font-mono text-xs sm:flex">
              {ABOUT_LINKS.slice(0, 2).map((l) => (
                <li key={l.label}>
                  <a
                    className="text-[rgba(42,38,34,0.6)] underline decoration-[rgba(42,38,34,0.25)] underline-offset-4 hover:text-[#2a2622]"
                    href={l.href}
                    {...(l.href.startsWith("http") ? { target: "_blank", rel: "noopener" } : {})}
                  >
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}

      {open && <SpokenPicker p={picker} />}
      {open &&
        (card ? (
          <CarouselCard p={picker} repos={repos} close={close} />
        ) : (
          <div className="absolute left-[max(16px,env(safe-area-inset-left))] top-[max(16px,env(safe-area-inset-top))] z-[3] flex items-center gap-4 whitespace-nowrap">
            <button
              type="button"
              onClick={close}
              className={cn(pill, "border-[rgba(42,38,34,0.3)] px-3")}
            >
              ← back to the desk
            </button>
            <span aria-hidden="true" className={cn("font-mono text-xs", muted)}>
              type to filter · click a row
            </span>
          </div>
        ))}
      {open && !card && (
        <label className="absolute bottom-[max(16px,env(safe-area-inset-bottom))] left-1/2 z-[3] flex -translate-x-1/2 items-center gap-2 rounded-md border border-[rgba(42,38,34,0.2)] bg-[rgba(255,255,255,0.7)] px-2.5 py-1.5 font-mono text-xs text-[rgba(42,38,34,0.6)]">
          demo · framing
          <select
            value={framing}
            onChange={(e) => {
              const f = e.currentTarget.value;
              if (!isFraming(f)) return;
              const u = new URL(location.href);
              u.searchParams.set("framing", f);
              history.replaceState(null, "", u);
              setFraming(f);
              e.currentTarget.blur();
            }}
            className="bg-transparent text-[rgba(42,38,34,0.8)] outline-none"
          >
            {(Object.keys(FRAMINGS) as Framing[]).map((k) => (
              <option key={k} value={k}>
                {FRAMINGS[k].label}
              </option>
            ))}
          </select>
        </label>
      )}
    </section>
  );
}
