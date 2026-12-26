// Ways real syllabi lay out a schedule. The names and dates here are made up.
import test from "node:test";
import assert from "node:assert/strict";
import { readText, type Reading } from "../src/readText.js";

const TERM = { start: "2027-01-11", end: "2027-05-07" };
const syllabus = (text: string, more = {}) => readText(text, { kind: "syllabus", today: "2027-01-12", term: TERM, ...more });
const got = (r: Reading) => r.found.map((f) => `${f.title} | ${f.due}`);
const ticked = (r: Reading) => got({ ...r, found: r.found.filter((f) => f.sure) });

test("short names: EX1, Exam2, Assess 1, PRJ", () => {
  assert.deepEqual(got(syllabus("EX1 on Tuesday 2/9; HW1 due Wednesday 2/10")), ["EX1 | 2027-02-09", "HW1 | 2027-02-10"]);
  assert.deepEqual(got(syllabus("Lecture\tDate\tDay\tTopic\n9\tFeb 9\tTue\tExam2\n10\tFeb 11\tThu\tQuiz3")), ["Exam2 | 2027-02-09", "Quiz3 | 2027-02-11"]);
  assert.deepEqual(got(syllabus("Tuesday 4/27/27: PRJ showcase & competition\nThursday 4/29/27: PRJ report due")), ["PRJ showcase & competition | 2027-04-27", "PRJ report | 2027-04-29"]);
  const r = syllabus("Week\tLecture\tLab\n2/22 - 2/26\tChapter 5\tLab Assessment 1\n3/1 - 3/5\tChapter 6\tAssess 2\n3/22 - 3/26\tChapter 7, Exam 1\tLab 6");
  assert.deepEqual(ticked(r), ["Lab Assessment 1 | 2027-02-22", "Assess 2 | 2027-03-01", "Exam 1 | 2027-03-22"], "an assessment and an exam with the same number are two things");
});

test("fractions aren't dates", () => {
  for (const text of ["Quizzes (highest 3/5) 20%", "Late homework is lowered by 1/3 of a letter grade.", "The best project gets a 1/3 letter grade bonus.", "Your best 4/5 quizzes count."]) {
    const r = syllabus(text);
    assert.deepEqual([...got(r), ...r.unused.map((u) => u.quote)], [], text);
  }
  assert.deepEqual(got(syllabus("Quiz 1: 3/5")), ["Quiz 1 | 2027-03-05"]);
});

test("a weekday after the date, and then the time", () => {
  assert.deepEqual(got(syllabus("FINAL EXAM: May. 4 (Tuesday); 8:00 am -10:00 a.m in room 102.")), ["FINAL EXAM | 2027-05-04T08:00"]);
  assert.deepEqual(got(syllabus("Midterm: March 3, Wednesday, 5 PM")), ["Midterm | 2027-03-03T17:00"]);
  assert.match(syllabus("Midterm: March 3 (Thursday), 5 PM").found[0].checks.join(), /It says Thursday, but Mar 3 is a Wednesday/);
});

test("an exam with no date yet doesn't take the date of the row above", () => {
  const r = syllabus("Week\tDates\tTopic\n15\tApr 19 - Apr 23\tReview\n16\tApr 26 - Apr 30\tProject work\n\t\tFinal exam (date and time TBD, in class)");
  assert.deepEqual(got(r), ["Final exam | null"]);
});

test("due on a day of the following week means every week", () => {
  const r = syllabus("Each week there will be online homework. The homework will be due by 11:59 PM on Tuesday of the following week. For instance, week 1 covers section 1.4. Thus, the homework on 1.4 must be completed by Tuesday night during week 2.");
  assert.deepEqual(r.found.map((f) => `${f.title} | ${f.due} x${f.repeat?.length}`), ["Homework | 2027-01-19T23:59 x16"]);
});

test("the day it's handed out is not the day it's due", () => {
  const series = (text: string) => syllabus(text).found.map((f) => `${f.title} | ${f.due} x${f.repeat?.length}`);
  assert.deepEqual(series("Homework is assigned on Mondays and is due on Fridays."), ["Homework | 2027-01-15 x17"]);
  assert.deepEqual(series("Homework is posted on Mondays and due one week later."), ["Homework | 2027-01-18 x16"]);
  assert.deepEqual(series("Homework is posted every Monday."), []);
});

