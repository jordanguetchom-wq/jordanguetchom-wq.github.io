import test from "node:test";
import assert from "node:assert/strict";
import { readBrightspace, tidyCourseName } from "../src/brightspace.js";
import { readCalendar } from "../src/calendarFile.js";

process.env.TZ = "America/Chicago";

const file = (...events: string[][]) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...events.flatMap((e) => ["BEGIN:VEVENT", ...e, "END:VEVENT"]), "END:VCALENDAR"].join("\r\n");
const THERMO = "LOCATION:ME 3310-01 Thermodynamics Spring 2027";
const due = (text: string) => readBrightspace(text).items.map((i) => [i.title, i.due]);

test("reads times in UTC, in a named zone, floating, and all-day", () => {
  const times = readCalendar(file(
    ["UID:1", "SUMMARY:winter", "DTSTART:20270123T055900Z"],
    ["UID:2", "SUMMARY:after the clocks change", "DTSTART:20270402T045900Z"],
    ["UID:3", "SUMMARY:zone", "DTSTART;TZID=America/New_York:20270122T235900"],
    ["UID:4", "SUMMARY:floating", "DTSTART:20270122T170000"],
    ["UID:5", "SUMMARY:all day", "DTSTART;VALUE=DATE:20270122"],
  )).map((e) => e.start);
  assert.deepEqual(times, ["2027-01-22T23:59", "2027-04-01T23:59", "2027-01-22T22:59", "2027-01-22T17:00", "2027-01-22"]);
});

test("joins folded lines and undoes escaping", () => {
  const [e] = readCalendar(file(["UID:1", "SUMMARY:Homework 1\\, part 2\\; bea", " ms", "DTSTART;VALUE=DATE:20270122", "DESCRIPTION:Line one\\nLine two"]));
  assert.equal(e.title, "Homework 1, part 2; beams");
  assert.equal(e.description, "Line one\nLine two");
});

test("Available, Availability Ends and Due for one quiz become one task on its due date", () => {
  const { items } = readBrightspace(file(
    ["UID:a", "SUMMARY:Quiz 1 - Available", THERMO, "DTSTART:20270118T140000Z"],
    ["UID:b", "SUMMARY:Quiz 1 - Due", THERMO, "DTSTART:20270123T055900Z"],
    ["UID:c", "SUMMARY:Quiz 1 - Availability Ends", THERMO, "DTSTART:20270125T055900Z"],
  ));
  assert.equal(items.length, 1);
  assert.deepEqual([items[0].title, items[0].due, items[0].uid, items[0].sure], ["Quiz 1", "2027-01-22T23:59", "b", true]);
  assert.match(items[0].note ?? "", /open until Sun, Jan 24/);
});

test("with no due date, the day it closes is the deadline. An opening date alone is not", () => {
  const { items, opensOnly } = readBrightspace(file(
    ["UID:a", "SUMMARY:Quiz 2 - Availability Starts", THERMO, "DTSTART:20270201T140000Z"],
    ["UID:b", "SUMMARY:Quiz 2 - Availability Ends", THERMO, "DTSTART:20270206T055900Z"],
    ["UID:c", "SUMMARY:Lecture notes - Available", THERMO, "DTSTART:20270201T140000Z"],
  ));
  assert.deepEqual(items.map((i) => [i.title, i.due]), [["Quiz 2", "2027-02-05T23:59"]]);
  assert.match(items[0].note ?? "", /closes/i);
  assert.equal(opensOnly, 1);
});

test("a weekly quiz with the same name each time stays separate", () => {
  assert.deepEqual(due(file(
    ["UID:a", "SUMMARY:Weekly Quiz - Due", THERMO, "DTSTART;VALUE=DATE:20270122"],
    ["UID:b", "SUMMARY:Weekly Quiz - Due", THERMO, "DTSTART;VALUE=DATE:20270129"],
  )), [["Weekly Quiz", "2027-01-22"], ["Weekly Quiz", "2027-01-29"]]);
});

test("the same title in two classes stays separate", () => {
  const { items } = readBrightspace(file(
    ["UID:a", "SUMMARY:Homework 1 - Due", THERMO, "DTSTART;VALUE=DATE:20270122"],
    ["UID:b", "SUMMARY:Homework 1 - Due", "LOCATION:ME 3320 Fluid Mechanics", "DTSTART;VALUE=DATE:20270122"],
  ));
  assert.deepEqual(items.map((i) => i.course), ["ME 3310-01 Thermodynamics Spring 2027", "ME 3320 Fluid Mechanics"]);
});

