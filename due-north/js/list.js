// Sorts everything for the Home screen, and adds up how the week is going.
import { addDays, daysBetween, listDay, mondayOf, sayDay, sayLeft, sayShort, sortKey, weekday, WEEKDAYS } from "./days.js";
import { agree, dueOf } from "./match.js";
const TITLES = [["late", "Late"], ["today", "Today"], ["soon", "Next 7 days"], ["none", "No due date yet"], ["later", "Later"]];
export function listSections(tasks, today) {
    const rows = tasks.filter((t) => !t.done).flatMap((task) => [
        { id: task.id, task, step: null, due: dueOf(task) },
        ...task.steps.filter((s) => s.due && !s.done).map((step) => ({ id: step.id, task, step, due: step.due })),
    ]);
    rows.sort((a, b) => sortKey(a.due).localeCompare(sortKey(b.due)) || a.task.title.localeCompare(b.task.title));
    const place = ({ due }) => {
        if (!due)
            return "none";
        const day = listDay(due);
        return day < today ? "late" : day === today ? "today" : day <= addDays(today, 7) ? "soon" : "later";
    };
    return TITLES.map(([key, title]) => {
        const mine = rows.filter((r) => place(r) === key), days = [];
        for (const row of mine) {
            const day = row.due && listDay(row.due), last = days.at(-1);
            if (last && last.day === day)
                last.rows.push(row);
            else
                days.push({ day, rows: [row] });
        }
        return { key, title, days, count: mine.length };
    }).filter((s) => s.count);
}
export function byDay(tasks, today) {
    return listSections(tasks, today).flatMap(({ key, title, days }) => {
        if (key === "late" || key === "none")
            return [{ key, day: null, title, away: "", rows: days.flatMap((d) => d.rows) }];
        return days.map(({ day, rows }) => ({ key: day, day, rows, ...headingFor(day, today) }));
    });
}
/** "Tomorrow" and "Friday" are easier to picture than a date, so those come first when they're close. */
export function headingFor(day, today) {
    const n = daysBetween(today, day), date = sayDay(day, today.slice(0, 4));
    if (n === 0 || n === 1)
        return { title: n ? "Tomorrow" : "Today", away: date };
    return n > 1 && n < 7 ? { title: WEEKDAYS[weekday(day)], away: `${sayShort(day)}, ${sayLeft(n)}` } : { title: date, away: sayLeft(n) };
}
/** Everything due from Monday to Sunday, for the trail at the top of the Home screen. */
export function weekSoFar(tasks, today) {
    const monday = mondayOf(today), dated = tasks.filter((t) => dueOf(t)).sort((a, b) => sortKey(dueOf(a)).localeCompare(sortKey(dueOf(b)))), dayFor = (t) => listDay(dueOf(t));
    const inWeek = (n) => dated.filter((t) => dayFor(t) >= addDays(monday, n * 7) && dayFor(t) < addDays(monday, n * 7 + 7));
    const week = inWeek(0), done = week.filter((t) => t.done), left = week.filter((t) => !t.done), late = dated.filter((t) => !t.done && dayFor(t) < today).length;
    const things = (n) => `${n} thing${n === 1 ? "" : "s"}`;
    if (left.length)
        return { done, left, late, big: `${things(left.length)} left this week`, small: `${done.length} of ${week.length} done` };
    if (done.length) {
        const next = inWeek(1).filter((t) => !t.done).length;
        return { done, left, late, big: "You're done for the week", small: next ? `${things(next)} due next week` : "Nothing due next week either" };
    }
    const next = dated.find((t) => !t.done && dayFor(t) > today);
    return { done, left, late, big: "Nothing due this week", small: next ? `Next is ${next.title}, ${sayLeft(daysBetween(today, dayFor(next)))}` : "Nothing with a date after that either" };
}
export const finished = (tasks) => tasks.filter((t) => t.done).sort((a, b) => b.done - a.done);
/** The old date, if a source changed its mind in the last week and the change stuck. */
export function movedLately(task, today) {
    const source = task.sources.find((s) => s.moved && s.was && daysBetween(s.moved, today) <= 7), due = dueOf(task);
    return source?.was && due && !agree(source.was, due) ? source.was : null;
}
/** "today", "yesterday", "5 days ago" */
export function readAgo(day, today) {
    if (!day)
        return null;
    const n = daysBetween(day, today);
    return n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`;
}
