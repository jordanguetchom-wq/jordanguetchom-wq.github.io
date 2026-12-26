import test from "node:test";
import assert from "node:assert/strict";
import { readText, type Reading } from "../src/readText.js";

const NOW = "2027-01-12"; // a Tuesday
const TERM = { start: "2027-01-11", end: "2027-05-07" };
const syllabus = (text: string, more = {}) => readText(text, { kind: "syllabus", today: NOW, term: TERM, ...more });
const email = (text: string) => readText(text, { kind: "email", today: NOW, term: TERM });
const got = (r: Reading) => r.found.map((f) => `${f.title} | ${f.due}`);

test("a schedule table: the date in the row belongs to the work in the row", () => {
  const r = syllabus(`Week\tDate\tTopic\tAssignment
1\tMon 1/11\tIntroduction, units\t
1\tWed 1/13\tFirst law\tHW 1 assigned
2\tMon 1/18\tNo class (MLK Day)\t
2\tWed 1/20\tClosed systems\tHW 1 due, HW 2 assigned
5\tWed 2/10\tReview for Midterm 1\t
5\tFri 2/12\tMidterm 1\t
6\tWed 2/17\tSecond law\tHW 2 due; Quiz 1
\tWed 5/5\tFinal exam, 8:00-10:00 AM\t`);
  assert.deepEqual(got(r), ["HW 1 | 2027-01-20", "Midterm 1 | 2027-02-12", "HW 2 | 2027-02-17", "Quiz 1 | 2027-02-17", "Final exam | 2027-05-05T08:00"]);
  assert.ok(r.found.every((f) => f.sure && !f.checks.length), JSON.stringify(r.found.filter((f) => f.checks.length)));
});

test("a list of important dates", () => {
  const r = syllabus(`Important dates
• Project proposal: due Friday, February 5 by 11:59 PM
• Midterm exam: Thursday, March 4 (in class)
• Project report – due April 23, 2027
• Final exam: Wednesday, May 5, 10:15 a.m. – 12:15 p.m.
• Spring break: March 8–12
• First day of class: January 11`);
  assert.deepEqual(got(r), ["Project proposal | 2027-02-05T23:59", "Midterm exam | 2027-03-04", "Project report | 2027-04-23", "Final exam | 2027-05-05T10:15"]);
});

test("sentences, even when a line break cuts one in half", () => {
  const r = syllabus(`Exams. There will be two midterm exams on February 11 and March 25 during class time. The final exam
is scheduled for Tuesday, May 4 from 8:00 to 10:00 AM. A term paper of 8-10 pages is due on
April 16 at 5 pm. No make-up exams will be given. If you miss an exam, contact me before March 1.`);
  assert.deepEqual(got(r), ["Midterm exam 1 | 2027-02-11", "Midterm exam 2 | 2027-03-25", "Term paper | 2027-04-16T17:00", "Final exam | 2027-05-04T08:00"]);
});

test("a date as a heading, with the work under it", () => {
  const r = syllabus(`Monday, January 25
Read sections 3.1–3.4
Homework 2 due

Wednesday, January 27
Quiz 1

Friday, January 29

Lab 1 report due at 5 PM`);
  assert.deepEqual(got(r), ["Homework 2 | 2027-01-25", "Quiz 1 | 2027-01-27", "Lab 1 report | 2027-01-29T17:00"]);
});

test("a table that only gives weeks: uses the start of the week, the safe side, and says to check", () => {
  const r = syllabus(`Week\tDates\tTopic\tHW Due
1\tJan 11 - Jan 15\tStatics review\t
2\tJan 18 - Jan 22\tStress\t1
3\tJan 25 - Jan 29\tStrain\t2`);
  assert.deepEqual(got(r), ["HW 1 | 2027-01-18", "HW 2 | 2027-01-25"]);
  assert.match(r.found[0].checks.join(), /Jan 18.+Jan 22/);
  assert.deepEqual(got(syllabus("Take-home exam: May 3-5")), ["Take-home exam | 2027-05-05"], "a window of its own ends when it's due");
});

