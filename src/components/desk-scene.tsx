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
  PROJECTS,
  ago,
  pill,
  useRepos,
  type Project,
  type RepoFacts,
} from "@/components/projects";

const MARK = markSVG();

// The camera for the projects view. On a landscape window it looks straight at the monitor from just in front
// of his head, level, with a wide lens: the monitor, the tree, the clock and the desk's corner show. On a
// portrait one (a phone) it dives: it flies past his ear and on into the screen, and the picker then fills the
// page at the phone's own resolution (DivePicker), since the monitor's type is too small to read there.
function monitorPose(aspect: number, dive: boolean) {
  if (dive) {
    // the camera ends square on to the screen (18.2 by 10.7 units, its middle at (31.1, 23.05) on the plane
    // z = 5.71), 5 units off it, with a lens that fills the window with the screen
    const r = 5;
    const refit = (aspect: number) => {
      const half = Math.min(10.7 / 2, 18.2 / (2 * aspect)) * 0.96;
      return { r, fov: (2 * Math.atan(half / r) * 180) / Math.PI };
    };
    return {
      th: 0,
      ph: Math.PI / 2,
      ...refit(aspect),
      refit,
      look: [31.1, 23.05, 5.71] as [number, number, number],
      // past his ear and on, straight into the screen
      arrive: [4, 0, 8] as [number, number, number],
      via: [
        [38, 22.5, 18.5],
        [34, 23, 13],
      ] as [number, number, number][],
      dive: true,
    };
  }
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
    // the camera curls in past his ear from just in front of it: the curve's last handle, for a camera on his
    // right (mirrored on his left). From the opening view the camera then flies straight on along the line
    // it looks down and turns no wider than it starts
    arrive: [5, 0, -11] as [number, number, number],
    // for a start where no curve clears him: around his right side and in front of his face, checked
    // against the model
    via: [
      [38, 22.5, 18.5],
      [34, 21.3, 15.5],
    ] as [number, number, number][],
  };
}
const WHEEL_STEP = 50; // wheel delta that moves the cursor one row
const WHEEL_PAUSE = 120; // ms before the wheel can move it again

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

  // portrait or landscape: a portrait window (a phone) dives into the monitor
  const [dive, setDive] = useState(false);
  useEffect(() => {
    const onResize = () => setDive(innerWidth / innerHeight < 1.1);
    onResize();
    addEventListener("resize", onResize);
    return () => removeEventListener("resize", onResize);
  }, []);
  // after a dive the screen goes dark as the camera reaches it, then the picker comes up; on the way out both
  // fade as the camera starts back
  const [phase, setPhase] = useState<"off" | "dark" | "in">("off");
  const close = () => {
    setPhase("off");
    setOpen(false);
  };
  useEffect(() => {
    if (!open || !dive || !ready) return void setPhase("off");
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return void setPhase("in");
    const t1 = window.setTimeout(() => setPhase("dark"), 1150),
      t2 = window.setTimeout(() => setPhase("in"), 1550);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [open, dive, ready]);

  // the camera leans in on the monitor while the picker is up, and the scene stops taking drags and zoom
  useEffect(() => {
    const desk = deskRef.current;
    if (!desk) return;
    if (!open) desk.flyTo();
    else desk.flyTo(monitorPose(innerWidth / innerHeight, dive));
    desk.setLocked(open);
  }, [open, ready, dive]);

  // the monitor shows the picker's state as it changes
  useEffect(() => {
    if (open) deskRef.current?.setScreen({ view: pickerView(picker, repos, hover, Date.now()) });
    // out of a dive the screen keeps the picker while the camera pulls back out of it
    else if (dive) {
      const t = window.setTimeout(() => deskRef.current?.setScreen(null), 1100);
      return () => clearTimeout(t);
    } else deskRef.current?.setScreen(null);
  }, [
    dive,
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
      if (dive) {
        if (e.metaKey || e.altKey || e.ctrlKey) return;
        const f = {
          ArrowUp: () => picker.move(-1),
          ArrowDown: () => picker.move(1),
          Enter: () => picker.accept(),
          Escape: close,
        }[e.key];
        if (!f) return;
        f();
      } else if (!onPickerKey(e, picker, close)) return;
      e.preventDefault();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });
  useEffect(() => {
    if (open && dive) picker.setQuery("");
  }, [dive]);
  const wheel = useRef({ acc: 0, until: 0 });
  useEffect(() => {
    if (!open || dive) return;
    const onWheel = (e: WheelEvent) => {
      const w = wheel.current,
        now = performance.now();
      if (now < w.until) return;
      w.acc += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      if (Math.abs(w.acc) < WHEEL_STEP) return;
      // the monitor's list grows upward, so the wheel pulls it the way a scroll would
      picker.move(-Math.sign(w.acc));
      w.acc = 0;
      w.until = now + WHEEL_PAUSE;
    };
    addEventListener("wheel", onWheel, { passive: true });
    return () => removeEventListener("wheel", onWheel);
  });

  // a click on a row picks it, a double click opens it, a click on a link follows it. After a dive the page's
  // own picker takes the taps, so there the monitor takes no clicks
  const hitAt = (e: MouseEvent): ScreenHit | null =>
    open && !dive ? (deskRef.current?.screenHit(e.clientX, e.clientY) ?? null) : null;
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
        <Tagline />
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
      {/* a page-coloured fade behind the hint and the buttons, so the desk does not run under them */}
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-x-0 bottom-0 z-[2] h-36 bg-gradient-to-t from-[#ebe6de] from-35% to-transparent transition-opacity",
          open && "opacity-0",
        )}
      />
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
      {dive && (
        <DivePicker
          view={pickerView(picker, repos, null, Date.now())}
          p={picker}
          phase={phase}
          close={close}
        />
      )}
      {open && !dive && (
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
      )}
    </section>
  );
}

