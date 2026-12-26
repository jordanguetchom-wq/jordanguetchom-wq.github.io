import test from "node:test";
import assert from "node:assert/strict";
import { applyChange, dueOf, planImport, type Incoming } from "../src/match.js";
import { addCourse, emptyState, fromBackup, guessTerm, merge, readState, removeCourse, removeTask, toBackup, type State } from "../src/state.js";
import type { Task } from "../src/types.js";

const NOW = "2027-01-13";
const item = (title: string, due: string | null, more: Partial<Incoming> = {}): Incoming => ({ title, kind: "homework", course: null, due, from: "you", ...more });
const withTasks = (s: State, ...items: Incoming[]): State => ({ ...s, tasks: items.reduce((list, i) => applyChange(list, planImport(list, [i])[0], NOW), s.tasks) });
const base = () => { const { state, course } = addCourse(emptyState(NOW), "ME 3310 Thermodynamics", NOW); return { state, id: course.id }; };

test("a sensible guess at the term from today's date", () => {
  assert.deepEqual(guessTerm("2026-12-26"), { name: "Spring 2027", start: "2027-01-11", end: "2027-05-07" });
  assert.deepEqual(guessTerm("2027-02-01").name, "Spring 2027");
  assert.deepEqual(guessTerm("2027-06-01").name, "Summer 2027");
  assert.deepEqual(guessTerm("2027-08-20"), { name: "Fall 2027", start: "2027-08-23", end: "2027-12-10" });
  assert.equal(guessTerm("2027-11-30").name, "Fall 2027");
});

test("each class gets the next free colour", () => {
  let s = emptyState(NOW);
  for (const name of ["Thermo", "Dynamics", "Design"]) s = addCourse(s, name, NOW).state;
  assert.deepEqual(s.courses.map((c) => c.colour), [0, 1, 2]);
  s = removeCourse(s, s.courses[1].id, false);
  assert.equal(addCourse(s, "Fluids", NOW).course.colour, 1);
});

test("a class gets a short name", () => {
  assert.equal(addCourse(emptyState(NOW), "ME 3310 Thermodynamics", NOW).course.short, "Thermodynamics");
  assert.equal(addCourse(emptyState(NOW), "Thermo", NOW).course.short, "Thermo");
});

test("deleting a Brightspace item means the next import leaves it out", () => {
  const { state, id } = base();
  let s = withTasks(state, item("Survey", "2027-01-20", { from: "brightspace", uid: "abc", course: id }));
  s = removeTask(s, s.tasks[0].id);
  assert.equal(s.tasks.length, 0);
  assert.equal(planImport(s.tasks, [item("Survey", "2027-01-20", { from: "brightspace", uid: "abc", course: id })], s.ignored)[0].what, "ignored");
});

test("removing a class: its work goes too, or stays without a class", () => {
  const { state, id } = base();
  const s = withTasks(state, item("HW 1", "2027-01-20", { course: id }), item("Pay rent", "2027-02-01"));
  assert.deepEqual(removeCourse(s, id, false).tasks.map((t) => t.title), ["Pay rent"]);
  assert.deepEqual(removeCourse(s, id, true).tasks.map((t) => [t.title, t.course]), [["HW 1", null], ["Pay rent", null]]);
});

test("a class removed with its work is left out of the next Brightspace import, but not if its work was kept", () => {
  const { state, course } = addCourse(emptyState(NOW), "ME 3310 Thermodynamics", NOW, ["ME 3310-01 Thermodynamics Spring 2027"]);
  assert.deepEqual(removeCourse(state, course.id, false).ignored, ["ME 3310-01 Thermodynamics Spring 2027"]);
  assert.deepEqual(removeCourse(state, course.id, true).ignored, []);
});

test("a backup comes back exactly as it was", () => {
  const { state, id } = base();
  const s = withTasks(state, item("HW 1", "2027-01-20T23:59", { course: id }));
  assert.deepEqual(fromBackup(toBackup(s, NOW), NOW), { ...s, lastBackup: NOW });
});

