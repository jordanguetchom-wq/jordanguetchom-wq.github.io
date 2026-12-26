// Sorts everything into the sections of the Due screen.

import { addDays, daysBetween, listDay, sortKey, type Day, type When } from "./days.js";
import { agree, dueOf } from "./match.js";
import type { Step, Task } from "./types.js";

/** One line on the list: a task, or one step of it. */
export interface Row { id: string; task: Task; step: Step | null; due: When | null }
export type SectionKey = "late" | "today" | "soon" | "none" | "later";
export interface Section { key: SectionKey; title: string; days: { day: Day | null; rows: Row[] }[]; count: number }

const TITLES: [SectionKey, string][] = [["late", "Late"], ["today", "Today"], ["soon", "Next 7 days"], ["none", "No due date yet"], ["later", "Later"]];

export function listSections(tasks: Task[], today: Day): Section[] {
  const rows: Row[] = tasks.filter((t) => !t.done).flatMap((task) => [
    { id: task.id, task, step: null, due: dueOf(task) },
    ...task.steps.filter((s) => s.due && !s.done).map((step) => ({ id: step.id, task, step, due: step.due })),
  ]);
  rows.sort((a, b) => sortKey(a.due).localeCompare(sortKey(b.due)) || a.task.title.localeCompare(b.task.title));
  const place = ({ due }: Row): SectionKey => {
    if (!due) return "none";
    const day = listDay(due);
    return day < today ? "late" : day === today ? "today" : day <= addDays(today, 7) ? "soon" : "later";
  };
  return TITLES.map(([key, title]) => {
    const mine = rows.filter((r) => place(r) === key), days: Section["days"] = [];
    for (const row of mine) {
      const day = row.due && listDay(row.due), last = days.at(-1);
      if (last && last.day === day) last.rows.push(row); else days.push({ day, rows: [row] });
    }
    return { key, title, days, count: mine.length };
  }).filter((s) => s.count);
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
