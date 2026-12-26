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

test("an assessment table with the dates buried in a details column", () => {
  const r = syllabus(`Assessment\tWeight\tDetails
Homework\t25%\tSix assignments, submitted online. Due 1/26, 2/9 and 2/23 at 11:59 pm.
Case report\t15%\tGroups of three. Due Tuesday, April 27 by 5 pm.`);
  assert.deepEqual(got(r), ["Assignment 1 | 2027-01-26T23:59", "Assignment 2 | 2027-02-09T23:59", "Assignment 3 | 2027-02-23T23:59", "Case report | 2027-04-27T17:00"]);
});

test("a time in its own column, and a 'To hand in' column", () => {
  assert.deepEqual(got(syllabus("FINAL\t05/05/2027\t7:30 AM - 9:30 AM")), ["FINAL | 2027-05-05T07:30"]);
  assert.deepEqual(got(syllabus("Date\tLecture\tTo hand in\nFeb 18\tFasteners\tProject topic\nFeb 23\tBolts\tRead 8.2")), ["Project topic | 2027-02-18"]);
});

test("the first is due..., the second..., the third...", () => {
  const r = syllabus("Students write three case analyses of about 800 words each. The first is due on February 5, the second on March 5, and the third on April 16.");
  assert.deepEqual(got(r), ["Case analysis 1 | 2027-02-05", "Case analysis 2 | 2027-03-05", "Case analysis 3 | 2027-04-16"]);
  assert.deepEqual(got(syllabus("A midterm exam will be given on Tuesday, March 2, and a final exam on Friday, May 7, 10:15 a.m. to 12:15 p.m.")), ["Midterm exam | 2027-03-02", "Final exam | 2027-05-07T10:15"]);
});

test("a month laid out like a wall calendar", () => {
  const r = syllabus(`February 2027
Sun\tMon\tTue\tWed\tThu\tFri\tSat
\t1\t2 Lab 3 due\t3\t4\t5 HW 3 due\t6
7\t8\t9\t10\t11 Quiz 2\t12 HW 4 due\t13`);
  assert.deepEqual(got(r), ["Lab 3 | 2027-02-02", "HW 3 | 2027-02-05", "Quiz 2 | 2027-02-11", "HW 4 | 2027-02-12"]);
});

test("emails: pushed back, posted earlier, and things that must be uploaded", () => {
  assert.deepEqual(got(email("Because of the snow day I'm pushing the exam back to Thursday the 11th.")), ["Exam | 2027-02-11"]);
  assert.deepEqual(got(email("I've posted HW 4 on Brightspace. It's due next Wednesday by 5pm. HW 3 solutions are posted too.")), ["HW 4 | 2027-01-20T17:00"]);
  assert.deepEqual(got(email("Also, the Design Review 1 slides need to be uploaded by noon on 2/12.")), ["Design Review 1 slides | 2027-02-12T12:00"]);
  assert.deepEqual(got(email("An assignment has been added: Homework 5: Fatigue\nDue: Feb 12, 2027 11:59 PM")), ["Homework 5: Fatigue | 2027-02-12T23:59"]);
});

test("dates it couldn't place are listed, so a miss can be seen", () => {
  const r = syllabus(`HW 1 due Jan 22
Zorbing checkoff happens Feb 9 in the shop
No class Jan 18
Week\tTopic\tDue
Jan 25\tForces\tHW 2
Feb 1\tMoments\t`);
  assert.deepEqual(got(r), ["HW 1 | 2027-01-22", "HW 2 | 2027-01-25"]);
  assert.deepEqual(r.unused.map((u) => `${u.day} | ${u.quote} | ${u.aside}`), ["2027-01-18 | No class Jan 18 | true", "2027-02-01 | Feb 1  ·  Moments | true", "2027-02-09 | Zorbing checkoff happens Feb 9 in the shop | false"], "days off and plain lectures are set aside");
});

test("a date borrowed from the row above always says so", () => {
  const r = syllabus("Date\tTopic\tDue\nTue 1/12\tFluids\t\n\tPressure\tHW 1");
  assert.deepEqual(got(r), ["HW 1 | 2027-01-12"]);
  assert.match(r.found[0].checks.join(), /line above/);
});

