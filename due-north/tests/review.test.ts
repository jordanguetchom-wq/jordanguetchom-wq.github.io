import test from "node:test";
import assert from "node:assert/strict";
import { clashOf, dueOf } from "../src/match.js";
import { applyLines, classFor, classInFile, fromBrightspace, fromReading, looksLikeEmail, nameFor, remember, reviewLines, type Line } from "../src/review.js";
import { addCourse, emptyState, removeTask, type State } from "../src/state.js";
import type { Reading } from "../src/readText.js";

const NOW = "2027-01-13";
const base = () => { const { state, course } = addCourse(emptyState(NOW), "ME 3310 Thermodynamics", NOW, ["ME 3310-01 Thermodynamics Spring 2027"]); return { state, id: course.id }; };
const event = (title: string, due: string, more = {}) => ({ uid: title, title, course: "ME 3310-01 Thermodynamics Spring 2027", due, sure: true, ...more });
const groups = (lines: Line[]) => lines.map((l) => [l.group, l.items[0].title, l.on]);
const run = (s: State, lines: Line[]) => applyLines(s, lines, NOW).state;
const reading = (...found: Partial<Reading["found"][0]>[]): Reading => ({ found: found.map((f) => ({ title: "HW 1", kind: "homework", due: null, sure: true, checks: [], quote: "", ...f })), unused: [], weights: [] });

test("new things are ticked. Past ones and unsure ones aren't", () => {
  const { state, id } = base();
  const lines = reviewLines(state, fromBrightspace([event("HW 1", "2027-01-20T23:59"), event("HW 0", "2027-01-08"), event("Guest talk", "2027-01-21", { sure: false })], () => id), NOW);
  assert.deepEqual(groups(lines), [["new", "HW 1", true], ["unsure", "Guest talk", false], ["past", "HW 0", false]]);
  assert.deepEqual(run(state, lines).tasks.map((t) => [t.title, t.course]), [["HW 1", id]]);
});

test("a class the person skips is left out", () => {
  const { state } = base();
  assert.deepEqual(fromBrightspace([event("HW 1", "2027-01-20")], () => "skip"), []);
  assert.equal(reviewLines(state, [], NOW).length, 0);
});

test("reading the same file again changes nothing", () => {
  const { state, id } = base(), file = [event("HW 1", "2027-01-20T23:59"), event("HW 2", "2027-01-27T23:59")];
  const once = run(state, reviewLines(state, fromBrightspace(file, () => id), NOW));
  const again = reviewLines(once, fromBrightspace(file, () => id), NOW);
  assert.deepEqual(groups(again), [["same", "HW 1", true], ["same", "HW 2", true]]);
  assert.equal(run(once, again).tasks.length, 2);
  assert.deepEqual(applyLines(once, again, NOW).counts, { added: 0, changed: 0, removed: 0 });
});

test("when Brightspace moves its own date, the new one is used", () => {
  const { state, id } = base();
  const once = run(state, reviewLines(state, fromBrightspace([event("HW 1", "2027-01-20T23:59")], () => id), NOW));
  const lines = reviewLines(once, fromBrightspace([event("HW 1", "2027-01-22T23:59")], () => id), NOW);
  assert.deepEqual([lines[0].group, lines[0].answer, lines[0].changes[0].before], ["different", "new", "2027-01-20T23:59"]);
  const done = applyLines(once, lines, NOW);
  assert.equal(dueOf(done.state.tasks[0]), "2027-01-22T23:59");
  assert.deepEqual(done.counts, { added: 0, changed: 1, removed: 0 });
});

test("when two sources disagree, nothing is picked until the person decides", () => {
  const { state, id } = base();
  const once = run(state, reviewLines(state, fromBrightspace([event("HW 1", "2027-01-22T23:59")], () => id), NOW));
  const lines = reviewLines(once, fromReading(reading({ due: "2027-01-20" }), id, "syllabus", "syllabus.pdf"), NOW);
  assert.deepEqual([lines[0].group, lines[0].answer], ["different", "flag"]);
  const s = run(once, lines);
  assert.equal(clashOf(s.tasks[0])!.length, 2);
  assert.equal(dueOf(s.tasks[0]), "2027-01-20");
});

