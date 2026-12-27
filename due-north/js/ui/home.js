// The Home screen: how the week is going, what's next, and the days after that.
import { h } from "../../vendor/preact.js";
import { checkIsDue } from "../check.js";
import { daysBetween, listDay, sayDue, sayLeft, sayTime, sayWhen, timeLeft, timeOf, today as todayIs } from "../days.js";
import { finished, homeList, movedLately, readAgo, weekSoFar } from "../list.js";
import { clashOf } from "../match.js";
import { isEmpty, patch } from "../state.js";
import { Empty, Fold, Gear, Icon, KIND, Meta, Tick } from "./parts.js";
import { Scene } from "./scene.js";
import { Sources, Welcome } from "./setup.js";
import { change, useApp } from "./store.js";
export function HomeScreen({ open, id }) {
    const { state, today } = useApp();
    if (isEmpty(state))
        return h(Welcome, null);
    const course = state.courses.find((c) => c.id === id), mine = course ? state.tasks.filter((t) => t.course === course.id) : state.tasks;
    const week = weekSoFar(mine, today), done = finished(mine), { next, soon, later, noDate } = homeList(mine, state.plans, today), nextDay = next && listDay(next.due);
    const lines = (rows, under) => h("ul", { class: "rows" }, rows.map((r) => h(Line, { key: r.id, row: r, under: under, today: today, open: open, oneClass: !!course })));
    return (h("div", { class: "home" },
        h(Scene, { done: week.done.length, left: week.left.length },
            h("div", { class: "over" },
                h("div", { class: "bar" },
                    state.courses.length > 1 ? h("label", { class: "chooser" },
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
        h("div", { class: "now" },
            next && h(NextUp, { row: next, today: today, open: open, oneClass: !!course }),
            h(HeadsUp, { open: open, course: course })),
        h("div", { class: "list" },
            !state.tasks.length ? h("section", { class: "sources-now" },
                h("h2", null, "Now add your due dates"),
                h("p", null, "Start with whichever is easiest. You check everything before it's added."),
                h(Sources, { open: open }))
                : !next && !soon.length && !noDate.length && h(Empty, { icon: "tent", title: "All clear" },
                    h("p", null,
                        "Nothing left to do",
                        course ? ` for ${course.short}` : "",
                        ". If that seems wrong, a due date might not be on here yet."),
                    h("button", { class: "strong", onClick: () => open.add({ course: course?.id }) }, "Add something")),
            soon.map((g) => h("section", { key: g.key, id: g.key === nextDay ? undefined : `day-${g.key}`, class: g.key === "late" ? "late" : "" },
                h("h2", null,
                    g.title,
                    g.away && h("small", null, g.away)),
                lines(g.rows, g.key === "late" ? "late" : "day"))),
            later.length > 0 && (course ? h("section", null,
                h("h2", null, "Later"),
                lines(later, "later")) : h(Fold, { title: "Later", value: later.length }, lines(later, "later"))),
            noDate.length > 0 && h(Fold, { title: "No due date yet", value: noDate.length },
                h("p", { class: "grey" }, "Ask, or check the syllabus again."),
                lines(noDate, "none")),
            done.length > 0 && h(Fold, { title: "Finished", value: done.length },
                h("ul", { class: "rows done" }, done.map((t) => (h("li", { key: t.id, class: "row" },
                    h(Tick, { done: true, name: t.title, onClick: () => tick(t) }),
                    h("button", { class: "open", onClick: () => open.task(t.id) },
                        h("b", { class: "title" }, t.title),
                        h(Meta, null,
                            h("span", null, state.courses.find((c) => c.id === t.course)?.short ?? KIND[t.kind])))))))))));
}
const tick = (t) => change((s) => ({ ...s, tasks: patch(s.tasks, t.id, { done: t.done ? null : Date.now() }) }), t.done ? undefined : `Done: ${t.title}`);
const titleOf = ({ task, step, study }) => (study ? `Study ${study.session.title}` : step ? step.title : task.title);
/** Ticks off whatever the line is: a task, one step of it, or some studying. */
function finish({ task, step, study }) {
    if (study)
        change((s) => ({ ...s, plans: patch(s.plans, study.plan.id, { sessions: study.plan.sessions.map((x) => (x.id === study.session.id ? { ...x, done: true } : x)) }) }), `Done: ${study.session.title}`);
    else if (step)
        change((s) => ({ ...s, tasks: patch(s.tasks, task.id, { steps: task.steps.map((x) => (x.id === step.id ? { ...x, done: true } : x)) }) }), `Done: ${step.title}`);
    else
        tick(task);
}
const isOver = (due, today) => timeLeft(due, new Date()) === "time's up" && listDay(due) === today && todayIs() === today;
/** The one thing to do next, with a button that says what the circles in the list do. */
function NextUp({ row, today, open, oneClass }) {
    const { state } = useApp(), { task, step } = row, due = row.due, course = state.courses.find((c) => c.id === task.course), over = isOver(due, today), left = timeLeft(due, new Date());
    return (h("section", { class: "next", id: `day-${listDay(due)}`, "aria-label": "Next up" },
        h("button", { class: "open", onClick: () => open.task(task.id) },
            h("span", { class: "when" },
                h("span", null, "Next up"),
                over ? h("span", { class: "look" }, "Time's up") : left && h("span", null, left)),
            h("b", { class: "title" }, titleOf(row)),
            h(Meta, null,
                !oneClass && h("span", null, course?.short ?? KIND[task.kind]),
                step && h("span", null, task.title),
                h("span", null, sayDue(due, today)))),
        h(Tick, { done: false, name: titleOf(row), words: "Mark as done", onClick: () => finish(row) })));
}
function Line({ row, under, today, open, oneClass }) {
    const { state } = useApp(), { task, step, study, due } = row, course = state.courses.find((c) => c.id === task.course), isTask = !step && !study;
    const clash = isTask && clashOf(task), moved = isTask && !clash ? movedLately(task, today) : null, time = due && timeOf(due);
    const when = study ? `${study.session.minutes} min` : !due ? "" : under === "late" ? sayLeft(daysBetween(today, listDay(due))) : under === "later" ? sayWhen(due, today) : time ? (time === "00:00" ? "Midnight" : sayTime(time)) : "";
    return (h("li", { class: "row" },
        h(Tick, { done: false, name: titleOf(row), onClick: () => finish(row) }),
        h("button", { class: "open", onClick: () => (study ? (location.hash = "exams") : open.task(task.id)) },
            h("b", { class: "title" }, titleOf(row)),
            h(Meta, null,
                !oneClass && h("span", null, course?.short ?? KIND[task.kind]),
                !isTask && h("span", null, task.title),
                clash ? h("span", { class: "look" }, "Two different dates") : when && h("span", { class: due && (under === "late" || isOver(due, today)) ? "look" : "" }, when),
                moved && h("span", null,
                    "was ",
                    sayWhen(moved, today))))));
}
/** The most useful thing to sort out, one at a time: dates that disagree, then the weekly check, then an old Brightspace file. */
function HeadsUp({ open, course }) {
    const { state, today } = useApp(), clash = state.tasks.find((t) => clashOf(t) && (!course || t.course === course.id));
    const say = (title, about, go) => h("button", { class: "heads-up", onClick: go },
        h(Icon, { name: "flag-pennant" }),
        h("span", { class: "words" },
            h("b", null, title),
            h("small", null, about)),
        h(Icon, { name: "caret-right-bold" }));
    if (clash)
        return say(`${clash.title} has two different dates`, "Pick the right one", () => open.task(clash.id));
    if (course)
        return null;
    if (checkIsDue(state, today))
        return say("Weekly check-up", "2 minutes, so nothing gets missed", open.check);
    if (state.lastBrightspace && daysBetween(state.lastBrightspace, today) >= 7)
        return say("Get the latest from Brightspace", `Last read ${readAgo(state.lastBrightspace, today)}, dates may have moved`, () => open.add({ view: "brightspace" }));
    return null;
}
