import test from "node:test";
import assert from "node:assert/strict";
import { applyChange, planImport, type Incoming } from "../src/match.js";
import { oneNow, remindersFor, twoToShow } from "../src/reminders.js";
import { sampleState } from "../src/sample.js";
import { addCourse, emptyState, fromBackup, patch, readState, toBackup, USUAL_REMINDERS, type State } from "../src/state.js";
import type { Reminders } from "../src/types.js";

// A Wednesday.
const TODAY = "2027-01-13", NOW = `${TODAY}T10:00`;
const OFF: Reminders = { evening: null, hours: 0, study: null, weekly: null };

/** Two classes, plus whatever the test needs. "Statics" goes in as `course: "Statics"`. */
function given(on: Partial<Reminders>, ...items: Partial<Incoming>[]): State {
  const a = addCourse(emptyState(TODAY), "Statics", TODAY), b = addCourse(a.state, "Physics II", TODAY);
  const tasks = items.reduce((list, i) => {
    const item = { title: "HW 6", kind: "homework", due: null, from: "you", ...i, course: b.state.courses.find((c) => c.name === i.course)?.id ?? null } as Incoming;
    return applyChange(list, planImport(list, [item])[0], TODAY, "new");
  }, b.state.tasks);
  return { ...b.state, tasks, reminders: { ...OFF, ...on } };
}
const said = (s: State, now = NOW) => remindersFor(s, now).map((r) => [r.at, r.title, r.text]);

test("the evening before, one thing: its name, when and which class", () => {
  assert.deepEqual(said(given({ evening: "19:00" }, { title: "HW 6: Trusses", course: "Statics", due: "2027-01-15T23:59" })),
    [["2027-01-14T19:00", "HW 6: Trusses", "Due tomorrow at 11:59 PM · Statics"]]);
});

test("the evening before, several things: one reminder that lists them all", () => {
  const s = given({ evening: "20:30" }, { title: "HW 6: Trusses", course: "Statics", due: "2027-01-15T23:59" }, { title: "Lab 4 report", course: "Physics II", due: "2027-01-15T17:00" }, { title: "Read chapter 3", due: "2027-01-15" });
  assert.deepEqual(said(s), [["2027-01-14T20:30", "3 things due tomorrow", "Lab 4 report (Physics II), 5:00 PM\nHW 6: Trusses (Statics), 11:59 PM\nRead chapter 3"]]);
});

test("an exam isn't due, it just happens", () => {
  const s = given({ evening: "19:00", hours: 3 }, { title: "Midterm 1", kind: "exam", course: "Statics", due: "2027-01-28T14:00" });
  assert.deepEqual(said(s), [["2027-01-27T19:00", "Midterm 1", "Tomorrow at 2:00 PM · Statics"], ["2027-01-28T11:00", "Midterm 1", "Today at 2:00 PM · Statics"]]);
});

test("midnight belongs to the evening before it", () => {
  const s = given({ evening: "19:00", hours: 3 }, { title: "Quiz 2", kind: "quiz", due: "2027-01-16T00:00" });
  assert.deepEqual(said(s), [["2027-01-14T19:00", "Quiz 2", "Due tomorrow at midnight"], ["2027-01-15T21:00", "Quiz 2", "Due tonight at midnight"]]);
});

test("on the day: hours before if there's a time, 9 AM in one go if there isn't", () => {
  const s = given({ hours: 3 }, { title: "HW 6", course: "Statics", due: "2027-01-15T23:59" }, { title: "HW 7", course: "Physics II", due: "2027-01-15T23:59" }, { title: "Read chapter 3", due: "2027-01-15" }, { title: "Survey", due: "2027-01-15" }, { title: "Essay 1", due: "2027-01-18" });
  assert.deepEqual(said(s), [
    ["2027-01-15T09:00", "2 things due today", "Read chapter 3\nSurvey"],
    ["2027-01-15T20:59", "HW 6", "Due tonight at 11:59 PM · Statics"],
    ["2027-01-15T20:59", "HW 7", "Due tonight at 11:59 PM · Physics II"],
    ["2027-01-18T09:00", "Essay 1", "Due today"]]);
  // Only the ones about a single task can offer a Done button.
  assert.deepEqual(remindersFor(s, NOW).map((r) => s.tasks.find((t) => t.id === r.task)?.title), [undefined, "HW 6", "HW 7", "Essay 1"]);
});

