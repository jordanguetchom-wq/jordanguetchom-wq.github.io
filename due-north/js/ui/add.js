// Import: read a file or pasted text, look over what was found, then add it. Nothing changes before the last button.
import { h, Fragment, useEffect, useMemo, useRef, useState } from "../../vendor/preact.js";
import { readBrightspace } from "../brightspace.js";
import { sayDay, sayWhen } from "../days.js";
import { fileText } from "../files.js";
import { newId } from "../match.js";
import { readText } from "../readText.js";
import { applyLines, classFor, classInFile, fromBrightspace, fromReading, isOldClass, looksLikeEmail, nameFor, reviewLines } from "../review.js";
import { addCourse, emptyState } from "../state.js";
import { kindOf } from "../things.js";
import { Choice, ClassSelect, ClassTag, DayInput, Dialog, Field, FROM, WhenInput, plural } from "./parts.js";
import { change, useApp } from "./store.js";
const open = (text, where) => (/^\ufeff?\s*BEGIN:VCALENDAR/i.test(text) ? { kind: "brightspace", where, ...readBrightspace(text) } : { kind: looksLikeEmail(text) ? "email" : "syllabus", where, text });
export function AddSheet({ files, onClose }) {
    const [queue, setQueue] = useState([]), [found, setFound] = useState(null);
    const [busy, setBusy] = useState(""), [problem, setProblem] = useState(""), [text, setText] = useState(""), [leaving, setLeaving] = useState(false);
    const read = async ([file, ...rest]) => {
        setQueue(rest);
        setProblem("");
        setFound(null);
        setBusy(`Reading ${file.name}`);
        try {
            const result = await fileText(new Uint8Array(await file.arrayBuffer()), (page, of) => setBusy(`Reading ${file.name}, page ${page} of ${of}`));
            setFound(open(result.text, file.name));
        }
        catch (e) {
            setProblem(`${file.name}: ${e.message}`);
        }
        setBusy("");
    };
    const paste = () => { try {
        setProblem("");
        setFound(open(text));
    }
    catch (e) {
        setProblem(e.message);
    } };
    const next = () => { if (queue.length)
        void read(queue);
    else
        onClose(); };
    // Files can be dropped in at any point. If something is being looked over, they wait their turn.
    useEffect(() => { if (files.length) {
        if (found || busy)
            setQueue([...queue, ...files]);
        else
            void read([...files, ...queue]);
    } }, [files]);
    if (found)
        return (h(Review, { key: found.where ?? "pasted", found: found, more: queue.length, onDone: next, leaving: leaving, onStay: () => setLeaving(false), onClose: () => (leaving ? onClose() : setLeaving(true)), onBack: () => { setFound(null); setLeaving(false); } }));
    return (h(Dialog, { title: "Import", wide: true, onClose: onClose }, busy ? h("p", { class: "busy", role: "status" },
        busy,
        "...") : h(Fragment, null,
        problem && h("div", { class: "notice bad", role: "alert" },
            h("span", null, problem),
            queue.length > 0 && h("button", { onClick: next }, "Read the next file")),
        h("label", { class: "drop" },
            h("b", null, "Choose files, or drop them here"),
            h("span", null, "Your Brightspace calendar, or a syllabus as a PDF or Word file. Several at once is fine."),
            h("input", { type: "file", multiple: true, onChange: (e) => { const list = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ""; if (list.length)
                    void read(list); } })),
        h("details", null,
            h("summary", null, "Where to find the Brightspace calendar"),
            h("ol", null,
                h("li", null, "Open Brightspace in a browser, not its app, and go to Calendar."),
                h("li", null, "Press Subscribe. If it isn't there, open Settings on that page, tick Enable Calendar Feeds, and save."),
                h("li", null, "Pick All Calendars and Tasks."),
                h("li", null, "Press Download. If you only see a link, copy it and open it in a new tab. Either way you get a file ending in .ics."),
                h("li", null, "Come back and choose that file here. Do it again whenever you want to catch changes. Nothing gets added twice.")),
            h("p", { class: "grey" }, "Your school's Brightspace may word things a little differently. Keep that link to yourself, since anyone who has it can see your calendar.")),
        h(Field, { label: "Or paste a syllabus or an email" },
            h("textarea", { rows: 7, value: text, onInput: (e) => setText(e.currentTarget.value), placeholder: "Paste the whole thing. It finds the dates." })),
        h("p", null,
            h("button", { class: "strong", disabled: !text.trim(), onClick: paste }, "Find the dates")))));
}
const GROUPS = {
    different: ["Different from your list", ""], new: ["New", ""],
    unsure: ["Might not be deadlines", "Tick any that are."], past: ["Already past", "Tick any you still need to do."],
    gone: ["Not on Brightspace any more", "Tick to take them off your list."], same: ["Already on your list", ""], ignored: ["You deleted these before", "Tick to bring them back."],
};
function Review({ found, more, onDone, onClose, onBack, leaving, onStay }) {
    const app = useApp(), today = app.today, year = today.slice(0, 4);
    // Real work never gets mixed into the made-up semester.
    const [base] = useState(() => (app.state.sample ? emptyState(today) : app.state));
    const isCalendar = found.kind === "brightspace";
    const [kind, setKind] = useState(found.kind), [inYear, setInYear] = useState(), [saidYear, setSaidYear] = useState(false), [weekOne, setWeekOne] = useState();
    const labels = useMemo(() => (isCalendar ? [...new Set(found.items.map((i) => i.course ?? ""))] : [""]), []);
    const [guess] = useState(() => (isCalendar ? {} : classFor(found.text, base.courses)));
    const [name, setName] = useState(guess.name ?? "");
    // For each class named in the file: a class id, "new", "skip", "" for no class, or "ask" when it can't tell.
    const [picks, setPicks] = useState(() => Object.fromEntries(labels.map((l) => [l, isCalendar ? (l ? classInFile(l, found.items, base, today) : "") : guess.id ?? (guess.name || !base.courses.length ? "new" : "ask")])));
    const asking = picks[""] === "ask", madeIds = useRef({});
    const [ticks, setTicks] = useState({}), [edits, setEdits] = useState({});
    const [extra, setExtra] = useState([]), [editing, setEditing] = useState(null), [asides, setAsides] = useState(false);
    // The list as it would be with the new classes in it. It's only kept if they press the button.
    const { draft, ids } = useMemo(() => {
        let draft = base;
        const ids = {};
        for (const l of labels) {
            const title = isCalendar ? l : name.trim();
            if (picks[l] !== "new" || !title) {
                ids[l] = picks[l] === "new" ? "" : picks[l];
                continue;
            }
            const made = addCourse(draft, title, today, isCalendar ? [l] : []);
            ids[l] = madeIds.current[l] ??= made.course.id; // the same id every time this runs
            draft = { ...made.state, courses: made.state.courses.map((c) => (c.id === made.course.id ? { ...c, id: ids[l] } : c)) };
        }
        return { draft, ids };
    }, [picks, name]);
    const reading = useMemo(() => (isCalendar ? null : readText(found.text, { kind: kind, today, term: base.term, year: inYear, weekOne })), [kind, inYear, weekOne]);
    /** Everything was read again, so what was ticked or edited may not be there any more. */
    const startOver = () => { setTicks({}); setEdits({}); setExtra([]); };
    const lines = useMemo(() => {
        const course = ids[""] || null;
        const all = isCalendar ? fromBrightspace(found.items, (l) => ids[l ?? ""] || null) : fromReading(reading, course, kind, found.where);
        const edited = [...all, ...extra.map((x) => ({ ...x.made, items: x.made.items.map((i) => ({ ...i, course })) }))].map((c, i) => {
            const e = edits[`line-${i}`];
            if (!e)
                return c;
            const title = e.title ?? c.items[0].title;
            return { ...c, items: c.items.map((item) => ({ ...item, title, kind: e.title ? kindOf(title) : item.kind, course: e.course !== undefined ? e.course : item.course, due: c.items.length === 1 && e.due !== undefined ? e.due : item.due })) };
        });
        return reviewLines(draft, edited, today, isCalendar);
    }, [draft, ids, reading, extra, edits]);
    const picked = lines.map((l) => ({ ...l, ...ticks[l.id] }));
    const { counts } = useMemo(() => applyLines(draft, picked, today), [lines, ticks]);
    const course = draft.courses.find((c) => c.id === ids[""]), weights = (kind === "syllabus" && reading?.weights) || [];
    const hasGrades = !!course?.grades.categories.length, [wants, setWants] = useState(null), useWeights = !!course && weights.length > 1 && (wants ?? !hasGrades);
    const parts = [counts.added && `Add ${counts.added}`, counts.changed && `${counts.added ? "update" : "Update"} ${counts.changed}`, counts.removed && `${counts.added || counts.changed ? "remove" : "Remove"} ${counts.removed}`].filter(Boolean);
    const label = parts.join(", ") || (useWeights ? "Use the grade weights" : "Done");
    const confirm = () => {
        const say = [counts.added && `Added ${counts.added}`, counts.changed && `${counts.added ? "updated" : "Updated"} ${counts.changed}`, counts.removed && `${counts.added || counts.changed ? "removed" : "Removed"} ${counts.removed}`].filter(Boolean).join(", ") || (useWeights ? "Grade weights saved" : "Everything was already up to date");
        change((now) => {
            const start = now.sample ? base : now;
            let s = { ...start, courses: [...start.courses, ...draft.courses.filter((c) => !start.courses.some((x) => x.id === c.id))] };
            s.courses = s.courses.map((c) => {
                // Remember what Brightspace calls this class, so next time it needs no asking.
                const news = labels.filter((l) => l && ids[l] === c.id && !c.labels.includes(l));
                const grades = useWeights && c.id === course.id ? { ...c.grades, categories: weights.map((w) => ({ id: newId(), name: w.name, weight: w.percent, items: [], dropLowest: 0, byPoints: false, extra: w.extra })) } : c.grades;
                return news.length || grades !== c.grades ? { ...c, labels: [...c.labels, ...news], grades, updated: Date.now() } : c;
            });
            s = applyLines(s, picked, today).state;
            if (!isCalendar)
                return s;
            return { ...s, lastBrightspace: today, ignored: [...s.ignored.filter((x) => !labels.includes(x)), ...labels.filter((l) => l && picks[l] === "skip")] };
        }, say);
        onDone();
    };
    const tick = (id, more) => setTicks((t) => ({ ...t, [id]: { ...t[id], ...more } }));
    const unused = reading?.unused.filter((u) => !extra.some((x) => x.from.day === u.day && x.from.quote === u.quote)) ?? [];
    const place = (u) => {
        const title = nameFor(u.quote, today);
        setEditing(`line-${(isCalendar ? 0 : reading.found.length) + extra.length}`);
        setExtra([...extra, { from: u, made: { sure: true, checks: [], items: [{ title, kind: kindOf(title), course: null, due: u.day, from: kind, where: found.where, quote: u.quote }] } }]);
    };
    const showUnused = (list) => h("ul", { class: "unused" }, list.map((u, i) => h("li", { key: i },
        h("b", null, u.day ? sayDay(u.day, year) : "No date"),
        h("blockquote", null, u.quote),
        h("button", { onClick: () => place(u) }, "Add it"))));
    return (h(Dialog, { title: found.where ?? `Pasted ${kind}`, wide: true, hold: true, onClose: onClose, foot: leaving
            ? h(Fragment, null,
                h("span", null, "Leave without adding these?"),
                h("button", { onClick: onStay }, "Stay"),
                h("button", { class: "danger", onClick: onClose }, "Leave"))
            : h(Fragment, null,
                h("button", { onClick: onBack }, "Back"),
                h("button", { class: "strong", disabled: asking, onClick: confirm },
                    label,
                    more > 0 && `, then read the next ${more === 1 ? "file" : `of ${more}`}`)) },
        app.state.sample && h("p", { class: "notice" },
            h("span", null, "Adding this clears the made-up semester, and anything you put in it.")),
        isCalendar ? h(ClassPicker, { labels: labels, picks: picks, state: base, today: today, found: found.items, onPick: (l, v) => setPicks({ ...picks, [l]: v }) }) : (h("div", { class: "grid" },
            h(Field, { label: "Class" },
                h(ClassSelect, { courses: base.courses, value: picks[""], more: [["new", "New class"], ...(asking ? [["ask", "Pick one"]] : [])], onPick: (v) => setPicks({ "": v }) })),
            picks[""] === "new" && h(Field, { label: "Its name" },
                h("input", { type: "text", value: name, placeholder: "ME 310 Thermodynamics", onChange: (e) => setName(e.currentTarget.value) })),
            h("div", { class: "field" },
                h("span", null, "This is"),
                h(Choice, { label: "This is", value: kind, options: [["syllabus", "A syllabus"], ["email", "An email"]], onPick: (k) => { setKind(k); startOver(); } })),
            (kind === "syllabus") && h(Field, { label: "Dates are in" },
                h("select", { value: inYear ?? "", onChange: (e) => { setInYear(e.currentTarget.value ? +e.currentTarget.value : undefined); setSaidYear(true); setWeekOne(undefined); startOver(); } },
                    h("option", { value: "" }, "Work it out"),
                    [-2, -1, 0, 1].map((n) => +base.term.start.slice(0, 4) + n).map((y) => h("option", { key: y, value: y }, y)))),
            reading?.weekOne && h("div", { class: "field" },
                h("span", null, "Week 1 is the week of"),
                h(DayInput, { label: "Week 1 is the week of", value: reading.weekOne, onPick: (d) => { if (d) {
                        setWeekOne(d);
                        startOver();
                    } } })))),
        reading?.weekOne && h("p", { class: "notice" },
            h("span", null, "Some of this only gives a week number, so those dates are counted from the week above. Check that it's right. If there's a break week it doesn't mention, dates after it could be a week early.")),
        asking && h("p", { class: "notice bad" },
            h("span", null, "Which class is this from? Pick it above, so it changes the right one.")),
        reading?.warning && !saidYear && h("p", { class: "notice bad" },
            h("span", null, reading.warning)),
        !lines.length && isCalendar && h("p", { class: "empty" }, found.items.length ? "Every class in this file is set to Leave out." : "Nothing in this file has a deadline yet."),
        !lines.length && !isCalendar && h("p", { class: "empty" },
            "No deadlines found in this. ",
            unused.length ? "It did see something, listed below." : "If it has some, try pasting just the schedule."),
        isCalendar && found.opensOnly > 0 && h("p", { class: "grey" },
            "Left out ",
            plural(found.opensOnly, "thing"),
            " that only ",
            found.opensOnly === 1 ? "says when it opens" : "say when they open",
            "."),
        Object.keys(GROUPS).map((g) => {
            const mine = picked.filter((l) => l.group === g), [title, about] = GROUPS[g];
            if (!mine.length)
                return null;
            const classOf = (l) => (l.group === "different" ? draft.tasks.find((t) => t.id === l.changes.find((c) => c.what !== "same")?.task)?.course : isCalendar ? l.items[0].course : null);
            const list = h("ul", { class: "lines" }, mine.map((l) => h(LineView, { key: l.id, line: l, year: year, course: draft.courses.find((c) => c.id === classOf(l)), classes: isCalendar ? draft.courses : [], edit: edits[l.id], isOpen: editing === l.id, onTick: (more) => tick(l.id, more), onEdit: (e) => { setEdits({ ...edits, [l.id]: { ...edits[l.id], ...e } }); if (l.group === "past" || l.group === "unsure")
                    tick(l.id, { on: true }); }, onOpen: () => setEditing(editing === l.id ? null : l.id) })));
            if (g === "same" || g === "ignored")
                return h("details", { key: g },
                    h("summary", null,
                        title,
                        " (",
                        mine.length,
                        ")"),
                    about && h("p", { class: "grey" }, about),
                    list);
            const all = mine.every((l) => l.on);
            return h("section", { key: g, class: `group ${g}` },
                h("h3", null,
                    title,
                    " (",
                    mine.length,
                    ")",
                    mine.length > 1 && h("button", { class: "link", onClick: () => setTicks({ ...ticks, ...Object.fromEntries(mine.map((l) => [l.id, { ...ticks[l.id], on: !all }])) }) }, all ? "Untick all" : "Tick all")),
                about && h("p", { class: "grey" }, about),
                list);
        }),
        weights.length > 1 && h("section", { class: "group" },
            h("h3", null, "Grade weights"),
            h("label", { class: "check" },
                h("input", { type: "checkbox", checked: useWeights, disabled: !course, onChange: (e) => setWants(e.currentTarget.checked) }),
                h("span", null, course ? `Use these in the grade calculator${hasGrades ? ", in place of what's there now" : ""}` : "Pick a class above to use these in the grade calculator")),
            h("p", { class: "weights" }, weights.map((w) => h("span", { key: w.name },
                w.name,
                " ",
                h("b", null,
                    w.percent,
                    "%"))))),
        unused.some((u) => !u.aside) && h("section", { class: "group" },
            h("h3", null, "What it couldn't place"),
            h("p", { class: "grey" }, "Have a look, in case one of them matters."),
            showUnused(unused.filter((u) => !u.aside))),
        unused.some((u) => u.aside) && h("section", { class: "group" },
            h("button", { class: "link", "aria-expanded": asides, onClick: () => setAsides(!asides) },
                asides ? "Hide" : "Show",
                " ",
                plural(unused.filter((u) => u.aside).length, "date"),
                " it skipped, like class days and days off"),
            asides && showUnused(unused.filter((u) => u.aside)))));
}
function ClassPicker({ labels, picks, state, today, found, onPick }) {
    const isNumber = (l) => /^Class \d+$/.test(l), mine = (l) => found.filter((i) => (i.course ?? "") === l);
    const about = (l) => `${plural(mine(l).length, "item")}${l && isOldClass(l, found, state, today) ? ", all from before this term" : isNumber(l) ? `, like ${mine(l).slice(0, 3).map((i) => i.title).join(", ")}` : ""}`;
    if (!labels.length)
        return null;
    return (h("section", { class: "group" },
        h("h3", null, "Classes in this file"),
        labels.some(isNumber) && h("p", { class: "grey" }, "This file has numbers in place of class names. You can rename them afterwards on the Classes screen, and it'll remember."),
        h("ul", { class: "mapping" }, labels.map((l) => (h("li", { key: l },
            h("span", null,
                l || "No class given",
                " ",
                h("small", null, about(l))),
            h(ClassSelect, { label: `Class for ${l || "items with no class"}`, courses: state.courses, value: picks[l], none: l ? null : "No class", more: [...(l ? [["new", "Add as a new class"]] : []), ["skip", "Leave out"]], onPick: (v) => onPick(l, v) })))))));
}
function LineView({ line, year, course, classes, edit, isOpen, onTick, onEdit, onOpen }) {
    const item = line.items[0], main = line.changes.find((c) => c.what !== "same") ?? line.changes[0], many = line.items.length;
    const says = (w) => (w ? sayWhen(w, year) : "no date"), canEdit = line.group !== "gone" && line.group !== "same";
    return (h("li", { class: line.on ? "" : "off" },
        h("label", { class: "check" },
            h("input", { type: "checkbox", checked: line.on, disabled: line.group === "same", onChange: (e) => onTick({ on: e.currentTarget.checked }) }),
            h("span", null,
                h("b", null, item.title),
                h("span", { class: "due" }, many > 1 ? `${many} times, ${sayDay(line.items[0].due.slice(0, 10), year)} to ${sayDay(line.items.at(-1).due.slice(0, 10), year)}` : line.group === "different" ? "" : item.due ? sayWhen(item.due, year) : "No due date yet"))),
        h("div", { class: "detail" },
            h(ClassTag, { course: course }),
            line.group === "different" && (main.what === "dated" ? h("p", null,
                "It had no date. This says ",
                h("b", null, says(item.due)),
                ".") : h(Fragment, null,
                h("p", null,
                    "Your list says ",
                    h("b", null, says(main.before)),
                    ". ",
                    FROM[item.from],
                    " ",
                    main.what === "moved" ? "now says" : "says",
                    " ",
                    h("b", null, says(item.due)),
                    "."),
                h(Choice, { label: `Date for ${item.title}`, value: line.answer, options: [["new", "Use the new date"], ["old", "Keep mine"], ["flag", "Decide later"]], onPick: (answer) => onTick({ answer, on: true }) }))),
            line.checks.map((c) => h("p", { class: item.from === "brightspace" ? "grey" : "bad", key: c }, c)),
            item.quote && line.group !== "same" && h("blockquote", null, item.quote),
            isOpen && h("div", { class: "edit" },
                h("input", { type: "text", "aria-label": "Name", value: edit?.title ?? item.title, onChange: (e) => onEdit({ title: e.currentTarget.value.trim() || item.title }) }),
                many === 1 && h(WhenInput, { value: item.due, onPick: (due) => onEdit({ due }) }),
                classes.length > 0 && h(ClassSelect, { courses: classes, value: item.course ?? "", onPick: (v) => onEdit({ course: v || null }) })),
            canEdit && h("button", { class: "link", "aria-expanded": isOpen, "aria-label": isOpen ? undefined : `Edit ${item.title}`, onClick: onOpen }, isOpen ? "Finished" : "Edit"))));
}
