// Adds up the work due in each coming week, to spot the bad ones early.

import { addDays, listDay, mondayOf, type Day } from "./days.js";
import { dueOf } from "./match.js";
import type { Kind, Plan, Task } from "./types.js";

/** Rough guesses, in hours. Each task can have its own number. */
export const USUAL_HOURS: Record<Kind, number> = { homework: 3, quiz: 1.5, exam: 6, project: 8, lab: 3, reading: 1, other: 1 };
export const hoursOf = (t: Task): number => t.hours ?? USUAL_HOURS[t.kind];

/** A piece of work that falls in a week. */
export interface Load { id: string; what: "task" | "step" | "study"; task: string; title: string; course: string | null; day: Day; hours: number; /** True if the hours are only a guess. */ guess: boolean }
export interface Week { start: Day; loads: Load[]; hours: number; exams: number; heavy: boolean; /** What to start early, and in which week. */ advice: { task: string; week: Day } | null }

export function weeksAhead(tasks: Task[], plans: Plan[], today: Day, count: number): Week[] {
  const first = mondayOf(today), weeks: Week[] = Array.from({ length: count }, (_, i) => ({ start: addDays(first, i * 7), loads: [], hours: 0, exams: 0, heavy: false, advice: null }));
  const put = (load: Load): Week | undefined => {
    const week = load.day >= today ? weeks.find((w) => load.day >= w.start && load.day < addDays(w.start, 7)) : undefined;
    week?.loads.push(load);
    return week;
  };

  for (const t of tasks) {
    const due = dueOf(t);
    if (t.done || !due) continue;
    const plan = plans.find((p) => p.task === t.id && p.sessions.length), guess = t.hours === null;
    // A project's hours are shared between its steps and the finish.
    const share = hoursOf(t) / (t.steps.length + 1);
    for (const s of t.steps) if (!s.done && s.due) put({ id: s.id, what: "step", task: t.id, title: s.title, course: t.course, day: s.due, hours: share, guess });
    // An exam's hours are in its study sessions, if there's a plan.
    const week = put({ id: t.id, what: "task", task: t.id, title: t.title, course: t.course, day: listDay(due), hours: plan ? 0 : share, guess });
    if (week && t.kind === "exam") week.exams++;
    // All the studying for it in one week is one line.
    const study = (plan?.sessions ?? []).filter((s) => !s.done && s.day >= today).sort((a, b) => a.day.localeCompare(b.day));
    for (const monday of new Set(study.map((s) => mondayOf(s.day)))) {
      const mine = study.filter((s) => mondayOf(s.day) === monday);
      put({ id: `${t.id}-${monday}`, what: "study", task: t.id, title: `Study for ${t.title}`, course: t.course, day: mine[0].day, hours: mine.reduce((sum, s) => sum + s.minutes / 60, 0), guess: false });
    }
  }

  for (const w of weeks) { w.loads.sort((a, b) => a.day.localeCompare(b.day) || b.hours - a.hours); w.hours = w.loads.reduce((sum, l) => sum + l.hours, 0); }
  // Heavy means a lot of hours and a lot more than a usual week, or two exams at once.
  const busy = weeks.map((w) => w.hours).filter((h) => h > 0).sort((a, b) => a - b);
  const usual = busy.length ? (busy[(busy.length - 1) >> 1] + busy[busy.length >> 1]) / 2 : 0;
  weeks.forEach((w, i) => {
    w.heavy = w.exams >= 2 || w.hours >= 20 || (w.hours >= 10 && w.hours >= usual * 1.4);
    if (!w.heavy) return;
    const before = weeks.slice(Math.max(0, i - 2), i).sort((a, b) => a.hours - b.hours)[0];
    const biggest = w.loads.filter((l) => l.what === "task" && l.hours >= 2 && tasks.find((t) => t.id === l.task)?.kind !== "exam").sort((a, b) => b.hours - a.hours)[0]
      ?? w.loads.filter((l) => l.what === "task" && l.hours >= 2)[0];
    if (before && biggest && before.hours < w.hours) w.advice = { task: biggest.task, week: before.start };
  });
  return weeks;
}
