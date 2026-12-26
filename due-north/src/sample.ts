// A made-up semester to look around in before adding anything real. Dates are counted from today.

import { addDays, dayOf, mondayOf, sayShort, when, type Day, type When } from "./days.js";
import { newId } from "./match.js";
import { makePlan, minutesOn } from "./plan.js";
import { addCourse, emptyState, type State } from "./state.js";
import type { From, GradeItem, Kind, Source, Task, Topic } from "./types.js";

export function sampleState(today: Day): State {
  let s = emptyState(today);
  s = { ...s, sample: true, lastBrightspace: addDays(today, -4), term: { name: "Sample term", start: addDays(mondayOf(today), -35), end: addDays(mondayOf(today), 74) } };
  const ids = ["ENGR 210 Statics", "MATH 265 Calculus III", "PHYS 232 Physics II", "CS 150 Programming", "ENGL 110 Writing"].map((name) => {
    const { state, course } = addCourse(s, name, addDays(today, -30));
    s = state;
    return course.id;
  });
  const [statics, calc, physics, coding, writing] = ids;
  const day = (n: number, time?: string): When => when(addDays(today, n), time);
  const from = (who: From, due: When | null, quote?: string, more: Partial<Source> = {}): Source => ({ from: who, due, seen: addDays(today, who === "syllabus" ? -30 : -4), ...(quote ? { quote } : {}), ...(who === "syllabus" ? { where: "syllabus.pdf" } : {}), ...more });
  const add = (course: string, title: string, kind: Kind, sources: Source[], more: Partial<Task> = {}): Task => {
    const task: Task = { id: newId(), title, course, kind, hours: null, done: null, note: "", steps: [], sources, settled: null, added: addDays(today, -30), updated: Date.now(), ...more };
    s.tasks.push(task);
    return task;
  };
  const line = (due: When, rest: string) => `${sayShort(dayOf(due))}  ${rest}`;

  // Finished
  add(statics, "HW 5: Equilibrium", "homework", [from("brightspace", day(-5, "23:59"))], { done: Date.now() - 6 * 86_400_000 });
  add(calc, "HW 4", "homework", [from("syllabus", day(-7))], { done: Date.now() - 7 * 86_400_000 });
  add(physics, "Reading quiz 8", "quiz", [from("syllabus", day(0))], { done: Date.now() - 86_400_000 });
  add(coding, "Worksheet 6", "homework", [from("brightspace", day(1, "23:59"))], { done: Date.now() - 3_600_000 });
  // Late, today and this week
  add(writing, "Reading response 3", "other", [from("syllabus", day(-1), line(day(-1), "Reading response 3 due"))]);
  add(calc, "HW 5: Partial derivatives", "homework", [from("brightspace", day(0, "23:59")), from("syllabus", day(0), line(day(0), "HW 5 due"))]);
  add(physics, "Lab 4 report", "lab", [from("brightspace", day(1, "17:00"))]);
  add(statics, "HW 6: Trusses", "homework", [from("syllabus", day(2, "23:59"), line(day(2), "Method of joints, HW 6 due 11:59 PM"))]);
  add(physics, "Quiz 3", "quiz", [from("syllabus", day(5), line(day(5), "Quiz 3, chapters 23 and 24")), from("email", day(7), `Quiz 3 will be on ${sayShort(day(7))} instead, since we're a class behind.`)]);
  add(coding, "Program 3: Text adventure", "homework", [from("brightspace", day(6, "23:59"), undefined, { was: day(3, "23:59"), moved: addDays(today, -1) })], { hours: 6 });
  // Two exams and an essay in the same week
  const rough = addDays(mondayOf(today), 14);
  const midterm = add(statics, "Midterm 1", "exam", [from("syllabus", when(addDays(rough, 3), "10:00"), line(addDays(rough, 3), "Midterm 1, in class"))], { hours: 7 });
  add(calc, "Midterm 1", "exam", [from("brightspace", when(addDays(rough, 4), "13:00"))]);
  add(writing, "Essay 2", "project", [from("syllabus", when(addDays(rough, 2), "23:59"), line(addDays(rough, 2), "Essay 2 due by midnight"))]);
  add(physics, "Lab 5 report", "lab", [from("brightspace", when(addDays(rough, 1), "17:00"))]);
  // Further off
  add(coding, "Game project", "project", [from("syllabus", day(47, "23:59"), line(day(47), "Game project due"))], { hours: 20, steps: [
    { id: newId(), title: "Pick an idea", due: day(-6), done: true }, { id: newId(), title: "First playable version", due: day(24), done: false }, { id: newId(), title: "Write-up", due: day(44), done: false }] });
  add(writing, "Final presentation", "project", [from("email", null, "I'll post the presentation slots after spring break.")]);
  add(statics, "HW 7: Frames and machines", "homework", [from("syllabus", when(addDays(rough, 8), "23:59"))]);
  ids.slice(0, 4).forEach((id, i) => add(id, "Final exam", "exam", [from("syllabus", when(addDays(mondayOf(today), 70 + i), ["08:00", "10:15", "12:30", "15:00"][i]))]));

  // A study plan for the first midterm
  const topics: Topic[] = ([["Force vectors", 3], ["Moments and couples", 2], ["Equilibrium in 3D", 1], ["Trusses", 1]] as const).map(([name, grip]) => ({ id: newId(), name, grip }));
  const examDay = addDays(rough, 3), base = { topics, perDay: 60, daysOff: [6], start: today };
  const { sessions } = makePlan({ ...base, exam: examDay, finished: [], roomOn: minutesOn({ tasks: s.tasks, plans: [], exam: midterm.id, perDay: 60 }) });
  s.plans.push({ id: newId(), task: midterm.id, ...base, sessions, updated: Date.now() });

  // Grades
  const items = (name: string, ...marks: [number | null, number][]): GradeItem[] => marks.map(([score, outOf], i) => ({ id: newId(), name: marks.length > 1 ? `${name} ${i + 1}` : name, score, outOf }));
  const category = (name: string, weight: number, dropLowest: number, list: GradeItem[]) => ({ id: newId(), name, weight, items: list, dropLowest, byPoints: false, extra: false });
  s.courses[0].grades = { ...s.courses[0].grades, target: "A-", categories: [
    category("Homework", 20, 1, items("HW", [46, 50], [41, 50], [38, 50], [48, 50], [45, 50])),
    category("Quizzes", 15, 0, items("Quiz", [9, 10], [8, 10], [9.5, 10])),
    category("Midterms", 30, 0, items("Midterm", [null, 100], [null, 100])),
    category("Final exam", 35, 0, items("Final exam", [null, 100]))] };
  s.courses[1].grades = { ...s.courses[1].grades, target: "B+", categories: [
    category("Homework", 25, 0, items("HW", [18, 20], [15, 20], [17, 20], [19, 20])),
    category("Midterms", 40, 0, []), category("Final", 35, 0, [])] };
  return s;
}
