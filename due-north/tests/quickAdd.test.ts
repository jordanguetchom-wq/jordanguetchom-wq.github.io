import test from "node:test";
import assert from "node:assert/strict";
import { findThings, identify, kindOf } from "../src/things.js";
import { findCourse, readQuick } from "../src/quickAdd.js";

const NOW = "2027-01-15"; // a Friday
const TERM = { start: "2027-01-11", end: "2027-05-07" };
const courses = [
  { id: "thermo", name: "ME 3310 Thermodynamics", short: "Thermo", labels: [] },
  { id: "fluids", name: "ME 3320 Fluid Mechanics", short: "Fluids", labels: [] },
  { id: "design", name: "Machine Design", short: "Machine Design", labels: ["ME 4431-01 Spring 2027"] },
];
const quick = (text: string) => { const q = readQuick(text, { today: NOW, term: TERM, courses }); return [q.course, q.title, q.due, q.kind]; };

test("what kind of work a title is", () => {
  const cases: Record<string, string[]> = {
    homework: ["HW 4", "Homework #4", "Assignment 3", "Problem Set 2", "PS3", "hw12"],
    exam: ["Midterm 1", "Exam 2", "Final", "Final exam", "Mid-term exam", "Test 1", "Take-home exam"],
    quiz: ["Quiz 3", "Reading quiz 2", "Syllabus quiz"],
    lab: ["Lab 2 report", "Lab report 2", "Tensile test lab report", "Prelab 4"],
    project: ["Final project", "Final report", "Project proposal", "Term paper", "Group presentation", "Final presentation", "Final design report", "Preliminary design review", "Critical design review"],
    reading: ["Read chapter 3", "Reading: Ch. 4"],
    other: ["Tensile test", "Discussion post 4", "Buy a calculator"],
  };
  for (const [kind, titles] of Object.entries(cases)) for (const title of titles) assert.equal(kindOf(title), kind, title);
});

test("finds the work named in a line, and where", () => {
  const names = (text: string) => findThings(text).map((t) => t.text);
  assert.deepEqual(names("Ch. 3 HW2 due, HW3 assigned"), ["HW2", "HW3"]);
  assert.deepEqual(names("The final project report is due"), ["final project report"]);
  assert.deepEqual(names("Midterm Exam 1 and Quiz 4"), ["Midterm Exam 1", "Quiz 4"]);
  assert.deepEqual(names("Tensile test, hardness test, stress and strain"), []);
  assert.deepEqual(names("Finalize the design. Labs meet weekly. Examples 3 and 4"), []);
});

test("different ways to write the same thing get the same identity", () => {
  const same = (a: string, b: string) => { const x = identify(a), y = identify(b); assert.deepEqual([x.type, x.number], [y.type, y.number], `${a} / ${b}`); };
  same("HW 4", "Homework #4"); same("HW04", "Assignment 4"); same("Problem Set 4: Beams", "homework 4");
  same("Exam 1", "Midterm 1"); same("Midterm II", "Exam 2"); same("Final", "Final Exam"); same("Lab 3 Report", "Lab Report 3");
  assert.notEqual(identify("Final exam").type, identify("Final project").type);
  assert.notEqual(identify("HW 4").number, identify("HW 5").number);
  assert.equal(identify("HW 3a").number, "3a");
});

test("quick add pulls out the class, the title and the date", () => {
  assert.deepEqual(quick("Thermo HW 4 Friday 11:59pm"), ["thermo", "HW 4", "2027-01-22T23:59", "homework"]);
  assert.deepEqual(quick("fluids lab report due 2/3 at 5pm"), ["fluids", "Lab report", "2027-02-03T17:00", "lab"]);
  assert.deepEqual(quick("Quiz 2 for thermo tomorrow"), ["thermo", "Quiz 2", "2027-01-16", "quiz"]);
  assert.deepEqual(quick("me 3320 exam 1 feb 11"), ["fluids", "Exam 1", "2027-02-11", "exam"]);
  assert.deepEqual(quick("Machine design: gearbox drawing by Feb 5"), ["design", "Gearbox drawing", "2027-02-05", "other"]);
  assert.deepEqual(quick("4431 project proposal March 1"), ["design", "Project proposal", "2027-03-01", "project"]);
});

test("quick add copes when something is missing", () => {
  assert.deepEqual(quick("Buy graph paper"), [null, "Buy graph paper", null, "other"]);
  assert.deepEqual(quick("Thermo project"), ["thermo", "Project", null, "project"]);
  assert.deepEqual(quick("Friday"), [null, "", "2027-01-22", "other"]);
  assert.deepEqual(quick(""), [null, "", null, "other"]);
});

test("a class name that is really part of the title stays in it", () => {
  const list = [{ id: "d", name: "Design", short: "Design", labels: [] }, ...courses.slice(0, 2)];
  const q = readQuick("Thermo design report Friday", { today: NOW, term: TERM, courses: list });
  assert.equal(q.course, "thermo");
  assert.equal(q.title, "Design report");
});

test("repeats: every Friday until the term ends", () => {
  const q = readQuick("Thermo HW every Friday 11:59pm", { today: NOW, term: TERM, courses });
  assert.equal(q.course, "thermo");
  assert.equal(q.title, "HW");
  assert.equal(q.repeat?.length, 17);
  assert.equal(q.repeat?.[0], "2027-01-15T23:59", "it is Friday today, and 11:59 PM hasn't passed");
  assert.equal(q.repeat?.at(-1), "2027-05-07T23:59");
  assert.equal(readQuick("weekly quiz every tue", { today: NOW, term: TERM, courses }).repeat?.[0], "2027-01-19");
});

test("finds a class by its code or any name it goes by", () => {
  assert.equal(findCourse("ME4431 - HW 2 extension", courses)?.course.id, "design");
  assert.equal(findCourse("Thermodynamics midterm", courses)?.course.id, "thermo");
  assert.equal(findCourse("Mechanics of Materials", courses), null, "one shared word isn't enough");
  assert.equal(findCourse("nothing here", courses), null);
});

test("a class name that's also part of the title stays in the title", () => {
  const courses = [{ id: "cs", name: "CS 150 Programming", short: "Programming", labels: [] }, { id: "lab", name: "PHYS 233 Physics Lab", short: "Physics Lab", labels: [] }];
  const read = (text: string) => { const q = readQuick(text, { today: "2027-01-13", term: null, courses }); return [q.title, q.course, q.due]; };
  assert.deepEqual(read("Program 4 Jan 30"), ["Program 4", "cs", "2027-01-30"]);
  assert.deepEqual(read("programming homework 4 Jan 30"), ["Homework 4", "cs", "2027-01-30"]);
  assert.deepEqual(read("programming Jan 30"), ["", "cs", "2027-01-30"], "only a class and a date still needs a name");
});

test("typed in lowercase, HW stays HW", () => {
  const title = (text: string) => readQuick(text, { today: NOW, term: TERM, courses }).title;
  assert.equal(title("thermo hw 6 tomorrow"), "HW 6");
  assert.equal(title("hw friday"), "HW");
  assert.equal(title("redo hw4 friday"), "Redo HW4");
  assert.equal(title("thermo quiz 2 friday"), "Quiz 2");
});