test("a rule about one kind of homework doesn't move another kind", () => {
  const r = syllabus(`Programming assignments are due on Wednesdays.

Week\tLecture\tAssignments Due
1/25 - 1/29\tBasics\tHomework 1
2/1 - 2/5\tLayers\tProgramming Assignment 1`);
  assert.deepEqual(ticked(r), ["Homework 1 | 2027-01-25", "Programming Assignment 1 | 2027-02-03"]);
});

test("an old term's name on it, but this term's dates", () => {
  const r = syllabus("Workplace Writing, Fall 2026\n\nWeek 9 (March 8 - 12)\nSpring break\n\nWeek 10 (March 15 - 19)\nMemo draft due Friday\n\nFinal report due April 30");
  assert.deepEqual(got(r), ["Memo draft | 2027-03-19", "Final report | 2027-04-30"]);
  assert.match(r.warning ?? "", /says Fall 2026.*dates fit/);
  assert.deepEqual(got(syllabus("Workplace Writing, Fall 2026\n\nFinal report due November 30")), ["Final report | 2026-11-30"], "but not when the dates fit the old term");
});

test("the same thing every week isn't a contradiction, and each one says its week", () => {
  const r = syllabus(`Sunday Jan 17: Week 1 Quiz and Reflection Essay Due

Sunday Jan 24: Week 2 Quiz and Reflection Essay Due

Sunday Jan 31: Week 3 Quiz and Reflection Essay Due`);
  assert.deepEqual(got(r), ["Week 1 quiz | 2027-01-17", "Week 1 Reflection Essay | 2027-01-17", "Week 2 quiz | 2027-01-24", "Week 2 Reflection Essay | 2027-01-24", "Week 3 quiz | 2027-01-31", "Week 3 Reflection Essay | 2027-01-31"]);
  assert.ok(r.found.every((f) => !f.checks.length), JSON.stringify(r.found.map((f) => f.checks)));
});

test("a week heading with its class days in brackets, and what's due that week under it", () => {
  const r = syllabus(`Week 1 (January 11, 13, 15): Introduction; Why it matters
Reading: Chapter 1

**Source Analysis Due Before Class on Wednesday**
**Chapter Quiz Due by the End of the Day Friday**

Week 2 (January 20, 22): Cities
Reading: Chapter 2

**Source Analysis Due Before Class on Wednesday**
**Chapter Quiz Due by the End of the Day Friday**

*** FRIDAY: EXAM #1 DUE ***

Page 4 of 7

Week 3 (January 25, 27, & 29): Farms
**Chapter Quiz Due by the End of the Day Friday**

Finals Week (May 1-May 7): Final Exam

***Exam 3 Due 9:30 AM Saturday, May 1 (the usual final exam time)***`);
  assert.deepEqual(got(r), ["Week 1 Source Analysis | 2027-01-13", "Week 1 Chapter Quiz | 2027-01-15T23:59", "Week 2 Source Analysis | 2027-01-20", "Week 2 Chapter Quiz | 2027-01-22T23:59", "EXAM #1 | 2027-01-22", "Week 3 Chapter Quiz | 2027-01-29T23:59", "Exam 3 | 2027-05-01T09:30"], "exam 3 is the final, so it's there once");
  const only = syllabus("Finals Week (May 1-May 7): Final Exam");
  assert.deepEqual(got(only), ["Final Exam | 2027-05-01"]);
  assert.match(only.found[0].checks.join(), /only gives the week/);
});

test("a Due column that says due again, adds a time, or only wants it if needed", () => {
  const r = syllabus(`Date\tDay\tAgenda\tAssignments Due
2/8\tM\tGroup talks\tPeer Evals Due by 11:59 PM
2/10\tW\tExam 1 (Chapters 1-4)\tExam Due by 5 PM
2/15\tM\tEditing\tDue: Repair Guide Profile
2/17\tW\tWorkshop\tSubmit Instructions (Rough Draft)
2/22\tM\tBegin Repair Milestone 2\tTroubleshooting Page Changes (if needed)`);
  assert.deepEqual(got(r), ["Peer Evals | 2027-02-08T23:59", "Exam 1 (Chapters 1-4) | 2027-02-10T17:00", "Repair Guide Profile | 2027-02-15", "Instructions (Rough Draft) | 2027-02-17", "Troubleshooting Page Changes (if needed) | 2027-02-22"]);
});