test("files that aren't backups get a plain answer", () => {
  assert.throws(() => fromBackup("hello", NOW), /isn't a Due North backup/);
  assert.throws(() => fromBackup("{}", NOW), /isn't a Due North backup/);
  assert.throws(() => fromBackup('{"app":"due-north","version":99,"state":{}}', NOW), /newer version/);
});

test("damaged data is repaired instead of crashing the app", () => {
  const s = readState({ version: 1, courses: [{ id: "c", name: "Thermo" }, null, 5, { name: "no id" }], tasks: [{ id: "t", title: "HW", sources: [{ from: "nowhere", due: "banana" }], steps: "x" }, { id: "t2" }], plans: [{ id: "p", task: "gone" }], ignored: [1, "a"], term: { start: "zzz" } }, NOW);
  assert.deepEqual(s.courses.map((c) => c.name), ["Thermo"]);
  assert.ok(Array.isArray(s.courses[0].grades.categories) && s.courses[0].grades.scale.length > 5);
  assert.deepEqual(s.tasks.map((t) => [t.title, dueOf(t), t.kind, t.steps.length]), [["HW", null, "homework", 0]]);
  assert.deepEqual(s.plans, []);
  assert.deepEqual(s.ignored, ["a"]);
  assert.equal(s.term.name, "Spring 2027");
});

test("a task pointing at a class that's gone loses the class, not the task", () => {
  const s = readState({ version: 1, courses: [], tasks: [{ id: "t", title: "HW 2", course: "gone", sources: [] }] }, NOW);
  assert.deepEqual(s.tasks.map((t) => [t.title, t.course]), [["HW 2", null]]);
});

test("merging: the newest edit wins, and deleted things stay deleted", () => {
  const { state, id } = base();
  const both = withTasks(state, item("HW 1", "2027-01-20", { course: id }), item("HW 2", "2027-01-27", { course: id }), item("HW 3", "2027-02-03", { course: id }));
  const edit = (t: Task, more: Partial<Task>, at: number): Task => ({ ...t, ...more, updated: t.updated + at });
  const laptop: State = { ...both, tasks: [edit(both.tasks[0], { done: 5 }, 100), edit(both.tasks[1], { note: "old" }, 10), both.tasks[2]] };
  const phone = removeTask({ ...both, tasks: [both.tasks[0], edit(both.tasks[1], { note: "new" }, 50), both.tasks[2]] }, both.tasks[2].id, Date.now() + 1000);
  for (const m of [merge(laptop, phone), merge(phone, laptop)]) {
    assert.deepEqual(m.tasks.map((t) => [t.title, !!t.done, t.note]).sort(), [["HW 1", true, ""], ["HW 2", false, "new"]]);
    assert.equal(m.courses.length, 1);
  }
});

test("merging two devices that were set up separately doesn't double everything", () => {
  const a = base(), b = addCourse(emptyState(NOW), "ME 3310: Thermo", NOW);
  const laptop = withTasks(a.state, item("HW 1", "2027-01-20", { course: a.id, from: "syllabus" }), item("Midterm 1", "2027-02-12", { course: a.id, kind: "exam" }));
  const phone = withTasks(b.state, item("Homework 1", "2027-01-20T23:59", { course: b.course.id, from: "brightspace", uid: "u1" }), item("HW 2", "2027-01-27", { course: b.course.id }));
  const m = merge(laptop, phone);
  assert.equal(m.courses.length, 1);
  assert.deepEqual(m.tasks.map((t) => t.title).sort(), ["HW 1", "HW 2", "Midterm 1"]);
  assert.deepEqual(m.tasks.find((t) => t.title === "HW 1")!.sources.map((s) => s.from).sort(), ["brightspace", "syllabus"]);
  assert.ok(m.tasks.every((t) => t.course === m.courses[0].id));
});

test("merging keeps a lecture and its lab apart, and pairs a nickname with the full name", () => {
  const mine = addCourse(addCourse(emptyState(NOW), "PHYS 232 Physics II", NOW).state, "Thermo", NOW).state, theirs = addCourse(addCourse(emptyState(NOW), "PHYS 233 Physics Lab", NOW).state, "ME 3310 Thermodynamics", NOW).state;
  assert.equal(merge(mine, theirs).courses.length, 3);
});

test("merging into an empty app or the sample just takes the backup", () => {
  const { state } = base();
  assert.deepEqual(merge(emptyState(NOW), state).courses, state.courses);
  assert.deepEqual(merge({ ...base().state, sample: true }, state).courses, state.courses);
});
