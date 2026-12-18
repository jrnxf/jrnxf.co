import { expect, test } from "vite-plus/test";
import { filter } from "./fuzzy";

// the picker's lines are "name  language", in star order
const LINES = ["thokr  rust", "gh-eco  go", "fsrx  rust", "drip  swift", "une.haus  typescript"];
const names = (q: string) => filter(LINES, q, (l) => l).map((m) => m.item.split(" ")[0]);

test("an empty query keeps every line in its order", () => {
  expect(names("")).toEqual(["thokr", "gh-eco", "fsrx", "drip", "une.haus"]);
});

test("a tight match outranks a scattered one, and ties keep the order", () => {
  // t and s sit 4 apart in "typescript" and 9 apart in "thokr  rust", so une.haus comes first
  expect(names("ts")).toEqual(["une.haus", "thokr"]);
  expect(names("rust")).toEqual(["thokr", "fsrx"]);
});

test("terms combine, and the operators narrow", () => {
  expect(names("rust !thokr")).toEqual(["fsrx"]);
  expect(names("^d")).toEqual(["drip"]);
  expect(names("go$")).toEqual(["gh-eco"]);
  expect(names("'haus")).toEqual(["une.haus"]);
  expect(names("zzz")).toEqual([]);
});

test("a term that is only an operator so far keeps every line, so the list does not blink empty", () => {
  for (const q of ["'", "^", "!", "!^"]) expect(names(q)).toHaveLength(5);
  expect(names("rust '")).toEqual(["thokr", "fsrx"]);
});

test("positions point at the matched letters, for the highlight", () => {
  const [m] = filter(["drip  swift"], "dp", (l) => l);
  expect(m.positions).toEqual([0, 3]);
});
