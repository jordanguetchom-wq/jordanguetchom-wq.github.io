// Is "Thermo" the same class as "ME 3310-01 Thermodynamics Spring 2027"? People use short names, and files use long ones.

import { tidyCourseName } from "./brightspace.js";
import { courseCode, type Named } from "./quickAdd.js";

const SMALL_WORDS = /^(?:of|the|and|for|in|to|an?|with|on|intro|introduction|introductory|class|course)$/;
const NUMERALS: Record<string, string> = { i: "1", ii: "2", iii: "3", iv: "4" };
/** Nicknames that aren't just the start of the word. */
const NICKNAMES: Record<string, string> = { stat: "statistics", stats: "statistics", orgo: "organic", ochem: "organic chemistry", diffeq: "differential equations", linalg: "linear algebra", compsci: "computer science", polisci: "political science" };

interface Parts { /** "ME 3310" */ code: string; department: string; words: string[]; /** The 3 in Calculus III. */ number: string; isLab: boolean }

function partsOf(raw: string): Parts {
  const { name } = tidyCourseName(raw), code = courseCode(name)?.join(" ").toUpperCase() ?? "";
  const all = (name.slice(code.length).toLowerCase().match(/[a-z]+|\d+/g) ?? []).flatMap((w) => (NUMERALS[w] ?? NICKNAMES[w] ?? w).split(" "));
  const isLab = (w: string) => /^lab(?:s|oratory)?$/.test(w), department = code.split(" ")[0].toLowerCase();
  return { code, department: NICKNAMES[department] ?? department, words: all.filter((w) => !/^\d/.test(w) && !isLab(w) && !SMALL_WORDS.test(w)), number: all.find((w) => /^\d/.test(w)) ?? "", isLab: all.some(isLab) };
}

/** 2 for the same word, 1 when one is the start of the other, like "calc" and "calculus". */
function sameWord(a: string, b: string): number {
  const [x, y] = [a, b].map((w) => w.replace(/s$/, ""));
  return x === y ? 2 : Math.min(x.length, y.length) >= 2 && (x.startsWith(y) || y.startsWith(x)) ? 1 : 0;
}

/** How well a name fits inside a longer one. Every word of it has to be there, or be the department ("Physics" and PHYS 101). */
function fits(name: Parts, longer: Parts): number {
  let score = 0;
  for (const w of name.words) {
    const isDepartment = w === longer.department || (longer.department.length > 2 && sameWord(w, longer.department) > 0);
    const best = Math.max(isDepartment ? 0.5 : 0, ...longer.words.map((x) => sameWord(w, x)));
    if (!best) return 0;
    score += best;
  }
  return score && score - Math.max(0, longer.words.length - name.words.length) * 0.1;
}

function likeness(a: Parts, b: Parts): number {
  if (a.isLab !== b.isLab || (a.number && b.number && a.number !== b.number)) return 0;
  const score = Math.max(fits(a, b), fits(b, a));
  return score && score + (a.number === b.number ? (a.number ? 2 : 0) : -0.2);
}

/** Which class on the list a name belongs to, or null if none of them. Course codes settle it when both have one. */
export function pickClass<C extends Named>(name: string, courses: C[]): C | null {
  const it = partsOf(name);
  let best: C | null = null, most = 0;
  for (const c of courses) {
    const names = [c.name, ...c.labels].map(partsOf), codes = names.map((n) => n.code).filter(Boolean);
    const score = it.code && codes.length ? (codes.includes(it.code) ? 100 : 0) : Math.max(...names.map((n) => likeness(n, it)));
    if (score > most) { best = c; most = score; }
  }
  return best;
}