test("something weekly is one line that adds one task per date, from today on", () => {
  const { state, id } = base(), repeat = ["2027-01-08", "2027-01-15", "2027-01-22", "2027-01-29"];
  const lines = reviewLines(state, fromReading(reading({ title: "Quiz", kind: "quiz", due: repeat[0], repeat }), id, "syllabus"), NOW);
  assert.deepEqual([lines.length, lines[0].items.length, lines[0].group], [1, 3, "new"]);
  assert.deepEqual(run(state, lines).tasks.map(dueOf), repeat.slice(1));
});

test("a deleted item is offered again but not ticked", () => {
  const { state, id } = base(), file = fromBrightspace([event("Survey", "2027-01-20")], () => id);
  let s = run(state, reviewLines(state, file, NOW));
  s = removeTask(s, s.tasks[0].id);
  const lines = reviewLines(s, file, NOW);
  assert.deepEqual(groups(lines), [["ignored", "Survey", false]]);
  const back = run(s, lines.map((l) => ({ ...l, on: true })));
  assert.deepEqual([back.tasks.length, back.ignored], [1, []]);
});

test("something that vanished from Brightspace is pointed out and only removed if ticked", () => {
  const { state, id } = base();
  const once = run(state, reviewLines(state, fromBrightspace([event("HW 1", "2027-01-20"), event("HW 2", "2027-01-27"), event("HW 3", "2027-02-03")], () => id), NOW));
  const lines = reviewLines(once, fromBrightspace([event("HW 1", "2027-01-20"), event("HW 3", "2027-02-03")], () => id), NOW, true);
  assert.deepEqual(groups(lines), [["gone", "HW 2", false], ["same", "HW 1", true], ["same", "HW 3", true]]);
  assert.equal(run(once, lines).tasks.length, 3);
  const cleared = applyLines(once, lines.map((l) => ({ ...l, on: true })), NOW);
  assert.deepEqual([cleared.state.tasks.map((t) => t.title), cleared.counts.removed], [["HW 1", "HW 3"], 1]);
});

test("works out which class a syllabus is for", () => {
  const { state, id } = base();
  assert.deepEqual(classFor("Syllabus\nME 3310 Thermodynamics\nSpring 2027", state, "syllabus"), { pick: id, name: "ME 3310 Thermodynamics" });
  assert.deepEqual(classFor("Department of Physics\nPHYS 232-02: Physics II, Spring 2027\nProf. Doe", state, "syllabus"), { pick: "new", name: "PHYS 232 Physics II" });
  assert.deepEqual(classFor("Subject: homework\n\nthe thermo homework is moved to Friday", state, "email"), { pick: id, name: "" });
  assert.deepEqual(classFor("Hi all, the homework is due Friday.", state, "email"), { pick: "ask", name: "" });
  assert.deepEqual(classFor("Hi all, the homework is due Friday.", emptyState(NOW), "email"), { pick: "new", name: "" });
});

test("a class typed in during setup is matched to its syllabus and to Brightspace", () => {
  const { state, course } = addCourse(emptyState(NOW), "Heat Transfer", NOW), id = course.id, label = "ME 4420-01 Heat Transfer Spring 2027";
  assert.deepEqual(classFor("Spring 2027\nME 4420: Heat Transfer\nProf. Doe", state, "syllabus"), { pick: id, name: "ME 4420 Heat Transfer" });
  assert.equal(classFor("ME 4420\nHeat Transfer\nSpring 2027", state, "syllabus").pick, id, "the title can be on the next line");
  assert.equal(classInFile(label, [event("HW 1", "2027-01-20", { course: label })], state, NOW), id);
});