test("assigned and due columns aren't mixed up", () => {
  const r = syllabus(`Assignment\tAssigned\tDue
HW 1\t1/13\t1/20
HW 2\t1/20\t1/27
Project 1\t2/1\t2/19`);
  assert.deepEqual(got(r), ["HW 1 | 2027-01-20", "HW 2 | 2027-01-27", "Project 1 | 2027-02-19"]);
  assert.deepEqual(got(syllabus("HW 3 assigned 1/27, due 2/3 at 11:59 pm")), ["HW 3 | 2027-02-03T23:59"]);
});

test("a schedule that doesn't say 'due' gets a note, since it could be the day it's handed out", () => {
  const r = syllabus(`Date\tTopic\tHomework\n1/20\tStress\tHW 1\n1/27\tStrain\tHW 2`);
  assert.deepEqual(got(r), ["HW 1 | 2027-01-20", "HW 2 | 2027-01-27"]);
  assert.match(r.found[0].checks.join(), /assigned/);
});

test("work with no date yet is kept, not lost", () => {
  const r = syllabus(`Midterm 1: February 11\nMidterm 2: TBD\nFinal exam: time and date to be announced\nProject presentation – TBA`);
  assert.deepEqual(got(r), ["Midterm 1 | 2027-02-11", "Midterm 2 | null", "Final exam | null", "Project presentation | null"]);
});

test("the same exam mentioned twice is one item, and two different dates for it are pointed out", () => {
  const twice = syllabus(`Midterm 1 is on February 12.\n\n2/12\tMidterm 1 (Ch. 1-4)`);
  assert.equal(twice.found.length, 1);
  const off = syllabus(`Midterm 1 is on February 12.\n\n2/10\tMidterm 1`);
  assert.equal(off.found.length, 2);
  assert.ok(off.found.every((f) => /also gives/.test(f.checks.join())));
});

test("a weekday that doesn't match its date is pointed out", () => {
  const r = syllabus("Homework 3 is due Friday, February 4.");
  assert.match(r.found[0].checks.join(), /Friday.+Thursday/);
});

test("every Friday becomes a repeating item for the whole term", () => {
  const r = syllabus("Homework is assigned weekly and is due every Friday at 11:59 PM.\nWeekly quizzes are due Sundays by midnight.");
  assert.deepEqual(r.found.map((f) => [f.title, f.repeat?.length, f.repeat?.[0]]), [["Homework", 17, "2027-01-15T23:59"], ["Weekly quiz", 16, "2027-01-17T23:59"]]);
});

test("'all homework is due by 11:59 PM' gives homework its time", () => {
  const r = syllabus("All homework is due by 11:59 PM on the due date.\n\n1/20\tHW 1 due\n2/12\tMidterm 1");
  assert.deepEqual(got(r), ["HW 1 | 2027-01-20T23:59", "Midterm 1 | 2027-02-12"]);
});

test("things that only mention work are left out", () => {
  const r = syllabus(`2/3\tHW 2 solutions posted
2/8\tExam 1 review
2/15\tExam 1 returned
2/17\tIntroduction to the final project
2/22\tProject work day
3/1\tPractice exam available
3/3\tTensile test, hardness test
11/26 Thanksgiving, no class
Office hours: Jan 20 by appointment
Last updated January 5, 2027
Late homework loses 10% per day after January 20.`);
  assert.deepEqual(got(r), []);
});

test("reads the year from the syllabus and warns when it's an old one", () => {
  const old = syllabus("ME 3310 Thermodynamics, Fall 2025\nHW 1 due September 5\nMidterm 1: October 9");
  assert.deepEqual(got(old), ["HW 1 | 2025-09-05", "Midterm 1 | 2025-10-09"]);
  assert.match(old.warning ?? "", /Fall 2025/);
  const reused = syllabus("HW 1 due Monday, February 2\nMidterm 1: Monday, March 2\nHW 2 due Wednesday, April 1\nFinal exam: Friday, May 1"); // these weekdays are 2026
  assert.match(reused.warning ?? "", /2026/);
  assert.equal(syllabus("Spring 2027\nHW 1 due January 22").warning, undefined);
  assert.deepEqual(got(syllabus("HW 1 due September 5", { year: 2026 })), ["HW 1 | 2026-09-05"]);
});

