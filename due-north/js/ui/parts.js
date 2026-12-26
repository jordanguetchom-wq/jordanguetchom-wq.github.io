// Small pieces used on several screens.
import { h, Fragment, useEffect, useRef } from "../../vendor/preact.js";
import { timeOf, dayOf, when } from "../days.js";
import { hush, useApp } from "./store.js";
export const FROM = { brightspace: "Brightspace", syllabus: "Syllabus", email: "Email", you: "Typed in" };
export const KIND = { homework: "Homework", quiz: "Quiz", exam: "Exam", project: "Project or paper", lab: "Lab", reading: "Reading", other: "Something else" };
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const colourOf = (c) => ({ "--c": c ? `var(--c${c.colour})` : "var(--grey)" });
/** A class, always as colour and name together. */
export function ClassTag({ course }) {
    return course ? h("span", { class: "class", style: colourOf(course) }, course.short) : null;
}
export function Dialog(p) {
    const box = useRef(null), pressed = useRef(null);
    useEffect(() => {
        const d = box.current, show = () => { if (d.isConnected && !d.open)
            d.showModal(); };
        show();
        // Pressing Back or Escape twice can make the browser close it without asking. If it's still needed, it comes back.
        d.addEventListener("close", show);
        return () => { d.removeEventListener("close", show); d.close(); };
    }, []);
    return (h("dialog", { ref: box, class: p.wide ? "wide" : "", "aria-label": p.title, onCancel: (e) => { e.preventDefault(); p.onClose(); }, onPointerDown: (e) => { pressed.current = e.target; }, onClick: (e) => { if (e.target === box.current && pressed.current === box.current && !p.hold)
            p.onClose(); } },
        h("div", { class: "sheet" },
            h("header", null,
                h("h2", null, p.title),
                h("button", { class: "quiet", onClick: p.onClose }, "Close")),
            h("div", { class: "body" }, p.children),
            h(Message, null),
            p.foot && h("footer", null, p.foot))));
}
/** The last thing that happened, with an Undo button. An open window has its own, since it covers the page. */
export function Message() {
    const { toast } = useApp();
    return h("div", { class: "toast", role: "status" }, toast && h("p", null,
        h("span", null, toast.text),
        toast.undo && h("button", { onClick: toast.undo }, "Undo"),
        h("button", { "aria-label": "Dismiss", onClick: hush }, "\u00D7")));
}
export function Field({ label, hint, children }) {
    return h("label", { class: "field" },
        h("span", null, label),
        children,
        hint && h("small", null, hint));
}
/** Browsers report a half-typed year as a real date ("0002-01-15") and a half-cleared one as empty, so both wait until they mean it. */
export function DayInput({ value, onPick, label }) {
    return h("input", { type: "date", "aria-label": label, value: value ?? "", min: "2000-01-01", max: "2099-12-31", onChange: (e) => { const v = e.currentTarget.value; if (v >= "2000" && v < "2100" && v !== value)
            onPick(v); }, onBlur: (e) => {
            const box = e.currentTarget;
            if (!box.value && !box.validity.badInput && value)
                onPick(null);
            else if (box.value !== (value ?? ""))
                box.value = value ?? "";
        } });
}
export function WhenInput({ value, onPick }) {
    const day = value && dayOf(value), time = value && timeOf(value);
    return (h("div", { class: "pair" },
        h(DayInput, { label: "Due date", value: day, onPick: (d) => onPick(d && when(d, time)) }),
        h("input", { type: "time", "aria-label": "Time due", value: time ?? "", disabled: !day, onChange: (e) => { const v = e.currentTarget.value; if (day && v && v !== time)
                onPick(when(day, v)); }, onBlur: (e) => { if (day && time && !e.currentTarget.value && !e.currentTarget.validity.badInput)
                onPick(day); } })));
}
/** A number box that lets go of bad input instead of saving it. */
export function NumberInput({ value, onSet, label, min = 0, max, step = "any", placeholder }) {
    return h("input", { type: "number", inputMode: "decimal", "aria-label": label, value: value ?? "", min: min, max: max, step: step, placeholder: placeholder, onChange: (e) => {
            const box = e.currentTarget, n = box.valueAsNumber;
            if (Number.isNaN(n)) {
                if (!box.validity.badInput)
                    onSet(null);
            }
            else if (n >= min && (max === undefined || n <= max))
                onSet(n);
            else
                box.value = value === null ? "" : String(value);
        } });
}
/** One choice out of a few, as a row of buttons. */
export function Choice({ label, options, value, onPick }) {
    return (h("div", { class: "choice", role: "radiogroup", "aria-label": label }, options.map(([v, text]) => h("button", { type: "button", key: v, role: "radio", "aria-checked": v === value, onClick: () => onPick(v) }, text))));
}
export function ClassSelect({ courses, value, onPick, none = "No class", label = "Class", more }) {
    return (h("select", { "aria-label": label, value: value, onChange: (e) => onPick(e.currentTarget.value) },
        none !== null && h("option", { value: "" }, none),
        courses.map((c) => h("option", { key: c.id, value: c.id }, c.name)),
        more?.map(([v, text]) => h("option", { key: v, value: v }, text))));
}
/** The round button that ticks something off. */
export function Tick({ done, onClick, name }) {
    return h("button", { class: "tick", "aria-label": done ? `Mark ${name} as not done` : `Mark ${name} as done`, "aria-pressed": done, onClick: onClick },
        h("i", null));
}
export function Sources({ task }) {
    const names = [...new Set(task.sources.filter((s) => s.due !== null || task.sources.length === 1).map((s) => FROM[s.from]))];
    return h(Fragment, null, names.map((n) => h("span", { class: "tag", key: n }, n)));
}