test("it asks when a file could be for a class it only knows by nickname", () => {
  const { state, course } = addCourse(emptyState(NOW), "Heat", NOW);
  assert.deepEqual(classFor("ME 4450 Machine Design\nPrerequisite: Heat Transfer", state, "syllabus"), { pick: "ask", name: "ME 4450 Machine Design" }, "a prerequisite isn't the class");
  assert.deepEqual(classFor("Subject: ME 4420 HW 3 is moved to Friday", state, "email"), { pick: "ask", name: "ME 4420" });
  const taught = { ...state, courses: [remember(course, "ME 4420")] };
  assert.equal(classFor("Subject: ME 4420 HW 3 is moved to Friday", taught, "email").pick, course.id, "once told, it remembers the code");
  assert.equal(classFor("ME 4450 Machine Design\nPrerequisite: Heat Transfer", taught, "syllabus").pick, "new", "nothing on the list could be this one");
  assert.deepEqual(remember(taught.courses[0], "ME 9999").labels, ["ME 4420"], "a class keeps the code it has");
  assert.deepEqual(remember(course, "Heat Transfer").labels, [], "only a code is worth remembering");
});

test("a lab with a Brightspace class of its own isn't mixed into the lecture", () => {
  const { state } = addCourse(emptyState(NOW), "PHYS 232 Physics II", NOW), lab = "PHYS 233-01 Physics Lab Spring 2027";
  assert.equal(classInFile(lab, [event("Lab 1", "2027-01-20", { course: lab })], state, NOW), "new");
});

test("tells a pasted email from a pasted syllabus", () => {
  assert.equal(looksLikeEmail("From: Prof. Doe\nSubject: HW 3\n\nHi all, HW 3 is now due Monday."), true);
  assert.equal(looksLikeEmail("Hi everyone,\nHomework 3 is now due Monday at 5 PM.\nThanks"), true);
  assert.equal(looksLikeEmail("HW 3 moved to Friday"), true);
  assert.equal(looksLikeEmail("ME 3310 Thermodynamics\nSpring 2027\nOffice hours: Monday 2-3\nGrading: Homework 20%, Exams 80%\nSchedule\nJan 20 HW 1 due\nJan 27 HW 2 due\nFeb 3 HW 3 due\nFeb 10 Midterm 1"), false);
  assert.equal(looksLikeEmail(`Dear students, welcome to the course.\n${"Week 1 reading and homework due on Friday.\n".repeat(120)}`), false);
});

test("a class named in the file: one they have, one they left out, one from an earlier term, or a new one", () => {
  const { state, id } = base(), named = (course: string, ...days: string[]) => days.map((d) => event("HW", d, { course }));
  const items = [...named("ME 3310-01 Thermodynamics Spring 2027", "2027-01-20"), ...named("ME 3310-02 Thermodynamics", "2027-01-20"), ...named("Library Orientation", "2027-01-20"), ...named("PHYS 101 Physics Fall 2026", "2026-10-02", "2026-12-04"), ...named("ME 3450 Dynamics", "2027-01-08", "2027-01-20")];
  const pick = (label: string) => classInFile(label, items, { ...state, ignored: ["Library Orientation"] }, NOW);
  assert.equal(pick("ME 3310-01 Thermodynamics Spring 2027"), id);
  assert.equal(pick("ME 3310-02 Thermodynamics"), id);
  assert.equal(pick("Library Orientation"), "skip");
  assert.equal(pick("PHYS 101 Physics Fall 2026"), "skip");
  assert.equal(pick("ME 3450 Dynamics"), "new");
});

test("a line added by hand gets a short name", () => {
  for (const [quote, name] of [
    ["Lab reports are due one week after the experiment is finished.", "Lab reports"],
    ["Position statements must be turned in 48 hours before your debate.", "Position statements"],
    ["Your project must be uploaded by the last Friday of the semester.", "Project"],
    ["Project 1 is due in mid-February.", "Project 1"],
    ["Midterm: end of February", "Midterm"],
    ["Topic approval 2/12", "Topic approval"],
    ["Wed Feb 17  ·  Beams  ·  Bring laptop", "Beams · Bring laptop"],
    ["Discussion posts: initial post by Wednesday, two replies by Sunday, every week.", "Discussion posts"],
    ["Submit the lab report within one week of the lab.", "Submit the lab report within one week of the lab"],
    ["Everyone brings two printed copies of the outline and one of the bibliography to the library", "Everyone brings two printed copies of the outline and one"],
    ["2/12", "New item"],
  ]) assert.equal(nameFor(quote, "2027-01-12"), name, quote);
});