test("grade weights", () => {
  const w = (text: string) => syllabus(text).weights.map((x) => [x.name, x.percent]);
  const want = [["Homework", 20], ["Quizzes", 10], ["Midterm exams", 40], ["Final exam", 30]];
  assert.deepEqual(w("Grading\nHomework\t20%\nQuizzes\t10%\nMidterm exams (2 @ 20% each)\t40%\nFinal exam\t30%\nTotal\t100%"), want);
  assert.deepEqual(w("Homework: 20%\nQuizzes: 10%\nMidterm exams - 40%\nFinal exam ..... 30%"), want);
  assert.deepEqual(w("20% Homework\n10% Quizzes\n40% Midterm exams\n30% Final exam"), want);
  assert.deepEqual(w("Your grade: Homework (20%), Quizzes (10%), Midterm exams (40%), and Final exam (30%)."), want);
  assert.deepEqual(w("A 93-100%\nA- 90-92%\nB+ 87-89%\nLate work loses 10% per day. Attendance below 80% may fail."), []);
});

test("an email moving a deadline: takes the new date, not the old one", () => {
  const r = email(`From: Dr. Rivera
Date: Mon, Feb 1, 2027 at 3:14 PM
Subject: ME 3310 - HW 4 extension

Hi all,
Since we lost a day to snow, HW 4 is now due Monday at 5 PM instead of Friday.
Office hours are Thursday 3-5 pm.`);
  assert.deepEqual(got(r), ["HW 4 | 2027-02-08T17:00"]);
  assert.equal(r.found[0].sure, true);
});

test("emails: more ways to say it", () => {
  const cases: [string, string[]][] = [
    ["The deadline for the project proposal has been extended to Monday, February 8 at 5 PM.", ["Project proposal | 2027-02-08T17:00"]],
    ["I'm pushing the midterm from Thursday, Feb 11 to Tuesday, Feb 16.", ["Midterm | 2027-02-16"]],
    ["Reminder: Quiz 3 is tomorrow in class.", ["Quiz 3 | 2027-01-13"]],
    ["Subject: Lab 2 report\n\nThe new due date is Friday at 11:59 pm.", ["Lab 2 report | 2027-01-15T23:59"]],
    ["Class is cancelled Friday. See you Monday.", []],
    ["HW 2 was due last week. Please submit HW 3 by Friday.", ["HW 3 | 2027-01-15"]],
    ["Please turn in your safety form by Friday.", ["Safety form | 2027-01-15"]],
  ];
  for (const [text, want] of cases) assert.deepEqual(got(email(text)), want, text);
});

test("an older email quoted underneath is skipped", () => {
  const r = email("HW 4 is due Friday.\n\nOn Mon, Jan 4, 2027 Dr. Rivera wrote:\n> HW 3 is due January 8.\n> Quiz 1 is January 6.");
  assert.deepEqual(got(r), ["HW 4 | 2027-01-15"]);
});

test("every item keeps the words it came from", () => {
  const r = syllabus("Some intro.\nProject proposal: due Friday, February 5 by 11:59 PM");
  assert.equal(r.found[0].quote, "Project proposal: due Friday, February 5 by 11:59 PM");
});

test("survives empty and strange input", () => {
  for (const text of ["", "\n\n\n", "\t\t\t", "%%%", "due due due", "1/1/1/1/1", "HW".repeat(500), "a\u00a0b\u2028c"]) assert.ok(Array.isArray(syllabus(text).found), text.slice(0, 10));
});

