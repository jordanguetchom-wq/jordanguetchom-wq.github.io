import test from "node:test";
import assert from "node:assert/strict";
import { checkIsDue, weeklyCheck } from "../src/check.js";
import { applyChange, clashOf, dueOf, planImport, type Incoming } from "../src/match.js";
import { sampleState } from "../src/sample.js";
import { addDays, listDay } from "../src/days.js";
import { weeksAhead } from "../src/weeks.js";
import { standing, needed } from "../src/grades.js";
import { addCourse, emptyState, fromBackup, patch, toBackup, type State } from "../src/state.js";

const NOW = "2027-01-27";
const put = (s: State, seen: string, ...items: Partial<Incoming>[]): State => ({ ...s, tasks: items.reduce((list, i) => { const item = { title: "HW", kind: "homework", course: null, due: null, from: "you", ...i } as Incoming; return applyChange(list, planImport(list, [item])[0], seen, "new"); }, s.tasks) });

test("the check comes round a week after the last one", () => {
  const { state, course } = addCourse(emptyState(NOW), "Thermo", "2027-01-20");
  assert.equal(checkIsDue(state, "2027-01-26"), false);
  assert.equal(checkIsDue(state, NOW), true);
  assert.equal(checkIsDue({ ...state, courses: patch(state.courses, course.id, { checked: "2027-01-25" }) }, NOW), false);
  assert.equal(checkIsDue({ ...state, term: { ...state.term, end: "2027-01-20" } }, NOW), false, "not once the term is over");
  assert.equal(checkIsDue({ ...state, term: { ...state.term, start: "2027-02-01" } }, NOW), false, "not on a break, before classes start");
  assert.equal(checkIsDue(emptyState(NOW), NOW), false);
});

test("one list per class, with a note on whatever deserves a second look", () => {
  const a = addCourse(emptyState(NOW), "Thermo", "2027-01-11"), id = a.course.id;
  let s = { ...a.state, courses: patch(a.state.courses, id, { checked: "2027-01-20" }) };
  s = put(s, "2027-01-12", { title: "HW 1", course: id, due: "2027-02-01", from: "brightspace", uid: "1" }, { title: "HW 0", course: id, due: "2027-01-26" }, { title: "Quiz 1", kind: "quiz", course: id, due: "2027-01-28" }, { title: "Project", kind: "project", course: id },
    { title: "Lab 1", kind: "lab", course: id, due: "2027-02-04", from: "syllabus" }, { title: "Final exam", kind: "exam", course: id, due: "2027-05-03" });
  s = put(s, "2027-01-25", { title: "HW 1", course: id, due: "2027-02-03", from: "brightspace", uid: "1" }, { title: "HW 2", course: id, due: "2027-04-10" });
  s = { ...s, tasks: s.tasks.map((t) => (t.title === "Lab 1" ? { ...t, sources: [...t.sources, { from: "email", due: "2027-02-05", seen: "2027-01-14" }] } : t)) };
  const [thermo] = weeklyCheck(s, NOW);
  assert.deepEqual(thermo.lines.map((l) => [l.task.title, l.note]), [["HW 0", "late"], ["Quiz 1", null], ["HW 1", "moved"], ["Lab 1", "clash"], ["HW 2", "new"], ["Project", "undated"]], "the final is far off and nothing about it changed");
  assert.equal(thermo.quiet, false);
});

test("points out classes with nothing coming up", () => {
  const { state, course } = addCourse(emptyState(NOW), "Dynamics", "2027-01-11");
  const [dynamics] = weeklyCheck(put(state, "2027-01-12", { title: "Final exam", kind: "exam", course: course.id, due: "2027-05-03" }), NOW);
  assert.deepEqual([dynamics.quiet, dynamics.next?.title, dynamics.lines], [true, "Final exam", []]);
  assert.deepEqual([weeklyCheck(state, NOW)[0].quiet, weeklyCheck(state, NOW)[0].next], [true, null]);
});

test("the made-up semester shows every feature, whatever day it's opened", () => {
  for (const day of ["2027-01-13", "2027-02-28", "2027-08-29", "2027-11-24", "2026-12-26", "2028-02-29"]) {
    const s = sampleState(day), days = s.tasks.filter((t) => !t.done).map(dueOf).filter((d) => d !== null).map(listDay);
    assert.equal(s.sample, true);
    assert.equal(s.courses.length, 5);
    assert.ok(days.some((d) => d < day) && days.includes(day) && days.some((d) => d > day && d <= addDays(day, 7)), `${day}: late, today and soon`);
    assert.ok(s.tasks.some((t) => clashOf(t)) && s.tasks.some((t) => !dueOf(t)) && s.tasks.some((t) => t.steps.length > 1) && s.tasks.some((t) => t.sources.some((x) => x.moved)), `${day}: conflict, no date, steps, moved`);
    assert.ok(weeksAhead(s.tasks, s.plans, day, 8).some((w) => w.heavy), `${day}: a heavy week`);
    assert.ok(s.plans.length === 1 && s.plans[0].sessions.some((x) => !x.done), `${day}: a study plan`);
    const g = s.courses[0].grades, need = needed(g, g.categories.at(-1)!.id, 90);
    assert.ok(standing(g).percent! > 70 && need !== null && need > 50 && need < 101, `${day}: a grade worth looking at`);
    assert.deepEqual(fromBackup(toBackup(s, day), day), { ...s, lastBackup: day });
    assert.ok(s.tasks.every((t) => t.course === null || s.courses.some((c) => c.id === t.course)));
  }
});