test("headings with a room in them, and a Reports Due column that only says which experiment", () => {
  const r = syllabus(`Week\tDates\tLecture Topics (room 204)\tLab Activity (Lab 158)\tReports Due
#2\tJan 18 - Jan 22\tUncertainty\tExperiment #1: Density\t--
#3\tJan 25 - Jan 29\tViscosity; Laboratory #2 overview\tExperiment #2: Air flow\tExp. #1
#4\tFeb 1 - Feb 5\tCalorimetry\tNo experiment\tExp. #2`);
  assert.deepEqual(got(r), ["Exp. #1 report | 2027-01-25", "Exp. #2 report | 2027-02-01"]);
});

test("finals week on the school's calendar is not the date of the final", () => {
  const r = syllabus("May 1-7, 2027\tFinals\n\nWeek\tDates\tLecture\n15\tApr 19 - Apr 23\tReview\n16\tApr 26 - Apr 30\tFinal Exam (in the usual room)");
  assert.deepEqual(got(r), ["Final Exam (in the usual room) | 2027-04-26"]);
});

test("a column for when homework is assigned, and an exam in brackets says what it covers", () => {
  const r = syllabus("Week\tLecture topics\tHomework assign date\n#2\tExergy\tHW #1\n#5\tGas cycles; Exam #1 (Covers Ch 9 & 10)\t\n#6\tVapor cycles\tHW #2");
  assert.deepEqual(got(r), ["Exam #1 (Covers Ch 9 & 10) | 2027-02-08"]);
});

test("a table that writes each month once", () => {
  const r = syllabus(`Date\tDay\tSubject\tAssignment\tDue

Jan.\t12 Tu Signals\tCh. 1: 1.1, 1.8
14 Th "\t1.23, 1.41

26 Tu Amplifiers\tCh. 2: 2.2\tCh. 1 Due
28 Th "
Feb.\t2 Tu Diodes
4 Th EXAM 1: Chapters 1-2`);
  assert.deepEqual(got(r), ["Ch. 1 homework | 2027-01-26", "EXAM 1: Chapters 1-2 | 2027-02-04"]);
  assert.deepEqual(got(syllabus("Month\tDay\t\tTopic\nJan\t12\tTu\tSignals\n\t14\tTh\tQuiz 1\nFeb\t2\tTu\tDiodes\n\t4\tTh\tExam 1")), ["Quiz 1 | 2027-01-14", "Exam 1 | 2027-02-04"]);
  assert.deepEqual(got(syllabus("Jan 11 M\tSignals\n13 W\tQuiz 1\n29 F\tExam 1\n1 M\tQuiz 2")), ["Quiz 1 | 2027-01-13", "Exam 1 | 2027-01-29", "Quiz 2 | 2027-02-01"], "it goes on to February by itself");
  assert.deepEqual(got(syllabus("Jan 11\tSignals\n14 M\tQuiz 1")), ["Quiz 1 | 2027-01-11"], "January 14 isn't a Monday, so 14 must be something else");
});

test("labs with a rule for when they're due are work to hand in, not sessions", () => {
  const r = syllabus("Lab Assignments: Due by 11:59 PM on Sunday.\n\nWeek\tMaterial Covered\tRemarks\n\n1\tIntroduction\tLAB1\n\n2\tVariables\tLAB2\n\n5\tLoops\tAssess 1");
  assert.deepEqual(ticked(r), ["LAB1 | 2027-01-17T23:59", "LAB2 | 2027-01-24T23:59", "Assess 1 | 2027-02-08"]);
});

