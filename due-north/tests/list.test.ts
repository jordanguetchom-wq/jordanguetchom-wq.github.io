import test from "node:test";
import assert from "node:assert/strict";
import { finished, listSections, movedLately, readAgo } from "../src/list.js";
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
