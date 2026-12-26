import test from "node:test";
import assert from "node:assert/strict";
import { categoryPercent, finish, letterFor, needed, SCALE, sayPercent, standing, weightTotal } from "../src/grades.js";
import type { Category, GradeBook } from "../src/types.js";

const cat = (id: string, weight: number, scores: (number | null | [number | null, number])[], more: Partial<Category> = {}): Category =>
  ({ id, name: id, weight, items: scores.map((s, i) => ({ id: `${id}${i}`, name: `${id} ${i + 1}`, score: Array.isArray(s) ? s[0] : s, outOf: Array.isArray(s) ? s[1] : 100 })), dropLowest: 0, byPoints: false, extra: false, ...more });
const book = (...categories: Category[]): GradeBook => ({ categories, scale: SCALE, target: "B" });
const near = (got: number | null, want: number) => assert.ok(got !== null && Math.abs(got - want) < 0.005, `got ${got}, want ${want}`);

test("one category: each item counts the same, unless it goes by points", () => {
  near(categoryPercent(cat("hw", 20, [[8, 10], [90, 100]])), 85);
  near(categoryPercent(cat("hw", 20, [[8, 10], [90, 100]], { byPoints: true })), 98 / 110 * 100);
  assert.equal(categoryPercent(cat("hw", 20, [null, null])), null);
  near(categoryPercent(cat("hw", 20, [100, null, 50])), 75);
});

test("dropping the lowest", () => {
  near(categoryPercent(cat("quiz", 10, [40, 80, 90], { dropLowest: 1 })), 85);
  near(categoryPercent(cat("quiz", 10, [40, 80, 90], { dropLowest: 2 })), 90);
  near(categoryPercent(cat("quiz", 10, [40], { dropLowest: 1 })), 40); // nothing to drop to yet
  near(categoryPercent(cat("quiz", 10, [[2, 10], [30, 50], [9, 10]], { dropLowest: 1, byPoints: true })), 39 / 60 * 100);
});

test("the grade so far only counts what's been graded", () => {
  const g = book(cat("Homework", 20, [90, 100]), cat("Midterm", 30, [80]), cat("Final", 50, []));
  const s = standing(g);
  near(s.percent, (20 * 95 + 30 * 80) / 50);
  near(s.graded, 0.5);
  assert.equal(s.letter, "B");
  assert.deepEqual(standing(book(cat("Final", 100, []))), { percent: null, letter: null, graded: 0 });
});

test("weights can be points instead of percentages", () => {
  const g = book(cat("Homework", 200, [90]), cat("Exams", 300, [70]));
  near(standing(g).percent, 78);
  assert.equal(weightTotal(g), 500);
});

test("extra credit adds on top without counting in the total", () => {
  const g = book(cat("Work", 100, [80]), cat("Bonus", 5, [100], { extra: true }));
  near(standing(g).percent, 85);
  assert.equal(weightTotal(g), 100);
  near(standing(book(cat("Work", 100, [80]), cat("Bonus", 5, [], { extra: true }))).percent, 80);
});

test("what's needed on the final", () => {
  const g = book(cat("Homework", 20, [95]), cat("Midterm", 30, [80]), cat("Final", 50, []));
  // 19 + 24 = 43 points banked. 83 needs 40 of the last 50.
  assert.equal(needed(g, "Final", 83), 80);
  assert.equal(needed(g, "Final", 93), 100);
  assert.equal(needed(g, "Final", 95), 104, "over 100 means out of reach, and by how much");
  assert.equal(needed(g, "Final", 40), 0, "already safe");
  assert.equal(needed(g, "Homework", 90), null, "nothing left there");
});

test("needed scores round up, so hitting the number shown is always enough", () => {
  const g = book(cat("Work", 60, [82.3]), cat("Final", 40, []));
  const score = needed(g, "Final", 87)!;
  assert.equal(score, Math.round(score * 10) / 10);
  assert.ok(finish(g, () => score)! >= 87);
  assert.ok(finish(g, () => score - 0.1)! < 87);
});

test("other empty categories are assumed to go like the grade so far", () => {
  const g = book(cat("Homework", 40, [80]), cat("Project", 20, []), cat("Final", 40, []));
  // 32 + 16 + 0.4x = 80
  assert.equal(needed(g, "Final", 80), 80);
  assert.equal(needed(book(cat("Homework", 50, []), cat("Final", 50, [])), "Final", 90), 90, "nothing graded yet: the same score on everything");
});

test("needed on what's left of a category that's partly graded", () => {
  const g = book(cat("Exams", 100, [70, null]));
  assert.equal(needed(g, "Exams", 80), 90);
  const drops = book(cat("Exams", 100, [50, 90, null], { dropLowest: 1 }));
  assert.equal(needed(drops, "Exams", 80), 70);
});

test("letters", () => {
  assert.equal(letterFor(93, SCALE), "A");
  assert.equal(letterFor(92.99, SCALE), "A-");
  assert.equal(letterFor(59.9, SCALE), "F");
  assert.equal(letterFor(104, SCALE), "A");
  assert.equal(sayPercent(92.96), "92.9", "never shown rounded up past a cutoff");
  assert.equal(sayPercent(87), "87");
  assert.equal(sayPercent(0.1 + 0.2 + 82.7), "83");
});

test("dropping by points: scoring a bit better can cost you, so the answer is the score that's safe from there up", () => {
  // Below 50% the big test is what's dropped, and the grade is 86. Just above, the small quiz is dropped and it's 70.
  const g = book(cat("C", 100, [[5, 10], [null, 100], [90, 100]], { byPoints: true, dropLowest: 1 }));
  assert.equal(needed(g, "C", 75), 60);
  assert.equal(needed(g, "C", 70), 0);
});

test("dropping one of several equal scores always drops the same one", () => {
  const c = cat("C", 100, [[null, 43], [null, 78], [null, 6], [40, 49]], { byPoints: true, dropLowest: 1 });
  const at = Array.from({ length: 700 }, (_, i) => categoryPercent(c, i / 10)!);
  assert.ok(at.every((p, i) => i === 0 || p >= at[i - 1]), "a better score never lowers the average here");
});