test("'Due:' on its own line belongs to the name above it", () => {
  const tight = syllabus(`Assignment 1: Free body diagrams
Due: Friday, January 22 at 11:59 PM
Assignment 2: Truss analysis
Due on Feb 5, 2027 11:59 PM
Available on Jan 11, 2027 8:00 AM until Feb 7, 2027 11:59 PM`);
  assert.deepEqual(got(tight), ["Assignment 1: Free body diagrams | 2027-01-22T23:59", "Assignment 2: Truss analysis | 2027-02-05T23:59"]);
  assert.ok(tight.found.every((f) => !f.checks.length), JSON.stringify(tight.found));
  const spaced = syllabus("Gearbox report\n25 points\nDue: February 5\n\nPump memo\nDue: February 12");
  assert.deepEqual(got(spaced), ["Gearbox report | 2027-02-05", "Pump memo | 2027-02-12"]);
});

test("a Monday/Wednesday/Friday grid: each cell keeps its own day", () => {
  const dated = syllabus(`Week\tMonday\tWednesday\tFriday
1\t1/11 Introduction\t1/13 Vectors\t1/15 Forces, HW 1 due
2\t1/18 No class\t1/20 Moments\t1/22 Quiz 1`);
  assert.deepEqual(got(dated), ["HW 1 | 2027-01-15", "Quiz 1 | 2027-01-22"]);
  const byWeek = syllabus(`Week of\tMonday\tWednesday\tFriday
Jan 11\tIntroduction\tVectors\tHW 1 due
Jan 18\tNo class\tQuiz 1\tHW 2 due`);
  assert.deepEqual(got(byWeek), ["HW 1 | 2027-01-15", "Quiz 1 | 2027-01-20", "HW 2 | 2027-01-22"]);
});

test("'week of' means the start of that week, to be safe", () => {
  const r = syllabus("Midterm 3 - Date TBD (week of April 19)");
  assert.deepEqual(got(r), ["Midterm 3 | 2027-04-19"]);
  assert.match(r.found[0].checks.join(), /only gives the week/);
});

test("the usual time only goes to the same type of work, and not to work due in class", () => {
  const r = syllabus("Lab reports are due at 5:00 PM.\n\nLab report 1 due Feb 1\n\nPre-lab 4 due Mar 22 at start of lab\n\nLab report 2 due in class Mar 1");
  assert.deepEqual(got(r), ["Lab report 1 | 2027-02-01T17:00", "Lab report 2 | 2027-03-01", "Pre-lab 4 | 2027-03-22"]);
});

test("'due Thursday' in a table that only gives the week", () => {
  const r = syllabus(`Week\tTopic\tDue
1/11 - 1/15\tIntro\t
1/18 - 1/22\tForces\tHW 1 due Thursday, Quiz 1 on Wed
1/25 - 1/29\tMoments\tExam 1, Thursday, 7:00 PM`);
  assert.deepEqual(got(r), ["Quiz 1 | 2027-01-20", "HW 1 | 2027-01-21", "Exam 1 | 2027-01-28T19:00"]);
  assert.ok(r.found.every((f) => !f.checks.length), JSON.stringify(r.found.map((f) => f.checks)));
  const listed = syllabus("Week 2: January 18 - 22\n• Homework 1 due Friday\n• Quiz 1 on Wednesday\n\nWeek 3: January 25 - 29\n• Homework 2 due Friday");
  assert.deepEqual(got(listed), ["Quiz 1 | 2027-01-20", "Homework 1 | 2027-01-22", "Homework 2 | 2027-01-29"]);
});

test("several dates for one piece of work", () => {
  assert.deepEqual(got(syllabus("Homework is due at the start of class on: 1/22, 2/5, 2/19")), ["Homework 1 | 2027-01-22", "Homework 2 | 2027-02-05", "Homework 3 | 2027-02-19"]);
  assert.deepEqual(got(syllabus("Discussion 2: Sleep - initial post due Wednesday, February 17; replies due Sunday, February 21")), ["Discussion 2 | 2027-02-17", "Discussion 2: replies | 2027-02-21"]);
});