test("nothing rings at night: it waits for 8 AM, or comes at 9 PM the evening before if that's too late", () => {
  const at = (due: string, hours: number) => remindersFor(given({ hours }, { due }), NOW)[0].at;
  assert.equal(at("2027-01-20T11:00", 3), "2027-01-20T08:00");
  assert.equal(at("2027-01-20T10:00", 3), "2027-01-20T08:00");
  assert.equal(at("2027-01-20T14:00", 12), "2027-01-20T08:00");
  assert.equal(at("2027-01-20T09:00", 3), "2027-01-20T08:00");
  assert.equal(at("2027-01-20T08:59", 3), "2027-01-19T21:00");
  assert.equal(at("2027-01-20T05:00", 3), "2027-01-19T21:00");
  assert.equal(at("2027-01-20T02:00", 3), "2027-01-19T21:00");
  assert.equal(at("2027-01-20T01:59", 3), "2027-01-19T22:59");
  assert.equal(at("2027-01-20T10:00", 12), "2027-01-19T22:00");
  assert.equal(said(given({ hours: 3 }, { due: "2027-01-20T08:00" }))[0][2], "Due tomorrow at 8:00 AM");
});

test("nothing that's done, late, undated or already past", () => {
  const s = given({ evening: "19:00", hours: 3 }, { title: "Late", due: "2027-01-12" }, { title: "Undated" }, { title: "Done", due: "2027-01-20" }, { title: "Too soon to remind", due: "2027-01-13T12:00" });
  assert.deepEqual(said({ ...s, tasks: s.tasks.map((t) => (t.title === "Done" ? { ...t, done: 1 } : t)) }), []);
});

test("one that's no use any more says so, for a phone that was switched off", () => {
  const s = given({ evening: "19:00", hours: 3, study: "16:00", weekly: "17:00" }, { due: "2027-01-22T17:00" }, { title: "Essay", due: "2027-01-22" });
  assert.deepEqual(remindersFor(s, NOW).slice(0, 4).map((r) => [r.at, r.until]), [
    ["2027-01-17T17:00", "2027-01-19T00:00"], // "the week ahead" still makes sense on Monday
    ["2027-01-21T19:00", "2027-01-22T00:00"],
    ["2027-01-22T09:00", "2027-01-23T00:00"],
    ["2027-01-22T14:00", "2027-01-22T17:00"]]);
});

test("two places with different dates: it reminds for the earlier one, and says so", () => {
  let s = given({ evening: "19:00" }, { title: "Quiz 3", kind: "quiz", course: "Physics II", due: "2027-01-20", from: "syllabus" });
  const item: Incoming = { title: "Quiz 3", kind: "quiz", course: s.courses[1].id, due: "2027-01-22", from: "email" };
  s = { ...s, tasks: applyChange(s.tasks, planImport(s.tasks, [item])[0], TODAY) };
  assert.deepEqual(said(s), [["2027-01-19T19:00", "Quiz 3", "Due tomorrow, or Fri, Jan 22 · Physics II"]]);
});

test("steps of something big count too", () => {
  const s = given({ evening: "19:00", hours: 3 }, { title: "Design project", course: "Statics", due: "2027-02-10" });
  s.tasks[0] = { ...s.tasks[0], steps: [{ id: "a", title: "Pick a topic", due: "2027-01-20", done: false }, { id: "b", title: "Sketch it", due: "2027-01-21", done: true }] };
  assert.deepEqual(said(s).slice(0, 2), [["2027-01-19T19:00", "Pick a topic", "Due tomorrow, for Design project · Statics"], ["2027-01-20T09:00", "Pick a topic", "Due today, for Design project · Statics"]]);
  assert.equal(remindersFor(s, NOW)[0].task, undefined, "Done would finish the whole project");
});

test("study days: what to study, for how long, and how close the exam is", () => {
  const s = given({ study: "16:00" }, { title: "Midterm 1", kind: "exam", course: "Statics", due: "2027-01-28T10:00" });
  const session = (id: string, title: string, day: string, minutes: number, done = false) => ({ id, topic: title.startsWith("Practice") ? null : id, title, day, minutes, done });
  s.plans = [{ id: "p", task: s.tasks[0].id, topics: [], perDay: 90, daysOff: [], start: TODAY, updated: 0, sessions: [session("a", "Trusses", "2027-01-14", 45), session("b", "Moments", "2027-01-15", 45, true), session("c", "Force vectors", "2027-01-27", 30), session("d", "Practice test and review", "2027-01-27", 60)] }];
  assert.deepEqual(said(s), [
    ["2027-01-14T16:00", "Study Trusses for 45 minutes", "Midterm 1 is in 14 days · Statics"],
    ["2027-01-27T16:00", "1 hour 30 minutes of studying today", "Force vectors, 30 minutes (Midterm 1)\nPractice test and review, 1 hour (Midterm 1)"]]);
  assert.equal(remindersFor(s, NOW)[0].open, "exams");
  s.plans[0].sessions[2].done = true;
  assert.deepEqual(said(s)[1].slice(1), ["Practice test and review, 1 hour", "Midterm 1 is tomorrow · Statics"]);
  assert.deepEqual(said({ ...s, tasks: patch(s.tasks, s.tasks[0].id, { done: 1 }) }), [], "not once the exam is over");
});

