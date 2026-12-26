// The first run: a welcome, then which classes, then where the due dates are. The phone app also asks about reminders.
import { h, Fragment, useState } from "../../vendor/preact.js";
import { weekSoFar } from "../list.js";
import { sampleState } from "../sample.js";
import { addCourse, removeCourse } from "../state.js";
import { InstallTip } from "./install.js";
import { phone } from "./phone.js";
import { TurnOn } from "./reminders.js";
import { Icon, Tile, colourNumber, colourOf, plural } from "./parts.js";
import { Scene } from "./scene.js";
import { change, useApp } from "./store.js";
export function Welcome() {
    const { today } = useApp(), [sample] = useState(() => sampleState(today)), week = weekSoFar(sample.tasks, today);
    return (h("div", { class: "welcome" },
        h(Scene, { done: week.done, left: week.left, courses: sample.courses, tall: true },
            h("p", { class: "over brand" },
                h("img", { src: "icons/icon.svg", alt: "", width: "44", height: "44" }),
                "Due North")),
        h("div", { class: "hello" },
            h("h1", null, "Every due date, in one place"),
            h("p", null, "Homework, quizzes, projects and exams from all your classes. It reads them out of Brightspace, your syllabi and your emails, then shows you what's next."),
            h(InstallTip, null),
            h("a", { class: "button strong wide", href: "#setup" }, "Set up my classes"),
            h("button", { class: "wide", onClick: () => change(() => sampleState(today)) }, "Look around first"),
            h("p", { class: "small" },
                "No account needed. Everything ",
                phone ? "is kept on this phone" : "stays on this device",
                "."))));
}
export function Setup({ open, id }) {
    const step = id === "reminders" ? 3 : id === "dates" ? 2 : 1, [last] = useState(() => (phone?.reminders() === "ask" || step === 3 ? 3 : 2));
    return (h("div", { class: "setup" },
        h("header", null,
            h("a", { class: "round", href: ["#home", "#setup", "#setup/dates"][step - 1], "aria-label": "Back" },
                h(Icon, { name: "caret-left-bold" })),
            h("p", { class: "steps", role: "img", "aria-label": `Step ${step} of ${last}` }, Array.from({ length: last }, (_, i) => h("i", { key: i, class: i < step ? "on" : "" })))),
        step === 1 ? h(YourClasses, null) : step === 2 ? h(YourDates, { open: open, next: last === 3 ? "#setup/reminders" : "#home" }) : h(TurnOn, null)));
}
function YourClasses() {
    const { state, today } = useApp(), [text, setText] = useState("");
    // "Thermo, Dynamics, Circuits" is three classes.
    const names = text.split(/[,;\n]/).map((n) => n.trim()).filter(Boolean);
    const add = () => { if (names.length) {
        change((s) => names.reduce((all, n) => addCourse(all, n, today).state, s));
        setText("");
    } };
    return (h(Fragment, null,
        h("h1", null, "What classes are you taking?"),
        h("p", null, "Whatever you call them is fine, like Thermo or ENGR 210."),
        h("form", { class: "pair", onSubmit: (e) => { e.preventDefault(); add(); } },
            h("input", { type: "text", "aria-label": "Class", placeholder: state.courses.length ? "Another class" : "Thermodynamics", autocomplete: "off", value: text, onInput: (e) => setText(e.currentTarget.value) }),
            h("button", { class: "strong", disabled: !names.length }, "Add")),
        h("ul", { class: "picked" }, state.courses.map((c) => h("li", { key: c.id, style: colourOf(c) },
            h("b", null, c.name),
            h("button", { class: "round", "aria-label": `Remove ${c.name}`, onClick: () => change((s) => removeCourse(s, c.id, false)) },
                h(Icon, { name: "x-bold" }))))),
        h("footer", null,
            h("a", { class: `button wide${state.courses.length ? " strong" : ""}`, href: "#setup/dates", onClick: add }, state.courses.length || names.length ? "Next" : "Skip, Brightspace knows them"))));
}
function YourDates({ open, next }) {
    const { state } = useApp(), count = state.tasks.length;
    return (h(Fragment, null,
        h("h1", null, "Where are your due dates?"),
        h("p", null, "Start with whichever is easiest. You check everything before it's added, and you can add more any time."),
        h(Sources, { open: open }),
        h("footer", null,
            h("a", { class: `button wide${count ? " strong" : ""}`, href: next }, !count ? "Skip for now" : next === "#home" ? `Done, show my ${plural(count, "due date")}` : "Next"))));
}
const CARDS = [
    { from: "brightspace", view: "brightspace", icon: "calendar-dots", colour: 1, title: "Brightspace", about: "One calendar file covers every class" },
    { from: "syllabus", view: "syllabus", icon: "file-text", colour: 0, title: "A syllabus", about: "PDF, Word or pasted text. It finds the dates" },
    { from: "email", view: "email", icon: "envelope-simple", colour: 4, title: "An email from a prof", about: "Paste it in and it finds the dates" },
    { from: "you", view: "menu", icon: "keyboard", colour: 2, title: "Type one in", about: "Like HW 4, Friday 5pm" },
];
/** The places due dates come from, as big buttons. A tick shows which ones are already in. */
export function Sources({ open, only }) {
    const { state } = useApp();
    return (h("ul", { class: "sources" }, CARDS.filter((c) => !only || only.includes(c.from)).map((c) => {
        const mine = state.sample ? [] : state.tasks.filter((t) => t.sources.some((s) => s.from === c.from)), classes = state.courses.filter((x) => mine.some((t) => t.course === x.id)).map((x) => x.short);
        return (h("li", { key: c.from },
            h("button", { style: colourNumber(c.colour), onClick: () => (typeof open === "function" ? open(c.view) : open.add({ view: c.view })) },
                h(Tile, { icon: c.icon }),
                h("span", { class: "words" },
                    h("b", null, c.title),
                    h("small", null, mine.length ? `${plural(mine.length, "date")} added${classes.length ? `, for ${classes.join(", ")}` : ""}` : c.about)),
                h(Icon, { name: mine.length ? "check-bold" : "caret-right-bold" }))));
    })));
}