test("plain events are kept but marked unsure unless they name some work", () => {
  const { items } = readBrightspace(file(
    ["UID:a", "SUMMARY:Midterm 1", THERMO, "DTSTART:20270211T150000Z"],
    ["UID:b", "SUMMARY:Guest lecture", THERMO, "DTSTART:20270212T150000Z"],
    ["UID:c", "SUMMARY:Class session", THERMO, "DTSTART:20270113T150000Z", "RRULE:FREQ=WEEKLY"],
    ["UID:d", "SUMMARY:HW 9 - Due", THERMO, "DTSTART:20270113T150000Z", "STATUS:CANCELLED"],
  ));
  assert.deepEqual(items.map((i) => [i.title, i.sure]), [["Midterm 1", true], ["Guest lecture", false]]);
});

test("finds the class in brackets when there is no location", () => {
  const { items } = readBrightspace(file(
    ["UID:a", "SUMMARY:Homework 1 [ME 3310-01]", "DTSTART;VALUE=DATE:20270122"],
    ["UID:b", "SUMMARY:[ME 3320] Homework 2 - Due", "DTSTART;VALUE=DATE:20270122"],
  ));
  assert.deepEqual(items.map((i) => [i.title, i.course]), [["Homework 1", "ME 3310-01"], ["Homework 2", "ME 3320"]]);
});

test("a calendar for a single class names the class once, at the top", () => {
  const text = file(["UID:a", "SUMMARY:Homework 1 - Due", "DTSTART;VALUE=DATE:20270122"]).replace("VERSION:2.0", "VERSION:2.0\r\nX-WR-CALNAME:ME 3310 Thermodynamics");
  assert.equal(readBrightspace(text).items[0].course, "ME 3310 Thermodynamics");
});

test("a room isn't taken for a class", () => {
  const { items } = readBrightspace(file(["UID:a", "SUMMARY:Final exam", "LOCATION:Room 120", "DTSTART;VALUE=DATE:20270505"]));
  assert.equal(items[0].course, null);
});

test("the wrong kind of file gets an answer that helps", () => {
  assert.throws(() => readCalendar("<!DOCTYPE html><html>Sign in</html>"), /web page/);
  assert.throws(() => readCalendar("hello"), /calendar file/);
  assert.throws(() => readBrightspace(file()), /empty/);
});

test("course names lose the section and term", () => {
  const cases: [string, string, string][] = [
    ["ME 4431-01 Heat Transfer Spring 2027", "ME 4431 Heat Transfer", "Heat Transfer"],
    ["Spring 2027 ME 3310 Section 001 Thermodynamics", "ME 3310 Thermodynamics", "Thermodynamics"],
    ["MATH 2231", "MATH 2231", "MATH 2231"],
    ["ENG 2000: Introduction to Technical Communication (12345)", "ENG 2000 Introduction to Technical Communication", "ENG 2000"],
    ["Machine Design", "Machine Design", "Machine Design"],
  ];
  for (const [raw, name, short] of cases) assert.deepEqual(tidyCourseName(raw), { name, short }, raw);
});

test("a file that names no classes still tells them apart, by the class number in each link", () => {
  const link = (n: number, how = "le/calendar/N/event/987/detailsview#987") => `DESCRIPTION:View event - https://learn.example.edu/d2l/${how.replace("N", String(n))}`;
  const { items } = readBrightspace(file(
    ["UID:a", "SUMMARY:Homework 1 - Due", link(6606), "DTSTART;VALUE=DATE:20270121"],
    ["UID:b", "SUMMARY:Homework 1 - Due", link(7707, "lms/dropbox/user/folder_submit_files.d2l?db=111&ou=N"), "DTSTART;VALUE=DATE:20270122"],
    ["UID:c", "SUMMARY:Lab 1 - Due", THERMO, link(8808), "DTSTART;VALUE=DATE:20270123"],
    ["UID:d", "SUMMARY:Guest lecture", "LOCATION:Science Hall 204", link(8808), "DTSTART;VALUE=DATE:20270124"],
  ));
  assert.deepEqual(items.map((i) => i.course), ["Class 6606", "Class 7707", "ME 3310-01 Thermodynamics Spring 2027", "ME 3310-01 Thermodynamics Spring 2027"]);
  assert.deepEqual(tidyCourseName("Class 6606"), { name: "Class 6606", short: "Class 6606" });
});