test("sentences and lines that only mention work", () => {
  for (const text of ["Any such changes will be announced online, and assignment deadlines noted there replace the ones above.", "Listening: Old Archive Episode 5: Project X", "WEEK 15 (Apr 19-23): PRE-FINALS AND READING DAY"])
    assert.deepEqual(got(syllabus(`Monday, April 19: Week 15 starts\n${text}`)), [], text);
  assert.deepEqual(ticked(syllabus("For each week (except for Week 14), your initial entry will be due Thursday by 11:59 PM.\n\nThursday Jan 14: Entry 1 due")).filter((t) => /2027-04/.test(t)), []);
});

test("the first one says when the weekly ones start", () => {
  const r = syllabus("Written homework is collected on Fridays at the start of class. The first written homework is due January 29.");
  assert.deepEqual(r.found.map((f) => `${f.title} | ${f.due} x${f.repeat?.length}`), ["Written homework | 2027-01-29 x15"]);
});

test("a rule for 'weekly reading quizzes' goes for the quizzes, if they're the only kind", () => {
  const r = syllabus("Weekly Reading Quizzes (Due Sundays by 11:59 PM)\n\nSunday Jan 17: Week 1 Quiz Due\n\nSunday Jan 24: Week 2 Quiz Due\n\nSunday Jan 31: Week 3 Quiz Due");
  assert.deepEqual(ticked(r), ["Week 1 quiz | 2027-01-17T23:59", "Week 2 quiz | 2027-01-24T23:59", "Week 3 quiz | 2027-01-31T23:59"]);
});

test("a heading that goes on to explain itself", () => {
  const r = syllabus("Date\tDay\tClass Topic\tAssignment Due: Quizzes Before Class; Others as noted\n2/8\tM\tGroup Talk 2\tPeer Evals Due by 11:59 PM\n2/10\tW\tMemory\tReading Quiz 4");
  assert.deepEqual(got(r), ["Peer Evals | 2027-02-08T23:59", "Reading Quiz 4 | 2027-02-10"]);
});

test("a dated exam counts even in the column for when homework is assigned", () => {
  const r = syllabus("Week\tLecture topics\tHomework assign date\n#2\tExergy\tHW #1\n#16\tFinal Exam/ Exam #3\tFinal Exam Date: Sat May 1 at 10:30 am");
  assert.deepEqual(got(r), ["Final Exam | 2027-05-01T10:30"]);
});

test("a final only some people take", () => {
  assert.deepEqual(got(syllabus("If you miss or fail an exam, you can take the Optional Cumulative Final during Finals Week.")), []);
  const r = syllabus("There is an optional cumulative final during finals week, date to be announced.");
  assert.deepEqual(r.found.map((f) => [f.title, f.due, f.sure]), [["Final", null, false]]);
});

test("a project in the topic column is shown but not ticked, when there's a column for what's due", () => {
  const r = syllabus("Date\tTopic\tDue\n2/10\tGroup Project 1\t\n2/12\tBeams\tHW 2\n2/17\tGroup Project 2\tPeer Evals\n2/19\tReport 1 tips; Lab Report 3\t\n2/24\tFrames\tLab Report 3");
  assert.deepEqual(ticked(r), ["HW 2 | 2027-02-12", "Peer Evals | 2027-02-17", "Lab Report 3 | 2027-02-24"]);
  const shown = r.found.filter((f) => !f.sure);
  assert.deepEqual(shown.map((f) => `${f.title} | ${f.due}`).filter((t) => /Group/.test(t)), ["Group Project 1 | 2027-02-10", "Group Project 2 | 2027-02-17"]);
  assert.match(shown[0].checks.join(), /topic column/);
  assert.ok(!shown.some((f) => /Lab Report 3/.test(f.title)), "the due column says when that one's due");
});

test("a full list of dates beats the weekly rule above it", () => {
  const weeks = [["Jan 17", 1], ["Jan 24", 2], ["Jan 31", 3], ["Feb 7", 4], ["Feb 14", 5], ["Feb 21", 6], ["Feb 28", 7], ["Mar 7", 8], ["Mar 21", 9]];
  const r = syllabus(`Reflection Essays (Due Sundays by 11:59 PM)\n\n${weeks.map(([day, n]) => `Sunday ${day}: Week ${n} Reflection Essay Due (Option ${n} of 9)`).join("\n\n")}`);
  assert.deepEqual(ticked(r).slice(0, 2), ["Week 1 reflection Essay | 2027-01-17T23:59", "Week 2 reflection Essay | 2027-01-24T23:59"].map((t) => t.replace("reflection", "Reflection")));
  assert.equal(ticked(r).length, 9);
  assert.ok(!r.found.some((f) => f.repeat && f.sure));
});

