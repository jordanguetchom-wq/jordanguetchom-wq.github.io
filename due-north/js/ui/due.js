// The Due screen: every deadline from every class in one list.
import { h, Fragment, useRef, useState } from "../../vendor/preact.js";
import { checkIsDue } from "../check.js";
import { daysBetween, sayDay, sayTime, sayWhen, timeOf, today as todayIs } from "../days.js";
import { finished, listSections, movedLately, readAgo } from "../list.js";
import { applyChange, clashOf, dueOf, planImport, setDate } from "../match.js";
import { readQuick } from "../quickAdd.js";
import { sampleState } from "../sample.js";
import { isEmpty, patch } from "../state.js";
import { InstallTip } from "./install.js";
import { ClassTag, FROM, Sources, Tick, colourOf, plural } from "./parts.js";
import { change, useApp } from "./store.js";
import { WeekBars } from "./weeks.js";
export function DueScreen({ open }) {
    const { state, today } = useApp();
    const [only, setOnly] = useState(null), [showDone, setShowDone] = useState(false);
    if (isEmpty(state))
        return h(Welcome, { open: open });
    const course = state.courses.some((c) => c.id === only) ? only : null;
    const mine = course ? state.tasks.filter((t) => t.course === course) : state.tasks;
    const sections = listSections(mine, today), done = finished(mine);
    const clashes = state.tasks.filter((t) => clashOf(t));
    const ago = readAgo(state.lastBrightspace, today), stale = state.lastBrightspace !== null && daysBetween(state.lastBrightspace, today) >= 7;
    return (h("div", { class: "due" },
        h("header", { class: "top" },
            h("h1", null, "Due"),
            h("button", { class: "strong", onClick: () => open.add() }, "Import")),
        h(QuickAdd, { course: course }),
        h("div", { class: "side" },
            h("div", { class: "notices" },
                clashes.length > 0 && h("p", { class: "notice bad" },
                    h("span", null, clashes.length === 1 ? `${clashes[0].title} has two different dates` : `${clashes.length} things have two different dates`),
                    " ",
                    h("button", { onClick: () => open.task(clashes[0].id) }, clashes.length === 1 ? "Settle it" : "Settle the first")),
                checkIsDue(state, today) && h("p", { class: "notice" },
                    h("span", null,
                        "Weekly check, ",
                        plural(state.courses.length, "class", "classes")),
                    " ",
                    h("button", { onClick: open.check }, "Start")),
                stale && h("p", { class: "notice" },
                    h("span", null,
                        "Brightspace was last read ",
                        ago,
                        ". Things may have moved."),
                    " ",
                    h("button", { onClick: () => open.add() }, "Read it again"))),
            h("aside", { class: "ahead" },
                h("h2", null, "Weeks ahead"),
                h(WeekBars, { count: 6, small: true }),
                h("p", null,
                    h("a", { href: "#weeks" }, "See what's in each week")),
                ago && !stale && h("p", { class: "grey" },
                    "Brightspace was read ",
                    ago,
                    ". ",
                    h("button", { class: "link", onClick: () => open.add() }, "Read it again")))),
        state.courses.length > 1 && (h("div", { class: "filter", role: "group", "aria-label": "Show one class" },
            h("button", { "aria-pressed": !course, onClick: () => setOnly(null) }, "All"),
            state.courses.map((c) => h("button", { key: c.id, class: "class", style: colourOf(c), "aria-pressed": course === c.id, onClick: () => setOnly(course === c.id ? null : c.id) }, c.short)))),
        h("div", { class: "list" },
            !sections.length && h("p", { class: "empty" },
                "Nothing left to do",
                course ? " for this class" : "",
                ". If that seems wrong, a deadline may not be on the list yet."),
            sections.map((s) => h(SectionList, { key: s.key, section: s, today: today, open: open, all: !!course })),
            h(StudyToday, { today: today, hidden: sections.some((s) => s.key === "today") || !!course }),
            done.length > 0 && (h("section", { class: "done" },
                h("h2", null,
                    h("button", { class: "fold", "aria-expanded": showDone, onClick: () => setShowDone(!showDone) },
                        "Done (",
                        done.length,
                        ")")),
                showDone && h("ul", { class: "rows" }, done.map((t) => (h("li", { key: t.id },
                    h(Tick, { done: true, name: t.title, onClick: () => tick(t) }),
                    h("div", null,
                        h("button", { class: "title", onClick: () => open.task(t.id) }, t.title),
                        h("p", { class: "meta" },
                            h(ClassTag, { course: state.courses.find((c) => c.id === t.course) }))))))))))));
}
const tick = (t) => change((s) => ({ ...s, tasks: patch(s.tasks, t.id, { done: t.done ? null : Date.now() }) }), t.done ? undefined : `Done: ${t.title}`);
const tickStep = ({ task, step }) => change((s) => ({ ...s, tasks: patch(s.tasks, task.id, { steps: task.steps.map((x) => (x.id === step.id ? { ...x, done: true } : x)) }) }), `Done: ${step.title}`);
function SectionList({ section, today, open, all }) {
    // Anything more than four weeks off stays folded, so a whole semester doesn't bury what's near.
    const [more, setMore] = useState(false), near = section.days.filter((d) => !d.day || daysBetween(today, d.day) <= 28);
    const days = all || more || section.key !== "later" ? section.days : near, hidden = section.count - days.reduce((sum, d) => sum + d.rows.length, 0);
    return (h("section", { class: section.key },
        h("h2", null,
            section.title,
            section.key === "none" && h("small", null, "Ask, or check the syllabus again")),
        days.map(({ day, rows }) => (h("div", { class: "day", key: day ?? "none" },
            day && h(DaysLeft, { day: day, today: today }),
            h("ul", { class: "rows" }, rows.map((r) => h(RowLine, { key: r.id, row: r, today: today, open: open })))))),
        hidden > 0 && h("p", { class: "further" },
            h("button", { onClick: () => setMore(true) },
                "Show ",
                hidden,
                " more, up to ",
                sayDay(section.days.at(-1).day, today.slice(0, 4)))),
        section.key === "today" && h(StudyToday, { today: today })));
}
/** The big number: how many days are left. */
export function DaysLeft({ day, today }) {
    const n = daysBetween(today, day), size = Math.abs(n) > 99 ? " long" : "";
    return (h("p", { class: `left${n < 0 ? " over" : n === 0 ? " now" : ""}${size}` },
        h("b", null, Math.abs(n)),
        h("span", null, n === -1 ? "day late" : n < 0 ? "days late" : n === 1 ? "day" : "days"),
        h("time", { dateTime: day }, sayDay(day, today.slice(0, 4)).split(/(?<=^\w+,) /).map((part) => h(Fragment, { key: part },
            h("span", null, part),
            " ")))));
}
function RowLine({ row, today, open }) {
    const { state } = useApp(), { task, step, due } = row, title = step ? step.title : task.title;
    const clash = step ? null : clashOf(task), moved = step || clash ? null : movedLately(task, today), time = due && timeOf(due);
    const now = new Date(), isOver = time && row.due.slice(0, 10) === today && todayIs(now) === today && time !== "00:00" && now.getHours() * 60 + now.getMinutes() > +time.slice(0, 2) * 60 + +time.slice(3);
    return (h("li", null,
        h(Tick, { done: false, name: title, onClick: () => (step ? tickStep(row) : tick(task)) }),
        h("div", null,
            h("button", { class: "title", onClick: () => open.task(task.id) }, title),
            time && h("time", { class: isOver ? "bad" : "" }, time === "00:00" ? "Midnight" : sayTime(time)),
            h("p", { class: "meta" },
                h(ClassTag, { course: state.courses.find((c) => c.id === task.course) }),
                step ? h("span", null,
                    "Step of ",
                    task.title) : h(Sources, { task: task }),
                !step && task.steps.length > 0 && h("span", null,
                    task.steps.filter((s) => s.done).length,
                    " of ",
                    plural(task.steps.length, "step"),
                    " done")),
            clash && h("p", { class: "bad" },
                "Two dates: ",
                clash.map((d, i) => h(Fragment, { key: i },
                    i > 0 && ", ",
                    d.sources.length ? [...new Set(d.sources.map((s) => FROM[s.from]))].join(" and ") : "You",
                    " says ",
                    sayWhen(d.due, today.slice(0, 4)))),
                ". Using the earlier one until you pick."),
            moved && h("p", { class: "moved" },
                "Moved from ",
                sayWhen(moved, today.slice(0, 4))))));
}
/** Today's study sessions. They only show on the day, so they don't bury the deadlines. */
function StudyToday({ today, hidden }) {
    const { state } = useApp();
    const all = state.plans.flatMap((plan) => { const task = state.tasks.find((t) => t.id === plan.task); return task && !task.done ? plan.sessions.filter((x) => x.day === today && !x.done).map((x) => ({ plan, task, x })) : []; });
    if (hidden || !all.length)
        return null;
    return (h("div", { class: "study" },
        h("h3", null, "Study today"),
        h("ul", { class: "rows" }, all.map(({ plan, task, x }) => (h("li", { key: x.id },
            h(Tick, { done: false, name: x.title, onClick: () => change((s) => ({ ...s, plans: patch(s.plans, plan.id, { sessions: plan.sessions.map((y) => (y.id === x.id ? { ...y, done: true } : y)) }) }), `Done: ${x.title}`) }),
            h("div", null,
                h("a", { class: "title", href: "#exams" }, x.title),
                h("time", null,
                    x.minutes,
                    " min"),
                h("p", { class: "meta" },
                    h(ClassTag, { course: state.courses.find((c) => c.id === task.course) }),
                    h("span", null,
                        "For ",
                        task.title)))))))));
}
/** Type it the way you'd say it. What it understood shows underneath before anything is added. */
export function QuickAdd({ course, id = "quick" }) {
    const { state, today } = useApp();
    const [text, setText] = useState(""), box = useRef(null);
    const quick = text.trim() ? readQuick(text, { today, term: state.term, courses: state.courses }) : null;
    const item = quick && quick.title ? { title: quick.title, kind: quick.kind, course: quick.course ?? course, due: quick.due, from: "you", note: "" } : null;
    const match = item && !quick.repeat ? planImport(state.tasks.filter((t) => !t.done), [item])[0] : null, twin = match?.task ? state.tasks.find((t) => t.id === match.task) : undefined;
    const year = today.slice(0, 4), says = (t) => { const due = dueOf(t); return due ? `due ${sayWhen(due, year)}` : "with no due date"; };
    const finish = () => { setText(""); box.current?.focus(); };
    const add = () => {
        if (!item || !quick)
            return;
        const dates = quick.repeat ?? [item.due];
        change((s) => ({ ...s, tasks: dates.reduce((list, due) => applyChange(list, { what: "new", item: { ...item, due } }, today), s.tasks) }), dates.length > 1 ? `Added ${item.title}, ${dates.length} times` : `Added ${item.title}${item.due ? `, due ${sayWhen(item.due, year)}` : ", no due date yet"}`);
        finish();
    };
    const redate = () => { change((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === twin.id ? setDate(t, item.due, today) : t)) }), `${twin.title} is now due ${sayWhen(item.due, year)}`); finish(); };
    const isNewDate = twin && item.due && match.what !== "same";
    return (h("form", { class: "quick", onSubmit: (e) => { e.preventDefault(); if (!twin)
            add();
        else if (isNewDate)
            redate(); } },
        h("label", { for: id, class: "hidden" }, "Add something"),
        h("div", { class: "pair" },
            h("input", { id: id, ref: box, type: "text", value: text, autocomplete: "off", enterKeyHint: "done", placeholder: `${state.courses[0]?.short ?? "Thermo"} HW 4 Friday 5pm`, onInput: (e) => setText(e.currentTarget.value) }),
            !twin && h("button", { class: "strong", disabled: !item }, "Add")),
        quick && (h("p", { class: "heard", "aria-live": "polite" },
            item ? h("b", null, item.title) : "Give it a name too, like HW 4.",
            item && h(ClassTag, { course: state.courses.find((c) => c.id === item.course) }),
            quick.repeat ? h("span", null,
                plural(quick.repeat.length, "time"),
                ", ",
                sayDay(quick.repeat[0], year),
                " to ",
                sayDay(quick.repeat.at(-1), year)) : h("span", null, quick.due ? sayWhen(quick.due, year) : "No due date yet"),
            quick.note && h("span", { class: "bad" }, quick.note))),
        twin && (h("div", { class: "notice" },
            h("span", null,
                twin.title,
                twin.course && ` for ${state.courses.find((c) => c.id === twin.course)?.short}`,
                " is already on your list, ",
                says(twin),
                "."),
            isNewDate && h("button", { class: "strong", type: "submit" },
                "Change it to ",
                sayWhen(item.due, year)),
            h("button", { type: "button", onClick: add }, "Add as a separate one")))));
}
function Welcome({ open }) {
    const { today } = useApp();
    return (h("div", { class: "welcome" },
        h("h1", null, "Every due date, in one list"),
        h("p", null, "Start with whichever of these you have. You check everything before it's added."),
        h(InstallTip, null),
        h("ul", { class: "doors" },
            h("li", null,
                h("button", { onClick: () => open.add() },
                    h("b", null, "Brightspace"),
                    h("span", null, "One calendar file covers all your classes. It shows you where to find it."))),
            h("li", null,
                h("button", { onClick: () => open.add() },
                    h("b", null, "A syllabus or an email"),
                    h("span", null, "Drop in the PDF or Word file, or paste the text. The dates get pulled out for you.")))),
        h(QuickAdd, { course: null }),
        h("p", { class: "more" },
            "Just looking? ",
            h("button", { class: "link", onClick: () => change(() => sampleState(today)) }, "Open a made-up semester"),
            ". You can clear it whenever you like."),
        h("p", { class: "small" }, "There's no account. Everything stays on this device.")));
}