test("lists of due dates for something named a sentence earlier", () => {
  const r = syllabus("Homework will be assigned every other week. Tentative due dates are January 27, February 10, and April 14.");
  assert.deepEqual(got(r), ["Homework 1 | 2027-01-27", "Homework 2 | 2027-02-10", "Homework 3 | 2027-04-14"]);
  assert.deepEqual(got(syllabus("Scripts are due March 24 and the finished episode is due April 21 at 6 pm.")), ["Scripts | 2027-03-24", "Finished episode | 2027-04-21T18:00"]);
});

test("a table whose first column is just a number", () => {
  const r = syllabus("Project\tTopic\tHanded out\tReport due\n1\tTruss code\tFeb 3\tFeb 19\n2\tPlate with a hole\tFeb 24\tMar 19");
  assert.deepEqual(got(r), ["Project 1: Truss code | 2027-02-19", "Project 2: Plate with a hole | 2027-03-19"]);
});

test("an exam open for a few days is due on the last one", () => {
  const r = syllabus("Exam 1\tFeb 8 - Feb 10\tChapters 1-6\nExam 2\tMar 22 - Mar 24\tChapters 7-13");
  assert.deepEqual(got(r), ["Exam 1 | 2027-02-10", "Exam 2 | 2027-03-24"]);
  assert.match(r.found[0].checks.join(), /last day/);
});

test("two weekly things in one sentence", () => {
  const r = syllabus("Each week has a reading quiz (due Fridays at 11:59 PM) and a homework set (due Sundays at 11:59 PM).");
  assert.deepEqual(r.found.map((f) => `${f.title} | ${f.due} | ${f.repeat!.length}`), ["Reading quiz | 2027-01-15T23:59 | 17", "Homework set | 2027-01-17T23:59 | 16"]);
});

test("'the final op-ed' is not a final exam, and bullets from a PDF are not table cells", () => {
  const r = syllabus("•\tOp-ed (20%): Write 700 words on a local issue. Bring a printed draft to class on\nFebruary 17. The final op-ed is due February 24.\n•\tReflection: due no later than May 3.");
  assert.deepEqual(got(r), ["Draft | 2027-02-17", "Final op-ed | 2027-02-24", "Reflection | 2027-05-03"]);
  assert.equal(got(syllabus("The final is on May 5."))[0], "Final | 2027-05-05");
  assert.equal(got(syllabus("Final - Thursday, May 6, 8-10 am"))[0], "Final | 2027-05-06T08:00");
});

test("weights in a sentence", () => {
  assert.deepEqual(syllabus("Assessment\tDate\tShare\nHW1\t22 Jan\t15%\nTest 1\t18 Feb\t40%\nFinal\t4 May, 14:45 - 16:45\t45%").weights.map((w) => `${w.name} ${w.percent}`), ["HW1 15", "Test 1 40", "Final 45"], "without the dates");
  assert.deepEqual(syllabus("Lab reports count for 70% of the grade, the oral presentation for 10% and the final exam for 20%. Late reports lose 10% per day.").weights.map((w) => `${w.name} ${w.percent}`), ["Lab reports 70", "Oral presentation 10", "Final exam 20"]);
  const r = syllabus("Your course grade is made up of homework (30%), three projects (45%), and a take-home final exam (25%).");
  assert.deepEqual(r.weights.map((w) => [w.name, w.percent]), [["Homework", 30], ["Projects", 45], ["Take-home final exam", 25]]);
});

test("a table that only numbers its weeks is counted from the first day of term", () => {
  const r = syllabus(`Week\tTopic\tReading\tDue
1\tFluid properties\t1.1-1.6\t
2\tPressure\t2.1-2.4\tHW 1
5\tReview\t\tExam 1
15\tPumps\t\tFinal report`);
  assert.deepEqual(got(r), ["HW 1 | 2027-01-18", "Exam 1 | 2027-02-08", "Final report | 2027-04-19"]);
  assert.match(r.found[0].checks.join(), /only gives the week \(Jan 18 to Jan 22\)/);
  assert.equal(r.weekOne, "2027-01-11", "so the screen can say what it counted from");
  assert.equal(syllabus("HW 1 is due January 20.").weekOne, undefined, "nothing was counted here");
});

