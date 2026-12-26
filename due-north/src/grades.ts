// The grade calculator. It stands on its own: numbers in, numbers out.
//
// The idea: a class is a few categories (homework 20%, exams 50%...). Each category has an average.
// The grade is the weighted average of those averages, counting only the categories graded so far.

import type { Category, GradeBook } from "./types.js";

export const SCALE: GradeBook["scale"] = [["A", 93], ["A-", 90], ["B+", 87], ["B", 83], ["B-", 80], ["C+", 77], ["C", 73], ["C-", 70], ["D+", 67], ["D", 63], ["D-", 60], ["F", 0]];

/** Computers store 0.1 + 0.2 as 0.30000000000000004, so compare with a little slack. */
const SLACK = 1e-9;

/** The average in one category, or null if nothing's graded. `fill` pretends every ungraded item got that percentage. */
export function categoryPercent(c: Category, fill?: number): number | null {
  const items = c.items.length || fill === undefined ? c.items : [{ score: null, outOf: 100 }];
  let marks: { percent: number; size: number }[] = [];
  for (const i of items) {
    const percent = i.score === null ? fill : (i.score / i.outOf) * 100;
    if (percent !== undefined && i.outOf > 0) marks.push({ percent, size: c.byPoints ? i.outOf : 1 });
  }
  if (!marks.length) return null;
  marks.sort((a, b) => b.percent - a.percent);
  marks = marks.slice(0, Math.max(1, marks.length - c.dropLowest));
  const add = (numbers: number[]) => numbers.reduce((sum, n) => sum + n, 0);
  return add(marks.map((m) => m.percent * m.size)) / add(marks.map((m) => m.size));
}

/** What the weights add up to. 100 if they're percentages, anything if they're points. */
export const weightTotal = (g: GradeBook): number => g.categories.reduce((sum, c) => sum + (c.extra ? 0 : c.weight), 0);

/** Combine category averages. Categories where `percent` gives null are left out. */
function combine(g: GradeBook, percent: (c: Category) => number | null): number | null {
  let earned = 0, counted = 0, bonus = 0;
  for (const c of g.categories) {
    const p = percent(c);
    if (p === null) continue;
    if (c.extra) bonus += (c.weight * p) / (weightTotal(g) || 100);
    else { earned += c.weight * p; counted += c.weight; }
  }
  return counted ? earned / counted + bonus : null;
}

export interface Standing { percent: number | null; letter: string | null; /** How much of the final grade is in, from 0 to 1. */ graded: number }

export function standing(g: GradeBook): Standing {
  const percent = combine(g, (c) => categoryPercent(c)), total = weightTotal(g);
  const inSoFar = g.categories.reduce((sum, c) => sum + (c.extra || categoryPercent(c) === null ? 0 : c.weight), 0);
  return { percent, letter: percent === null ? null : letterFor(percent, g.scale), graded: total ? inSoFar / total : 0 };
}

export function letterFor(percent: number, scale: GradeBook["scale"]): string {
  return (scale.find(([, from]) => percent >= from - SLACK) ?? scale.at(-1) ?? ["?"])[0];
}

/** Is there anything still to be graded in this category? */
export const hasLeft = (c: Category): boolean => !c.items.length || c.items.some((i) => i.score === null);

/** The final grade, if each category with something left goes the way `guess` says. */
export function finish(g: GradeBook, guess: (c: Category) => number | null): number | null {
  return combine(g, (c) => { const g = hasLeft(c) ? guess(c) : null; return g === null ? categoryPercent(c) : categoryPercent(c, g); });
}

/** The final grade for every score from 0 to 200 in steps of 0.1. Kept, because each letter asks for the same list. */
let lastList: { g: GradeBook; on: string; finals: number[] } | null = null;
function finalsFor(g: GradeBook, on: string): number[] {
  if (lastList?.g !== g || lastList.on !== on) {
    const now = standing(g).percent;
    // Other categories with no grades yet are assumed to go like the grade so far.
    const finalWith = (score: number) => finish(g, (c) => (c.id === on ? score : categoryPercent(c) === null && !c.extra ? now ?? score : null)) ?? 0;
    lastList = { g, on, finals: Array.from({ length: 2001 }, (_, i) => finalWith(i / 10)) };
  }
  return lastList.finals;
}

/**
 * The score needed on what's left of one category to finish with `target`: that score or anything above it is enough.
 * 0 means it's safe already, over 100 means it's out of reach. Null if that category is finished.
 */
export function needed(g: GradeBook, on: string, target: number): number | null {
  const chosen = g.categories.find((c) => c.id === on);
  if (!chosen || !hasLeft(chosen) || !chosen.weight) return null;
  const finals = finalsFor(g, on);
  // Start at 200 and come down for as long as the grade holds up.
  let best = Infinity;
  for (let i = finals.length - 1; i >= 0 && finals[i] >= target - SLACK; i--) best = i / 10;
  return best;
}

/** One decimal at most, cut off and never rounded up: 92.96 isn't a 93. */
export const sayPercent = (p: number): string => String(Math.floor(p * 10 + 1e-6) / 10);
