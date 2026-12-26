import test from "node:test";
import assert from "node:assert/strict";
import { byDay, finished, listSections, movedLately, readAgo, weekSoFar } from "../src/list.js";
import { applyChange, planImport, setDate, type Incoming } from "../src/match.js";
import type { Task } from "../src/types.js";

const NOW = "2027-01-13"; // a Wednesday
const make = (title: string, due: string | null, more: Partial<Task> = {}): Task => {
  const item: Incoming = { title, kind: "homework", course: null, due, from: "you" };
  return { ...applyChange([], planImport([], [item])[0], NOW)[0], ...more };
};
const show = (tasks: Task[]) => listSections(tasks, NOW).map((s) => [s.key, ...s.days.map((d) => `${d.day ?? "-"}: ${d.rows.map((r) => r.step?.title ?? r.task.title).join(", ")}`)]);

test("everything lands in the right section, earliest first", () => {
  assert.deepEqual(show([
    make("Later", "2027-02-20"), make("Tomorrow late", "2027-01-14T23:59"), make("Tomorrow early", "2027-01-14T09:00"), make("Today", "2027-01-13T17:00"),
    make("Late", "2027-01-10"), make("In a week", "2027-01-20"), make("Eight days", "2027-01-21"), make("No date", null), make("Done", "2027-01-14", { done: 5 }),
  ]), [
    ["late", "2027-01-10: Late"],
    ["today", "2027-01-13: Today"],
    ["soon", "2027-01-14: Tomorrow early, Tomorrow late", "2027-01-20: In a week"],
    ["none", "-: No date"],
    ["later", "2027-01-21: Eight days", "2027-02-20: Later"]]);
});

test("due at midnight counts for the night before", () => {
  assert.deepEqual(show([make("Quiz", "2027-01-14T00:00")]), [["today", "2027-01-13: Quiz"]]);
});

test("a project's steps get their own rows until they're done", () => {
  const t = make("Design project", "2027-02-20", { steps: [{ id: "a", title: "Outline", due: "2027-01-15", done: false }, { id: "b", title: "Topic", due: "2027-01-12", done: true }, { id: "c", title: "Someday", due: null, done: false }] });
  assert.deepEqual(show([t]), [["soon", "2027-01-15: Outline"], ["later", "2027-02-20: Design project"]]);
  assert.deepEqual(show([{ ...t, done: 1 }]), []);
});

test("done things come back newest first", () => {
  assert.deepEqual(finished([make("A", null, { done: 1 }), make("B", null, { done: 3 }), make("C", null)]).map((t) => t.title), ["B", "A"]);
});

test("a moved deadline is pointed out for a week", () => {
  const first: Incoming = { title: "HW 1", kind: "homework", course: null, due: "2027-01-20", from: "brightspace", uid: "u" };
  let tasks = applyChange([], planImport([], [first])[0], "2027-01-06");
  tasks = applyChange(tasks, planImport(tasks, [{ ...first, due: "2027-01-22" }])[0], NOW, "new");
  assert.equal(movedLately(tasks[0], NOW), "2027-01-20");
  assert.equal(movedLately(tasks[0], "2027-01-20"), "2027-01-20");
  assert.equal(movedLately(tasks[0], "2027-01-21"), null);
  assert.equal(movedLately(setDate(tasks[0], "2027-01-20", NOW), NOW), null, "not if it's back where it was");
});

test("says how old the Brightspace file is", () => {
  assert.deepEqual([null, NOW, "2027-01-12", "2027-01-08"].map((d) => readAgo(d, NOW)), [null, "today", "yesterday", "5 days ago"]);
});

test("the home list has a plain heading for each day", () => {
  const groups = byDay([make("Late", "2027-01-10"), make("Later one", "2027-01-12"), make("Now", "2027-01-13T17:00"), make("Next", "2027-01-14"), make("Soon", "2027-01-15"), make("Tuesday", "2027-01-19"), make("Far", "2027-01-25"), make("Next year", "2028-02-01"), make("Ask", null)], NOW);
  assert.deepEqual(groups.map((g) => [g.title, g.away, g.rows.map((r) => r.task.title).join(", ")]), [
    ["Late", "", "Late, Later one"], ["Today", "Wed, Jan 13", "Now"], ["Tomorrow", "Thu, Jan 14", "Next"], ["Friday", "Jan 15, in 2 days", "Soon"], ["Tuesday", "Jan 19, in 6 days", "Tuesday"],
    ["No due date yet", "", "Ask"], ["Mon, Jan 25", "in 12 days", "Far"], ["Tue, Feb 1, 2028", "in 384 days", "Next year"]]);
  assert.equal(new Set(groups.map((g) => g.key)).size, groups.length);
});

test("this week counts what's done, what's left and what's late", () => {
  const w = weekSoFar([make("Done", "2027-01-12", { done: 1 }), make("Friday", "2027-01-15"), make("Late this week", "2027-01-11"), make("Late before", "2027-01-08"), make("Done before", "2027-01-08", { done: 1 }),
    make("Monday", "2027-01-18"), make("Sunday midnight", "2027-01-18T00:00"), make("Sunday", "2027-01-17"), make("No date", null)], NOW);
  assert.deepEqual(w.done.map((t) => t.title), ["Done"]);
  assert.deepEqual(w.left.map((t) => t.title), ["Late this week", "Friday", "Sunday", "Sunday midnight"]);
  assert.deepEqual([w.late, w.big, w.small], [2, "4 things left this week", "1 of 5 done"]);
});

test("the headline still says something useful when the week is empty or finished", () => {
  const says = (...tasks: Task[]) => { const { big, small } = weekSoFar(tasks, NOW); return [big, small]; };
  assert.deepEqual(says(make("A", "2027-01-15"), make("B", "2027-01-14", { done: 1 })), ["1 thing left this week", "1 of 2 done"]);
  assert.deepEqual(says(make("A", "2027-01-15", { done: 1 }), make("B", "2027-01-19"), make("C", "2027-01-24"), make("D", "2027-01-25")), ["You're done for the week", "2 things due next week"]);
  assert.deepEqual(says(make("A", "2027-01-15", { done: 1 })), ["You're done for the week", "Nothing due next week either"]);
  assert.deepEqual(says(make("Essay", "2027-02-01"), make("Exam", "2027-01-28")), ["Nothing due this week", "Next is Exam, in 15 days"]);
  assert.deepEqual(says(make("Essay", null)), ["Nothing due this week", "Nothing with a date after that either"]);
});
