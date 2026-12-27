// Adding things: type one in, or read a whole calendar, syllabus or email.
import { h, Fragment, useEffect, useRef, useState } from "../../vendor/preact.js";
import { midSentence, sayDay, sayDue } from "../days.js";
import { fileText } from "../files.js";
import { applyChange, dueOf, planImport, setDate } from "../match.js";
import { readQuick } from "../quickAdd.js";
import { ClassSelect, Dialog, Field, Fold, KIND, WhenInput, plural } from "./parts.js";
import { phone } from "./phone.js";
import { lookInside, Review } from "./review.js";
import { Sources } from "./setup.js";
import { change, useApp } from "./store.js";
const TITLES = { menu: "Add something", brightspace: "Brightspace calendar", syllabus: "Add a syllabus", email: "Paste an email" };
export function AddSheet({ files = [], text: given, view: start = "menu", kind, course = null, onClose }) {
    const [view, setView] = useState(given ? "email" : start), [queue, setQueue] = useState([]), [found, setFound] = useState(null);
    const [busy, setBusy] = useState(""), [problem, setProblem] = useState(""), [text, setText] = useState(given ?? ""), [leaving, setLeaving] = useState(false);
    const read = async ([file, ...rest]) => {
        setQueue(rest);
        setProblem("");
        setFound(null);
        setBusy(`Reading ${file.name}`);
        try {
            const result = await fileText(new Uint8Array(await file.arrayBuffer()), (page, of) => setBusy(`Reading ${file.name}, page ${page} of ${of}`));
            setFound(lookInside(result.text, file.name));
        }
        catch (e) {
            setProblem(`${file.name}: ${e.message}`);
        }
        setBusy("");
    };
    const paste = () => { try {
        setProblem("");
        setFound(lookInside(text, undefined, view === "email" ? "email" : "syllabus"));
    }
    catch (e) {
        setProblem(e.message);
    } };
    const next = () => { if (queue.length)
        void read(queue);
    else
        onClose(); };
    useEffect(() => { if (given)
        paste(); }, []);
    // Files can be dropped in at any point. If something is being looked over, they wait their turn.
    useEffect(() => { if (files.length) {
        if (found || busy)
            setQueue([...queue, ...files]);
        else
            void read([...files, ...queue]);
    } }, [files]);
    if (found)
        return (h(Review, { key: found.where ?? "pasted", found: found, course: course, more: queue.length, onDone: next, leaving: leaving, onStay: () => setLeaving(false), onClose: () => (leaving ? onClose() : setLeaving(true)), onBack: () => { setFound(null); setLeaving(false); } }));
    const choose = (words, strong = true) => h("label", { class: `button wide${strong ? " strong" : ""}` },
        words,
        h("input", { type: "file", multiple: true, onChange: (e) => { const list = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ""; if (list.length)
                void read(list); } }));
    const box = (label, hint) => h(Fragment, null,
        h(Field, { label: label },
            h("textarea", { rows: view === "email" ? 9 : 5, value: text, onInput: (e) => setText(e.currentTarget.value), placeholder: hint })),
        h("button", { class: `wide${view === "email" || text.trim() ? " strong" : ""}`, disabled: !text.trim(), onClick: paste }, "Find the dates"));
    return (h(Dialog, { title: view === "menu" && kind === "exam" ? "Add an exam" : TITLES[view], onClose: onClose, onBack: view !== start ? () => { setProblem(""); setView(start); } : undefined }, busy ? h("p", { class: "busy", role: "status" },
        h("i", null),
        busy,
        "...") : h(Fragment, null,
        problem && h("div", { class: "notice urgent", role: "alert" },
            h("span", null, problem),
            queue.length > 0 && h("button", { onClick: next }, "Read the next file")),
        view === "menu" && h(Fragment, null,
            h(AddOne, { course: course, kind: kind, onDone: onClose },
                h("h3", { class: "or" }, "Or bring in a lot at once"),
                h(Sources, { open: setView, only: ["brightspace", "syllabus", "email"] }))),
        view === "brightspace" && h(Fragment, null,
            h("p", null,
                "One file has the due dates for every class you're in.",
                !phone && " It's easiest on a computer."),
            h("ol", { class: "steps-list" },
                h("li", null,
                    h("span", null,
                        "Open Brightspace in a browser, not its app, and go to ",
                        h("b", null, "Calendar"),
                        ".")),
                h("li", null,
                    h("span", null,
                        "Press ",
                        h("b", null, "Subscribe"),
                        ", then pick ",
                        h("b", null, "All Calendars and Tasks"),
                        ".")),
                h("li", null,
                    h("span", null,
                        "Press ",
                        h("b", null, "Download"),
                        phone && ", then open the file with Due North",
                        "."))),
            choose(phone ? "I have the file already" : "Choose that file"),
            h(Fold, { title: "Mine looks different" },
                h("p", null,
                    h("b", null, "No Subscribe button?"),
                    " Open Settings on that page, tick Enable Calendar Feeds, and save."),
                h("p", null,
                    h("b", null, "Only a link?"),
                    " Copy it and open it in a new tab. You get the same file, ending in .ics. Keep the link private, since anyone who has it can see your calendar.")),
            h("p", { class: "grey" }, "Do this again any time to catch changes. Nothing gets added twice.")),
        view === "syllabus" && h(Fragment, null,
            h("p", null, "It finds the due dates, the exams and the grade weights. You check them before anything is added."),
            choose("Choose a PDF or Word file", !text.trim()),
            h("p", { class: "grey" },
                "You can pick several at once, one for each class.",
                phone && " Or in any other app, press Share and pick Due North."),
            h(Fold, { title: "Paste the text instead" }, box("Text of the syllabus", "Paste the whole thing, or just the schedule"))),
        view === "email" && h(Fragment, null,
            h("p", null,
                "Useful when a prof moves a deadline. If it's already on your list, it asks which date is right.",
                phone && " From your mail app, you can also select the text, press Share and pick Due North."),
            box("The email", "Paste the whole email here")))));
}
/** Type it the way you'd say it. It fills in the class, date and type, and you can fix any of them before adding it. */
export function AddOne({ course = null, kind, id = "what", onDone, children }) {
    const { state, today } = useApp(), box = useRef(null);
    const [text, setText] = useState(""), [fixed, setFixed] = useState({});
    useEffect(() => { if (onDone && matchMedia("(pointer: fine)").matches)
        box.current?.focus(); }, []); // on a phone the keyboard would cover the other choices
    const quick = text.trim() ? readQuick(text, { today, term: state.term, courses: state.courses }) : null, title = quick?.title || (quick && kind === "exam" ? "Exam" : "");
    const due = fixed.due !== undefined ? fixed.due : quick?.due ?? null, repeat = fixed.due === undefined ? quick?.repeat : null;
    const item = quick && title ? { title, kind: fixed.kind ?? (quick.kind === "other" && kind ? kind : quick.kind), course: fixed.course !== undefined ? fixed.course : quick.course ?? course, due, from: "you", note: "" } : null;
    const match = item && !repeat ? planImport(state.tasks.filter((t) => !t.done), [item])[0] : null, twin = match?.task ? state.tasks.find((t) => t.id === match.task) : undefined;
    const isNewDate = twin && due && match.what !== "same", says = (t) => { const d = dueOf(t); return d ? `due ${midSentence(sayDue(d, today))}` : "with no due date"; };
    const clear = (stay) => { setText(""); setFixed({}); if (stay || !onDone)
        box.current?.focus();
    else
        onDone(); };
    const add = (stay = false) => {
        if (!item)
            return;
        const dates = repeat ?? [due];
        change((s) => ({ ...s, tasks: dates.reduce((list, d) => applyChange(list, { what: "new", item: { ...item, due: d } }, today), s.tasks) }), dates.length > 1 ? `Added ${title}, ${dates.length} times` : `Added ${title}${due ? `, due ${midSentence(sayDue(due, today))}` : ", no due date yet"}`);
        clear(stay);
    };
    const redate = () => { change((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === twin.id ? setDate(t, due, today) : t)) }), `${twin.title} is now due ${midSentence(sayDue(due, today))}`); clear(false); };
    const name = state.courses.find((c) => c.id === course)?.short ?? state.courses[0]?.short ?? "Thermo";
    return (h(Fragment, null,
        h("form", { class: "add-one", onSubmit: (e) => { e.preventDefault(); if (!twin)
                add();
            else if (isNewDate)
                redate(); } },
            h("label", { class: "field big", for: id },
                h("span", null, kind === "exam" ? "Which exam, and when?" : "What's due?"),
                h("input", { id: id, ref: box, type: "text", value: text, autocomplete: "off", enterKeyHint: "done", placeholder: kind === "exam" ? `${name} midterm Feb 12 2pm` : `${name} HW 4 Friday 5pm`, onInput: (e) => setText(e.currentTarget.value) }),
                !text && h("small", null, "Type it how you'd say it.")),
            quick && h("div", { class: "filled" },
                !title && h("p", { class: "notice" },
                    h("span", null, "Give it a name too, like HW 4.")),
                repeat ? h("p", { class: "repeat" },
                    h("b", null, plural(repeat.length, "time")),
                    ", ",
                    sayDay(repeat[0], today),
                    " to ",
                    sayDay(repeat.at(-1), today))
                    : h("div", { class: "field" },
                        h("span", null,
                            "Due",
                            due && h("b", null,
                                " ",
                                midSentence(sayDue(due, today)))),
                        h(WhenInput, { value: due, onPick: (d) => setFixed({ ...fixed, due: d }) })),
                quick.note && fixed.due === undefined && h("p", { class: "notice urgent" },
                    h("span", null, quick.note)),
                h("div", { class: "grid" },
                    h(Field, { label: "Class" },
                        h(ClassSelect, { courses: state.courses, value: item?.course ?? "", onPick: (v) => setFixed({ ...fixed, course: v || null }) })),
                    h(Field, { label: "Type" },
                        h("select", { value: item?.kind ?? "homework", onChange: (e) => setFixed({ ...fixed, kind: e.currentTarget.value }) }, Object.keys(KIND).map((k) => h("option", { key: k, value: k }, KIND[k]))))),
                twin ? (h("div", { class: "notice stack" },
                    h("p", null,
                        twin.title,
                        twin.course && ` for ${state.courses.find((c) => c.id === twin.course)?.short}`,
                        " is already on your list, ",
                        says(twin),
                        "."),
                    isNewDate && h("button", { class: "strong", type: "submit" },
                        "Change it to ",
                        midSentence(sayDue(due, today))),
                    h("button", { type: "button", onClick: () => add() }, "Add as a separate one"))) : h("div", { class: "buttons" },
                    h("button", { class: "strong", disabled: !item }, title ? `Add ${title}` : "Add"),
                    onDone && h("button", { type: "button", disabled: !item, onClick: () => add(true) }, "Add, then another")))),
        !quick && children));
}
