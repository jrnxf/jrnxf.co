import { useEffect, useRef } from "preact/hooks";

const NAME = "Colby Thomas";
const PLACE = "Vila Chã, PT";
// Vila Chã on the coast of Vila do Conde, to one decimal place (about 10 km)
const WEATHER_URL =
  "https://api.open-meteo.com/v1/forecast?latitude=41.3&longitude=-8.7&current=temperature_2m,weather_code";
const HOLD = 3000; // ms each fact in the second line stays before the next one decodes in
const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*";

// one word for each WMO weather code group that Open-Meteo sends
function weatherWord(code: number) {
  if (code <= 1) return "Clear";
  if (code <= 3) return "Cloudy";
  if (code <= 48) return "Fog";
  if (code <= 57) return "Drizzle";
  if (code <= 67 || (code >= 80 && code <= 82)) return "Rain";
  if (code <= 86) return "Snow";
  return "Storm";
}

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Lisbon",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

// Changes el's text to `to`, letter by letter from the left: each letter shows random glyphs for a moment, then
// locks in. The text is mono, so the line never changes width while it runs. Returns a function that stops it.
function decode(el: HTMLElement, to: string) {
  const from = el.textContent ?? "";
  const n = Math.max(from.length, to.length);
  const start = performance.now();
  let frame = 0;
  const step = (now: number) => {
    const t = now - start;
    let text = "";
    let done = true;
    for (let i = 0; i < n; i++) {
      const c = to[i] ?? "";
      if (c === " " || t > i * 22 + 260) text += c;
      else {
        done = false;
        text += t < i * 22 ? (from[i] ?? " ") : GLYPHS[(Math.random() * GLYPHS.length) | 0];
      }
    }
    el.textContent = text;
    if (!done) frame = requestAnimationFrame(step);
  };
  // the first frame is written at once, so the old text never paints for a frame after the call
  step(start);
  return () => cancelAnimationFrame(frame);
}

// The two lines under the wordmark: the name, and a line that cycles through the place, the time in Portugal
// and the weather there. Both show as plain text on load. Only the second line decodes, each time its fact changes.
// The lines are aria-hidden: screen readers get the plain text instead of the glyph noise.
export function Tagline() {
  const factRef = useRef<HTMLSpanElement>(null);
  const weather = useRef<string | null>(null);

  useEffect(() => {
    const ctl = new AbortController();
    fetch(WEATHER_URL, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const c = d?.current;
        if (typeof c?.temperature_2m === "number" && typeof c?.weather_code === "number")
          weather.current = `${Math.round(c.temperature_2m)}°C, ${weatherWord(c.weather_code)}`;
      })
      .catch(() => {});
    return () => ctl.abort();
  }, []);

  useEffect(() => {
    const fact = factRef.current;
    if (!fact) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let stop = () => {};
    const show = (text: string) => {
      stop();
      if (still) fact.textContent = text;
      else stop = decode(fact, text);
    };

    const facts = [() => PLACE, () => clock.format(new Date()), () => weather.current];
    let i = 0;
    const next = () => {
      // skips the weather when it has not come
      for (let k = 0; k < facts.length; k++) {
        i = (i + 1) % facts.length;
        const text = facts[i]();
        if (text) return show(text);
      }
    };
    const cycle = setInterval(next, HOLD);
    return () => {
      clearInterval(cycle);
      stop();
    };
  }, []);

  const line = "block min-h-[1.7em] whitespace-pre";
  return (
    <p className="mt-3 font-mono text-[11px] uppercase leading-[1.7] tracking-[0.08em] text-[rgba(42,38,34,0.55)]">
      <span className="sr-only">Colby Thomas, Vila Chã, Portugal</span>
      <span aria-hidden="true" className={line}>
        {NAME}
      </span>
      <span aria-hidden="true" ref={factRef} className={line}>
        {PLACE}
      </span>
    </p>
  );
}