test("week 1 can be corrected, and the syllabus's own first day of class wins over the term's", () => {
  const text = "Homework 1 is due in week 2.";
  assert.deepEqual(got(syllabus(text, { weekOne: "2027-01-20" })), ["Homework 1 | 2027-01-25"]);
  assert.deepEqual(got(syllabus(text, { year: 2026 })), ["Homework 1 | 2026-01-12"], "the week of January 11 that year, plus one");
  assert.deepEqual(got(syllabus(`Classes begin Tuesday, January 19.\n\n${text}`)), ["Homework 1 | 2027-01-25"]);
  assert.deepEqual(got(syllabus(`First day of class\tJanuary 4\nFinal exam\tMay 3\n\n${text}`)), ["Homework 1 | 2027-01-11", "Final exam | 2027-05-03"]);
});

test("ways to say which day of which week", () => {
  const due = (words: string) => syllabus(`The project proposal is due ${words}.`).found.map((f) => f.due).join();
  for (const words of ["Friday of week 3", "on the Friday of Week 3", "Friday, week 3", "in week 3 on Friday", "week 3 (Friday)", "by the end of week 3", "at the end of the third week", "Friday of the 3rd week of classes", "Fri. wk 3", "on Friday in Week Three"])
    assert.equal(due(words), "2027-01-29", words);
  assert.equal(due("at 5 PM on Friday of week 3"), "2027-01-29T17:00");
  assert.equal(due("Friday of week 3 by 11:59 PM"), "2027-01-29T23:59");
  assert.equal(due("at the beginning of week 3"), "2027-01-25");
  for (const words of ["in week 3", "during the third week of the semester", "week 3"]) assert.equal(due(words), "2027-01-25", words);
  assert.deepEqual(got(syllabus("Quizzes are given in weeks 3, 6, and 9.")), ["Quiz 1 | 2027-01-25", "Quiz 2 | 2027-02-15", "Quiz 3 | 2027-03-08"]);
  assert.deepEqual(got(syllabus("• Quizzes (10%): weeks 3 and 6, in class on Thursday")), ["Quiz 1 | 2027-01-28", "Quiz 2 | 2027-02-18"]);
  assert.deepEqual(got(syllabus("• Milestone 1, problem definition: Friday of week 3\n• Final design review: in lab, week 15")), ["Milestone 1, problem definition | 2027-01-29", "Final design review | 2027-04-19"]);
});

test("things with a week in them that aren't week numbers", () => {
  for (const text of ["The report should take one week, 3 hours a day.", "Expect to spend 9 hours per week 2 of them in lab on homework.", "Homework is posted every second week.", "The first week of April is spring break, so no homework."])
    assert.deepEqual(got(syllabus(text)), [], text);
  assert.deepEqual(got(syllabus("Week 1/11: HW 1 due")), ["HW 1 | 2027-01-11"], "the week of January 11, not week 1");
});

test("a week's real date beats counting, and settles the other weeks too", () => {
  const r = syllabus(`Week\tBeginning\tTopic
1\tJan 11\tModelling
8\tMar 1\tReview
9\tMar 15\tRoot locus
11\tMar 29\tBode plots

• Midterm: week 8, Thursday, in class
• Lab report: Friday of week 11
• Project report: Friday of week 10`);
  assert.deepEqual(got(r), ["Midterm | 2027-03-04", "Project report | 2027-03-26", "Lab report | 2027-04-02"], "the break before week 9 is counted");
  assert.deepEqual(r.found.map((f) => f.checks.some((c) => /Counted from week 9/.test(c))), [false, true, false], "only week 10 had to be counted");
  assert.equal(r.weekOne, undefined);
  assert.deepEqual(got(syllabus("Exam 1 is in week 5 (Wednesday, February 10). The project is due Friday of week 6.")), ["Exam 1 | 2027-02-10", "Project | 2027-02-19"]);
});

test("a break without a number pushes the later weeks back", () => {
  const table = (gap: string) => `Week\tTopic\tDue\n8\tDimensional analysis\tHW 6\n${gap}\n9\tPipe flow\tHW 7`;
  assert.deepEqual(got(syllabus(table("\tSpring break\t"))), ["HW 6 | 2027-03-01", "HW 7 | 2027-03-15"]);
  assert.deepEqual(got(syllabus(table("\tFast week\t"))), ["HW 6 | 2027-03-01", "HW 7 | 2027-03-08"]);
});

