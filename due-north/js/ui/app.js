// The frame around the screens: the bar at the bottom, messages, and the windows that can open from anywhere.
import { h, Fragment, render, useEffect, useState } from "../../vendor/preact.js";
import { emptyState } from "../state.js";
import { AddSheet } from "./add.js";
import { CheckSheet } from "./check.js";
import { ExamsScreen } from "./exams.js";
import { GradesScreen } from "./grades.js";
import { HomeScreen } from "./home.js";
import { UpdateBar, watchForUpdates } from "./install.js";
import { Icon, Message, colourOf } from "./parts.js";
import { SettingsScreen } from "./settings.js";
import { Setup } from "./setup.js";
import { change, useApp } from "./store.js";
import { TaskSheet } from "./task.js";
import { WorkloadScreen } from "./workload.js";
const SCREENS = { home: HomeScreen, workload: WorkloadScreen, exams: ExamsScreen, grades: GradesScreen, settings: SettingsScreen, setup: Setup };
const TABS = [["home", "Home", "house"], ["workload", "Workload", "mountains"], ["exams", "Exams", "graduation-cap"], ["grades", "Grades", "exam"]];
/** The address says where you are: "#grades/abc" is the Grades screen, opened on class abc. So Back works like it should. */
const place = () => {
    const [name, id] = location.hash.slice(1).split("/");
    return { screen: name in SCREENS ? name : "home", id: id || null };
};
function App() {
    const { canSave, state, today } = useApp();
    const [{ screen, id }, setPlace] = useState(place), [task, setTask] = useState(null);
    const [adding, setAdding] = useState(null), [checking, setChecking] = useState(false);
    const open = { task: setTask, add: (what = {}) => setAdding(what), check: () => setChecking(true) };
    useEffect(() => {
        const go = () => { setPlace(place()); scrollTo(0, 0); };
        const over = (e) => { if (e.dataTransfer?.types.includes("Files"))
            e.preventDefault(); };
        const drop = (e) => { if (e.dataTransfer?.files.length) {
            e.preventDefault();
            setAdding({ files: [...e.dataTransfer.files] });
        } };
        addEventListener("hashchange", go);
        addEventListener("dragover", over);
        addEventListener("drop", drop);
        return () => { removeEventListener("hashchange", go); removeEventListener("dragover", over); removeEventListener("drop", drop); };
    }, []);
    const Screen = SCREENS[screen], title = TABS.find(([key]) => key === screen)?.[1] ?? (screen === "settings" ? "Settings" : "Set up"), isEmpty = !state.courses.length && !state.tasks.length;
    const isBare = screen === "setup" || (screen === "home" && isEmpty); // the first run has its own buttons, and nothing else to look at yet
    useEffect(() => { document.title = screen === "home" ? "Due North" : `${title} · Due North`; document.documentElement.dataset.screen = screen; }, [screen]);
    useEffect(tintTop);
    return (h(Fragment, null,
        !isBare && (h("nav", { "aria-label": "Screens" },
            h("a", { class: "brand", href: "#home" },
                h("img", { src: "icons/icon.svg", alt: "", width: "40", height: "40" }),
                "Due North"),
            TABS.map(([key, name, icon]) => h("a", { key: key, class: `tab to-${key}`, href: `#${key}`, "aria-current": key === screen ? "page" : undefined },
                h("i", null,
                    h(Icon, { name: key === screen ? icon : `${icon}-bold` })),
                name)),
            h("button", { class: "add", onClick: () => open.add() },
                h("i", null,
                    h(Icon, { name: "plus-bold" })),
                "Add"),
            state.courses.length > 0 && h("div", { class: "mine" },
                h("h2", null, "Classes"),
                state.courses.map((c) => h("a", { key: c.id, class: "class", style: colourOf(c), href: `#home/${c.id}`, "aria-current": screen === "home" && id === c.id ? "page" : undefined }, c.short))),
            h("a", { class: "tab to-settings", href: "#settings", "aria-current": screen === "settings" ? "page" : undefined },
                h("i", null,
                    h(Icon, { name: screen === "settings" ? "gear-six" : "gear-six-bold" })),
                "Settings"))),
        h("main", { class: isBare ? "bare" : "" },
            state.sample && h("p", { class: "sample" },
                h("span", null, "This is a sample semester."),
                " ",
                h("button", { onClick: () => { change(() => emptyState(today), "Sample cleared"); location.hash = "setup"; } }, "Start my own")),
            h(UpdateBar, null),
            !canSave && h("p", { class: "notice bad" },
                h("span", null, "This browser isn't saving anything, maybe because it's in private mode. Whatever you add will be gone when you close it.")),
            h(Screen, { key: screen, open: open, id: id })),
        task && h(TaskSheet, { key: task, id: task, onClose: () => setTask(null) }),
        adding && h(AddSheet, { ...adding, onClose: () => setAdding(null) }),
        checking && h(CheckSheet, { open: open, onClose: () => setChecking(false) }),
        h(Message, null)));
}
/** The strip behind the phone's clock takes the colour of whatever is at the top of the screen. */
function tintTop() {
    const top = document.querySelector(".sample, .scene") ?? document.body;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", getComputedStyle(top).backgroundColor);
}
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", tintTop);
const root = document.getElementById("app");
root.textContent = "";
render(h(App, null), root);
watchForUpdates();