test("a weekly rule stays ticked when the separate dates are for something else", () => {
  const r = syllabus("Reading responses are due every Friday.\n\nHW 1 due Jan 20\n\nHW 2 due Jan 27\n\nHW 3 due Feb 3");
  assert.deepEqual(r.found.filter((f) => f.repeat).map((f) => [f.title, f.sure]), [["Reading responses", true]]);
});

test("several dates in one cell, each in front of what it's for", () => {
  const r = syllabus("Week of\tTopics\n4/27\tTuesday 04/27/27: Project showcase & contest; Thursday 04/29/27: Project report due; Saturday 05/01/27: Exam 3 + make-up exam (times TBD)");
  assert.deepEqual(got(r).slice(0, 3), ["Project showcase & contest | 2027-04-27", "Project report | 2027-04-29", "Exam 3 | 2027-05-01"]);
});

test("in a Due column, the whole entry is the name", () => {
  const r = syllabus("Week\tAgenda\tAssignments Due\nWeek 1 (Jan 11-15)\n\tWorkshop\tDue: Ch. 2 Reading Quiz\n\tLab\tDue: Ch 6 Reading Quiz; Peer Reviews: Drawings\nWeek 2 (Jan 19-22)\n\tWorkshop\tGrammar & Punctuation Exam (Final)\nWeek 3 (Jan 25-29)\n\t\tRepair Guide Page (Draft)\n\t\tRepair Guide Page (Final)\nWeek 4 (Feb 1-5)\n\tWorkshop\tRepair Guide Page; Changes (if needed)");
  assert.deepEqual(got(r), [
    "Ch. 2 Reading Quiz | 2027-01-11", "Ch 6 Reading Quiz | 2027-01-11", "Peer Review: Drawings | 2027-01-11", "Grammar & Punctuation Exam (Final) | 2027-01-19",
    "Repair Guide Page (Draft) | 2027-01-25", "Repair Guide Page (Final) | 2027-01-25", "Repair Guide Page: changes (if needed) | 2027-02-01",
  ]);
});

test("getting ready for something isn't handing it in", () => {
  const r = syllabus("Date\tAgenda\n2/2\tWorkshop; Review for Grammar Exam\n2/9\tBegin Repair Milestone 3\n2/16\tGrammar Exam");
  assert.deepEqual(got(r), ["Grammar Exam | 2027-02-16"]);
});

test("a 'Due Dates' heading without a colon isn't the name of the first thing under it", () => {
  const r = syllabus("WEEK 1 (Jan 11-17): Farms\nDue Dates\nThursday Jan 14: Discussion Board Initial Entry Due\nSunday Jan 17: Chapter Quiz Due");
  assert.deepEqual(got(r), ["Discussion Board Initial Entry | 2027-01-14", "Chapter Quiz | 2027-01-17"]);
});

test("'(final)' after a name is the finished version, not the final exam", () => {
  const r = syllabus("Date\tTopic\tDue\n4/12\tEditing\tRepair guide (final)\n4/26\tReview\tPortfolio\n5/3\t\tExam 3 (Final)");
  assert.deepEqual(got(r), ["Repair guide (final) | 2027-04-12", "Portfolio | 2027-04-26", "Exam 3 (Final) | 2027-05-03"]);
});

test("a date left over from another term isn't ticked when there's a better one", () => {
  const r = syllabus("The final exam is on Monday 12/12 from 4:00-6:00pm.\n\nDate\tTopic\n5/4\tFinal exam");
  assert.deepEqual(r.found.map((f) => [f.due, f.sure]).sort(), [["2026-12-12T16:00", false], ["2027-05-04", true]]);
});