test("Sundays: the week ahead, and a check-up when it's time for one", () => {
  const s = given({ weekly: "17:00" }, { title: "HW 6", course: "Statics", due: "2027-01-18T23:59" }, { title: "Quiz 3", kind: "quiz", course: "Physics II", due: "2027-01-24" }, { title: "HW 7", due: "2027-01-25" });
  const checked = (day: string): State => ({ ...s, courses: s.courses.map((c) => ({ ...c, checked: day })) });
  const all = remindersFor(checked("2027-01-13"), NOW);
  assert.deepEqual([all[0].at, all[0].title, all[0].text, all[0].open], ["2027-01-17T17:00", "The week ahead: 2 things due", "Mon: HW 6 (Statics)\nSun: Quiz 3 (Physics II)", "home"]);
  assert.deepEqual([all[1].at, all[1].title, all[1].text, all[1].open], ["2027-01-24T17:00", "The week ahead: 1 thing due", "Mon: HW 7\nIt's also time for your check-up. It takes 2 minutes.", "check"]);
  assert.deepEqual([all[2].at, all[2].title, all[2].text, all[2].open], ["2027-01-31T17:00", "Nothing due this coming week?", "Do a quick check-up to be sure nothing's missing.", "check"]);
  assert.ok(all.at(-1)!.at <= `${s.term.end}T17:00`, "it stops when the term does");
  assert.equal(all.length, 16);
});

test("Sundays: it stays quiet on a break, and asks about an empty week once classes have started", () => {
  const s = { ...given({ weekly: "17:00" }), term: { name: "Spring 2027", start: "2027-02-01", end: "2027-05-14" } };
  assert.equal(remindersFor(s, NOW)[0].at, "2027-02-07T17:00");
});

test("before they're on, it shows the first two about something that's due, and no Sundays", () => {
  const s = given({ evening: "19:00", hours: 3, weekly: "17:00" }, { title: "HW 1", course: "Statics", due: "2027-02-12T23:59" });
  assert.deepEqual(twoToShow(s, NOW).map((r) => [r.at, r.title]), [["2027-02-11T19:00", "HW 1"], ["2027-02-12T20:59", "HW 1"]]);
  assert.deepEqual(twoToShow(given({ evening: "19:00", weekly: "17:00" }), NOW).map((r) => [r.at, r.title]), [["", "HW 4"], ["", "The week ahead: 5 things due"]], "made-up ones when nothing's due yet");
});

test("showing one right now: the next thing due, with nothing said that isn't true today", () => {
  const s = given({ evening: "19:00" }, { title: "Lab 1", due: "2027-01-12" }, { title: "HW 1", course: "Statics", due: "2027-02-12T23:59" }), one = oneNow(s, NOW);
  assert.deepEqual([one.title, one.text, one.task], ["HW 1", "Due Fri, Feb 12 at 11:59 PM · Statics", undefined]);
  assert.equal(one.open, `task/${s.tasks.find((t) => t.title === "HW 1")!.id}`);
  assert.equal(oneNow(given({}), NOW).title, "HW 4", "a made-up one when nothing's due");
});

test("Sundays: a tough week is called one, and a long list is cut short", () => {
  const s = given({ weekly: "17:00" }, ...Array.from({ length: 8 }, (_, i) => ({ title: `HW ${i + 1}`, due: `2027-01-${19 + (i >> 2)}` })));
  assert.deepEqual(said(s)[0].slice(1), ["A tough week ahead: 8 things due", "Tue: HW 1\nTue: HW 2\nTue: HW 3\nTue: HW 4\nWed: HW 5\nand 3 more"]);
});

test("the sample semester never rings", () => {
  assert.deepEqual(remindersFor(sampleState(TODAY), NOW), []);
});

test("which reminders are on is saved, and bad values fall back to the usual", () => {
  const s = { ...given({}), reminders: { evening: "20:15", hours: 6, study: null, weekly: null } };
  assert.deepEqual(readState(JSON.parse(JSON.stringify(s)), TODAY).reminders, s.reminders);
  assert.deepEqual(fromBackup(toBackup(s, TODAY), TODAY).reminders, s.reminders);
  assert.deepEqual(emptyState(TODAY).reminders, USUAL_REMINDERS);
  const { reminders: _, ...old } = s; // saved before reminders existed
  assert.deepEqual(readState(old, TODAY).reminders, USUAL_REMINDERS);
  assert.deepEqual(readState({ ...s, reminders: { evening: "25:00", hours: -2, study: 7, weekly: "5pm" } }, TODAY).reminders, USUAL_REMINDERS);
});
