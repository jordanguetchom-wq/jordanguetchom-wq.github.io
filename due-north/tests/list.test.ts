import test from "node:test";
import assert from "node:assert/strict";
import { finished, headingFor, homeList, movedLately, readAgo, weekSoFar, type DayGroup, type Row } from "../src/list.js";
import { applyChange, planImport, setDate, type Incoming } from "../src/match.js";
import type { Plan, Task } from "../src/types.js";

const NOW = "2027-01-13"; // a Wednesday
const make = (title: string, due: string | null, more: Partial<Task> = {}): Task => {
  const item: Incoming = { title, kind: "homework", course: null, due, from: "you" };
  return { ...applyChange([], planImport([], [item])[0], NOW)[0], ...more };
};
const plan = (task: string, ...sessions: [title: string, day: string, done?: boolean][]): Plan => ({ id: `plan-${task}`, task, topics: [], perDay: 60, daysOff: [], start: NOW, updated: 0, sessions: sessions.map(([title, day, done = false]) => ({ id: title, topic: null, title, day, minutes: 30, done })) });
const nameOf = (r: Row) => r.study?.session.title ?? r.step?.title ?? r.task.title;
const show = (tasks: Task[], plans: Plan[] = []) => {
  const { next, soon, later, noDate } = homeList(tasks, plans, NOW), say = (g: DayGroup) => `${g.title}: ${g.rows.map(nameOf).join(", ")}`;
  return { next: next && nameOf(next), soon: soon.map(say), later: later.map(nameOf), noDate: noDate.map(nameOf) };
};

test("the next week is in the open, and the rest is kept apart", () => {
  assert.deepEqual(show([
    make("Later", "2027-02-20"), make("Tomorrow late", "2027-01-14T23:59"), make("Tomorrow early", "2027-01-14T09:00"), make("Today", "2027-01-13T17:00"),
    make("Late", "2027-01-10"), make("In a week", "2027-01-20"), make("Eight days", "2027-01-21"), make("No date", null), make("Done", "2027-01-14", { done: 5 }),
  ]), {
    next: "Today",
    soon: ["Late: Late", "Tomorrow: Tomorrow early, Tomorrow late", "Wed, Jan 20: In a week"],
    later: ["Eight days", "Later"],
    noDate: ["No date"],
  });
});

test("what's next is never something late, and can be far off", () => {
  assert.deepEqual(show([make("Late", "2027-01-10"), make("Far", "2027-03-01"), make("Farther", "2027-03-02")]), { next: "Far", soon: ["Late: Late"], later: ["Farther"], noDate: [] });
  assert.equal(show([make("Late", "2027-01-10"), make("Ask", null)]).next, null);
});

test("due at midnight counts for the night before", () => {
  assert.deepEqual(show([make("HW", "2027-01-13T17:00"), make("Quiz", "2027-01-14T00:00")]).soon, ["Today: Quiz"]);
});

test("a project's steps get their own rows until they're done", () => {
  const t = make("Design project", "2027-02-20", { steps: [{ id: "a", title: "Outline", due: "2027-01-15", done: false }, { id: "b", title: "Topic", due: "2027-01-12", done: true }, { id: "c", title: "Someday", due: null, done: false }] });
  assert.deepEqual(show([t]), { next: "Outline", soon: [], later: ["Design project"], noDate: [] });
  assert.deepEqual(show([{ ...t, done: 1 }]), { next: null, soon: [], later: [], noDate: [] });
});

test("studying shows up on its day, after what's due, and isn't what's next", () => {
  const exam = make("Midterm", "2027-01-25"), plans = [plan(exam.id, ["Trusses", NOW], ["Beams", NOW, true], ["Frames", "2027-01-14"])];
  assert.deepEqual(show([exam], plans), { next: "Midterm", soon: ["Today: Trusses"], later: [], noDate: [] });
  assert.deepEqual(show([exam, make("HW", NOW), make("Lab", NOW)], plans).soon, ["Today: Lab, Trusses"]);
  assert.deepEqual(show([{ ...exam, done: 1 }], plans).soon, [], "not once the exam is over");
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

test("each day has a plain heading", () => {
  assert.deepEqual([NOW, "2027-01-14", "2027-01-15", "2027-01-19", "2027-01-20", "2028-02-01"].map((d) => Object.values(headingFor(d, NOW))), [
    ["Today", "Wed, Jan 13"], ["Tomorrow", "Thu, Jan 14"], ["Friday", "Jan 15"], ["Tuesday", "Jan 19"], ["Wed, Jan 20", "in 7 days"], ["Tue, Feb 1, 2028", "in 384 days"]]);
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
