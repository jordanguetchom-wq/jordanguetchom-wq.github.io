import test from "node:test";
import assert from "node:assert/strict";
import { hoursOf, weeksAhead } from "../src/weeks.js";
import type { Kind, Plan, Step, Task } from "../src/types.js";

const task = (id: string, kind: Kind, due: string | null, more: Partial<Task> = {}): Task =>
  ({ id, title: id, course: "c1", kind, hours: null, done: null, note: "", steps: [], sources: [{ from: "you", due, seen: "2027-01-11" }], settled: null, added: "2027-01-11", updated: 0, ...more });
const step = (id: string, due: string | null, done = false): Step => ({ id, title: id, due, done });
const NOW = "2027-01-13"; // a Wednesday

test("work lands in the week it's due, Monday to Sunday", () => {
  const weeks = weeksAhead([task("HW 1", "homework", "2027-01-17T23:59"), task("HW 2", "homework", "2027-01-18"), task("Late", "homework", "2027-01-04"), task("Done", "homework", "2027-01-15", { done: 1 }), task("Undated", "homework", null)], [], NOW, 4);
  assert.deepEqual(weeks.map((w) => w.start), ["2027-01-11", "2027-01-18", "2027-01-25", "2027-02-01"]);
  assert.deepEqual(weeks.map((w) => w.loads.map((l) => l.title)), [["HW 1"], ["HW 2"], [], []]);
  assert.equal(weeks[0].hours, 3);
});

test("a deadline at 12:00 AM Monday belongs to Sunday's week", () => {
  assert.equal(weeksAhead([task("HW", "homework", "2027-01-18T00:00")], [], NOW, 2)[0].loads.length, 1);
});

test("hours: a guess by kind, unless the person set them", () => {
  assert.equal(hoursOf(task("x", "project", null)), 8);
  assert.equal(hoursOf(task("x", "project", null, { hours: 20 })), 20);
  assert.equal(weeksAhead([task("HW", "homework", "2027-01-15", { hours: 0.5 })], [], NOW, 1)[0].loads[0].guess, false);
});

test("steps spread a project's hours over the weeks", () => {
  const p = task("Project", "project", "2027-02-05", { hours: 12, steps: [step("CAD", "2027-01-22"), step("Build", "2027-01-29"), step("Find team", "2027-01-15", true)] });
  const weeks = weeksAhead([p], [], NOW, 4);
  assert.deepEqual(weeks.map((w) => w.hours), [0, 3, 3, 3], "a quarter each, and the finished step is behind you");
  assert.deepEqual(weeks[1].loads.map((l) => l.title), ["CAD"]);
});

test("study sessions count where they happen, instead of a lump at the exam", () => {
  const exam = task("Exam", "exam", "2027-01-28");
  const plan: Plan = { id: "p", task: "Exam", topics: [], perDay: 60, daysOff: [], start: "2027-01-18", updated: 0, sessions: [
    { id: "a", topic: null, title: "Vectors", day: "2027-01-20", minutes: 90, done: false },
    { id: "b", topic: null, title: "Forces", day: "2027-01-21", minutes: 30, done: true },
    { id: "c", topic: null, title: "Review", day: "2027-01-27", minutes: 60, done: false }] };
  const weeks = weeksAhead([exam], [plan], NOW, 3);
  assert.deepEqual(weeks.map((w) => w.hours), [0, 1.5, 1]);
  assert.equal(weeks[2].exams, 1);
});

test("all the studying for one exam in a week is one line", () => {
  const session = (id: string, day: string, minutes: number, done = false) => ({ id, topic: null, title: id, day, minutes, done });
  const plan = (task: string, ...sessions: Plan["sessions"]): Plan => ({ id: `plan-${task}`, task, topics: [], perDay: 60, daysOff: [], start: NOW, updated: 0, sessions });
  const [first, second] = weeksAhead([task("Exam A", "exam", "2027-01-28"), task("Exam B", "exam", "2027-01-29"), task("HW", "homework", "2027-01-15")],
    [plan("Exam A", session("a1", "2027-01-12", 30), session("a2", "2027-01-14", 30), session("a3", "2027-01-15", 30, true), session("a4", "2027-01-16", 60), session("a5", "2027-01-18", 45)), plan("Exam B", session("b1", "2027-01-16", 30))], NOW, 2);
  assert.deepEqual(first.loads.map((l) => [l.title, l.day, l.hours]), [["Study for Exam A", "2027-01-14", 1.5], ["HW", "2027-01-15", 3], ["Study for Exam B", "2027-01-16", 0.5]]);
  assert.deepEqual(second.loads.map((l) => [l.title, l.hours]), [["Study for Exam A", 0.75]]);
  assert.equal(new Set([...first.loads, ...second.loads].map((l) => l.id)).size, 4);
});

test("a crunch week stands out, and it says what to start early", () => {
  const tasks = [
    task("HW 1", "homework", "2027-01-15"), task("HW 2", "homework", "2027-01-22"), task("Lab", "lab", "2027-01-21"),
    task("HW 3", "homework", "2027-01-29"), task("Report", "project", "2027-01-29"), task("Exam", "exam", "2027-01-28"), task("HW 4", "homework", "2027-02-05")];
  const weeks = weeksAhead(tasks, [], NOW, 4);
  assert.deepEqual(weeks.map((w) => w.heavy), [false, false, true, false]);
  assert.deepEqual(weeks[2].advice, { task: "Report", week: "2027-01-11" }, "the biggest thing that can be started, in the lightest of the two weeks before");
});

test("two exams in one week is always a crunch", () => {
  const weeks = weeksAhead([task("Exam A", "exam", "2027-01-19", { hours: 2 }), task("Exam B", "exam", "2027-01-20", { hours: 2 })], [], NOW, 2);
  assert.equal(weeks[1].heavy, true);
});

test("a normal week is not a crunch", () => {
  const same = ["2027-01-15", "2027-01-22", "2027-01-29"].flatMap((d, i) => [task(`HW ${i}`, "homework", d), task(`Lab ${i}`, "lab", d), task(`Quiz ${i}`, "quiz", d)]);
  assert.ok(weeksAhead(same, [], NOW, 3).every((w) => !w.heavy));
});
