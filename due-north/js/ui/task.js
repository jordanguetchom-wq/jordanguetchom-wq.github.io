// Everything about one task. Changes save as you make them.
import { h, Fragment, useState } from "../../vendor/preact.js";
import { sayDay, sayDue, sayWhen, sayShort, sortKey } from "../days.js";
import { clashOf, dueOf, newId, setDate, settle } from "../match.js";
import { patch, removeTask } from "../state.js";
import { USUAL_HOURS } from "../weeks.js";
import { ClassSelect, DayInput, Dialog, FROM, FROM_ICON, Field, Icon, KIND, KIND_ICON, NumberInput, Tick, WhenInput } from "./parts.js";
import { change, useApp } from "./store.js";
export function TaskSheet({ id, onClose }) {
    const { state, today } = useApp(), task = state.tasks.find((t) => t.id === id);
    if (!task)
        return null;
    const year = today.slice(0, 4), edit = (more) => change((s) => ({ ...s, tasks: patch(s.tasks, id, more) }));
    const swap = (next, say) => change((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === id ? next : t)) }), say);
    // "Quiz" every Friday is a task for each week. Offer to delete the rest along with this one.
    const later = task.done ? [] : state.tasks.filter((t) => t.title === task.title && t.course === task.course && !t.done && sortKey(dueOf(t)) >= sortKey(dueOf(task)));
    const clash = clashOf(task), named = task.sources.filter((s) => s.from !== "you" || s.due);
    return (h(Dialog, { title: task.title, course: state.courses.find((c) => c.id === task.course), icon: KIND_ICON[task.kind], onClose: onClose, foot: h(Fragment, null,
            h("button", { class: "danger", onClick: () => { change((s) => removeTask(s, id), `Deleted ${task.title}`); onClose(); } },
                h(Icon, { name: "trash-bold" }),
                "Delete"),
            h("button", { class: "strong", onClick: () => { change((s) => ({ ...s, tasks: patch(s.tasks, id, { done: task.done ? null : Date.now() }) }), task.done ? undefined : `Done: ${task.title}`); onClose(); } }, task.done ? "Not done after all" : h(Fragment, null,
                h(Icon, { name: "check-bold" }),
                "Mark as done"))) },
        h(Field, { label: "Name" },
            h("input", { type: "text", value: task.title, onChange: (e) => { const title = e.currentTarget.value.trim(); if (title)
                    edit({ title });
                else
                    e.currentTarget.value = task.title; } })),
        clash && (h("div", { class: "notice bad stack" },
            h("p", null,
                h("b", null, "Two places disagree. Which one is right?")),
            clash.map((d) => h("button", { key: d.due, onClick: () => swap(settle(task, d.due), `${task.title} is due ${sayWhen(d.due, year)}`) },
                sayWhen(d.due, year),
                h("small", null, d.sources.map((s) => FROM[s.from]).join(", ") || "Your choice"))))),
        h("div", { class: "field" },
            h("span", null,
                "Due",
                dueOf(task) && h("b", null,
                    " ",
                    sayDue(dueOf(task), today))),
            h(WhenInput, { value: dueOf(task), onPick: (due) => swap(setDate(task, due, today)) }),
            !dueOf(task) && h("small", null, "It waits under \"No due date yet\" until you add one.")),
        h("div", { class: "grid" },
            h(Field, { label: "Class" },
                h(ClassSelect, { courses: state.courses, value: task.course ?? "", onPick: (v) => edit({ course: v || null }) })),
            h(Field, { label: "Type" },
                h("select", { value: task.kind, onChange: (e) => edit({ kind: e.currentTarget.value }) }, Object.keys(KIND).map((k) => h("option", { key: k, value: k }, KIND[k])))),
            h(Field, { label: "Hours it takes", hint: task.hours === null ? `Guessing ${USUAL_HOURS[task.kind]}` : undefined },
                h(NumberInput, { label: "Hours it takes", value: task.hours, max: 200, placeholder: String(USUAL_HOURS[task.kind]), onSet: (hours) => edit({ hours }) }))),
        task.kind === "exam" && h("p", null,
            h("a", { class: "button wide", href: "#exams", onClick: onClose },
                h(Icon, { name: "brain" }),
                "Plan the studying")),
        h(Steps, { task: task, edit: edit }),
        h(Field, { label: "Notes" },
            h("textarea", { rows: 3, value: task.note, onInput: (e) => edit({ note: e.currentTarget.value }) })),
        named.length > 0 && (h("section", { class: "sources" },
            h("h3", null, "Where the date came from"),
            named.map((s, i) => (h("div", { key: i },
                h("p", null,
                    h("span", { class: "tag" },
                        h(Icon, { name: FROM_ICON[s.from] }),
                        FROM[s.from]),
                    " ",
                    h("b", null, s.due ? sayWhen(s.due, year) : "No date given"),
                    " ",
                    h("span", { class: "grey" },
                        s.from === "you" ? "on" : "read",
                        " ",
                        sayShort(s.seen))),
                s.moved && s.was && h("p", { class: "grey" },
                    "It said ",
                    sayWhen(s.was, year),
                    " until ",
                    sayDay(s.moved, year),
                    "."),
                s.quote && h("blockquote", null, s.quote)))))),
        later.length > 2 && h("p", null,
            h("button", { class: "danger", onClick: () => { change((s) => later.reduce((all, t) => removeTask(all, t.id), s), `Deleted ${task.title}, ${later.length} times`); onClose(); } },
                "Delete this and the ",
                later.length - 1,
                " after it"))));
}
function Steps({ task, edit }) {
    const [name, setName] = useState("");
    const set = (id, more) => edit({ steps: task.steps.map((s) => (s.id === id ? { ...s, ...more } : s)) });
    const add = () => { if (name.trim()) {
        edit({ steps: [...task.steps, { id: newId(), title: name.trim(), due: null, done: false }] });
        setName("");
    } };
    return (h("section", { class: "steps" },
        h("h3", null, "Steps"),
        !task.steps.length && h("p", { class: "grey" }, "Split something big into steps with their own dates. Each one shows up on the list."),
        h("ul", null, task.steps.map((s) => (h("li", { key: s.id },
            h(Tick, { done: s.done, name: s.title, onClick: () => set(s.id, { done: !s.done }) }),
            h("input", { type: "text", "aria-label": "Step", value: s.title, onChange: (e) => { const title = e.currentTarget.value.trim(); if (title)
                    set(s.id, { title });
                else
                    e.currentTarget.value = s.title; } }),
            h(DayInput, { label: `Date for ${s.title}`, value: s.due, onPick: (due) => set(s.id, { due }) }),
            h("button", { class: "round", "aria-label": `Remove ${s.title}`, onClick: () => edit({ steps: task.steps.filter((x) => x.id !== s.id) }) },
                h(Icon, { name: "x-bold" })))))),
        h("form", { class: "pair", onSubmit: (e) => { e.preventDefault(); add(); } },
            h("input", { type: "text", "aria-label": "New step", placeholder: "Outline, first draft...", value: name, onInput: (e) => setName(e.currentTarget.value) }),
            h("button", { disabled: !name.trim() }, "Add step"))));
}
