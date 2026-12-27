// The frame around the screens: the bar at the bottom, messages, and the windows that can open from anywhere.

import { h, Fragment, render, useEffect, useState } from "../../vendor/preact.js";
import { emptyState, patch } from "../state.js";
import type { Kind } from "../types.js";
import { AddSheet, type AddView } from "./add.js";
import { CheckSheet } from "./check.js";
import { ExamsScreen } from "./exams.js";
import { fileSaved } from "./files.js";
import { GradesScreen } from "./grades.js";
import { HomeScreen } from "./home.js";
import type { IconName } from "./icons.js";
import { UpdateBar, watchForUpdates } from "./install.js";
import { Icon, Message, colourOf, plural } from "./parts.js";
import { goBack, phone, setReminders, tint, type News } from "./phone.js";
import { SettingsScreen } from "./settings.js";
import { Setup } from "./setup.js";
import { change, current, redraw, show, useApp } from "./store.js";
import { TaskSheet } from "./task.js";
import { WorkloadScreen } from "./workload.js";

const SCREENS = { home: HomeScreen, workload: WorkloadScreen, exams: ExamsScreen, grades: GradesScreen, settings: SettingsScreen, setup: Setup };
type ScreenName = keyof typeof SCREENS;
const TABS: [ScreenName, string, IconName][] = [["home", "Home", "house"], ["workload", "Workload", "mountains"], ["exams", "Exams", "graduation-cap"], ["grades", "Grades", "exam"]];

/** The address says where you are: "#grades/abc" is the Grades screen, opened on class abc. So Back works like it should. */
const place = (): { screen: ScreenName; id: string | null } => {
  const [name, id] = location.hash.slice(1).split("/");
  return { screen: name in SCREENS ? (name as ScreenName) : "home", id: id || null };
};

export interface AddWhat { files?: File[]; /** Already pasted, or shared from another app. */ text?: string; view?: AddView; kind?: Kind; course?: string | null }
/** What a screen can ask the frame to open. */
export interface Open { task: (id: string) => void; add: (what?: AddWhat) => void; check: () => void }

function App() {
  const { canSave, state, today } = useApp();
  const [{ screen, id }, setPlace] = useState(place), [task, setTask] = useState<string | null>(null);
  const [adding, setAdding] = useState<AddWhat | null>(null), [checking, setChecking] = useState(false);
  const open: Open = { task: setTask, add: (what = {}) => setAdding(what), check: () => setChecking(true) };

  useEffect(() => {
    const go = () => { setPlace(place()); scrollTo(0, 0); };
    const over = (e: DragEvent) => { if (e.dataTransfer?.types.includes("Files")) e.preventDefault(); };
    const drop = (e: DragEvent) => { if (e.dataTransfer?.files.length) { e.preventDefault(); setAdding({ files: [...e.dataTransfer.files] }); } };
    addEventListener("hashchange", go); addEventListener("dragover", over); addEventListener("drop", drop);
    return () => { removeEventListener("hashchange", go); removeEventListener("dragover", over); removeEventListener("drop", drop); };
  }, []);

  // What happened outside the screens: a reminder was pressed, or another app shared something.
  useEffect(() => {
    if (!phone) return;
    const hear = async () => {
      const news = JSON.parse(phone!.news()) as News, tasks = current().tasks.filter((t) => news.done.includes(t.id) && !t.done);
      if (tasks.length) change((s) => ({ ...s, tasks: tasks.reduce((list, t) => patch(list, t.id, { done: Date.now() }), s.tasks) }), `Done: ${tasks.length > 1 ? plural(tasks.length, "thing") : tasks[0].title}`);
      if (news.answered) { if (location.hash === "#setup/reminders") location.hash = "home"; if (phone!.reminders() === "on") show("Reminders are on"); }
      if (news.saved !== undefined) fileSaved(news.saved);
      if (news.open) go(news.open);
      if (news.text) setAdding({ text: news.text });
      const files = await Promise.all(news.files.map(async (f) => { const answer = await fetch(f.url); return answer.ok ? new File([await answer.blob()], f.name) : null; }));
      if (files.includes(null)) show("That file didn't open. Save it to your phone first, then add it from there.");
      if (files.some((f) => f)) setAdding({ files: files.filter((f) => f !== null) });
      redraw(); // whether reminders are allowed may have changed too
    };
    const go = (where: string) => {
      const [name, id] = where.split("/");
      setAdding(null); setChecking(false); setTask(name === "task" && current().tasks.some((t) => t.id === id) ? id : null);
      location.hash = name in SCREENS ? name : "home";
      if (name === "check") setChecking(true);
      if (name === "day") setTimeout(() => document.getElementById(`day-${id}`)?.scrollIntoView(), 150);
    };
    window.dueNorthNews = () => { void hear(); };
    window.dueNorthBack = goBack;
    void hear();
  }, []);
  useEffect(() => setReminders(state), [state, today]);

  const Screen = SCREENS[screen], title = TABS.find(([key]) => key === screen)?.[1] ?? (screen === "settings" ? "Settings" : "Set up"), isEmpty = !state.courses.length && !state.tasks.length;
  const isBare = screen === "setup" || (screen === "home" && isEmpty); // the first run has its own buttons, and nothing else to look at yet
  useEffect(() => { document.title = screen === "home" ? "Due North" : `${title} · Due North`; document.documentElement.dataset.screen = screen; }, [screen]);
  useEffect(tint);
  return (
    <>
      {!isBare && (
        <nav aria-label="Screens">
          <a class="brand" href="#home"><img src="icons/icon.svg" alt="" width="40" height="40" />Due North</a>
          {TABS.map(([key, name, icon]) => <a key={key} class={`tab to-${key}`} href={`#${key}`} aria-current={key === screen ? "page" : undefined}><i><Icon name={key === screen ? icon : `${icon}-bold` as IconName} /></i><span>{name}</span></a>)}
          <button class="add" onClick={() => open.add()}><i><Icon name="plus-bold" /></i><span>Add</span></button>
          {state.courses.length > 0 && <div class="mine"><h2>Classes</h2>{state.courses.map((c) => <a key={c.id} class="class" style={colourOf(c)} href={`#home/${c.id}`} aria-current={screen === "home" && id === c.id ? "page" : undefined}>{c.short}</a>)}</div>}
          <a class="tab to-settings" href="#settings" aria-current={screen === "settings" ? "page" : undefined}><i><Icon name={screen === "settings" ? "gear-six" : "gear-six-bold"} /></i><span>Settings</span></a>
        </nav>
      )}
      <main class={isBare ? "bare" : ""}>
        {state.sample && <p class="sample"><span>This is a sample semester.</span> <button onClick={() => { change(() => emptyState(today), "Sample cleared"); location.hash = "setup"; }}>Start my own</button></p>}
        <UpdateBar />
        {!canSave && <p class="notice bad"><span>{phone ? "Your phone is out of space, so nothing new is being saved. Clear some, then change anything here to try again." : "This browser isn't saving anything, maybe because it's in private mode. Whatever you add will be gone when you close it."}</span></p>}
        <Screen key={screen} open={open} id={id} />
      </main>
      {task && <TaskSheet key={task} id={task} onClose={() => setTask(null)} />}
      {adding && <AddSheet {...adding} onClose={() => setAdding(null)} />}
      {checking && <CheckSheet open={open} onClose={() => setChecking(false)} />}
      <Message />
    </>
  );
}

const root = document.getElementById("app")!;
root.textContent = "";
render(<App />, root);
watchForUpdates();
