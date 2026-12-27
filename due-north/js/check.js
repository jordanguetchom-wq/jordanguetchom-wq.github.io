// The weekly check: a quick run through each class, to catch what never made it onto the list.
import { addDays, daysBetween, listDay, sortKey } from "./days.js";
import { clashOf, dueOf } from "./match.js";
export function checkIsDue(s, today) {
    return s.courses.length > 0 && today >= s.term.start && today <= s.term.end && s.courses.some((c) => daysBetween(c.checked ?? c.added, today) >= 7);
}
export function weeklyCheck(s, today) {
    const horizon = addDays(today, 14), dayFor = (t) => { const due = dueOf(t); return due && listDay(due); };
    return s.courses.map((course) => {
        const mine = s.tasks.filter((t) => t.course === course.id && !t.done).sort((a, b) => sortKey(dueOf(a)).localeCompare(sortKey(dueOf(b))));
        const ahead = mine.filter((t) => { const d = dayFor(t); return d !== null && d >= today; }), isSoon = (t) => ahead.includes(t) && dayFor(t) <= horizon, since = course.checked;
        const noteFor = (t) => {
            const day = dayFor(t);
            if (day !== null && day < today)
                return "late";
            if (clashOf(t))
                return "clash";
            if (since !== null && t.sources.some((x) => x.moved && x.moved >= since))
                return "moved";
            if (since !== null && t.added >= since)
                return "new";
            return day === null ? "undated" : null;
        };
        return { course, lines: mine.map((task) => ({ task, note: noteFor(task) })).filter((l) => l.note || isSoon(l.task)), quiet: !ahead.some(isSoon), next: ahead[0] ?? null };
    });
}
