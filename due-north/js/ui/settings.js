// The Settings screen: your classes, the semester dates, reminders and backups.
import { h, useState } from "../../vendor/preact.js";
import { toCalendar } from "../calendarOut.js";
import { sayShort } from "../days.js";
import { dueOf } from "../match.js";
import { addCourse, emptyState, fromBackup, merge, patch, removeCourse, toBackup } from "../state.js";
import { DayInput, Dialog, Field, Fold, Icon, Top, plural } from "./parts.js";
import { InstallTip, canInstall } from "./install.js";
import { phone } from "./phone.js";
import { ReminderSettings } from "./reminders.js";
import { saveFile } from "./files.js";
import { change, useApp } from "./store.js";
export function SettingsScreen({ open }) {
    const { state, today } = useApp(), [name, setName] = useState(""), [editing, setEditing] = useState(null), [reminders, setReminders] = useState(false);
    const [backup, setBackup] = useState(null), [problem, setProblem] = useState(""), [clearing, setClearing] = useState(false);
    const add = () => { if (name.trim()) {
        change((s) => addCourse(s, name, today).state, `Added ${name.trim()}`);
        setName("");
    } };
    const setTerm = (more) => { const term = { ...state.term, ...more }; if (term.start < term.end)
        change((s) => ({ ...s, term })); };
    const load = async (file) => { if (!file)
        return; setProblem(""); try {
        setBackup(fromBackup(await file.text(), today));
    }
    catch (e) {
        setProblem(e.message);
    } };
    const editee = state.courses.find((c) => c.id === editing);
    return (h("div", { class: "settings" },
        h(Top, { title: "Settings" }),
        h("section", { class: "group" },
            h("h2", null, "Your classes"),
            state.courses.length > 0 && h("ul", { class: "rows" }, state.courses.map((c) => (h("li", { key: c.id, class: "row" },
                h("button", { class: "open", onClick: () => setEditing(c.id), "aria-label": `Edit ${c.name}` },
                    h("b", { class: "title words" }, c.name),
                    h(Icon, { name: "caret-right-bold" })))))),
            h("form", { class: "pair", onSubmit: (e) => { e.preventDefault(); add(); } },
                h("input", { type: "text", "aria-label": "New class", placeholder: "Add a class", value: name, onInput: (e) => setName(e.currentTarget.value) }),
                h("button", { disabled: !name.trim() }, "Add")),
            state.courses.length > 0 && h("p", null,
                h("button", { onClick: open.check }, "Do a check-up of every class"))),
        h("section", { class: "folds" },
            h(Fold, { title: "Reminders", value: phone && (phone.reminders() === "on" ? "On" : "Off") },
                phone ? h(ReminderSettings, null) : h("p", null, "A website can't buzz your phone while it's closed. Your phone's calendar can, so send your due dates there."),
                h("p", null,
                    h("button", { disabled: !state.tasks.some((t) => !t.done && dueOf(t)), onClick: () => setReminders(true) }, "Send to my calendar"))),
            h(Fold, { title: "Semester", value: `${sayShort(state.term.start)} – ${sayShort(state.term.end)}` },
                h("div", { class: "grid" },
                    h("div", { class: "field" },
                        h("span", null, "First day"),
                        h(DayInput, { label: "First day of classes", value: state.term.start, onPick: (d) => d && setTerm({ start: d }) })),
                    h("div", { class: "field" },
                        h("span", null, "Last day"),
                        h(DayInput, { label: "Last day of classes", value: state.term.end, onPick: (d) => d && setTerm({ end: d }) }))),
                h("p", { class: "grey" }, "\"Week 5\" and dates with no year are worked out from these.")),
            h(Fold, { title: "Backup", value: state.lastBackup ? sayShort(state.lastBackup) : "None yet", open: !!problem },
                h("p", null,
                    "Everything is kept ",
                    phone ? "on this phone, and in its Google backup if you have that on" : "in this browser, on this device",
                    ". A backup file keeps it safe and moves it to your other devices."),
                h("p", { class: "buttons" },
                    h("button", { onClick: async () => { if (await saveFile(`due-north-backup-${today}.json`, toBackup(state, today), "application/json"))
                            change((s) => ({ ...s, lastBackup: today })); } }, "Save a backup"),
                    h("label", { class: "button" },
                        "Open a backup",
                        h("input", { type: "file", onChange: (e) => { void load(e.currentTarget.files?.[0]); e.currentTarget.value = ""; } }))),
                problem && h("p", { class: "notice urgent", role: "alert" },
                    h("span", null, problem))),
            !phone && canInstall() && h(Fold, { title: "Put it on your home screen" },
                h(InstallTip, { always: true })),
            h(Fold, { title: "Start over" },
                h("p", null, "For a new term, or to hand this device to someone else."),
                clearing ? h("p", { class: "buttons" },
                    h("span", null,
                        "Delete all ",
                        plural(state.courses.length, "class", "classes"),
                        " and ",
                        plural(state.tasks.length, "task"),
                        "?"),
                    h("button", { onClick: () => setClearing(false) }, "Keep them"),
                    h("button", { class: "danger", onClick: () => { change(() => emptyState(today), "Everything deleted"); setClearing(false); } }, "Delete everything"))
                    : h("p", null,
                        h("button", { disabled: !state.courses.length && !state.tasks.length, onClick: () => setClearing(true) }, "Delete everything")))),
        editee && h(CourseSheet, { key: editee.id, course: editee, count: state.tasks.filter((t) => t.course === editee.id).length, onClose: () => setEditing(null) }),
        reminders && h(Reminders, { state: state, onClose: () => setReminders(false) }),
        backup && (h(Dialog, { title: "Open a backup", onClose: () => setBackup(null) },
            h("p", null,
                "It holds ",
                plural(backup.courses.length, "class", "classes"),
                " and ",
                plural(backup.tasks.length, "task"),
                ". What should happen to what's here now?"),
            h("p", { class: "buttons" },
                h("button", { class: "strong", onClick: () => { change((s) => merge(s, backup), "Backup combined"); setBackup(null); } }, "Combine the two"),
                h("button", { onClick: () => { change(() => backup, "Backup opened"); setBackup(null); } }, "Replace what's here")),
            h("p", { class: "grey" }, "Combining keeps the newest version of each thing, so it's right for keeping a phone and a laptop in step.")))));
}
function CourseSheet({ course, count, onClose }) {
    const [removing, setRemoving] = useState(false), edit = (more) => change((s) => ({ ...s, courses: patch(s.courses, course.id, more) }));
    const remove = (keep) => { change((s) => removeCourse(s, course.id, keep), `Removed ${course.name}`); onClose(); };
    return (h(Dialog, { title: course.name, onClose: onClose },
        h(Field, { label: "Name" },
            h("input", { type: "text", value: course.name, onChange: (e) => edit({ name: e.currentTarget.value.trim() || course.name }) })),
        h(Field, { label: "Short name", hint: "Shown on the list, and what you can type in the box." },
            h("input", { type: "text", maxLength: 20, value: course.short, onChange: (e) => edit({ short: e.currentTarget.value.trim() || course.short }) })),
        removing ? h("div", { class: "notice urgent stack" },
            h("p", null, count ? `It has ${plural(count, "task")}. Remove those too?` : `Remove ${course.name}?`),
            h("p", { class: "buttons" },
                count > 0 && h("button", { onClick: () => remove(true) }, "Keep the tasks"),
                h("button", { class: "danger", onClick: () => remove(false) }, count ? "Remove everything" : "Remove it"),
                h("button", { onClick: () => setRemoving(false) }, "Cancel")))
            : h("p", null,
                h("button", { onClick: () => setRemoving(true) }, "Remove this class"))));
}
function Reminders({ state, onClose }) {
    const [on, setOn] = useState({ dayBefore: true, hoursBefore: 3, study: state.plans.length > 0 });
    return (h(Dialog, { title: "Send to my calendar", onClose: onClose, foot: h("button", { class: "strong", onClick: () => { void saveFile("due-north.ics", toCalendar(state, on), "text/calendar"); } }, "Save the calendar file") },
        h("label", { class: "check" },
            h("input", { type: "checkbox", checked: on.dayBefore, onChange: (e) => setOn({ ...on, dayBefore: e.currentTarget.checked }) }),
            h("span", null, "Remind me the day before")),
        h(Field, { label: "And on the day" },
            h("select", { value: on.hoursBefore, onChange: (e) => setOn({ ...on, hoursBefore: +e.currentTarget.value }) },
                h("option", { value: 0 }, "No reminder"),
                [1, 2, 3, 6].map((n) => h("option", { key: n, value: n },
                    plural(n, "hour"),
                    " before")))),
        state.plans.length > 0 && h("label", { class: "check" },
            h("input", { type: "checkbox", checked: on.study, onChange: (e) => setOn({ ...on, study: e.currentTarget.checked }) }),
            h("span", null, "Include study sessions")),
        h("h3", null, "Then open the file"),
        h("p", null,
            h("b", null, "iPhone:"),
            " choose Add All. If you don't see that, email the file to yourself and open it from Mail."),
        h("p", null,
            h("b", null, "Google Calendar:"),
            " on a computer, go to calendar.google.com, then Settings, then Import. It uses its own reminder times, so set those there too."),
        h("p", { class: "grey" }, "Put them in a calendar of their own. When things change, you can empty it and add a new file.")));
}
