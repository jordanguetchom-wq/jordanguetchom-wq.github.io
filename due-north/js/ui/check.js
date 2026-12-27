// The weekly check: one class at a time, a minute or two in all.
import { h, useState } from "../../vendor/preact.js";
import { weeklyCheck } from "../check.js";
import { daysBetween, sayWhen } from "../days.js";
import { dueOf } from "../match.js";
import { movedLately, readAgo } from "../list.js";
import { patch } from "../state.js";
import { AddOne } from "./add.js";
import { Dialog, Fold, Icon, Meta } from "./parts.js";
import { change, show, useApp } from "./store.js";
export function CheckSheet({ open, onClose }) {
    const { state, today } = useApp(), [at, setAt] = useState(0);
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
    const stale = at === 0 && (!state.lastBrightspace || daysBetween(state.lastBrightspace, today) >= 7);
    const about = ({ task, note }) => note === "late" ? h("span", { class: "look" }, "Late") : note === "clash" ? h("span", { class: "look" }, "Two different dates") : note === "new" ? h("span", null, "New") : note === "moved" ? h("span", null,
        "Moved",
        movedLately(task, today) && `, was ${sayWhen(movedLately(task, today), today)}`) : null;
    return (h(Dialog, { title: c.course.name, onClose: onClose, onBack: at > 0 ? () => setAt(at - 1) : undefined, foot: h("button", { class: "strong wide", onClick: next },
            h(Icon, { name: "check-bold" }),
            isLast ? "Looks right, finish" : "Looks right, next class") },
        h("p", { class: "steps", role: "img", "aria-label": `Class ${at + 1} of ${start.length}` }, start.map((id, i) => h("i", { key: id, class: i <= at ? "on" : "" }))),
        stale && h("p", { class: "notice" },
            h("span", null, ago ? `Brightspace was last read ${ago}, so some of this may have moved.` : "Your Brightspace calendar isn't on here yet."),
            " ",
            h("button", { onClick: () => { onClose(); open.add({ view: "brightspace" }); } }, ago ? "Read it again" : "Add it")),
        h("p", { class: "lead" }, c.quiet ? "Nothing in the next two weeks. Does that sound right?" : "Does this match what your prof has said?"),
        c.quiet && h("p", { class: "grey" },
            c.next && `The next thing is ${c.next.title}, ${sayWhen(dueOf(c.next), today)}. `,
            "If something's missing, it'll be in the syllabus or your last few emails."),
        c.lines.length > 0 && h("ul", { class: "rows" }, c.lines.map((l) => (h("li", { key: l.task.id, class: "row" },
            h("button", { class: "open", onClick: () => open.task(l.task.id) },
                h("b", { class: "title" }, l.task.title),
                h(Meta, null,
                    h("span", null, dueOf(l.task) ? sayWhen(dueOf(l.task), today) : "No due date yet"),
                    about(l))))))),
        h(Fold, { title: "Something's missing" },
            h(AddOne, { key: c.course.id, id: "missing", course: c.course.id }))));
}
