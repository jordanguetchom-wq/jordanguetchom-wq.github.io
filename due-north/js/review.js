// The step between reading a file and changing the list. Everything found becomes a line to look over,
// and only the ticked ones are carried out.
import { listDay } from "./days.js";
import { tidyCourseName } from "./brightspace.js";
import { applyChange, dueOf, goneFrom, planImport } from "./match.js";
import { courseCode, findCourse, readQuick, tidyTitle } from "./quickAdd.js";
import { removeTask } from "./state.js";
import { kindOf } from "./things.js";
const ORDER = ["different", "new", "unsure", "past", "gone", "same", "ignored"];
/** What to call a line that's added by hand: its first words, up to where it says when. */
export function nameFor(quote, today) {
    const { title } = readQuick(quote, { today, term: null, courses: [] }), start = title.split(/\s+(?:is|are|will\s+be|must\s+be|should\s+be|due)\b|:\s/i)[0];
    const name = tidyTitle((start.length > 2 ? start : title).replace(/^[\s·]+/, "")).replace(/^(?:your|our)\s+(?=\S)/i, "").replace(/\.$/, "");
    const short = name.length > 60 ? name.slice(0, 60).replace(/\s+\S*$/, "") : name;
    return short ? short[0].toUpperCase() + short.slice(1) : "New item";
}
/** `courseFor` gives the class for a name in the file, null for none, or "skip" to leave its items out. */
export function fromBrightspace(items, courseFor) {
    return items.flatMap((i) => {
        const course = courseFor(i.course);
        if (course === "skip")
            return [];
        return [{ sure: i.sure, checks: i.note ? [i.note] : [], items: [{ title: i.title, kind: kindOf(i.title), course, due: i.due, from: "brightspace", uid: i.uid }] }];
    });
}
export function fromReading(reading, course, from, where) {
    return reading.found.map((f) => ({
        sure: f.sure, checks: f.checks,
        items: (f.repeat?.length ? f.repeat : [f.due]).map((due) => ({ title: f.title, kind: f.kind, course, due, from, where, quote: f.quote || undefined })),
    }));
}
/** Everything in this class was due before this term, so it's probably an old one. */
export const isOldClass = (label, items, state, today) => items.every((i) => i.course !== label || (listDay(i.due) < state.term.start && listDay(i.due) < today));
/** Where a class named in a calendar file goes: the id of one on the list, "new", or "skip" to leave it out. */
export function classInFile(label, items, state, today) {
    const known = state.courses.find((c) => c.labels.includes(label));
    if (known)
        return known.id;
    if (state.ignored.includes(label))
        return "skip";
    return findCourse(label, state.courses)?.course.id ?? (isOldClass(label, items, state, today) ? "skip" : "new");
}
/** Compare what was found with what's on the list. Nothing is changed yet. */
export function reviewLines(state, candidates, today, isBrightspace = false) {
    const isPast = (i) => i.due !== null && listDay(i.due) < today;
    // Something weekly only needs the dates still to come.
    const trimmed = candidates.map((c) => (c.items.length > 1 && c.items.some((i) => !isPast(i)) ? { ...c, items: c.items.filter((i) => !isPast(i)) } : c));
    const all = trimmed.flatMap((c) => c.items), changes = planImport(state.tasks, all, state.ignored);
    let at = 0;
    const lines = trimmed.map((c, i) => {
        const mine = changes.slice(at, (at += c.items.length)), main = mine.find((m) => m.what !== "same") ?? mine[0];
        const group = main.what === "ignored" ? "ignored"
            : main.what === "moved" || main.what === "clash" || (main.what === "dated" && !main.before) ? "different"
                : main.what === "same" || main.what === "dated" ? "same"
                    : !c.sure ? "unsure" : mine.every((m) => isPast(m.item)) ? "past" : "new";
        // A source that changed its own mind is believed. Two sources that disagree are left for the person to settle.
        return { ...c, id: `line-${i}`, group, on: group === "new" || group === "different" || group === "same", answer: main.what === "clash" ? "flag" : "new", changes: mine };
    });
    if (isBrightspace)
        for (const t of goneFrom(state.tasks, all, today)) {
            const item = { title: t.title, kind: t.kind, course: t.course, due: dueOf(t), from: "brightspace" };
            lines.push({ id: `gone-${t.id}`, group: "gone", on: false, answer: "flag", sure: true, checks: [], items: [item], changes: [{ what: "same", item, task: t.id, before: item.due }] });
        }
    return lines.sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group));
}
export function applyLines(state, lines, today) {
    let s = state;
    const counts = { added: 0, changed: 0, removed: 0 };
    for (const line of lines) {
        if (!line.on)
            continue;
        if (line.group === "gone") {
            s = removeTask(s, line.changes[0].task, Date.now(), false);
            counts.removed++;
            continue;
        }
        if (line.group === "different" && line.answer !== "old")
            counts.changed++;
        for (const change of line.changes) {
            const isBack = change.what === "ignored", isNew = isBack || change.what === "new";
            if (isBack)
                s = { ...s, ignored: s.ignored.filter((uid) => uid !== change.item.uid) };
            if (isNew)
                counts.added++;
            s = { ...s, tasks: applyChange(s.tasks, isNew ? { ...change, what: "new" } : change, today, line.answer) };
        }
    }
    return { state: s, counts };
}
/** Which class a syllabus or email is about: one on the list, or the name of a new one, or neither. */
export function classFor(text, courses) {
    const top = text.split("\n").filter((l) => l.trim()).slice(0, 25);
    const line = top.find((l) => /\b[A-Z]{2,5}[\s-]?\d{3,4}[A-Z]?\b/.test(l) && courseCode(l));
    const code = line && courseCode(line).join(" ").toUpperCase();
    const known = code && courses.find((c) => [c.name, ...c.labels].some((n) => courseCode(n)?.join(" ").toUpperCase() === code));
    if (known)
        return { id: known.id };
    if (line)
        return { name: tidyCourseName(line.replace(/\t/g, " ")).name };
    const found = findCourse(text.slice(0, 3000), courses);
    return found ? { id: found.course.id } : {};
}
/** Emails are short, or start like one. */
export function looksLikeEmail(text) {
    const words = text.trim().split(/\s+/).length;
    if (/^\s*(?:from|sent|to|subject|date):\s/im.test(text.slice(0, 400)))
        return true;
    if (words > 600)
        return false;
    return words < 25 || /^\s*(?:hi|hello|hey|dear|good (?:morning|afternoon|evening)|all|everyone|class|students|folks)\b[^\n]{0,40}[,:!\n]/i.test(text);
}
