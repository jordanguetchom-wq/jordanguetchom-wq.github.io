// Reminders in the phone app: turning them on at the end of setup, and choosing which ones in Settings.
import { h, Fragment, useEffect } from "../../vendor/preact.js";
import { nowIs, sayDue } from "../days.js";
import { remindersFor } from "../reminders.js";
import { REMINDER_HOURS, USUAL_REMINDERS } from "../state.js";
import { Icon, plural } from "./parts.js";
import { phone } from "./phone.js";
import { change, hush, useApp } from "./store.js";
/** What to show someone who has nothing on their list yet. */
const EXAMPLES = [
    { at: "", until: "", open: "home", title: "HW 4", text: "Due tomorrow at 11:59 PM · Thermo" },
    { at: "", until: "", open: "home", title: "The week ahead: 5 things due", text: "Mon: HW 5 (Thermo)\nWed: Quiz 2 (Dynamics)" },
];
/** The last step of setup. The phone only asks once or twice, so this says what it's for first. */
export function TurnOn() {
    const { state, today } = useApp(), next = state.tasks.length ? remindersFor(state, nowIs()).slice(0, 2) : [];
    useEffect(hush, []); // the message about what was just added would cover the button
    return (h(Fragment, null,
        h("h1", null, "Want a heads-up before things are due?"),
        h("p", null, "You'll hear about it the evening before, and again a few hours before. You can change that in Settings."),
        h("ul", { class: "peeks" }, (next.length ? next : EXAMPLES).map((r) => h(Peek, { key: r.at + r.title, r: r, today: today }))),
        h("footer", null,
            h("button", { class: "strong wide", onClick: () => phone?.allowReminders() },
                h(Icon, { name: "bell-ringing" }),
                "Turn on reminders"),
            h("a", { class: "button wide", href: "#home" }, "Not now"))));
}
/** A reminder, the way it looks on the phone. */
const Peek = ({ r, today }) => (h("li", { class: "peek" },
    h("img", { src: "icons/icon.svg", alt: "", width: "40", height: "40" }),
    h("span", { class: "words" },
        h("small", null,
            "Due North",
            r.at && ` · ${sayDue(r.at, today)}`),
        h("b", null, r.title),
        h("span", null, r.text))));
export function ReminderSettings() {
    const { state, today } = useApp(), on = state.reminders, next = remindersFor(state, nowIs())[0];
    const set = (more) => change((s) => ({ ...s, reminders: { ...s.reminders, ...more } }));
    const clock = (key, title, about) => (h(Switch, { title: title, about: about, on: on[key] !== null, onFlip: (v) => set({ [key]: v ? USUAL_REMINDERS[key] : null }) },
        h("input", { type: "time", "aria-label": `Time for ${title.toLowerCase()}`, value: on[key] ?? "", onChange: (e) => { if (e.currentTarget.value)
                set({ [key]: e.currentTarget.value }); } })));
    if (phone?.reminders() !== "on")
        return h("div", { class: "notice stack" },
            h("p", null, "Your phone isn't showing reminders from Due North yet."),
            h("p", null,
                h("button", { class: "strong", onClick: () => phone?.allowReminders() },
                    h(Icon, { name: "bell-ringing" }),
                    "Turn on reminders")));
    return (h(Fragment, null,
        h("ul", { class: "switches" },
            clock("evening", "The evening before", "What's due tomorrow"),
            h(Switch, { title: "On the day", about: "How long before it's due", on: on.hours > 0, onFlip: (v) => set({ hours: v ? USUAL_REMINDERS.hours : 0 }) },
                h("select", { "aria-label": "How long before", value: on.hours, onChange: (e) => set({ hours: +e.currentTarget.value }) }, REMINDER_HOURS.filter(Boolean).map((n) => h("option", { key: n, value: n }, plural(n, "hour"))))),
            clock("study", "Study days", "What's in your study plan"),
            clock("weekly", "Sundays", "The week ahead")),
        next ? h("p", { class: "grey" },
            "The next one is ",
            sayDue(next.at, today).replace(/^To/, "to"),
            ": ",
            next.title,
            ".") : h("p", { class: "grey" }, "Nothing to remind you about right now."),
        h("p", { class: "grey" }, "Things with no time come up at 9 AM. Nothing rings between 11 PM and 8 AM."),
        h("p", null,
            h("button", { onClick: () => phone?.remindNow(JSON.stringify(next ?? EXAMPLES[0])) }, "Show me one now"))));
}
function Switch({ title, about, on, onFlip, children }) {
    return (h("li", { class: "switch" },
        h("label", null,
            h("b", null, title),
            h("input", { type: "checkbox", role: "switch", checked: on, onChange: (e) => onFlip(e.currentTarget.checked) })),
        h("div", null,
            h("small", null, about),
            on && children)));
}
