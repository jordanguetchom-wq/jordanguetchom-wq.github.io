// The Exams screen: the days left until each one, and a study plan for it.
import { h, Fragment, useMemo, useState } from "../../vendor/preact.js";
import { addDays, daysBetween, listDay, midSentence, sayDay, sayDue, WEEKDAYS } from "../days.js";
import { clashOf, dueOf, newId } from "../match.js";
import { makePlan, minutesOn } from "../plan.js";
import { patch } from "../state.js";
import { DayInput, Dialog, Empty, Field, Fold, Icon, Meta, Tick, Top, plural } from "./parts.js";
import { change, useApp } from "./store.js";
export function ExamsScreen({ open }) {
    const { state, today } = useApp(), [planning, setPlanning] = useState(null);
    const exams = state.tasks.filter((t) => t.kind === "exam" && !t.done).sort((a, b) => (dueOf(a) ?? "9999").localeCompare(dueOf(b) ?? "9999"));
    const ahead = exams.filter((t) => { const d = dueOf(t); return !d || listDay(d) >= today; }), over = exams.filter((t) => !ahead.includes(t));
    return (h("div", { class: "exams" },
        h(Top, { title: "Exams" }),
        over.length > 0 && h("p", { class: "notice" },
            h("span", null, over.length === 1 ? `${over[0].title} has passed.` : `${over.length} exams have passed.`),
            " ",
            h("button", { onClick: () => change((s) => ({ ...s, tasks: s.tasks.map((t) => (over.some((o) => o.id === t.id) ? { ...t, done: Date.now(), updated: Date.now() } : t)) }), over.length === 1 ? `Done: ${over[0].title}` : `Marked ${over.length} as done`) },
                "Mark ",
                over.length === 1 ? "it" : "them",
                " as done")),
        ahead.length ? h(Fragment, null,
            h("div", { class: "exam-list" }, ahead.map((t, i) => h(Exam, { key: t.id, task: t, plan: state.plans.find((p) => p.task === t.id), today: today, open: open, isFirst: i === 0, onPlan: () => setPlanning(t.id) }))),
            h("p", null,
                h("button", { onClick: () => open.add({ kind: "exam" }) },
                    h(Icon, { name: "plus-bold" }),
                    "Add an exam")))
            : h(Empty, { icon: "graduation-cap", title: "No exams yet" },
                h("p", null, "Add one and it counts down the days, then spreads your studying around everything else that's due."),
                h("button", { class: "strong", onClick: () => open.add({ kind: "exam" }) }, "Add an exam")),
        planning && h(Planner, { key: planning, task: state.tasks.find((t) => t.id === planning), onClose: () => setPlanning(null) })));
}
function Exam({ task, plan, today, open, isFirst, onPlan }) {
    const { state } = useApp(), due = dueOf(task), day = due && listDay(due), days = day ? daysBetween(today, day) : null, [all, setAll] = useState(false);
    const left = plan?.sessions.filter((x) => !x.done) ?? [], missed = left.filter((x) => x.day < today), late = day ? left.filter((x) => x.day >= day) : [];
    const coming = left.filter((x) => x.day >= today), shown = all ? coming : coming.slice(0, 1), finished = plan ? plan.sessions.length - left.length : 0;
    const [date, time] = due ? sayDue(due, today).split(" at ") : ["No date yet"]; // the time only shows on the one that's open
    const replan = () => change((s) => ({ ...s, plans: s.plans.map((p) => (p.id === plan.id ? build(s.tasks, s.plans, task, { ...p, start: today }).plan : p)) }), "Study plan redone from today");
    return (h("details", { class: "exam", name: "exam", open: isFirst },
        h("summary", null,
            h("span", { class: "count" },
                h("b", null, days ?? "?"),
                h("small", null, days === 1 ? "day" : "days")),
            h("span", { class: "words" },
                h("b", { class: "title" }, task.title),
                h(Meta, null,
                    h("span", null, state.courses.find((c) => c.id === task.course)?.short ?? "No class"),
                    h("span", null,
                        date,
                        time && h("i", { class: "at" },
                            " at ",
                            time)),
                    clashOf(task) && h("span", { class: "look" }, "Two different dates"))),
            h(Icon, { name: "caret-down-bold" })),
        h("div", { class: "inside" },
            (missed.length > 0 || late.length > 0) && h("p", { class: "notice urgent" },
                h("span", null, late.length ? "The exam is earlier than this plan expected." : `${plural(missed.length, "session")} got missed.`),
                " ",
                h("button", { onClick: replan }, "Re-plan from today")),
            plan && plan.sessions.length > 0 && h("p", { class: "far-along" },
                h("span", { class: "progress" },
                    h("i", { style: { width: `${(finished / plan.sessions.length) * 100}%` } })),
                h("small", null,
                    finished,
                    " of ",
                    plural(plan.sessions.length, "study session"),
                    " done")),
            plan && coming.length > 0 && h("ul", { class: "rows" }, shown.map((x) => h(SessionLine, { key: x.id, plan: plan, session: x, today: today }))),
            coming.length > 1 && h("p", null,
                h("button", { class: "link", onClick: () => setAll(!all) }, all ? "Show just the next one" : `Show all ${coming.length} sessions`)),
            h("p", { class: "buttons" },
                day && day > today && h("button", { class: plan ? "" : "strong", onClick: onPlan }, plan ? "Change the plan" : "Make a study plan"),
                h("button", { onClick: () => open.task(task.id) }, clashOf(task) ? "Pick the right date" : due ? "Edit the exam" : "Add the date")))));
}
function SessionLine({ plan, session: x, today }) {
    const tick = () => change((s) => ({ ...s, plans: patch(s.plans, plan.id, { sessions: plan.sessions.map((y) => (y.id === x.id ? { ...y, done: true } : y)) }) }), `Done: ${x.title}`);
    return h("li", { class: "row" },
        h(Tick, { done: false, name: x.title, onClick: tick }),
        h("span", { class: "words" },
            h("b", { class: "title" }, x.title),
            h(Meta, null,
                h("span", null, sayDue(x.day, today)),
                h("span", null,
                    x.minutes,
                    " min"))));
}
const sayMinutes = (m) => (m < 60 ? `${m} minutes` : m === 60 ? "1 hour" : `${m / 60} hours`);
/** Work out the sessions for a plan, keeping the ones already done. */
function build(tasks, plans, task, plan) {
    const { sessions, left } = makePlan({ exam: listDay(dueOf(task)), topics: plan.topics, perDay: plan.perDay, daysOff: plan.daysOff, start: plan.start, finished: plan.sessions.filter((x) => x.done), roomOn: minutesOn({ tasks, plans, exam: task.id, perDay: plan.perDay }) });
    return { plan: { ...plan, sessions, updated: Date.now() }, left };
}
function Planner({ task, onClose }) {
    const { state, today } = useApp(), exam = listDay(dueOf(task));
    const [plan, setPlan] = useState(() => {
        const old = state.plans.find((p) => p.task === task.id), early = addDays(exam, -14);
        return old ? { ...old, start: old.start > today ? old.start : today } : { id: newId(), task: task.id, topics: [], perDay: 60, daysOff: [], start: early > today ? early : today, sessions: [], updated: 0 };
    });
    const [text, setText] = useState("");
    const set = (more) => setPlan({ ...plan, ...more }), setTopic = (id, more) => set({ topics: plan.topics.map((t) => (t.id === id ? { ...t, ...more } : t)) });
    const typed = () => text.split(/\n|;/).map((n) => n.replace(/^[\s•*\-–\d.)]+(?=\S)/, "").trim()).filter(Boolean).map((name) => ({ id: newId(), name, grip: 2 }));
    const add = () => { set({ topics: [...plan.topics, ...typed()] }); setText(""); };
    const save = () => {
        const last = text.trim() ? build(state.tasks, state.plans, task, { ...plan, topics: [...plan.topics, ...typed()] }) : made; // topics still in the box count too
        change((s) => ({ ...s, plans: [...s.plans.filter((p) => p.task !== task.id), last.plan] }), "Study plan saved");
        onClose();
    };
    const made = useMemo(() => build(state.tasks, state.plans, task, plan), [plan]);
    const days = [...new Set(made.plan.sessions.map((x) => x.day))], total = made.plan.sessions.reduce((sum, x) => sum + x.minutes, 0);
    const missing = made.left.filter((l) => l.visit === 1), fewer = made.left.length - missing.length;
    return (h(Dialog, { title: `Study for ${task.title}`, wide: true, hold: true, onClose: onClose, foot: h(Fragment, null,
            state.plans.some((p) => p.task === task.id) && h("button", { onClick: () => { change((s) => ({ ...s, plans: s.plans.filter((p) => p.task !== task.id) }), "Study plan deleted"); onClose(); } }, "Delete the plan"),
            h("button", { class: "strong", disabled: !plan.topics.length && !text.trim(), onClick: save }, "Save the plan")) },
        h("section", { class: "group" },
            h("h3", null, "What's on the exam?"),
            h("form", { class: "pair", onSubmit: (e) => { e.preventDefault(); add(); } },
                h("textarea", { rows: plan.topics.length ? 1 : 3, "aria-label": "Topics", placeholder: plan.topics.length ? "Another topic" : "One topic per line", value: text, onInput: (e) => setText(e.currentTarget.value) }),
                h("button", { disabled: !text.trim() }, "Add")),
            plan.topics.length > 0 && h("p", { class: "grey" }, "How well do you know each one? Shaky ones get more sessions."),
            h("ul", { class: "topics" }, plan.topics.map((t) => (h("li", { key: t.id },
                h("input", { type: "text", "aria-label": "Topic", value: t.name, onChange: (e) => { const name = e.currentTarget.value.trim(); if (name)
                        setTopic(t.id, { name });
                    else
                        e.currentTarget.value = t.name; } }),
                h("select", { "aria-label": `How well you know ${t.name}`, value: t.grip, onChange: (e) => setTopic(t.id, { grip: +e.currentTarget.value }) },
                    h("option", { value: 1 }, "Shaky"),
                    h("option", { value: 2 }, "Okay"),
                    h("option", { value: 3 }, "Solid")),
                h("button", { class: "round", "aria-label": `Remove ${t.name}`, onClick: () => set({ topics: plan.topics.filter((x) => x.id !== t.id) }) },
                    h(Icon, { name: "x-bold" }))))))),
        h(Fold, { title: "How much, and when", about: `${sayMinutes(plan.perDay)} a day at most, from ${midSentence(sayDue(plan.start, today))}${plan.daysOff.length ? `, no ${[...plan.daysOff].sort((a, b) => (a || 7) - (b || 7)).map((d) => `${WEEKDAYS[d]}s`).join(" or ")}` : ""}` },
            h(Field, { label: "Most in one day" },
                h("select", { value: plan.perDay, onChange: (e) => set({ perDay: +e.currentTarget.value }) }, [30, 45, 60, 90, 120, 180].map((m) => h("option", { key: m, value: m }, sayMinutes(m))))),
            h("div", { class: "field" },
                h("span", null, "Start on"),
                h(DayInput, { label: "Start on", value: plan.start, onPick: (d) => { if (d && d >= today && d < exam)
                        set({ start: d }); } })),
            h("div", { class: "field" },
                h("span", null, "Days off"),
                h("div", { class: "choice", role: "group", "aria-label": "Days off" }, [1, 2, 3, 4, 5, 6, 0].map((d) => h("button", { type: "button", key: d, "aria-pressed": plan.daysOff.includes(d), "aria-label": WEEKDAYS[d], onClick: () => set({ daysOff: plan.daysOff.includes(d) ? plan.daysOff.filter((x) => x !== d) : [...plan.daysOff, d] }) }, WEEKDAYS[d].slice(0, 2)))))),
        plan.topics.length > 0 && (h("section", { class: "group" },
            h("h3", null, "Your plan"),
            missing.length > 0 && h("p", { class: "look" },
                "There's no room for ",
                missing.map((l) => l.name).join(", "),
                ". Start sooner, allow more in a day, or take fewer days off."),
            total > 0 && h("p", { class: "grey" },
                Math.round(total / 6) / 10,
                " hours over ",
                plural(days.length, "day"),
                fewer > 0 && `. ${plural(fewer, "repeat visit")} didn't fit`,
                "."),
            h("ul", { class: "preview" }, days.map((d) => h("li", { key: d },
                h("time", null, sayDay(d, today)),
                h("span", null, made.plan.sessions.filter((x) => x.day === d).map((x) => h("span", { key: x.id, class: x.done ? "struck" : "" },
                    x.title,
                    " ",
                    h("small", null,
                        x.minutes,
                        " min")))))))))));
}
