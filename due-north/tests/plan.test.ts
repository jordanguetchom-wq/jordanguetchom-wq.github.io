import test from "node:test";
import assert from "node:assert/strict";
import { addDays, daysBetween, weekday } from "../src/days.js";
import { makePlan, minutesOn, type PlanRequest } from "../src/plan.js";
import type { Grip, Kind, Plan, Task, Topic } from "../src/types.js";

const task = (id: string, kind: Kind, due: string): Task => ({ id, title: id, course: "c1", kind, hours: null, done: null, note: "", steps: [], sources: [{ from: "you", due, seen: "2027-01-11" }], settled: null, added: "2027-01-11", updated: 0 });
const topics = (...grips: Grip[]): Topic[] => grips.map((grip, i) => ({ id: `t${i}`, name: `Topic ${i + 1}`, grip }));
const EXAM = "2027-02-12"; // a Friday
const ask = (more: Partial<PlanRequest> = {}): PlanRequest => ({ exam: EXAM, topics: topics(1, 2, 3), perDay: 60, daysOff: [], start: "2027-01-29", finished: [], roomOn: () => 60, ...more });
const visits = (sessions: { topic: string | null; day: string }[], id: string) => sessions.filter((s) => s.topic === id).map((s) => s.day);

test("shaky topics get three visits, okay two, solid one, and there's a review the day before", () => {
  const { sessions, left } = makePlan(ask());
  assert.deepEqual(["t0", "t1", "t2"].map((t) => visits(sessions, t).length), [3, 2, 1]);
  const last = sessions.at(-1)!;
  assert.equal(last.topic, null);
  assert.equal(last.day, addDays(EXAM, -1));
  assert.deepEqual(left, []);
});

test("visits to a topic are on different days, spread out, and all before the exam", () => {
  const { sessions } = makePlan(ask());
  const [a, b, c] = visits(sessions, "t0");
  assert.ok(daysBetween(a, b) >= 2 && daysBetween(b, c) >= 2, `${a} ${b} ${c}`);
  assert.ok(sessions.every((s) => s.day >= "2027-01-29" && s.day < EXAM));
  assert.deepEqual(sessions.map((s) => s.day), sessions.map((s) => s.day).sort());
});

test("no day goes over the limit, and days off stay empty", () => {
  const { sessions } = makePlan(ask({ topics: topics(1, 1, 1, 2, 2), daysOff: [0, 6] }));
  const byDay = new Map<string, number>();
  for (const s of sessions) { byDay.set(s.day, (byDay.get(s.day) ?? 0) + s.minutes); assert.ok(![0, 6].includes(weekday(s.day)), s.day); }
  assert.ok([...byDay.values()].every((m) => m <= 60), JSON.stringify([...byDay]));
});

test("too much for the time there is: later visits go first, and it says so", () => {
  const { sessions, left } = makePlan(ask({ topics: topics(1, 1, 1, 1), start: "2027-02-07" }));
  assert.ok([0, 1, 2, 3].every((i) => visits(sessions, `t${i}`).length >= 1), "every topic still gets a first visit");
  assert.ok(left.length > 0 && left.every((l) => l.visit > 1));
  const hopeless = makePlan(ask({ topics: topics(1, 1, 1, 1, 1, 1), start: "2027-02-10" }));
  assert.ok(hopeless.left.some((l) => l.visit === 1), "even first visits can fail to fit");
  assert.ok(hopeless.sessions.length > 0);
});

test("the exam is tomorrow, or already here", () => {
  assert.equal(makePlan(ask({ start: "2027-02-11" })).sessions.every((s) => s.day === "2027-02-11"), true);
  assert.deepEqual(makePlan(ask({ start: EXAM })).sessions, []);
});

test("planning again keeps what's finished and only plans the rest", () => {
  const first = makePlan(ask());
  const finished = first.sessions.filter((s) => s.topic === "t0").slice(0, 1).map((s) => ({ ...s, done: true }));
  const again = makePlan(ask({ start: "2027-02-03", finished }));
  assert.ok(again.sessions.some((s) => s.id === finished[0].id && s.done));
  assert.equal(visits(again.sessions, "t0").length, 3);
  assert.ok(again.sessions.filter((s) => !s.done).every((s) => s.day >= "2027-02-03"));
});

test("the time in a day shrinks around other deadlines and other exams' study time", () => {
  const plan: Plan = { id: "p2", task: "Other exam", topics: [], perDay: 60, daysOff: [], start: "2027-02-01", updated: 0, sessions: [{ id: "s", topic: null, title: "x", day: "2027-02-08", minutes: 45, done: false }] };
  const tasks = [task("HW", "homework", "2027-02-03"), task("Other exam", "exam", "2027-02-10"), task("Exam 3", "exam", "2027-02-06")];
  const room = minutesOn({ tasks, plans: [plan], exam: "mine", perDay: 60 });
  assert.equal(room("2027-01-31"), 60);
  assert.equal(room("2027-02-02"), 30, "the day before homework is due");
  assert.equal(room("2027-02-03"), 30);
  assert.equal(room("2027-02-05"), 0, "the day before an exam with no plan of its own");
  assert.equal(room("2027-02-08"), 15, "45 minutes already promised to the other exam");
  assert.equal(room("2027-02-10"), 30, "exam day");
});

test("a finished task doesn't take up time", () => {
  const room = minutesOn({ tasks: [{ ...task("HW", "homework", "2027-02-03"), done: 1 }], plans: [], exam: "mine", perDay: 60 });
  assert.equal(room("2027-02-03"), 60);
});
