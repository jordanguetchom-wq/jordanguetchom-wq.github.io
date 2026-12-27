// Small pieces used on several screens.
import { h, useEffect, useRef, useState } from "../../vendor/preact.js";
import { timeOf, dayOf, when } from "../days.js";
import { ICONS } from "./icons.js";
import { phone, tint } from "./phone.js";
import { hush, useApp } from "./store.js";
export const FROM = { brightspace: "Brightspace", syllabus: "Syllabus", email: "Email", you: "Typed in" };
export const KIND = { homework: "Homework", quiz: "Quiz", exam: "Exam", project: "Project or paper", lab: "Lab", reading: "Reading", other: "Something else" };
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const Icon = ({ name }) => h("svg", { class: "icon", viewBox: "0 0 256 256", "aria-hidden": "true" },
    h("path", { d: ICONS[name] }));
/** A line that opens to show more. Details are tucked away like this all over the app, so it only needs learning once. */
export function Fold({ title, about, value, open, children }) {
    return (h("details", { class: "fold", open: open },
        h("summary", null,
            h("span", { class: "words" },
                h("b", null, title),
                about && h("small", null, about)),
            value !== undefined && h("span", { class: "value" }, value),
            h(Icon, { name: "caret-down-bold" })),
        h("div", { class: "inside" }, children)));
}
/** Short facts on one line, with a dot between them. */
export const Meta = ({ children }) => h("span", { class: "meta" }, children);
/** The title at the top of a screen. On a phone the gear lives here, since the bar at the bottom is full. */
export function Top({ title, back, children }) {
    return (h("header", { class: `top${back ? " inner" : ""}` },
        back && h("a", { class: "round", href: back[0], "aria-label": back[1] },
            h(Icon, { name: "caret-left-bold" })),
        h("h1", null, title),
        children,
        h(Gear, null)));
}
export const Gear = () => h("a", { class: "round gear", href: "#settings", "aria-label": "Settings" },
    h(Icon, { name: "gear-six" }));
/** What a screen shows when there's nothing on it yet: what goes here, and the button that starts it. */
export function Empty({ icon, title, children }) {
    return h("div", { class: "empty" },
        h(Icon, { name: icon }),
        h("h2", null, title),
        children);
}
export function Dialog(p) {
    const box = useRef(null), pressed = useRef(null);
    useEffect(() => {
        const d = box.current, show = () => { if (d.isConnected && !d.open)
            d.showModal(); };
        show();
        tint();
        // Pressing Back or Escape twice can make the browser close it without asking. If it's still needed, it comes back.
        d.addEventListener("close", show);
        return () => { d.removeEventListener("close", show); d.close(); tint(); };
    }, []);
    return (h("dialog", { ref: box, class: p.wide ? "wide" : "", "aria-label": p.title, onCancel: (e) => { e.preventDefault(); (p.onBack ?? p.onClose)(); }, onPointerDown: (e) => { pressed.current = e.target; }, onClick: (e) => { if (e.target === box.current && pressed.current === box.current && !p.hold)
            p.onClose(); } },
        h("div", { class: "sheet" },
            h("header", null,
                p.onBack && h("button", { class: "round", "aria-label": "Back", onClick: p.onBack },
                    h(Icon, { name: "caret-left-bold" })),
                h("h2", null, p.title),
                h("button", { class: "round", "aria-label": "Close", onClick: p.onClose },
                    h(Icon, { name: "x-bold" }))),
            h("div", { class: "body" }, p.children),
            h(Message, null),
            p.foot && h("footer", null, p.foot))));
}
/** The last thing that happened, with an Undo button. An open window has its own, since it covers the page. */
export function Message() {
    const { toast } = useApp();
    return h("div", { class: "toast", role: "status" }, toast && h("p", null,
        h("span", null, toast.text),
        toast.undo && h("button", { class: "undo", onClick: toast.undo }, "Undo"),
        h("button", { class: "round", "aria-label": "Dismiss", onClick: hush },
            h(Icon, { name: "x-bold" }))));
}
export function Field({ label, hint, children }) {
    return h("label", { class: "field" },
        h("span", null, label),
        children,
        hint && h("small", null, hint));
}
/** An empty date or time says what goes in it. Without this, iPhones show a blank box. */
const Hinted = ({ hint, children }) => h("span", { class: "hinted", "data-hint": hint || undefined }, children);
/** Browsers report a half-typed year as a real date ("0002-01-15") and a half-cleared one as empty, so both wait until they mean it. */
export function DayInput({ value, onPick, label }) {
    return h(Hinted, { hint: !value && "Date" },
        h("input", { type: "date", "aria-label": label, value: value ?? "", min: "2000-01-01", max: "2099-12-31", onChange: (e) => { const v = e.currentTarget.value; if (v >= "2000" && v < "2100" && v !== value)
                onPick(v); }, onBlur: (e) => {
                const box = e.currentTarget;
                if (!box.value && !box.validity.badInput && value)
                    onPick(null);
                else if (box.value !== (value ?? ""))
                    box.value = value ?? "";
            } }));
}
export function WhenInput({ value, onPick }) {
    const day = value && dayOf(value), time = value && timeOf(value);
    return (h("div", { class: "pair" },
        h(DayInput, { label: "Due date", value: day, onPick: (d) => onPick(d && when(d, time)) }),
        h(Hinted, { hint: !time && "Time" },
            h("input", { type: "time", "aria-label": "Time due", value: time ?? "", disabled: !day, onChange: (e) => { const v = e.currentTarget.value; if (day && v && v !== time)
                    onPick(when(day, v)); }, onBlur: (e) => { if (day && time && !e.currentTarget.value && !e.currentTarget.validity.badInput)
                    onPick(day); } }))));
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
/** Ticks something off. It fills in first, and the row leaves a moment later, so it's clear what happened. */
export function Tick({ done, onClick, name, words }) {
    const [filled, setFilled] = useState(false), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const press = () => { phone?.tap(); if (done || still)
        return onClick(); if (filled)
        return; setFilled(true); setTimeout(() => { setFilled(false); onClick(); }, 380); };
    return (h("button", { class: `${words ? "finish" : "tick"}${filled ? " filled" : ""}`, "aria-label": done ? `Mark ${name} as not done` : `Mark ${name} as done`, "aria-pressed": done, onClick: press },
        h("i", null,
            h(Icon, { name: "check-bold" })),
        words));
}
