// The weekly check: a quick run through each class, to catch what never made it onto the list.

import { addDays, daysBetween, listDay, sortKey, type Day } from "./days.js";
import { clashOf, dueOf } from "./match.js";
import type { State } from "./state.js";
import type { Course, Task } from "./types.js";

/** One thing to look over, and why it might deserve a second look. "moved" and "new" are since the last check. */
export interface CheckLine { task: Task; note: "late" | "clash" | "moved" | "new" | "undated" | null }
export interface ClassCheck {
  course: Course;
  /** The next two weeks, and anything past that with a note. */
  lines: CheckLine[];
  /** Nothing in the next two weeks. Either a calm stretch or a deadline nobody wrote down. */
  quiet: boolean;
  /** The next thing due, however far off. */
  next: Task | null;
}

export function checkIsDue(s: State, today: Day): boolean {
  return s.courses.length > 0 && today >= s.term.start && today <= s.term.end && s.courses.some((c) => daysBetween(c.checked ?? c.added, today) >= 7);
}

export function weeklyCheck(s: State, today: Day): ClassCheck[] {
  const horizon = addDays(today, 14), dayFor = (t: Task) => { const due = dueOf(t); return due && listDay(due); };
  return s.courses.map((course) => {
    const mine = s.tasks.filter((t) => t.course === course.id && !t.done).sort((a, b) => sortKey(dueOf(a)).localeCompare(sortKey(dueOf(b))));
    const ahead = mine.filter((t) => { const d = dayFor(t); return d !== null && d >= today; }), isSoon = (t: Task) => ahead.includes(t) && dayFor(t)! <= horizon, since = course.checked;
    const noteFor = (t: Task): CheckLine["note"] => {
      const day = dayFor(t);
      if (day !== null && day < today) return "late";
      if (clashOf(t)) return "clash";
      if (since !== null && t.sources.some((x) => x.moved && x.moved >= since)) return "moved";
      if (since !== null && t.added >= since) return "new";
      return day === null ? "undated" : null;
    };
    return { course, lines: mine.map((task) => ({ task, note: noteFor(task) })).filter((l) => l.note || isSoon(l.task)), quiet: !ahead.some(isSoon), next: ahead[0] ?? null };
  });
}
