// The weekly check: one class at a time, a minute or two in all.
import { h, Fragment, useState } from "../../vendor/preact.js";
import { weeklyCheck } from "../check.js";
import { sayWhen, sayShort } from "../days.js";
import { clashOf, dueOf } from "../match.js";
import { movedLately, readAgo } from "../list.js";
import { patch } from "../state.js";
import { QuickAdd } from "./due.js";
import { Dialog, colourOf } from "./parts.js";
import { change, show, useApp } from "./store.js";
export function CheckSheet({ open, onClose }) {
    const { state, today } = useApp(), [at, setAt] = useState(0), year = today.slice(0, 4);
    const [start] = useState(() => state.courses.map((c) => c.id)); // the order stays put while ticking through
    const all = weeklyCheck(state, today), c = all.find((x) => x.course.id === start[at]);
    if (!c)
        return null;
    const isLast = at === start.length - 1, ago = readAgo(state.lastBrightspace, today);
    const next = () => {
        change((s) => ({ ...s, courses: patch(s.courses, c.course.id, { checked: today }) }));
        if (isLast) {
            onClose();
            show("All checked. See you next week.");
        }
        else
            setAt(at + 1);
    };
    const when = (t) => clashOf(t)?.map((d) => sayWhen(d.due, year)).join(" or ") ?? (dueOf(t) ? sayWhen(dueOf(t), year) : "No due date yet");
    const line = (t, note) => h("li", { key: t.id },
        h("button", { class: "title", onClick: () => open.task(t.id) }, t.title),
        h("span", null, when(t)),
        note && h("small", null, note));
    const block = (title, tasks, bad = false, note = () => null) => tasks.length > 0 && h("section", { class: "group" },
        h("h3", { class: bad ? "bad" : "" }, title),
        h("ul", { class: "short" }, tasks.map((t) => line(t, note(t)))));
    const wasMoved = (t) => { const was = movedLately(t, today); return was ? `Was ${sayWhen(was, year)}` : null; };
    return (h(Dialog, { title: `Weekly check, ${at + 1} of ${start.length}`, onClose: onClose, foot: h(Fragment, null,
            at > 0 && h("button", { onClick: () => setAt(at - 1) }, "Back"),
            h("button", { class: "strong", onClick: next }, isLast ? "Looks right, finish" : "Looks right, next class")) },
        h("h2", { class: "class big", style: colourOf(c.course) }, c.course.name),
        at === 0 && h("p", { class: "notice" },
            h("span", null,
                ago ? `Brightspace was last read ${ago}.` : "You haven't added your Brightspace calendar yet.",
                " A fresh file catches anything that moved."),
            " ",
            h("button", { onClick: () => { onClose(); open.add(); } }, ago ? "Read it again" : "Add it")),
        c.quiet && h("p", { class: "notice bad" },
            h("span", null,
                "Nothing is due in the next two weeks",
                c.next ? `. The next thing is ${c.next.title}, ${sayWhen(dueOf(c.next), year)}` : ", or at any point after that",
                ". Does that sound right? If not, look at the syllabus or your last few emails from this class.")),
        block("Late", c.late, true),
        block("Two different dates", c.clashes, true),
        block("Next two weeks", c.soon.filter((t) => !c.clashes.includes(t))),
        block("Moved since your last check", c.moved, false, wasMoved),
        block("New since your last check", c.fresh.filter((t) => !c.moved.includes(t))),
        block("Still no due date", c.undated),
        h("section", { class: "group" },
            h("h3", null, "Something missing?"),
            h(QuickAdd, { id: "quick-check", course: c.course.id })),
        c.course.checked && h("p", { class: "grey" },
            "Last checked ",
            sayShort(c.course.checked),
            ".")));
}