test("names it doesn't know, in a Due column or under a project heading", () => {
  const r = syllabus("Day\tTopic\tDue\nWed Feb 3\tBeams\tDesign problem\nMon Feb 8\tSpring break\tNone\nWed Feb 10\tShafts\t-");
  assert.deepEqual(got(r), ["Design problem | 2027-02-03"]);
  assert.deepEqual(got(syllabus("MATLAB project\nPart 1 (free vibration): Feb 26\nPart 2 (forced vibration): Apr 9\nFinal submission: Apr 28")), ["MATLAB project: part 1 (free vibration) | 2027-02-26", "MATLAB project: part 2 (forced vibration) | 2027-04-09", "MATLAB project: final submission | 2027-04-28"]);
  assert.deepEqual(got(syllabus("Schedule\nPart 1 (statics): Feb 26")), []);
});

test("a heading with its date on the next line, and a time after the name", () => {
  assert.deepEqual(got(syllabus("Final exam\nMonday, May 3, 7:30 PM (common exam for all sections)")), ["Final exam | 2027-05-03T19:30"]);
  assert.deepEqual(got(syllabus("05/05 - Final exam (12:30-2:30 PM)")), ["Final exam | 2027-05-05T12:30"]);
  assert.deepEqual(got(syllabus("Final Exam: available May 3 to May 6, 11:59 PM")), ["Final Exam | 2027-05-06T23:59"]);
  assert.deepEqual(got(syllabus("Jan 15\n\nHW 1\n\nJan 22\n\nHW 2")), ["HW 1 | 2027-01-15", "HW 2 | 2027-01-22"]);
  assert.deepEqual(got(syllabus("HW 1\nJan 15\nHW 2\nJan 22\nHW 3\nJan 29")), ["HW 1 | 2027-01-15", "HW 2 | 2027-01-22", "HW 3 | 2027-01-29"]);
});

test("'issued' is not 'due', and full lines in a list stay apart", () => {
  assert.deepEqual(got(syllabus("Date\tEvent\tSubmission\n15 Jan\tAssignment 1 issued\t\n29 Jan\t\tAssignment 1")), ["Assignment 1 | 2027-01-29"]);
  const r = syllabus("Introductions discussion - due Wednesday, January 13 at 11:59 PM\nChapter 1 LearnSmart - due Sunday, January 17 at 11:59 PM\nCase Study 1 - due Sunday, January 31 at 11:59 PM");
  assert.deepEqual(got(r), ["Introductions discussion | 2027-01-13T23:59", "Chapter 1 LearnSmart | 2027-01-17T23:59", "Case Study 1 | 2027-01-31T23:59"]);
});

test("'15% each' is worked out from what's left", () => {
  const w = (text: string) => syllabus(text).weights.map((x) => [x.name, x.percent]);
  assert.deepEqual(w("Grade breakdown: homework 20%, midterm exams 25% each, final exam 30%."), [["Homework", 20], ["Midterm exams", 50], ["Final exam", 30]]);
  assert.deepEqual(w("Papers are worth 15% each, the research essay 25%, the midterm 15%, the final 20%, and participation 10%."), [["Papers", 30], ["Research essay", 25], ["Midterm", 15], ["Final", 20], ["Participation", 10]]);
});

test("list items without bullets stay apart, and optional work starts unticked", () => {
  const r = syllabus("Week 5: February 8 - 12\nReview on Monday\nExam 1, Thursday, 7:00 PM, Room 1050\nHomework 5 (practice, not graded)");
  assert.deepEqual(got(r).slice(1), ["Exam 1 | 2027-02-11T19:00"]);
  assert.equal(r.found[0].sure, false);
  assert.deepEqual(got(syllabus("The formal report for this course is due on Friday,\nJanuary 22 in class.")), ["Formal report | 2027-01-22"]);
});
