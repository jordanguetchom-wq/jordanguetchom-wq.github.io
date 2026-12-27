import test from "node:test";
import assert from "node:assert/strict";
import { addDays, daysBetween, listDay, makeDay, mondayOf, sayDay, sayDue, sayLeft, sayTime, sayWhen, timeLeft, today, weekday } from "../src/days.js";
import { findDates, findTimes, isDayFirst, type DateRules } from "../src/findDates.js";

// Friday, 15 January 2027. Spring term runs 11 January to 7 May.
const NOW = "2027-01-15";
const TERM = { start: "2027-01-11", end: "2027-05-07" };
const strict: DateRules = { today: NOW, term: TERM, loose: false };
const loose: DateRules = { today: NOW, term: TERM, loose: true };
/** The dates in a piece of text, written short: "2027-01-22 23:59". */
const read = (text: string, rules = strict) => findDates(text, rules).map((h) => (h.from ? `${h.from}..` : "") + h.day + (h.time ? ` ${h.time}` : ""));

test("day arithmetic", () => {
  assert.equal(addDays("2027-02-27", 2), "2027-03-01");
  assert.equal(addDays("2027-03-13", 2), "2027-03-15", "clocks change on 14 March, days don't");
  assert.equal(daysBetween("2026-12-26", "2027-01-15"), 20);
  assert.equal(weekday("2027-01-15"), 5);
  assert.equal(mondayOf("2027-01-15"), "2027-01-11");
  assert.equal(mondayOf("2027-01-17"), "2027-01-11", "Sunday belongs to the week before");
  assert.equal(makeDay(2027, 2, 30), null);
  assert.equal(today(new Date(2027, 0, 15, 23, 50)), "2027-01-15", "late at night it is still today");
});

test("the year is only there when a date is far off", () => {
  const now = "2026-12-27"; // next semester starts in two weeks
  assert.equal(sayDay("2027-01-22", now), "Fri, Jan 22");
  assert.equal(sayDay("2026-12-18", "2027-01-05"), "Fri, Dec 18");
  assert.equal(sayDay("2027-08-30", now), "Mon, Aug 30, 2027");
  assert.equal(sayDay("2026-01-22", now), "Thu, Jan 22, 2026", "last spring's, so it can't pass for next month's");
  assert.equal(sayWhen("2027-01-22T23:59", now), "Fri, Jan 22, 11:59 PM");
  assert.equal(sayDue("2027-01-22T23:59", now), "Fri, Jan 22 at 11:59 PM");
});

test("days and times in words", () => {
  assert.equal(sayDay("2027-01-15"), "Fri, Jan 15");
  assert.equal(sayTime("23:59"), "11:59 PM");
  assert.equal(sayTime("00:00"), "12:00 AM");
  assert.equal(sayTime("12:00"), "12:00 PM");
  assert.equal(sayLeft(0), "today");
  assert.equal(sayLeft(1), "tomorrow");
  assert.equal(sayLeft(-3), "3 days late");
});

test("12:00 AM Friday is listed under Thursday, since that is the night it is due", () => {
  assert.equal(listDay("2027-01-22T00:00"), "2027-01-21");
  assert.equal(listDay("2027-01-22T23:59"), "2027-01-22");
  assert.equal(listDay("2027-01-22"), "2027-01-22");
});

test("dates the way a syllabus writes them", () => {
  const cases: [string, string[]][] = [
    ["Homework 1 due January 22", ["2027-01-22"]],
    ["Homework 1 due Jan. 22nd, 2027", ["2027-01-22"]],
    ["Fri, Jan 22 at 11:59 PM", ["2027-01-22 23:59"]],
    ["Friday, February 5, 2027 by 5pm", ["2027-02-05 17:00"]],
    ["HW 3 March 5", ["2027-03-05"]],
    ["due 22 January", ["2027-01-22"]],
    ["due 22-Jan", ["2027-01-22"]],
    ["the 3rd of March", ["2027-03-03"]],
    ["1/22", ["2027-01-22"]],
    ["01/22/27 11:59pm", ["2027-01-22 23:59"]],
    ["M 1/25", ["2027-01-25"]],
    ["2027-02-10", ["2027-02-10"]],
    ["2/3, 2/10 and 2/17", ["2027-02-03", "2027-02-10", "2027-02-17"]],
    ["midterms on February 11 and March 25", ["2027-02-11", "2027-03-25"]],
    ["midterms on February 11 and 25", ["2027-02-11", "2027-02-25"]],
    ["11:59 PM on Friday, January 22", ["2027-01-22 23:59"]],
    ["Feb 5 at noon", ["2027-02-05 12:00"]],
    ["Feb 5 (23:59)", ["2027-02-05 23:59"]],
    ["Feb 5, 11:59", ["2027-02-05 23:59"]],
    ["May 5, 8:00-10:00 AM", ["2027-05-05 08:00"]],
    ["May 5, 11:00 - 1:00 PM", ["2027-05-05 11:00"]],
    ["May 5 from 12:30 p.m. to 2:30 p.m.", ["2027-05-05 12:30"]],
  ];
  for (const [text, want] of cases) assert.deepEqual(read(text), want, text);
});

