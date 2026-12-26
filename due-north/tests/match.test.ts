import test from "node:test";
import assert from "node:assert/strict";
import { agree, applyChange, clashOf, dueOf, goneFrom, planImport, sameThing, setDate, settle, type Incoming } from "../src/match.js";
import { kindOf } from "../src/things.js";
import type { From, Task } from "../src/types.js";

const NOW = "2027-01-15";
const item = (title: string, due: string | null, from: From = "syllabus", more: Partial<Incoming> = {}): Incoming => ({ title, due, from, course: "thermo", kind: kindOf(title), ...more });
/** Run a whole import and keep every change, answering "use the new date" or not. */
function bring(tasks: Task[], items: Incoming[], answer: "flag" | "new" | "old" = "flag", day = NOW): Task[] {
  return planImport(tasks, items).reduce((list, change) => applyChange(list, change, day, answer), tasks);
}
const list = (tasks: Task[]) => tasks.map((t) => [t.title, dueOf(t)]);

test("knows when two titles are the same piece of work", () => {
  const D = "2027-02-11", E = "2027-03-25";
  const yes: [string, string | null, string, string | null][] = [
    ["HW 4", D, "Homework 4: Beams", E], ["Midterm 1", D, "Exam 1", E], ["Final", D, "Final Exam", E], ["Quiz", D, "Quiz 3", D],
    ["Project proposal", D, "Project Proposal", E], ["Lab 3 report", D, "Lab 3", E], ["Midterm", D, "Midterm Exam", E], ["Assignment 2", D, "HW 2", D],
    ["Final design report", D, "Final Design Report submission", E], ["Discussion post 2", D, "Discussion Post 2", E], ["HW 4", null, "Homework 4", D],
  ];
  const no: [string, string | null, string, string | null][] = [
    ["HW 4", D, "HW 5", D], ["HW 4", D, "Quiz 4", D], ["Final exam", D, "Final project", D], ["Project proposal", D, "Project report", E],
    ["Quiz", D, "Quiz", E], ["Homework", D, "Homework", E], ["Term paper draft", D, "Term paper", E], ["Exam 1", D, "Exam", E], ["Gearbox drawing", D, "Pump drawing", E],
  ];
  for (const [a, x, b, y] of yes) assert.equal(sameThing({ title: a, due: x }, { title: b, due: y }), true, `${a} = ${b}`);
  for (const [a, x, b, y] of no) assert.equal(sameThing({ title: a, due: x }, { title: b, due: y }), false, `${a} is not ${b}`);
});

test("two dates agree when one just leaves out the time, or says midnight another way", () => {
  assert.equal(agree("2027-01-22", "2027-01-22T23:59"), true);
  assert.equal(agree("2027-01-22T23:59", "2027-01-23T00:00"), true);
  assert.equal(agree("2027-01-22T17:00", "2027-01-22T23:59"), false);
  assert.equal(agree("2027-01-22", "2027-01-23"), false);
});

test("importing the same file twice adds nothing", () => {
  const file = [item("HW 1", "2027-01-20", "brightspace", { uid: "a" }), item("Quiz", "2027-01-22", "brightspace", { uid: "b" }), item("Quiz", "2027-01-29", "brightspace", { uid: "c" })];
  const once = bring([], file), twice = bring(once, file);
  assert.equal(once.length, 3);
  assert.deepEqual(list(twice), list(once));
  assert.ok(planImport(once, file).every((c) => c.what === "same"));
});

test("a deadline moved in Brightspace moves here, and remembers where it was", () => {
  const before = bring([], [item("HW 1", "2027-01-20T23:59", "brightspace", { uid: "a" })]);
  const moved = [item("HW 1", "2027-01-22T23:59", "brightspace", { uid: "a" })];
  assert.equal(planImport(before, moved)[0].what, "moved");
  const [t] = bring(before, moved, "flag", "2027-01-18");
  assert.equal(dueOf(t), "2027-01-22T23:59");
  assert.equal(clashOf(t), null);
  assert.deepEqual([t.sources[0].was, t.sources[0].moved], ["2027-01-20T23:59", "2027-01-18"]);
});

test("Brightspace events are followed by id, even when renamed", () => {
  const before = bring([], [item("HW 1", "2027-01-20", "brightspace", { uid: "a" })]);
  const after = bring(before, [item("First assignment (updated)", "2027-01-21", "brightspace", { uid: "a" })]);
  assert.deepEqual(list(after), [["HW 1", "2027-01-21"]]);
});

