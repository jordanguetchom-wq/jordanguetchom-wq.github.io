// The Home screen: how the week is going, what's next, and everything after that.
import { h, Fragment, useState } from "../../vendor/preact.js";
import { checkIsDue } from "../check.js";
import { addDays, daysBetween, listDay, sayDue, sayLeft, sayTime, sayWhen, timeLeft, timeOf, today as todayIs, weekday, WEEKDAYS } from "../days.js";
import { byDay, finished, headingFor, movedLately, readAgo, weekSoFar } from "../list.js";
import { clashOf } from "../match.js";
import { isEmpty, patch } from "../state.js";
import { Empty, FROM, Gear, Icon, KIND, KIND_ICON, Tick, Tile, colourOf, plural } from "./parts.js";
import { Scene } from "./scene.js";
import { Sources, Welcome } from "./setup.js";
import { change, useApp } from "./store.js";
export function HomeScreen({ open, id }) {
    const { state, today } = useApp(), [showDone, setShowDone] = useState(false), [far, setFar] = useState(false);
    if (isEmpty(state))
        return h(Welcome, null);
    const course = state.courses.find((c) => c.id === id), mine = course ? state.tasks.filter((t) => t.course === course.id) : state.tasks;
    const week = weekSoFar(mine, today), done = finished(mine), study = studyToday(state, today).filter((x) => !course || x.task.course === course.id);
    const all = byDay(mine, today), groups = study.length && !all.some((g) => g.day === today) ? withToday(all, today) : all;
    // Anything more than four weeks off stays folded, so a whole semester doesn't bury what's near.
    const isFar = (g) => !course && !!g.day && daysBetween(today, g.day) > 28, shown = far ? groups : groups.filter((g) => !isFar(g)), hidden = groups.filter((g) => !shown.includes(g));
    const first = groups.find((g) => g.day && g.rows.length)?.rows[0];
    return (h("div", { class: "home" },
        h(Scene, { done: week.done, left: week.left, courses: state.courses },
            h("div", { class: "over" },
                h("div", { class: "bar" },
                    state.courses.length > 1 ? h("label", { class: "chooser class", style: colourOf(course) },
                        h("select", { "aria-label": "Show", value: course?.id ?? "", onChange: (e) => { const v = e.currentTarget.value; location.hash = v ? `home/${v}` : "home"; } },
                            h("option", { value: "" }, "All classes"),
                            state.courses.map((c) => h("option", { key: c.id, value: c.id }, c.short))),
                        h(Icon, { name: "caret-down-bold" })) : h("span", null),
                    h(Gear, null)),
                h("h1", null, week.big),
                h("p", null,
                    week.small,
                    week.late > 0 && h("span", { class: "late-pill" },
                        week.late,
                        " late")))),
        h(Strip, { groups: groups, today: today }),
        h(Fixes, { open: open, course: course }),
        h("div", { class: "list" },
            !state.tasks.length ? h("section", { class: "sources-now" },
                h("h2", null, "Now add your due dates"),
                h("p", null, "Start with whichever is easiest. You check everything before it's added."),
                h(Sources, { open: open }))
                : !groups.length && h(Empty, { icon: "tent", title: "All clear" },
                    h("p", null,
                        "Nothing left to do",
                        course ? ` for ${course.short}` : "",
                        ". If that seems wrong, a due date might not be on here yet."),
                    h("button", { class: "strong", onClick: () => open.add({ course: course?.id }) }, "Add something")),
            shown.map((g) => (h("section", { key: g.key, id: `day-${g.key}`, class: g.key === "late" ? "late" : "" },
                h("h2", null,
                    g.title,
                    g.away && h("small", null, g.away),
                    g.key === "none" && h("small", null, "Ask, or check the syllabus again")),
                h("ul", { class: "rows" },
                    g.rows.map((r) => h(RowCard, { key: r.id, row: r, today: today, open: open, first: r === first, late: g.key === "late" })),
                    g.day === today && study.map((x) => h(StudyCard, { key: x.session.id, ...x })))))),
            hidden.length > 0 && h("p", null,
                h("button", { class: "wide", onClick: () => setFar(true) },
                    "Show ",
                    hidden.reduce((n, g) => n + g.rows.length, 0),
                    " more, up to ",
                    headingFor(hidden.at(-1).day, today).title)),
            done.length > 0 && (h("section", { class: "done" },
                h("h2", null,
                    h("button", { class: "fold", "aria-expanded": showDone, onClick: () => setShowDone(!showDone) },
                        h(Icon, { name: showDone ? "caret-down-bold" : "caret-right-bold" }),
                        "Finished (",
                        done.length,
                        ")")),
                showDone && h("ul", { class: "rows" }, done.map((t) => (h("li", { key: t.id, class: "row", style: colourOf(state.courses.find((c) => c.id === t.course)) },
                    h("button", { class: "open", onClick: () => open.task(t.id) },
                        h(Tile, { icon: KIND_ICON[t.kind] }),
                        h("span", { class: "words" },
                            h("b", { class: "title" }, t.title),
                            h("span", { class: "meta" },
                                h("span", null, state.courses.find((c) => c.id === t.course)?.short ?? KIND[t.kind])))),
                    h(Tick, { done: true, name: t.title, onClick: () => tick(t) }))))))))));
}
const tick = (t) => change((s) => ({ ...s, tasks: patch(s.tasks, t.id, { done: t.done ? null : Date.now() }) }), t.done ? undefined : `Done: ${t.title}`);
const tickStep = ({ task, step }) => change((s) => ({ ...s, tasks: patch(s.tasks, task.id, { steps: task.steps.map((x) => (x.id === step.id ? { ...x, done: true } : x)) }) }), `Done: ${step.title}`);
/** The next seven days at a glance. Pressing one jumps to it. */
function Strip({ groups, today }) {
    const { state } = useApp();
    return (h("ol", { class: "strip", "aria-label": "The next seven days" }, Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((d) => {
        const rows = groups.find((g) => g.day === d)?.rows ?? [];
        return (h("li", { key: d },
            h("button", { class: d === today ? "now" : "", disabled: !rows.length, "aria-label": `${headingFor(d, today).title}, ${rows.length ? `${plural(rows.length, "thing")} due` : "nothing due"}`, onClick: () => document.getElementById(`day-${d}`)?.scrollIntoView({ behavior: "smooth" }) },
                h("span", null, WEEKDAYS[weekday(d)].slice(0, 3)),
                h("b", null, +d.slice(8)),
                h("i", null, rows.slice(0, 4).map((r) => h("i", { key: r.id, style: colourOf(state.courses.find((c) => c.id === r.task.course)) }))))));
    })));
}
/** Things worth sorting out, one card each: dates that disagree, the weekly check, an old Brightspace file. */
function Fixes({ open, course }) {
    const { state, today } = useApp(), ago = readAgo(state.lastBrightspace, today);
    const clashes = state.tasks.filter((t) => clashOf(t) && (!course || t.course === course.id));
    const cards = clashes.map((t) => ({ key: t.id, icon: "signpost", kind: "warn", title: `${t.title} has two different dates`, about: "Pick the right one", go: () => open.task(t.id) }));
    if (!course && checkIsDue(state, today))
        cards.push({ key: "check", icon: "list-checks", kind: "good", title: "Weekly check-up", about: "2 minutes, so nothing gets missed", go: open.check });
    if (!course && state.lastBrightspace && daysBetween(state.lastBrightspace, today) >= 7)
        cards.push({ key: "stale", icon: "calendar-dots", kind: "good", title: "Get the latest from Brightspace", about: `Last read ${ago}, dates may have moved`, go: () => open.add({ view: "brightspace" }) });
    if (!cards.length)
        return null;
    return h("ul", { class: `fixes${cards.length === 1 ? " only" : ""}` }, cards.map((c) => h("li", { key: c.key },
        h("button", { class: c.kind, onClick: c.go },
            h(Tile, { icon: c.icon }),
            h("span", { class: "words" },
                h("b", null, c.title),
                h("small", null, c.about)),
            h(Icon, { name: "caret-right-bold" })))));
}
function RowCard({ row, today, open, first, late }) {
    const { state } = useApp(), { task, step, due } = row, title = step ? step.title : task.title, course = state.courses.find((c) => c.id === task.course);
    const clash = step ? null : clashOf(task), moved = step || clash ? null : movedLately(task, today), time = due && timeOf(due), left = due && timeLeft(due, new Date()), isOver = left === "time's up" && listDay(due) === today && todayIs() === today;
    const when = !due ? "" : late ? sayLeft(daysBetween(today, listDay(due))) : first ? sayDue(due, today) : time ? (time === "00:00" ? "Midnight" : sayTime(time)) : "";
    const finish = () => (step ? tickStep(row) : tick(task));
    return (h("li", { class: `row${first ? " first" : ""}`, style: colourOf(course) },
        h("button", { class: "open", onClick: () => open.task(task.id) },
            h(Tile, { icon: step ? "flag-pennant" : KIND_ICON[task.kind] }),
            h("span", { class: "words" },
                first && h("span", { class: "next" }, "Next up"),
                h("b", { class: "title" }, title),
                h("span", { class: "meta" },
                    h("span", null, course?.short ?? KIND[task.kind]),
                    when && h("span", { class: late || isOver ? "bad" : "" }, when)),
                step && h("span", { class: "extra" },
                    "Step of ",
                    task.title),
                !step && task.steps.length > 0 && h("span", { class: "extra" },
                    task.steps.filter((s) => s.done).length,
                    " of ",
                    plural(task.steps.length, "step"),
                    " done"),
                clash && h("span", { class: "extra" }, clash.map((d, i) => h(Fragment, { key: i },
                    i > 0 && ", ",
                    d.sources.length ? [...new Set(d.sources.map((s) => FROM[s.from]))].join(" and ") : "You",
                    " says ",
                    sayWhen(d.due, today)))),
                moved && h("span", { class: "extra" },
                    "Moved from ",
                    sayWhen(moved, today)))),
        first ? h("div", { class: "acts" },
            h(Tick, { done: false, name: title, words: "Mark as done", onClick: finish }),
            left && !isOver && h("span", null, left)) : h(Tick, { done: false, name: title, onClick: finish })));
}
/** Study sessions only show on the day, so they don't bury the deadlines. */
const studyToday = (s, today) => s.plans.flatMap((plan) => {
    const task = s.tasks.find((t) => t.id === plan.task && !t.done);
    return task ? plan.sessions.filter((x) => x.day === today && !x.done).map((session) => ({ plan, task, session })) : [];
});
const withToday = (groups, today) => { const late = groups.filter((g) => g.key === "late"); return [...late, { key: today, day: today, rows: [], ...headingFor(today, today) }, ...groups.filter((g) => !late.includes(g))]; };
function StudyCard({ plan, task, session: x }) {
    const { state } = useApp(), course = state.courses.find((c) => c.id === task.course);
    const finish = () => change((s) => ({ ...s, plans: patch(s.plans, plan.id, { sessions: plan.sessions.map((y) => (y.id === x.id ? { ...y, done: true } : y)) }) }), `Done: ${x.title}`);
    return (h("li", { class: "row", style: colourOf(course) },
        h("a", { class: "open", href: "#exams" },
            h(Tile, { icon: "brain" }),
            h("span", { class: "words" },
                h("b", { class: "title" },
                    "Study ",
                    x.title),
                h("span", { class: "meta" },
                    h("span", null, course?.short ?? "Study"),
                    h("span", null,
                        x.minutes,
                        " min for ",
                        task.title)))),
        h(Tick, { done: false, name: x.title, onClick: finish })));
}