test("a range of hours is one time, its start", () => {
  assert.deepEqual(read("Final: 4 May, 14:45 - 16:45"), ["2027-05-04 14:45"]);
  assert.deepEqual(findTimes("10:20 to 11:10").map((t) => t.time), ["10:20"]);
  assert.deepEqual(findTimes("8:00-10:00 AM, 1:30 - 2:45 pm").map((t) => t.time), ["08:00", "13:30"]);
});

test("ranges keep both ends", () => {
  assert.deepEqual(read("Week 3 (Jan 25 - Jan 29)"), ["2027-01-25..2027-01-29"]);
  assert.deepEqual(read("Jan 25–29"), ["2027-01-25..2027-01-29"]);
  assert.deepEqual(read("1/25-1/29"), ["2027-01-25..2027-01-29"]);
  assert.deepEqual(read("Feb 26 to March 2"), ["2027-02-26..2027-03-02"]);
});

test("misspelled months are still dates", () => {
  for (const text of ["Febuary 12", "Feburary 12th", "Feb-12", "Febrary 12", "12 Febuary"]) assert.deepEqual(read(text), ["2027-02-12"], text);
  for (const [text, day] of [["Janurary 22", "2027-01-22"], ["Januray 22", "2027-01-22"], ["Septemeber 5", "2027-09-05"], ["Jan-22", "2027-01-22"]]) assert.deepEqual(read(text), [day], text);
  for (const text of ["Marketing 4", "Decision 3", "Mary 12", "Octave 2", "Augment 3", "Section 3-4", "Janitor 3"]) assert.deepEqual(read(text), [], text);
});

test("things that look like dates but aren't", () => {
  for (const text of [
    "1/2 inch bolts", "worth 5/10 points", "open 24/7", "Read pp. 9-14", "Chapter 5.3", "Students may 1) ask for help", "MECH 4431",
    "Spring 2027", "May 2027", "Room 3-15", "1/3 of your grade", "Class meets Tuesday and Thursday", "due every Friday", "1/4-20 thread", "3/8\" plate",
  ]) assert.deepEqual(read(text), [], text);
});

test("the year comes from the term, not from today", () => {
  const fall = { start: "2026-08-24", end: "2026-12-18" };
  assert.deepEqual(read("Sept 14", { ...strict, term: fall }), ["2026-09-14"]);
  assert.deepEqual(read("Dec 15", { today: "2026-12-26", term: TERM, loose: false }), ["2026-12-15"]);
  assert.deepEqual(read("Jan 20", { today: "2026-12-26", term: null, loose: false }), ["2027-01-20"]);
  assert.deepEqual(read("Dec 10", { today: "2026-12-26", term: null, loose: false }), ["2026-12-10"]);
  assert.deepEqual(read("Jan 22, 2025"), ["2025-01-22"], "a written year always wins");
  assert.deepEqual(read("Jan 22", { ...strict, year: 2025 }), ["2025-01-22"], "and so does a year the person picks");
});

test("a weekday that doesn't fit the date is reported", () => {
  const [ok] = findDates("Friday, Jan 22", strict), [off] = findDates("Friday, Jan 23", strict), [letter] = findDates("T 1/25", strict);
  assert.equal(ok.saysWeekday, 5); assert.equal(ok.wrongWeekday, false);
  assert.equal(off.wrongWeekday, true);
  assert.equal(letter.wrongWeekday, true);
});

test("day/month order is worked out from the whole document", () => {
  assert.equal(isDayFirst("Due 22/1 and 14/2"), true);
  assert.equal(isDayFirst("Due 1/22 and 2/14"), false);
  assert.deepEqual(read("22/1", { ...strict, dayFirst: true }), ["2027-01-22"]);
  assert.deepEqual(read("5/2", { ...strict, dayFirst: true }), ["2027-02-05"]);
});