test("the day of the week can come from a sentence somewhere else", () => {
  const table = "Week\tTopic\tDue\n2\tPressure\tHW 1\n3\tForces\tHW 2\n5\tReview\tExam 1";
  assert.deepEqual(got(syllabus(`Homework is due Friday at 11:59 PM in the week shown.\n\n${table}`)), ["HW 1 | 2027-01-22T23:59", "HW 2 | 2027-01-29T23:59", "Exam 1 | 2027-02-08"]);
  const series = syllabus(`Homework is due every Wednesday at noon.\n\n${table}`);
  assert.deepEqual(series.found.filter((f) => f.sure).map((f) => `${f.title} | ${f.due}`), ["HW 1 | 2027-01-20T12:00", "HW 2 | 2027-01-27T12:00", "Exam 1 | 2027-02-08"]);
});

test("a heading for each week, with weekdays under it", () => {
  const r = syllabus(`Week 1: Getting started
- Introduce yourself on the discussion board by Wednesday

Week 2: Audience
- Read chapter 2
- Discussion post due Thursday, two replies due Sunday
- Quiz 1 due Sunday 11:59 PM

Week 3: Memos
- Memo draft due Friday`);
  assert.deepEqual(got({ ...r, found: r.found.filter((f) => f.sure) }), ["Discussion board | 2027-01-13", "Discussion post | 2027-01-21", "Discussion post: two replies | 2027-01-24", "Quiz 1 | 2027-01-24T23:59", "Memo draft | 2027-01-29"]);
  assert.ok(r.found.every((f) => !f.sure || !f.checks.length), JSON.stringify(r.found.map((f) => f.checks)));
  assert.deepEqual(got(syllabus("Week 3 (Jan 25-31): Beams\n- HW 2 due Friday")), ["HW 2 | 2027-01-29"], "the same when the week has its dates");
  const line = syllabus("Wk 3  Present worth, Ch 5, HW 2 due Mon, Quiz 1 Wed\nWk 5  Midterm Wed, no homework");
  assert.deepEqual(got(line), ["HW 2 | 2027-01-25", "Quiz 1 | 2027-01-27", "Midterm | 2027-02-10"]);
});

test("a deadline with no date to go by is still pointed out", () => {
  const rule = (text: string) => syllabus(text).unused.filter((u) => !u.aside).map((u) => `${u.day} ${u.quote}`);
  for (const text of ["Lab reports are due one week after the experiment is finished.", "Pre-lab assignments are due at the start of your lab section.", "Homework is due on Wednesday at the start of class.",
    "Slides are due 24 hours before your review.", "The final paper is due on the last day of class.", "Project 1 is due in mid-February.", "Project 1 is due in late April.", "Project 1 is due early in March.",
    "Project 1 is due at the final exam.", "Project 1 is due by the last class.", "Your project must be uploaded by the last Friday of the semester.", "Turn in your project on the last day of classes.",
    "Hand in the report at our final meeting.", "The deadline for the project is Friday of the second to last week.", "Submit the lab report within one week of the lab.", "Homework due MWF.",
    "Discussion posts: initial post by Wednesday, two replies by Sunday, every week.", "Midterm: end of February", "Midterm (Feb.)", "Exam 1: February", "Presentations: last two weeks of class", "Presentations will be the final week of class."])
    assert.deepEqual(rule(text), [`null ${text}`], text);
  assert.deepEqual(rule("Homework is due at the start of class.\n\nHW 1\tdue Jan 20\nHW 2\tdue Jan 27"), [], "the homework has its dates, so there's nothing to point out");
  assert.deepEqual(rule("The final paper is due on the last day of class.\n\n• Final paper: April 30"), [], "nor here");
  assert.deepEqual(rule("The final paper is due on the last day of class.\n\n• Lab report 1: due April 9"), ["null The final paper is due on the last day of class."], "but another date doesn't settle this one");
  for (const text of ["Late homework loses 10% per day after the due date.", "If you miss an exam, contact me within one week.", "No homework is due the week after break.", "All homework is due by 11:59 PM.", "Work submitted after the deadline gets a zero.",
    "Regrade requests must be submitted in writing within one week.", "Solutions are posted after the homework is due.", "Ask questions about homework at least a day before it is due.", "Assignments must be submitted as a single PDF.", "Quizzes may be given at the start of any class."])
    assert.deepEqual(rule(text), [], text);
});

