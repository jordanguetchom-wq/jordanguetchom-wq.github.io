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

const SCREENS = { due: ["Due", DueScreen], weeks: ["Weeks", WeeksScreen], exams: ["Exams", ExamsScreen], grades: ["Grades", GradesScreen], classes: ["Classes", ClassesScreen] } as const;
export type ScreenName = keyof typeof SCREENS;
const fromAddress = (): ScreenName => { const name = location.hash.slice(1); return name in SCREENS ? (name as ScreenName) : "due"; };

/** What a screen can ask the frame to open. */
export interface Open { task: (id: string) => void; add: (files?: File[]) => void; check: () => void }

function App() {
  const { toast, canSave, state } = useApp();
  const [screen, setScreen] = useState(fromAddress), [task, setTask] = useState<string | null>(null);
  const [adding, setAdding] = useState<File[] | null>(null), [checking, setChecking] = useState(false);
  const open: Open = { task: setTask, add: (files = []) => setAdding(files), check: () => setChecking(true) };

  useEffect(() => {
    const go = () => { setScreen(fromAddress()); scrollTo(0, 0); };
    const over = (e: DragEvent) => { if (e.dataTransfer?.types.includes("Files")) e.preventDefault(); };
    const drop = (e: DragEvent) => { if (e.dataTransfer?.files.length) { e.preventDefault(); setAdding([...e.dataTransfer.files]); } };
    addEventListener("hashchange", go); addEventListener("dragover", over); addEventListener("drop", drop);
    return () => { removeEventListener("hashchange", go); removeEventListener("dragover", over); removeEventListener("drop", drop); };
  }, []);

  const [title, Screen] = SCREENS[screen];
  useEffect(() => { document.title = screen === "due" ? "Due North" : `${title} · Due North`; }, [screen]);
  return (
    <>
      <nav aria-label="Screens">
        <a class="name" href="#due">Due North</a>
        {(Object.keys(SCREENS) as ScreenName[]).map((key) => <a key={key} href={`#${key}`} aria-current={key === screen ? "page" : undefined}>{SCREENS[key][0]}</a>)}
      </nav>
      <main>
        <UpdateBar />
        {!canSave && <p class="notice bad">This browser isn't saving anything, maybe because it's in private mode. Whatever you add will be gone when you close it.</p>}
        {state.sample && screen !== "classes" && <p class="notice"><span>You're in a made-up semester</span> <a href="#classes">Clear it</a></p>}
        <Screen open={open} />
      </main>
      {task && <TaskSheet key={task} id={task} onClose={() => setTask(null)} />}
      {adding && <AddSheet files={adding} onClose={() => setAdding(null)} />}
      {checking && <CheckSheet open={open} onClose={() => setChecking(false)} />}
      <div class="toast" role="status">{toast && <p><span>{toast.text}</span>{toast.undo && <button onClick={toast.undo}>Undo</button>}<button aria-label="Dismiss" onClick={hush}>×</button></p>}</div>
    </>
  );
}

const root = document.getElementById("app")!;
root.textContent = "";
render(<App />, root);
watchForUpdates();
