// The weekly check: a quick run through each class, to catch what never made it onto the list.

import { addDays, daysBetween, listDay, type Day } from "./days.js";
import { clashOf, dueOf } from "./match.js";
import type { State } from "./state.js";
import type { Course, Task } from "./types.js";

export interface ClassCheck {
  course: Course;
  late: Task[];
  /** Due in the next two weeks. */
  soon: Task[];
  /** The next thing after that, however far off. */
  next: Task | null;
  /** Nothing in the next two weeks. Either a calm stretch or a deadline nobody wrote down. */
  quiet: boolean;
  /** Added or moved since the last check. */
  fresh: Task[];
  moved: Task[];
  undated: Task[];
  clashes: Task[];
}

export function checkIsDue(s: State, today: Day): boolean {
  return s.courses.length > 0 && today >= s.term.start && today <= s.term.end && s.courses.some((c) => daysBetween(c.checked ?? c.added, today) >= 7);
}

export function weeklyCheck(s: State, today: Day): ClassCheck[] {
  const horizon = addDays(today, 14), dayFor = (t: Task) => { const due = dueOf(t); return due && listDay(due); };
  return s.courses.map((course) => {
    const mine = s.tasks.filter((t) => t.course === course.id && !t.done).sort((a, b) => (dayFor(a) ?? "9999").localeCompare(dayFor(b) ?? "9999"));
    const ahead = mine.filter((t) => { const d = dayFor(t); return d !== null && d >= today; }), soon = ahead.filter((t) => dayFor(t)! <= horizon);
    const since = course.checked;
    return {
      course, soon, next: ahead[0] ?? null, quiet: !soon.length,
      late: mine.filter((t) => { const d = dayFor(t); return d !== null && d < today; }),
      fresh: mine.filter((t) => since !== null && t.added >= since),
      moved: mine.filter((t) => since !== null && t.sources.some((x) => x.moved && x.moved >= since)),
      undated: mine.filter((t) => !dayFor(t)), clashes: mine.filter((t) => clashOf(t)),
    };
  });
}