test("'exams and quizzes will be announced' only counts when no exam has a date", () => {
  assert.deepEqual(got(syllabus("Exam 1: February 9\n\nExams and quizzes will be announced in advance.")), ["Exam 1 | 2027-02-09"]);
  assert.deepEqual(got(syllabus("Exam dates will be announced in advance.")), ["Exam | null"]);
});

test("a long line doesn't swallow the list under it", () => {
  const r = syllabus("WEEK 1 (Jan 11-17): Farms\nReading: Field Guide Ch. 2\nListening: The Last Harvest Episode 2: Detection of Drought in Corn\nReading: Frye Documents\nDue Dates\nThursday Jan 14: Week 1 Discussion Board Initial Entry Due\nSunday Jan 17: Chapter Quiz Due");
  assert.deepEqual(got(r), ["Discussion Board Initial Entry | 2027-01-14", "Chapter Quiz | 2027-01-17"]);
  assert.equal(r.found[0].quote, "Thursday Jan 14: Week 1 Discussion Board Initial Entry Due");
});

test("'Assignment due:' is a label, not the name of the work", () => {
  const r = syllabus("Week 6 (Week of Feb 15)\n\nChapter 5: The Harbor\n\nAssignment Due: Chapter 5 discussion post due Sunday, February 21st (11:59 pm)\n\nWeek 7 (Week of Feb 22)\n\nChapter 6: The Mill\n\nDue: Chapter 6 Quiz, by Sunday, February 28th (11:59 pm)");
  assert.deepEqual(got(r), ["Chapter 5 discussion post | 2027-02-21T23:59", "Chapter 6 Quiz | 2027-02-28T23:59"]);
});

test("a due line with a name of its own doesn't take the heading above it", () => {
  const r = syllabus("Week 3 (Week of Jan 25)\n\nChapter 2: Tall Ships\nDue: Chapter 2 Discussion, by Sunday, January 31st (11:59 pm)");
  assert.deepEqual(got(r), ["Chapter 2 Discussion | 2027-01-31T23:59"]);
});

test("weeks numbered in words, with the class days in brackets", () => {
  const r = syllabus("Week Two – (January 18 & 20): Early Farms\nQUIZ 1\nWeek Three – (January 25 & 27): Holiday/The Mill\nQUIZ 2\nWeek Four – (February 1 & 3): The Articles of the Harbor Congress.\nQUIZ 3");
  assert.deepEqual(got(r), ["QUIZ 1 | 2027-01-18", "QUIZ 2 | 2027-01-25", "QUIZ 3 | 2027-02-01"]);
});

test("dates written 1.14 in a date column", () => {
  const r = syllabus("Week\tDates\tTopics\n1\t1.12\tIntroduction\n1\t1.14\tWater; Quiz\n2\t1.19\tBuffers\n3\t1.26\tEXAM I");
  assert.deepEqual(got(r), ["Quiz | 2027-01-14", "EXAM I | 2027-01-26"]);
});

test("days of the week as labels inside one week's cell", () => {
  const r = syllabus("Week\tDate\tTopics/Due Dates\n2\tJanuary 18 – January 22\tEarly Farms; Assignments Due:; • M: ---; • W: Complete reading assignment and quiz #1 on Canvas before 10:00am; • F: Lab Report 1\n3\tJanuary 25 – January 29\tEssay Exam #1; Assignments Due:; • M: Review Part 1; • F: Essay Exam #1 in class");
  assert.deepEqual(ticked(r), ["Quiz #1 | 2027-01-20T10:00", "Reading assignment | 2027-01-20", "Lab Report 1 | 2027-01-22", "Essay Exam #1 | 2027-01-29"]);
});

test("a clock time after the full stop that follows a date", () => {
  const r = syllabus("Exam #1 (tentative; covers Ch 1/2/3):\nMonday February 8, 2027. 4:00 p.m.-5:50 p.m. Classroom 187");
  assert.equal(r.found[0].due, "2027-02-08T16:00");
});