test("an exam nobody has scheduled yet is kept without a date", () => {
  for (const text of ["The final exam will be held at the time set by the registrar.", "The final exam time will be announced.", "The final exam takes place during finals week."]) assert.deepEqual(got(syllabus(text)), ["Final exam | null"], text);
  assert.deepEqual(got(syllabus("Homework due dates will be announced in class.")), [], "homework in general isn't a task");
  assert.deepEqual(got(syllabus("Three midterms: 2/5, 3/5, 4/9")), ["Midterm 1 | 2027-02-05", "Midterm 2 | 2027-03-05", "Midterm 3 | 2027-04-09"]);
});

test("the pieces of a project each keep its name", () => {
  assert.deepEqual(got(syllabus("Final project: proposal due Feb 5, draft due Mar 3, report due Apr 20")), ["Final project: proposal | 2027-02-05", "Final project: draft | 2027-03-03", "Final project: report | 2027-04-20"]);
  assert.deepEqual(got(syllabus("• Lab project (25%): demo in week 12, report due Friday of week 13")), ["Lab project: demo | 2027-03-29", "Lab project: report | 2027-04-09"]);
  assert.deepEqual(got(syllabus("Lab 3: report due Feb 10")), ["Lab 3: report | 2027-02-10"]);
  assert.deepEqual(got(syllabus("Assignments: HW 1 due Jan 20, HW 2 due Jan 27")), ["HW 1 | 2027-01-20", "HW 2 | 2027-01-27"], "but these have names of their own");
  assert.deepEqual(got(syllabus("• Milestone 3, prototype demo: March 25\n• Deliverable 2: design report, April 9")), ["Milestone 3, prototype demo | 2027-03-25", "Deliverable 2: design report | 2027-04-09"], "one thing with two names");
  assert.ok(syllabus("• Milestone 1: February 5").found.every((f) => !f.checks.length), "a milestone's date can't be the day it's handed out");
  assert.deepEqual(got(syllabus("Reflection (10%): A two-page reflection on the course, due no later than May 3.")), ["Reflection | 2027-05-03"], "not 'Reflection: reflection'");
  assert.deepEqual(got(syllabus("Module 3: The brain (Jan 25 - Jan 31)\n * Read chapter 3\n * Discussion 2: post by Thursday, reply by Sunday")), ["Discussion 2: post | 2027-01-28", "Discussion 2: reply | 2027-01-31"]);
  assert.ok(syllabus("Week 3: Discussion 2: post by Thursday, reply by Sunday").found.every((f) => !f.checks.length), "two steps, not two dates for one thing");
});

test("one time for a whole list, and dates for more than one of anything", () => {
  assert.deepEqual(got(syllabus("Each is to be submitted on Brightspace by 10 PM on the date listed: PS1, January 22; PS2, February 5; PS3, March 5.")), ["PS1 | 2027-01-22T22:00", "PS2 | 2027-02-05T22:00", "PS3 | 2027-03-05T22:00"]);
  assert.ok(syllabus("Problem sets are due on these dates: PS1, January 22; PS2, February 5.").found.every((f) => !f.checks.length), "'due' goes for all of them");
  assert.deepEqual(got(syllabus("Peer evaluations are due February 5 and March 5.")), ["Peer evaluation 1 | 2027-02-05", "Peer evaluation 2 | 2027-03-05"]);
  assert.deepEqual(got(syllabus("ALEKS objectives close at 11:59 PM on Sundays: Objective 1 on Jan. 24, Objective 2 on Feb. 7, Objective 3 on Feb. 28.")), ["Objective 1 | 2027-01-24T23:59", "Objective 2 | 2027-02-07T23:59", "Objective 3 | 2027-02-28T23:59"]);
  const programs = "Assignment\tOut\tDue\nProgram 1\t1-13-27\t1-25-27\nMidterm\t\t3-4-27\n\nPrograms are due at 11:59 pm.";
  assert.deepEqual(got(syllabus(programs)), ["Program 1 | 2027-01-25T23:59", "Midterm | 2027-03-04"]);
});

test("everything a sentence says is due gets found, whatever it's called", () => {
  assert.deepEqual(got(syllabus("A one-paragraph topic statement is due March 16, and the finished paper is due in class on April 20.")), ["One-paragraph topic statement | 2027-03-16", "Paper | 2027-04-20"]);
  assert.deepEqual(got(syllabus("Your team charter is due by the end of Week 2. A project proposal (5 pages) must be submitted by Friday of Week 4 at 5:00 PM.")), ["Team charter | 2027-01-22", "Project proposal | 2027-02-05T17:00"]);
  assert.deepEqual(got(syllabus("Exam 1 covers chapters 1-3. It opens Friday, Feb 5 at 8:00 AM and closes Sunday, Feb 7 at 11:59 PM.")), ["Exam 1 | 2027-02-07T23:59"]);
  assert.deepEqual(got(syllabus("Final exam (40%): to be scheduled during finals week")), ["Final exam | null"]);
});

