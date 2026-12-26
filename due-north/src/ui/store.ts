// Holds the data, saves it after every change, and tells the screens to redraw.
// In a browser it's saved in the browser. In the phone app, the app keeps it in a file of its own.

import { useEffect, useState } from "../../vendor/preact.js";
import { today as todayIs, type Day } from "../days.js";
import { emptyState, readState, type State } from "../state.js";
import { phone } from "./phone.js";

const KEY = "due-north";
export interface Toast { text: string; undo: (() => void) | null }

let day: Day = todayIs();
let canSave = true;
let state: State = load();
let toast: Toast | null = null;
let timer = 0;
const listeners = new Set<() => void>();
export const redraw = () => listeners.forEach((tell) => tell());

function load(): State {
  let saved: string | null = null;
  if (phone) saved = phone.load(); else try { saved = localStorage.getItem(KEY); localStorage.setItem(`${KEY}-test`, "1"); localStorage.removeItem(`${KEY}-test`); } catch { canSave = false; }
  if (!saved) return emptyState(day);
  try { return readState(JSON.parse(saved), day); } catch {
    // Unreadable. Start fresh, but keep the old text in case it can be rescued.
    try { localStorage.setItem(`${KEY}-damaged`, saved); } catch { /* full or blocked */ }
    return emptyState(day);
  }
}
function save(): void {
  if (phone) { canSave = phone.save(JSON.stringify(state)); return; }
  try { localStorage.setItem(KEY, JSON.stringify(state)); canSave = true; } catch { canSave = false; }
}

/** The one way to change anything. With `say`, a message with an Undo button pops up. */
export function change(edit: (s: State) => State, say?: string): void {
  const before = state;
  state = edit(state);
  save();
  if (say) show(say, () => { state = before; save(); hush(); }); else if (toast?.undo) hush();
  redraw();
}
export function show(text: string, undo: Toast["undo"] = null): void {
  toast = { text, undo };
  clearTimeout(timer);
  timer = window.setTimeout(hush, undo ? 9000 : 5000);
  redraw();
}
export function hush(): void { clearTimeout(timer); toast = null; redraw(); }

export interface App { state: State; today: Day; canSave: boolean; toast: Toast | null }

/** The data, for code that isn't a screen. */
export const current = (): State => state;

/** Gives a screen the data, and redraws it whenever something changes. */
export function useApp(): App {
  const [, bump] = useState(0);
  useEffect(() => {
    const tell = () => bump((n) => n + 1);
    listeners.add(tell);
    return () => { listeners.delete(tell); };
  }, []);
  return { state, today: day, canSave, toast };
}

// Another tab changed something.
addEventListener("storage", (e) => { if (e.key === KEY) { state = load(); if (toast?.undo) hush(); redraw(); } });
// The app was left open overnight.
const newDay = () => { if (todayIs() !== day) { day = todayIs(); redraw(); } };
setInterval(newDay, 60_000);
document.addEventListener("visibilitychange", newDay);
