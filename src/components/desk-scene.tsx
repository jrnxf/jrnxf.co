import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { DeskHandle, PickerView, ScreenHit } from "@/scene/deskapp.js";
import { markSVG } from "@/scene/mark.js";
// where the still picture of the scene's first frame sits (made by demos/still.ts, with the picture)
import STILL_BOX from "@/scene/still.json";
import { cn } from "@/lib/utils";
import { filter, type Match } from "@/lib/fuzzy";
import { Tagline } from "@/components/tagline";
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
// The camera for the projects view. On a wide window it looks straight at the monitor from just in front of his
// head, level, with a wide lens: the monitor, the tree, the clock and the desk's corner show. On a phone, or
// below LIST_MIN_W, it looks over his right shoulder instead and backs off until a w-unit wide span (the
// monitor is 20) fits across the screen and h units fit down it, and `lift` of the visible height moves the
// monitor up, clear of the card.
function monitorPose(aspect: number, card: boolean) {
  if (!card) {
    // a w by h span around the screen's middle fits at a FOV-degree lens; the screen is 20 by 12 units, its
    // middle at (31, 23), and the camera's eye height is y
    const [FOV, w, h, y] = [80, 34, 21, 21];
    // the camera must stay in the pocket of air under his chin, in front of his chest (its z at most 18.3,
    // so r at most 12.5), so a narrow window widens the lens rather than backing off into him
    // the scene refits it at each resize
    const refit = (aspect: number) => {
      const need = (t: number) => Math.max(w / (2 * t * aspect), h / (2 * t));
      const r = Math.min(need(Math.tan((FOV / 2) * (Math.PI / 180))), 12.5);
      const fov = Math.max(
        FOV,
        (2 * Math.atan(Math.max(w / (2 * r * aspect), h / (2 * r))) * 180) / Math.PI,
      );
      return { r, fov };
    };
    return {
      th: 0,
      ph: Math.PI / 2,
      ...refit(aspect),
      refit,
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
  // the live state: two keys can arrive before the next render, so each change reads and writes this, not s
  const live = useRef(START);
  const update = (f: (cur: PickerState) => PickerState) => {
    live.current = f(live.current);
    setS(live.current);
  };
  const line = (p: Project) => `${p.name}  ${repos[p.name].lang}`;
  const matches = (query: string) => filter(PROJECTS, query, line);
  const results = useMemo(() => matches(s.query), [s.query, repos]);
  useEffect(() => {
    if (open) update(() => START);
  }, [open]);
  // fzf puts the cursor on the best match at each change; an emptied query keeps the project it was on
  const setQuery = (query: string, caret = query.length) =>
    update((cur) => {
      // an edit that leaves the query as it was (delete at its end) moves the caret only
      if (query === cur.query) return { ...cur, caret: Math.max(0, Math.min(query.length, caret)) };
      const keep = matches(cur.query)[cur.cursor]?.item;
      const at = !query && keep ? matches(query).findIndex((m) => m.item === keep) : 0;
      return {
        query,
        caret: Math.max(0, Math.min(query.length, caret)),
        cursor: Math.max(0, at),
        flash: "",
      };
    });
  const select = (cursor: number) =>
    update((cur) => {
      const last = Math.max(0, matches(cur.query).length - 1);
      return { ...cur, cursor: Math.max(0, Math.min(last, cursor)), flash: "" };
    });
  const move = (d: number) => select(live.current.cursor + d);
  const caretTo = (caret: number) =>
    update((cur) => ({ ...cur, caret: Math.max(0, Math.min(cur.query.length, caret)) }));
  const accept = (index = live.current.cursor) => {
    const m = matches(live.current.query)[index];
    if (!m) return;
    const url = target(m.item);
    window.open(url, "_blank", "noopener");
    // a short note: the prompt line is narrow, and the new tab shows where it went
    update((cur) => ({ ...cur, cursor: index, flash: "opened ↗" }));
  };
  return { ...s, results, setQuery, select, move, caretTo, accept, now: () => live.current };
}
type Picker = ReturnType<typeof usePicker>;

// fzf's keys: ↑ and ctrl-p/k move up the list (away from the prompt), ↓ and ctrl-n/j down, enter opens, esc
// clears the query and then leaves, and the readline keys edit the query
function onPickerKey(e: KeyboardEvent, p: Picker, close: () => void) {
  if (e.metaKey || e.altKey) return false;
  const { query: q, caret: c } = p.now();
  if (e.ctrlKey) {
    // the picker is a terminal, so it takes the readline keys, as a terminal app in a browser does. A copy
    // of selected text still goes to the browser
    if (e.key.toLowerCase() === "c" && getSelection()?.toString()) return false;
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

// the card has no prompt: the arrows step through the projects and esc leaves
function onCardKey(e: KeyboardEvent, p: Picker, close: () => void) {
  if (e.metaKey || e.ctrlKey || e.altKey) return false;
  const step = (
    { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>
  )[e.key];
  if (step) p.move(step);
  else if (e.key === "Escape") close();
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
  const cur = p.results[p.cursor]?.item;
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
          {cur ? (
            <>
              <span className={muted}>{String(p.cursor + 1).padStart(2, "0")}</span>
              <span>{cur.name}</span>
              <span className="flex items-center gap-1 tabular-nums text-[rgba(42,38,34,0.6)]">
                <StarIcon />
                {repos[cur.name].stars}
              </span>
            </>
          ) : (
            <span className={muted}>no match</span>
          )}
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
        {cur ? cur.blurb : `Nothing matches "${p.query}". Press esc to clear it.`}
      </p>
      <div className="flex min-h-11 items-center justify-center gap-1 font-mono text-xs">
        {cur && (
          <a
            href={github(cur)}
            target="_blank"
            rel="noopener"
            aria-label={`${cur.name} on GitHub`}
            className={cn(quiet, "inline-flex h-11 w-11 items-center justify-center rounded-full")}
          >
            <GithubIcon />
          </a>
        )}
        {cur?.demo && (
          <a
            href={cur.demo}
            target="_blank"
            rel="noopener"
            className={cn(quiet, "inline-flex h-11 items-center rounded-full px-2.5")}
          >
            {cur.demoLabel ?? "demo"} ↗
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
// `still` is the still picture as a data URL: the build passes the file, and the browser passes what the
// build wrote into the page, so the picture is in the page once and not in the script as well
export function DeskScene({ still }: { still?: string }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const deskRef = useRef<DeskHandle | null>(null);
  const stillRef = useRef<HTMLImageElement>(null);
  const [ready, setReady] = useState(false);
  const [phone, setPhone] = useState(false);
  const [open, setOpen] = useState(false); // the projects view, with the picker on the monitor
  const repos = useRepos();
  const picker = usePicker(open, repos);
  const [hover, setHover] = useState<string | null>(null);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    let cancelled = false;
    void import("@/scene/deskapp.js").then(({ startDesk }) => {
      if (cancelled) return;
      deskRef.current = startDesk({
        stage,
        backdrop: "white",
        // removed by hand, in the frame the canvas first shows the voxels, so the two never show together
        onFirstFrame: () => {
          if (stillRef.current) stillRef.current.hidden = true;
        },
      });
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
  // the card shows no prompt, so a query typed on the monitor goes when the card takes over
  useEffect(() => {
    if (card) picker.setQuery("");
  }, [card]);

  // the camera leans in on the monitor while the picker is up, and the scene stops taking drags and zoom
  useEffect(() => {
    const desk = deskRef.current;
    if (!desk) return;
    if (!open) desk.flyTo();
    else desk.flyTo(monitorPose(innerWidth / innerHeight, card));
    desk.setLocked(open);
  }, [open, ready, shape, card]);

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
      if (!(card ? onCardKey : onPickerKey)(e, picker, close)) return;
      e.preventDefault();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });
  const wheel = useRef({ acc: 0, until: 0 });
  useEffect(() => {
    if (!open) return;
    const onWheel = (e: WheelEvent) => {
      const w = wheel.current,
        now = performance.now();
      if (now < w.until) return;
      w.acc += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      if (Math.abs(w.acc) < WHEEL_STEP) return;
      // the monitor's list grows upward, so the wheel pulls it the way a scroll would; the card steps on
      picker.move(Math.sign(w.acc) * (card ? 1 : -1));
      w.acc = 0;
      w.until = now + WHEEL_PAUSE;
    };
    addEventListener("wheel", onWheel, { passive: true });
    return () => removeEventListener("wheel", onWheel);
  });

  // a click on a row picks it, a double click opens it, a click on a link follows it. The card view has its
  // own arrows and links, so there the monitor takes no clicks
  const hitAt = (e: MouseEvent): ScreenHit | null =>
    open && !card ? (deskRef.current?.screenHit(e.clientX, e.clientY) ?? null) : null;
  const onStageClick = (e: MouseEvent) => {
    const hit = hitAt(e);
    if (hit?.kind === "row") {
      if (e.detail >= 2 && hit.index === picker.cursor) picker.accept(hit.index);
      else picker.select(hit.index);
    } else if (hit?.kind === "link") window.open(hit.href, "_blank", "noopener");
  };
  const onStageMove = (e: PointerEvent) => {
    if (!open || e.pointerType !== "mouse") return;
    const hit = hitAt(e);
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
      {/* the scene's first frame as a still, in the page from the first paint. The opening move starts at a
          fixed distance, centred, so the scene takes the same share of the viewport's height on every screen
          and the still sits where the canvas will draw it. Reduced motion has no opening move, so no still */}
      {still && (
        <img
          ref={stillRef}
          data-still
          src={still}
          alt=""
          decoding="sync"
          style={{
            top: `${STILL_BOX.top * 100}svh`,
            height: `${STILL_BOX.tall * 100}svh`,
            left: `calc(50% + ${STILL_BOX.left * 100}svh)`,
          }}
          className="pointer-events-none absolute w-auto max-w-none motion-reduce:hidden"
        />
      )}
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
        <Tagline start={ready} />
      </div>

      {/* the projects as plain text for screen readers and crawlers, which never open the projects view */}
      {!open && (
        <nav aria-label="Projects list" className="sr-only">
          <ul>
            {PROJECTS.map((p) => (
              <li key={p.name}>
                <a href={target(p)}>{p.name}</a>: {p.blurb}
              </li>
            ))}
          </ul>
        </nav>
      )}
      {/* the hint and the buttons fade out with the words above as the projects view opens, and stay in the
          page (inert) so they can fade back in */}
      <div
        aria-hidden={open}
        className={cn(
          "pointer-events-none absolute bottom-[max(60px,calc(env(safe-area-inset-bottom)+42px))] left-1/2 z-[3] -translate-x-1/2 whitespace-nowrap font-mono text-[11px] font-medium transition-opacity sm:text-xs",
          muted,
          open && "opacity-0",
        )}
      >
        {phone ? "swipe to look · pinch to zoom" : "drag to look · scroll to zoom"}
      </div>
      <div
        inert={open}
        className={cn(
          "absolute bottom-[max(14px,env(safe-area-inset-bottom))] left-1/2 z-[3] flex -translate-x-1/2 items-center gap-3 transition-opacity",
          open && "pointer-events-none opacity-0",
        )}
      >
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
              type to filter · enter or double-click opens
            </span>
          </div>
        ))}
    </section>
  );
}
