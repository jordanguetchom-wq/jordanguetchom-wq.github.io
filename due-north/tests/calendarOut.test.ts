import test from "node:test";
import assert from "node:assert/strict";
import { readCalendar } from "../src/calendarFile.js";
import { toCalendar } from "../src/calendarOut.js";
import { applyChange, planImport, type Incoming } from "../src/match.js";
import { addCourse, emptyState, type State } from "../src/state.js";

const NOW = "2027-01-13";
function sample(): State {
  const { state, course } = addCourse(emptyState(NOW), "ME 3310 Thermodynamics", NOW);
  const items: Incoming[] = [
    { title: "HW 4: Entropy, part 1; and a long name, with commas, that has to be folded over several lines é", kind: "homework", course: course.id, due: "2027-01-22T23:59", from: "brightspace", uid: "x" },
    { title: "Midterm", kind: "exam", course: course.id, due: "2027-02-12", from: "syllabus" },
    { title: "Finished", kind: "homework", course: course.id, due: "2027-01-15", from: "you" },
    { title: "No date", kind: "homework", course: course.id, due: null, from: "you" }];
  const tasks = items.reduce((list, i) => applyChange(list, planImport(list, [i])[0], NOW), state.tasks);
  tasks[2] = { ...tasks[2], done: 1 };
  tasks[1] = { ...tasks[1], steps: [{ id: "s1", title: "Formula sheet", due: "2027-02-10", done: false }, { id: "s2", title: "Done step", due: "2027-02-09", done: true }] };
  return { ...state, tasks, plans: [{ id: "p", task: tasks[1].id, topics: [], perDay: 60, daysOff: [], start: NOW, updated: 0, sessions: [{ id: "z", topic: null, title: "Entropy", day: "2027-02-01", minutes: 45, done: false }] }] };
}

test("the file reads back with the same titles and dates", () => {
  const events = readCalendar(toCalendar(sample(), { dayBefore: true, hoursBefore: 3, study: true }));
  assert.deepEqual(events.map((e) => [e.title, e.start]), [
    ["HW 4: Entropy, part 1; and a long name, with commas, that has to be folded over several lines é (Thermodynamics)", "2027-01-22T23:59"],
    ["Study: Entropy (Thermodynamics)", "2027-02-01"],
    ["Formula sheet (Thermodynamics)", "2027-02-10"],
    ["Midterm (Thermodynamics)", "2027-02-12"]]);
});

test("follows the rules calendar apps are strict about", () => {
  const file = toCalendar(sample(), { dayBefore: true, hoursBefore: 3, study: true });
  assert.ok(file.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n") && file.endsWith("END:VCALENDAR\r\n"));
  assert.ok(!/[^\r]\n/.test(file), "every line ends in CRLF");
  assert.ok(file.split("\r\n").every((l) => new TextEncoder().encode(l).length <= 75), "no line over 75 bytes");
  assert.equal(file.match(/BEGIN:VEVENT/g)!.length, file.match(/DTSTAMP:\d{8}T\d{6}Z/g)!.length);
  assert.ok(!file.includes("\r\n\r\n"));
});

test("reminders: the day before and a few hours before", () => {
  const file = toCalendar(sample(), { dayBefore: true, hoursBefore: 3, study: false });
  const event = (title: string) => file.replace(/\r\n /g, "").split("BEGIN:VEVENT").find((e) => e.includes(`SUMMARY:${title}`))!;
  assert.match(event("HW 4"), /TRIGGER:-P1D[\s\S]+TRIGGER:-PT3H/);
  assert.match(event("Midterm"), /TRIGGER:-PT15H/, "no time given: 9 AM the day before");
  assert.ok(!file.includes("Study:"));
  assert.ok(!toCalendar(sample(), { dayBefore: false, hoursBefore: 0, study: false }).includes("VALARM"));
});

test("exporting again updates the same events", () => {
  const s = sample(), ids = (f: string) => f.match(/UID:.+/g);
  assert.deepEqual(ids(toCalendar(s, { dayBefore: true, hoursBefore: 0, study: true })), ids(toCalendar(s, { dayBefore: true, hoursBefore: 0, study: true })));
});

test("two dates still in dispute are both mentioned", () => {
  const s = sample(), t = s.tasks[1];
  s.tasks[1] = { ...t, sources: [...t.sources, { from: "email", due: "2027-02-15", seen: NOW }] };
  assert.match(toCalendar(s, { dayBefore: false, hoursBefore: 0, study: false }).replace(/\r\n /g, ""), /DESCRIPTION:[^\r]*email says Mon\\, Feb 15/);
});