test("an exam in a week's topics, and its day somewhere else, is one exam", () => {
  const r = syllabus("Week\tBeginning\tTopic\n8\tMar 1\tReview and midterm\n9\tMar 15\tRoot locus\n\n• Midterm (25%): week 8, Thursday, in class");
  assert.deepEqual(r.found.map((f) => [f.title, f.due, f.checks.length]), [["Midterm", "2027-03-04", 0]]);
  const two = syllabus("Week 5: Exam 1\nWeek 10: Exam 2\n\nExam 1 is Wednesday, February 10. Exam 2 is Friday, March 19.");
  assert.deepEqual(got(two), ["Exam 1 | 2027-02-10", "Exam 2 | 2027-03-19"]);
});

test("a bullet doesn't take its date from the bullet next to it", () => {
  const r = syllabus("• Op-ed (20%): Write a 700-word op-ed on a local issue.\n• Site visit: We will tour the plant on Saturday, February 20.\n• Podcast (30%): Produce a 10-minute podcast episode.");
  assert.deepEqual(got(r), []);
  assert.deepEqual(got(syllabus("Week 3: January 25\n• HW 2 due\n• Quiz 1")), ["HW 2 | 2027-01-25", "Quiz 1 | 2027-01-25"], "but it does from a line above the bullets");
});

test("the quote includes the line the date came from, so it can be checked", () => {
  const quotes = (text: string) => syllabus(text).found.map((f) => f.quote);
  assert.deepEqual(quotes("Week 2 (January 18-22): Damping\n• Homework 1 due Friday"), ["Week 2 (January 18-22): Damping … Homework 1 due Friday"]);
  assert.deepEqual(quotes("Homework 3\nDue: January 22"), ["Homework 3 … Due: January 22"]);
  assert.deepEqual(quotes("• Homework 3 due January 22"), ["Homework 3 due January 22"], "one line needs nothing else");
  assert.deepEqual(quotes("Week 3 (Jan 25-29): Forced vibration of systems with a single degree of freedom\n• Quiz 2 (ungraded), covers the reading for the week"), ["Week 3 (Jan 25-29): Forced vibration of systems with a single degree of freedom … Quiz 2 (ungraded), covers the reading for the week"]);
  assert.deepEqual(syllabus("Week 3 (Jan 25-29): Forced vibration of systems with a single degree of freedom\n• Quiz 2 (ungraded), covers the reading for the week").found.map((f) => f.sure), [false], "still seen as ungraded");
});

test("a cell that just says something is due, in a column with an unusual heading", () => {
  const table = (rows: string) => syllabus(`Date\tIn class\tHave ready\nFeb 3\tInstructions\tRead ch. 5\n${rows}`);
  assert.deepEqual(got(table("Feb 17\tResearch\tInstruction set due\nFeb 24\tMemos\tMemo assignment due")), ["Instruction set | 2027-02-17", "Memo assignment | 2027-02-24"]);
  assert.deepEqual(table("Feb 17\tResearch\tEverything on the checklist from last week must be submitted, one per group").unused.filter((u) => !u.aside).map((u) => u.day), ["2027-02-17"], "a row that says so is never tucked away");
  assert.deepEqual(table("Feb 17\tNo class, the deadline to withdraw\t").unused.filter((u) => !u.aside), []);
});

test("a heading can say which day and time everything under it is due", () => {
  const rows = "1\tJan 11 – Jan 17\tSyllabus quiz; Introduction post\n2\tJan 18 – Jan 24\tHomework 1\n5\tFeb 8 – Feb 14\tExam 1 (opens Thursday)";
  const r = syllabus(`Module\tDates\tDue Sunday at 11:59 p.m.\n${rows}`);
  assert.deepEqual(got(r), ["Syllabus quiz | 2027-01-17T23:59", "Introduction post | 2027-01-17T23:59", "Homework 1 | 2027-01-24T23:59", "Exam 1 | 2027-02-14T23:59"]);
  assert.ok(r.found.every((f) => !f.checks.length), "nothing left to guess");
  assert.deepEqual(got(syllabus("Module\tDates\tDue Wednesday\n1\tJan 14 – Jan 20\tHomework 1")), ["Homework 1 | 2027-01-20"], "a week that starts on a Thursday");
  assert.deepEqual(got(syllabus("Date\tTopic\tDue by 5 PM\nJan 13\tStress\tHW 1")), ["HW 1 | 2027-01-13T17:00"]);
});

