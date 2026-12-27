// Sorts everything for the Home screen, and adds up how the week is going.

import { addDays, daysBetween, listDay, mondayOf, sayDay, sayLeft, sayShort, sortKey, weekday, WEEKDAYS, type Day, type When } from "./days.js";
import { agree, dueOf } from "./match.js";
import type { Plan, Session, Step, Task } from "./types.js";

/** One line on the list: something due, one step of it, or some studying for it. */
export interface Row { id: string; task: Task; step: Step | null; study: { plan: Plan; session: Session } | null; due: When | null }
/** A heading and what goes under it. */
export interface DayGroup { /** The day, or "late". */ key: string; title: string; away: string; rows: Row[] }
export interface HomeList {
  /** The first thing due from today on. It gets its own card, so it isn't in the lists below. */
  next: Row | null;
  /** What's late, and the next seven days. */
  soon: DayGroup[];
  /** Everything after that, folded away so it doesn't bury what's near. */
  later: Row[];
  noDate: Row[];
}

export function homeList(tasks: Task[], plans: Plan[], today: Day): HomeList {
  const left = tasks.filter((t) => !t.done), rows: Row[] = left.flatMap((task) => [
    { id: task.id, task, step: null, study: null, due: dueOf(task) },
    ...task.steps.filter((s) => s.due && !s.done).map((step) => ({ id: step.id, task, step, study: null, due: step.due })),
  ]);
  rows.sort((a, b) => sortKey(a.due).localeCompare(sortKey(b.due)) || a.task.title.localeCompare(b.task.title));
  const dayFor = (r: Row) => listDay(r.due!), dated = rows.filter((r) => r.due), next = dated.find((r) => dayFor(r) >= today) ?? null;
  // Studying only shows on its day, after what's due.
  const study: Row[] = plans.flatMap((plan) => {
    const task = left.find((t) => t.id === plan.task);
    return task ? plan.sessions.filter((x) => x.day === today && !x.done).map((session) => ({ id: session.id, task, step: null, study: { plan, session }, due: session.day })) : [];
  });

  const late = dated.filter((r) => dayFor(r) < today), coming = dated.filter((r) => dayFor(r) > today && r !== next), week = addDays(today, 7), days: DayGroup[] = [];
  for (const row of [...dated.filter((r) => dayFor(r) === today && r !== next), ...study, ...coming.filter((r) => dayFor(r) <= week)]) {
    const day = dayFor(row), last = days.at(-1);
    if (last?.key === day) last.rows.push(row); else days.push({ key: day, rows: [row], ...headingFor(day, today) });
  }
  return {
    next, soon: [...(late.length ? [{ key: "late", title: "Late", away: "", rows: late }] : []), ...days],
    later: coming.filter((r) => dayFor(r) > week), noDate: rows.filter((r) => !r.due),
  };
}

/** "Tomorrow" and "Friday" are easier to picture than a date, so those come first when they're close. */
export function headingFor(day: Day, today: Day): { title: string; away: string } {
  const n = daysBetween(today, day), date = sayDay(day, today);
  if (n === 0 || n === 1) return { title: n ? "Tomorrow" : "Today", away: date };
  return n > 1 && n < 7 ? { title: WEEKDAYS[weekday(day)], away: sayShort(day) } : { title: date, away: sayLeft(n) };
}

export interface WeekSoFar { done: Task[]; left: Task[]; late: number; big: string; small: string }

/** Everything due from Monday to Sunday, for the trail at the top of the Home screen. */
export function weekSoFar(tasks: Task[], today: Day): WeekSoFar {
  const monday = mondayOf(today), dated = tasks.filter((t) => dueOf(t)).sort((a, b) => sortKey(dueOf(a)).localeCompare(sortKey(dueOf(b)))), dayFor = (t: Task) => listDay(dueOf(t)!);
  const inWeek = (n: number) => dated.filter((t) => dayFor(t) >= addDays(monday, n * 7) && dayFor(t) < addDays(monday, n * 7 + 7));
  const week = inWeek(0), done = week.filter((t) => t.done), left = week.filter((t) => !t.done), late = dated.filter((t) => !t.done && dayFor(t) < today).length;
  const things = (n: number) => `${n} thing${n === 1 ? "" : "s"}`;
  if (left.length) return { done, left, late, big: `${things(left.length)} left this week`, small: `${done.length} of ${week.length} done` };
  if (done.length) { const next = inWeek(1).filter((t) => !t.done).length; return { done, left, late, big: "You're done for the week", small: next ? `${things(next)} due next week` : "Nothing due next week either" }; }
  const next = dated.find((t) => !t.done && dayFor(t) > today);
  return { done, left, late, big: "Nothing due this week", small: next ? `Next is ${next.title}, ${sayLeft(daysBetween(today, dayFor(next)))}` : "Nothing with a date after that either" };
}

export const finished = (tasks: Task[]): Task[] => tasks.filter((t) => t.done).sort((a, b) => b.done! - a.done!);

/** The old date, if a source changed its mind in the last week and the change stuck. */
export function movedLately(task: Task, today: Day): When | null {
  const source = task.sources.find((s) => s.moved && s.was && daysBetween(s.moved, today) <= 7), due = dueOf(task);
  return source?.was && due && !agree(source.was, due) ? source.was : null;
}

/** "today", "yesterday", "5 days ago" */
export function readAgo(day: Day | null, today: Day): string | null {
  if (!day) return null;
  const n = daysBetween(day, today);
  return n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`;
}