test("two sources that disagree are flagged, and the earlier date holds until it's settled", () => {
  const both = bring(bring([], [item("Midterm 1", "2027-02-12")]), [item("Exam 1", "2027-02-11T09:00", "brightspace", { uid: "m" })]);
  assert.equal(both.length, 1);
  assert.deepEqual(clashOf(both[0])?.map((d) => [d.due, d.sources.map((s) => s.from)]), [["2027-02-11T09:00", ["brightspace"]], ["2027-02-12", ["syllabus"]]]);
  assert.equal(dueOf(both[0]), "2027-02-11T09:00");

  const settled = settle(both[0], "2027-02-12");
  assert.equal(clashOf(settled), null);
  assert.equal(dueOf(settled), "2027-02-12");
  // The same old answer from Brightspace doesn't bring the question back. A new one does.
  const again = bring([settled], [item("Exam 1", "2027-02-11T09:00", "brightspace", { uid: "m" })]);
  assert.equal(clashOf(again[0]), null);
  const news = bring([settled], [item("Exam 1", "2027-02-18T09:00", "brightspace", { uid: "m" })]);
  assert.deepEqual(clashOf(news[0])?.map((d) => d.due), ["2027-02-12", "2027-02-18T09:00"]);
});

test("an email about an extension can be accepted on the spot", () => {
  const before = bring([], [item("HW 4", "2027-02-05T23:59", "brightspace", { uid: "h" })]);
  const email = [item("HW 4", "2027-02-08T17:00", "email")];
  assert.equal(planImport(before, email)[0].what, "clash");
  const [t] = bring(before, email, "new");
  assert.equal(dueOf(t), "2027-02-08T17:00");
  assert.equal(clashOf(t), null);
  // Then Brightspace catches up, and everyone agrees.
  const [caught] = bring([t], [item("HW 4", "2027-02-08T17:00", "brightspace", { uid: "h" })]);
  assert.equal(clashOf(caught), null);
  const [kept] = bring(before, email, "old");
  assert.equal(dueOf(kept), "2027-02-05T23:59");
  assert.equal(clashOf(kept), null);
});

test("a date fills in a task that had none, and a time fills in a date", () => {
  const before = bring([], [item("Midterm 2", null), item("HW 1", "2027-01-22")]);
  const news = [item("Exam 2", "2027-03-25", "email"), item("HW 1", "2027-01-22T23:59", "brightspace", { uid: "x" })];
  assert.deepEqual(planImport(before, news).map((c) => c.what), ["dated", "dated"]);
  const after = bring(before, news);
  assert.deepEqual(list(after), [["Midterm 2", "2027-03-25"], ["HW 1", "2027-01-22T23:59"]]);
  assert.ok(after.every((t) => !clashOf(t)));
});

test("other classes are left alone", () => {
  const before = bring([], [item("HW 1", "2027-01-20")]);
  const after = bring(before, [item("HW 1", "2027-01-22", "syllabus", { course: "fluids" })]);
  assert.equal(after.length, 2);
});

test("two items in one import never land on the same task", () => {
  const before = bring([], [item("Quiz", "2027-01-22")]);
  const after = bring(before, [item("Quiz 1", "2027-01-22"), item("Quiz 1", "2027-01-22")]);
  assert.equal(after.length, 2);
});

test("a finished task stays finished when it's imported again", () => {
  const [t] = bring([], [item("HW 1", "2027-01-20", "brightspace", { uid: "a" })]);
  const after = bring([{ ...t, done: 5 }], [item("HW 1", "2027-01-20", "brightspace", { uid: "a" })]);
  assert.equal(after.length, 1);
  assert.equal(after[0].done, 5);
});

test("things thrown away before aren't pushed again", () => {
  const items = [item("Guest lecture", "2027-02-12", "brightspace", { uid: "g" })];
  assert.equal(planImport([], items, ["g"])[0].what, "ignored");
});

test("changing a date by hand wins over the sources, until one of them changes", () => {
  const [t] = bring([], [item("HW 1", "2027-01-20", "brightspace", { uid: "a" })]);
  const mine = setDate(t, "2027-01-25", NOW);
  assert.equal(dueOf(mine), "2027-01-25");
  assert.equal(clashOf(mine), null);
  assert.equal(clashOf(bring([mine], [item("HW 1", "2027-01-20", "brightspace", { uid: "a" })])[0]), null);
  assert.equal(clashOf(bring([mine], [item("HW 1", "2027-01-27", "brightspace", { uid: "a" })])[0])?.length, 2);
  assert.equal(dueOf(setDate(mine, null, NOW)), null, "a date can be taken off again");
});

test("notices when something disappears from Brightspace", () => {
  const all = [item("HW 1", "2027-01-20", "brightspace", { uid: "a" }), item("HW 2", "2027-01-27", "brightspace", { uid: "b" }), item("HW 3", "2027-02-03", "brightspace", { uid: "c" })];
  const tasks = bring([], all);
  assert.deepEqual(goneFrom(tasks, [all[0], all[2]], NOW).map((t) => t.title), ["HW 2"]);
  assert.deepEqual(goneFrom(tasks, all.slice(0, 2), NOW).map((t) => t.title), [], "past the end of the file, there's no telling");
  assert.deepEqual(goneFrom(tasks, [item("Essay", "2027-02-20", "brightspace", { uid: "z", course: "english" })], NOW), [], "a file for another class says nothing about this one");
});