test("names and dates in turn, each on its own line", () => {
  const r = syllabus("Midterm Exam #1 (Schedule is subject to change):\n\nFeb. 23, 2027, 10:00am-11:20am, Room D201\n\nMidterm Exam #2 (Schedule is subject to change):\n\nApr. 13, 2027, 10:00am-11:20am, Room D201\n\nFinal Exam (official schedule):\n\nMay 6, 2027, 8:00am-10:00am, Room D201");
  assert.deepEqual(r.found.map((f) => f.due), ["2027-02-23T10:00", "2027-04-13T10:00", "2027-05-06T08:00"]);
});

test("an exam is on the row's date, not the date something else in the cell is due", () => {
  const r = syllabus("Date\tTopic\nFeb 9\tI: Exam #2 (Ch. 5, 9-11); II: Energy; O: Lecture #8 Quiz. Other activities [Online activities due by 7:45am on Feb 15]");
  assert.ok(got(r).some((t) => /^Exam #2.*2027-02-09/.test(t)), got(r).join());
});

test("a post-quiz, and 'deadline for'", () => {
  const r = syllabus("Date\tTopic\n1/26\tPre-Post Quiz #1 Due\n\nYou can earn a point (deadline for journal summary: Friday, April 16th at 5 PM).");
  assert.ok(got(r).some((t) => /Quiz #1 \| 2027-01-26/.test(t)), got(r).join());
  assert.ok(got(r).some((t) => /journal summary \| 2027-04-16T17:00/i.test(t)), got(r).join());
});

test("lists after a label like 'Portal Due:' on a dated line", () => {
  const r = syllabus("Wednesday 1/20/2027 1180 Material to Cover: 1.2: Simple interest Portal Due: Sec 1.1 Pt 1\n\nFriday 1/22/2027 Portal Due: Fractions Quiz, Properties of Numbers Quiz Material to Cover: 1.3: Exponents");
  assert.deepEqual(got(r), ["Sec 1.1 Pt 1 | 2027-01-20", "Fractions Quiz | 2027-01-22", "Properties of Numbers Quiz | 2027-01-22"]);
});

test("an example in a sentence isn't a deadline", () => {
  assert.deepEqual(got(syllabus("Five quizzes will be assigned (for example, you will have a quiz assigned for Week 4 on Chapter 3).")), []);
});

test("a dated line that wraps in the middle of its due list", () => {
  const r = syllabus("Friday 1/22/2027 Portal Due: Fractions Quiz, Properties of Numbers Quiz Due in Canvas:\nIntroduce yourself post\n\nMonday 1/25/2027 1180 Material to Cover: 2.5: Applied systems of linear equations Portal\nDue: Sec 2.4\n\nTuesday 1/26/2027");
  assert.deepEqual(got(r), ["Fractions Quiz | 2027-01-22", "Properties of Numbers Quiz | 2027-01-22", "Introduce yourself post | 2027-01-22", "Sec 2.4 | 2027-01-25"]);
});

test("a day off, a work session and the label 'Assignments Due:' aren't work", () => {
  const r = syllabus("Week\tDate\tTopics/Due Dates\n2\tJanuary 18 – January 22\tEarly Farms; Assignments Due:; • M: Labor Day, No Class; • W: Quiz #1; • F: Review/HW session\n3\tJanuary 25 – January 29\tThe Mill; Assignments Due:; • M: --");
  assert.deepEqual(ticked(r), ["Quiz #1 | 2027-01-20"]);
});

test("a quiz on its own line under a long week title", () => {
  const r = syllabus("Week Twelve – (March 29 & 31): Farming in the Mid-19th Century/The Harbor Movement and a Divided\nTown\n\nQUIZ 9\n\nWeek Thirteen – (April 5 & 7): The Mill\n\nQUIZ 10");
  assert.deepEqual(got(r), ["QUIZ 9 | 2027-03-29", "QUIZ 10 | 2027-04-05"]);
});

test("parts and section numbers keep things apart", () => {
  const r = syllabus("Wednesday 1/20/2027 Due in Canvas: Sec 4.3 Pt 1, Sec 4.3 Pt 2, Sec 4.4");
  assert.deepEqual(got(r), ["Sec 4.3 Pt 1 | 2027-01-20", "Sec 4.3 Pt 2 | 2027-01-20", "Sec 4.4 | 2027-01-20"]);
});