test("quick typing: weekdays and relative words", () => {
  const cases: [string, string[]][] = [
    ["Thermo HW 4 Monday 11:59pm", ["2027-01-18 23:59"]],
    ["quiz tue", ["2027-01-19"]],
    ["essay tomorrow", ["2027-01-16"]],
    ["lab tonight", ["2027-01-15 23:59"]],
    ["project in 2 weeks", ["2027-01-29"]],
    ["memo in 3 days", ["2027-01-18"]],
    ["report a week from Monday", ["2027-01-25"]],
    ["hw next wed 5pm", ["2027-01-20 17:00"]],
    ["hw wednesday by 5", ["2027-01-20 17:00"]],
    ["draft due the 28th", ["2027-01-28"]],
    ["HW 3a due 1/22", ["2027-01-22"]],
    ["HW 5 11:59p mon", ["2027-01-18 23:59"]],
    ["hw 6 may 3", ["2027-05-03"]],
    ["HW 2 may be turned in Monday", ["2027-01-18"]],
  ];
  for (const [text, want] of cases) assert.deepEqual(read(text, loose), want, text);
});

test("'Friday' said on a Friday means the next one, with a note to check", () => {
  const [hit] = findDates("HW Friday", loose);
  assert.equal(hit.day, "2027-01-22");
  assert.match(hit.note ?? "", /today is Friday/);
});

test("'next Friday' lands in next week, 'this Friday' in this one", () => {
  const monday: DateRules = { today: "2027-01-18", term: TERM, loose: true };
  assert.deepEqual(read("this Friday", monday), ["2027-01-22"]);
  assert.deepEqual(read("next Friday", monday), ["2027-01-29"]);
});

test("midnight means the end of that day, with a note", () => {
  const [hit] = findDates("due Jan 22 at midnight", strict);
  assert.equal(hit.time, "23:59");
  assert.match(hit.note ?? "", /midnight/i);
});

test("each hit says where it was, so the words around it can become the title", () => {
  const text = "HW 2 due Fri, Jan 22 at 11:59 PM on paper";
  const [hit] = findDates(text, strict);
  assert.equal(text.slice(hit.at, hit.end), "Fri, Jan 22 at 11:59 PM");
});

test("dates with dashes and dots, as long as they have a year", () => {
  const days = (text: string) => findDates(text, { today: "2027-01-12", term: { start: "2027-01-11", end: "2027-05-07" }, loose: false }).map((h) => h.day).join();
  assert.equal(days("due 1-25-27"), "2027-01-25");
  assert.equal(days("due 02-12-2027 at noon"), "2027-02-12");
  assert.equal(days("due 2027/03/05"), "2027-03-05");
  assert.equal(days("due 3.5.2027"), "2027-03-05");
  for (const text of ["Call 419-55-2027", "pages 1-25", "Section 3.5.27", "ISBN 0-13-407-27", "1-25-99", "bolts 1-12-27-4"]) assert.equal(days(text), "", text);
});

test("quick typing: the end of the week, and next week", () => {
  const read = (text: string) => findDates(text, { today: "2027-01-12", term: null, loose: true }).map((h) => `${h.from ?? ""}>${h.day}`).join();
  assert.equal(read("essay by the end of the week"), ">2027-01-15");
  assert.equal(read("essay due end of this week"), ">2027-01-15");
  assert.equal(read("essay due end of next week"), ">2027-01-22");
  assert.equal(read("essay due sometime next week"), "2027-01-18>2027-01-22");
});

test("due dates read the way you'd say them", () => {
  const day = "2027-01-13", say = (w: string) => sayDue(w, day); // a Wednesday
  assert.deepEqual(["2027-01-13T23:59", "2027-01-13T17:00", "2027-01-13", "2027-01-14T00:00", "2027-01-14T09:30", "2027-01-15T23:59", "2027-01-19", "2027-01-20T17:00", "2028-02-01", "2027-01-12T17:00", "2027-01-08"].map(say), [
    "Tonight at 11:59 PM", "Today at 5:00 PM", "Today", "Tonight at midnight", "Tomorrow at 9:30 AM", "Friday at 11:59 PM", "Tuesday", "Wed, Jan 20 at 5:00 PM", "Tue, Feb 1, 2028", "Yesterday at 5:00 PM", "Fri, Jan 8"]);
});

test("counts down the last day", () => {
  const at = (h: number, m = 0) => new Date(2027, 0, 13, h, m);
  assert.equal(timeLeft("2027-01-13T23:59", at(15)), "9 hours left");
  assert.equal(timeLeft("2027-01-13T17:00", at(15, 30)), "1 hour 30 minutes left");
  assert.equal(timeLeft("2027-01-13T17:00", at(16)), "1 hour left");
  assert.equal(timeLeft("2027-01-13T17:00", at(16, 59)), "1 minute left");
  assert.equal(timeLeft("2027-01-13T17:00", at(17, 5)), "time's up");
  assert.equal(timeLeft("2027-01-14T00:00", at(22)), "2 hours left");
  assert.equal(timeLeft("2027-01-15T17:00", at(16)), null, "more than a day off");
  assert.equal(timeLeft("2027-01-13", at(16)), null, "no time given");
});
