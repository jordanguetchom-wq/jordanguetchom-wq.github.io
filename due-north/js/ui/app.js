// The frame around the screens: navigation, messages, and the dialogs that can open from anywhere.
import { h, Fragment, render, useEffect, useState } from "../../vendor/preact.js";
import { AddSheet } from "./add.js";
import { CheckSheet } from "./check.js";
import { ClassesScreen } from "./classes.js";
import { DueScreen } from "./due.js";
import { ExamsScreen } from "./exams.js";
import { GradesScreen } from "./grades.js";
import { UpdateBar, watchForUpdates } from "./install.js";
import { hush, useApp } from "./store.js";
import { TaskSheet } from "./task.js";
import { WeeksScreen } from "./weeks.js";
const SCREENS = { due: ["Due", DueScreen], weeks: ["Weeks", WeeksScreen], exams: ["Exams", ExamsScreen], grades: ["Grades", GradesScreen], classes: ["Classes", ClassesScreen] };
const fromAddress = () => { const name = location.hash.slice(1); return name in SCREENS ? name : "due"; };
function App() {
    const { toast, canSave, state } = useApp();
    const [screen, setScreen] = useState(fromAddress), [task, setTask] = useState(null);
    const [adding, setAdding] = useState(null), [checking, setChecking] = useState(false);
    const open = { task: setTask, add: (files = []) => setAdding(files), check: () => setChecking(true) };
    useEffect(() => {
        const go = () => { setScreen(fromAddress()); scrollTo(0, 0); };
        const over = (e) => { if (e.dataTransfer?.types.includes("Files"))
            e.preventDefault(); };
        const drop = (e) => { if (e.dataTransfer?.files.length) {
            e.preventDefault();
            setAdding([...e.dataTransfer.files]);
        } };
        addEventListener("hashchange", go);
        addEventListener("dragover", over);
        addEventListener("drop", drop);
        return () => { removeEventListener("hashchange", go); removeEventListener("dragover", over); removeEventListener("drop", drop); };
    }, []);
    const [title, Screen] = SCREENS[screen];
    useEffect(() => { document.title = screen === "due" ? "Due North" : `${title} · Due North`; }, [screen]);
    return (h(Fragment, null,
        h("nav", { "aria-label": "Screens" },
            h("a", { class: "name", href: "#due" }, "Due North"),
            Object.keys(SCREENS).map((key) => h("a", { key: key, href: `#${key}`, "aria-current": key === screen ? "page" : undefined }, SCREENS[key][0]))),
        h("main", null,
            h(UpdateBar, null),
            !canSave && h("p", { class: "notice bad" }, "This browser isn't saving anything, maybe because it's in private mode. Whatever you add will be gone when you close it."),
            state.sample && screen !== "classes" && h("p", { class: "notice" },
                h("span", null, "You're in a made-up semester"),
                " ",
                h("a", { href: "#classes" }, "Clear it")),
            h(Screen, { open: open })),
        task && h(TaskSheet, { key: task, id: task, onClose: () => setTask(null) }),
        adding && h(AddSheet, { files: adding, onClose: () => setAdding(null) }),
        checking && h(CheckSheet, { open: open, onClose: () => setChecking(false) }),
        h("div", { class: "toast", role: "status" }, toast && h("p", null,
            h("span", null, toast.text),
            toast.undo && h("button", { onClick: toast.undo }, "Undo"),
            h("button", { "aria-label": "Dismiss", onClick: hush }, "\u00D7")))));
}
const root = document.getElementById("app");
root.textContent = "";
render(h(App, null), root);
watchForUpdates();