test("a lab and its report on one line", () => {
  const r = syllabus("Lab 1 (1/13) Safety, meters - report due 1/20\nLab 2 (1/20) Voltage dividers - report due 1/27\nProject build sessions 3/17, 3/24, 3/31\nProject demos 4/7");
  assert.deepEqual(r.found.filter((f) => f.sure).map((f) => `${f.title} | ${f.due}`), ["Lab 1 report | 2027-01-20", "Lab 2 report | 2027-01-27", "Project demo | 2027-04-07"]);
});

test("names in one column and dates in the next, with no headings", () => {
  const r = syllabus("Key dates\n\nCase brief #1\tJanuary 29th\nMidterm essay exam\tMarch 3rd (in class)\nSpring break\tMarch 8-12\nPaper topic approved by\tMarch 19th\nLast day to withdraw\tMarch 26\nResearch paper, full draft\tApril 16th\nResearch paper, final\tApril 30th, 5:00 PM");
  assert.deepEqual(r.found.filter((f) => f.sure).map((f) => `${f.title} | ${f.due}`), ["Case brief #1 | 2027-01-29", "Midterm essay exam | 2027-03-03", "Paper topic approved | 2027-03-19", "Research paper, full draft | 2027-04-16", "Research paper, final | 2027-04-30T17:00"]);
  assert.deepEqual(got(syllabus("Jan 13\tStress and strain\nJan 15\tHooke's law\nJan 20\tAxial loads")), [], "the other way round is only a list of lectures");
});

test("a numbered list, each with a name, some sentences and then its date", () => {
  const r = syllabus("Assignments\n\n1. Resume and cover letter. Upload a PDF to Brightspace by 11:59 p.m. on Friday, Jan. 29.\n2. Technical description. Draft for peer review: Feb. 8. Revised version: Feb. 15.\n3. Instructions. You'll write a set of instructions and test them on a classmate. Due Mar. 1.\n4. Proposal. Due Mar. 22 at the beginning of class.\n5. Formal report. A complete draft is due April 12, and the final version is due April 28.");
  assert.deepEqual(got(r), ["Resume and cover letter | 2027-01-29T23:59", "Technical description: draft for peer review | 2027-02-08", "Technical description: revised version | 2027-02-15", "Instructions | 2027-03-01", "Proposal | 2027-03-22", "Formal report: complete draft | 2027-04-12", "Formal report: final version | 2027-04-28"]);
});

test("dates listed after a weekday are the only ones, not every week", () => {
  assert.deepEqual(got(syllabus("WebWork sets close Mondays at 11:59 pm: 1/25, 2/1, 2/15.")), ["WebWork set 1 | 2027-01-25T23:59", "WebWork set 2 | 2027-02-01T23:59", "WebWork set 3 | 2027-02-15T23:59"]);
  const r = syllabus("Homework is due on Fridays at 5 PM: 1/22, 2/5 and 2/19.");
  assert.deepEqual(got(r), ["Homework 1 | 2027-01-22T17:00", "Homework 2 | 2027-02-05T17:00", "Homework 3 | 2027-02-19T17:00"]);
  assert.ok(r.found.every((f) => !f.repeat));
});

test("a rule about when things open and close", () => {
  const r = syllabus("Exam 1\tFeb 8 - Feb 10\nExam 2\tMar 22 - Mar 24\n\nExams open at 8 AM on the first day and close at 11:59 PM on the last.");
  assert.deepEqual(got(r), ["Exam 1 | 2027-02-10T23:59", "Exam 2 | 2027-03-24T23:59"], "the closing time is the one that counts");
});

test("one time for everything", () => {
  const r = syllabus("Team contract is due Jan 22.\nThe final design review is April 15.\nFinal report due Apr 30 at noon.\n\nEverything is submitted on Brightspace by 5 PM on the date shown, except the reviews.");
  assert.deepEqual(got(r), ["Team contract | 2027-01-22T17:00", "Final design review | 2027-04-15", "Final report | 2027-04-30T12:00"]);
});
