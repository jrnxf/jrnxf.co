// fzf-style filtering for the projects picker on the monitor. A query is terms split on spaces, and every term
// must match (AND). A plain term matches its letters in order with gaps (fuzzy). 'term matches as one run,
// ^term at the start, term$ at the end, and !term keeps only the lines that do not match.
//
// Scoring follows fzf's idea in a smaller form: each matched letter scores, a letter right after the one before
// it scores more, a letter at a word start scores more, and each gap costs a little. Ties keep the given order.

export type Match<T> = { item: T; score: number; positions: number[] };

const isBoundary = (s: string, i: number) =>
  i === 0 || /[^a-z0-9]/i.test(s[i - 1]) || (/[a-z]/.test(s[i - 1]) && /[A-Z]/.test(s[i]));

const run = (from: number, length: number) => Array.from({ length }, (_, k) => from + k);

// the shortest window that holds the pattern's letters in order: scan forward to the end of the first full
// match, then back from there to its latest start, as fzf v1 does
function fuzzy(text: string, pattern: string) {
  const t = text.toLowerCase();
  let ti = 0,
    pi = 0;
  while (ti < t.length && pi < pattern.length) {
    if (t[ti] === pattern[pi]) pi++;
    ti++;
  }
  if (pi < pattern.length) return null;
  const end = ti;
  let start = end - 1;
  for (pi = pattern.length - 1; start >= 0; start--)
    if (t[start] === pattern[pi] && --pi < 0) break;
  const positions: number[] = [];
  for (let i = start, k = 0; i < end && k < pattern.length; i++)
    if (t[i] === pattern[k]) {
      positions.push(i);
      k++;
    }
  let score = 0;
  positions.forEach((p, k) => {
    score += 16;
    if (k > 0 && p === positions[k - 1] + 1) score += 12;
    if (isBoundary(text, p)) score += 10;
  });
  score -= (positions[positions.length - 1] - positions[0] + 1 - positions.length) * 2;
  return { score, positions };
}

function matchTerm(text: string, term: string) {
  const negate = term.startsWith("!");
  let t = negate ? term.slice(1) : term;
  // a term that is only operators so far (', ^, !^, ...) is half typed: it keeps every line, as in fzf
  if (!t.replace(/^['^]|\$$/g, "")) return { score: 0, positions: [] as number[] };
  const low = text.toLowerCase();
  let found: { score: number; positions: number[] } | null;
  if (t.startsWith("'")) {
    t = t.slice(1).toLowerCase();
    const at = low.indexOf(t);
    found = at >= 0 ? { score: 20 * t.length, positions: run(at, t.length) } : null;
  } else if (t.startsWith("^")) {
    t = t.slice(1).toLowerCase();
    found = low.startsWith(t) ? { score: 24 * t.length, positions: run(0, t.length) } : null;
  } else if (t.endsWith("$")) {
    t = t.slice(0, -1).toLowerCase();
    found = low.endsWith(t)
      ? { score: 20 * t.length, positions: run(low.length - t.length, t.length) }
      : null;
  } else found = fuzzy(text, t.toLowerCase());
  if (negate) return found ? null : { score: 0, positions: [] };
  return found;
}

// every item whose line matches all the query's terms, best first. An empty query keeps every item in order.
export function filter<T>(items: T[], query: string, line: (item: T) => string): Match<T>[] {
  const terms = query.trim().split(/\s+/).filter(Boolean);
  const out: (Match<T> & { order: number })[] = [];
  items.forEach((item, order) => {
    const text = line(item);
    let score = 0;
    const positions = new Set<number>();
    for (const term of terms) {
      const m = matchTerm(text, term);
      if (!m) return;
      score += m.score;
      m.positions.forEach((p) => positions.add(p));
    }
    out.push({ item, score, positions: [...positions].sort((a, b) => a - b), order });
  });
  return out
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .map(({ item, score, positions }) => ({ item, score, positions }));
}