// the picker as the phone's own screen, after the camera goes into the monitor: the same terminal, in the
// page's own type at the phone's resolution, laid out tall. Taps only, no keyboard
const TC = {
  bg: "#141414",
  fg: "#e4e4e4eb",
  faint: "#e4e4e442",
  comment: "#e4e4e45e",
  rule: "#e4e4e422",
  red: "#fc6b83",
  yellow: "#f1b467",
  blue: "#87a6c4",
  keyword: "#82d2ce",
  string: "#e394dc",
  func: "#efb080",
};
function DiveLogo({ name, size }: { name: string; size: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    let raf = 0,
      paint:
        | ((
            ctx: CanvasRenderingContext2D,
            n: string,
            x: number,
            y: number,
            s: number,
            th: number,
          ) => void)
        | null = null;
    const dpr = devicePixelRatio || 1;
    c.width = c.height = Math.round(size * dpr);
    c.style.width = c.style.height = `${size}px`;
    const ctx = c.getContext("2d");
    const t0 = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!ctx || !paint) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      paint(ctx, name, 0, 0, size, 0.45 + 0.6 * Math.sin(((now - t0) / 1000) * 0.9));
    };
    void import("@/scene/logos.js").then((m) => {
      paint = m.paintLogo;
    });
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [name, size]);
  return <canvas ref={ref} aria-hidden="true" className="shrink-0" />;
}
function DivePicker({
  view,
  p,
  phase,
  close,
}: {
  view: PickerView;
  p: Picker;
  phase: "off" | "dark" | "in";
  close: () => void;
}) {
  const pr = view.project;
  const shown = phase === "in";
  const [live, setLive] = useState(false);
  if (phase !== "off" && !live) setLive(true);
  return (
    <div
      inert={!shown}
      onTransitionEnd={(e) => {
        if (e.target === e.currentTarget && phase === "off") setLive(false);
      }}
      style={{
        background: TC.bg,
        opacity: phase === "off" ? 0 : 1,
        transition:
          phase === "off"
            ? "opacity 280ms cubic-bezier(0.3, 0, 0.6, 1)"
            : "opacity 400ms cubic-bezier(0.5, 0, 0.9, 0.6)",
      }}
      className={cn("fixed inset-0 z-[6]", phase === "off" && "pointer-events-none")}
    >
      {live && (
        <div
          style={{
            color: TC.fg,
            opacity: shown ? 1 : 0,
            transition: shown ? "opacity 260ms ease-out" : "opacity 120ms ease-in",
          }}
          className="flex h-full flex-col font-mono"
        >
          <div
            className="flex items-center gap-3 border-b px-3 pt-[env(safe-area-inset-top)]"
            style={{ borderColor: "#e4e4e413" }}
          >
            <button
              type="button"
              onClick={close}
              className="flex min-h-11 items-center gap-2 pr-2 text-[13px]"
              style={{ color: TC.comment }}
            >
              ← desk
            </button>
            <span className="flex-1 truncate text-center text-[12px]" style={{ color: TC.comment }}>
              jrnxf — fzf — ~/projects
            </span>
            <span className="flex gap-[6px] pr-1">
              {[0, 1, 2].map((k) => (
                <span key={k} className="size-[9px] rounded-full bg-[#3a3a3a]" />
              ))}
            </span>
          </div>
          <div className="relative min-h-0 flex-1">
            <div className="h-full overflow-y-auto px-5 pb-8 pt-5">
              <div className="text-[12px]" style={{ color: TC.comment }}>
                {pr ? `${pr.name}/` : ""}README.md
              </div>
              {pr && (
                <>
                  <div className="mt-3 flex items-center gap-4">
                    <DiveLogo key={pr.name} name={pr.name} size={64} />
                    <div className="min-w-0">
                      <div className="text-[24px] font-semibold leading-tight">{pr.name}</div>
                      <div className="mt-1 text-[14px]">
                        <span style={{ color: TC.keyword }}>{pr.lang}</span>
                        <span style={{ color: TC.comment }}> · </span>
                        <span style={{ color: TC.yellow }}>★ {pr.stars}</span>
                      </div>
                      <div className="text-[13px]" style={{ color: TC.comment }}>
                        pushed {pr.pushed}
                      </div>
                    </div>
                  </div>
                  <p className="mt-4 text-[15px] leading-6">{pr.blurb}</p>
                  {pr.install && (
                    <>
                      <div className="mt-5 text-[14px] font-semibold" style={{ color: TC.func }}>
                        ## Install
                      </div>
                      <div className="mt-1 break-all text-[14px] leading-6">
                        <span style={{ color: TC.faint }}>$ </span>
                        <span style={{ color: TC.string }}>{pr.install}</span>
                      </div>
                    </>
                  )}
                  <div className="mt-5 text-[14px] font-semibold" style={{ color: TC.func }}>
                    ## Links
                  </div>
                  <ul>
                    {pr.links.map((href) => (
                      <li key={href}>
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener"
                          className="flex min-h-11 items-center text-[15px] underline decoration-[#87a6c455] underline-offset-4"
                          style={{ color: TC.blue }}
                        >
                          {href.replace("https://", "")} ↗
                        </a>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[#141414] to-transparent" />
          </div>
          <div
            className="border-t pb-[max(8px,env(safe-area-inset-bottom))]"
            style={{ borderColor: TC.rule }}
          >
            <div className="flex items-center gap-3 px-5 pb-1 pt-3 text-[13px]">
              <span style={{ color: TC.yellow }}>
                {view.rows.length}/{view.total}
              </span>
              <span className="h-px flex-1" style={{ background: TC.rule }} />
              <span style={{ color: TC.faint }}>tap a project</span>
            </div>
            <ul>
              {view.rows.map((r, i) => {
                const on = i === view.cursor;
                return (
                  <li key={r.name}>
                    <button
                      type="button"
                      onClick={() => p.select(i)}
                      className="relative flex min-h-11 w-full items-center gap-3 px-5 text-left text-[15px]"
                      style={{ background: on ? "#2a2a2a" : "transparent" }}
                    >
                      {on && (
                        <span
                          className="absolute inset-y-0 left-0 w-[3px]"
                          style={{ background: TC.red }}
                        />
                      )}
                      <span style={{ color: on ? "#ffffff" : TC.fg }}>{r.name}</span>
                      <span className="text-[13px]" style={{ color: TC.faint }}>
                        {r.lang}
                      </span>
                      <span className="ml-auto text-[13px]" style={{ color: TC.faint }}>
                        ★ {r.stars}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
