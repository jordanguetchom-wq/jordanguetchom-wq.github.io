// Small pieces used on several screens.

import { h, Fragment, useEffect, useRef, type ComponentChildren } from "../../vendor/preact.js";
import { timeOf, dayOf, when, type Day, type When } from "../days.js";
import type { Course, From, Kind, Task } from "../types.js";
import { hush, useApp } from "./store.js";

export const FROM: Record<From, string> = { brightspace: "Brightspace", syllabus: "Syllabus", email: "Email", you: "Typed in" };
export const KIND: Record<Kind, string> = { homework: "Homework", quiz: "Quiz", exam: "Exam", project: "Project or paper", lab: "Lab", reading: "Reading", other: "Something else" };
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const colourOf = (c: Course | undefined) => ({ "--c": c ? `var(--c${c.colour})` : "var(--grey)" });

/** A class, always as colour and name together. */
export function ClassTag({ course }: { course: Course | undefined }) {
  return course ? <span class="class" style={colourOf(course)}>{course.short}</span> : null;
}

export function Dialog(p: { title: string; onClose: () => void; wide?: boolean; /** Clicking outside won't close it. */ hold?: boolean; foot?: ComponentChildren; children: ComponentChildren }) {
  const box = useRef<HTMLDialogElement>(null), pressed = useRef<EventTarget | null>(null);
  useEffect(() => {
    const d = box.current!, show = () => { if (d.isConnected && !d.open) d.showModal(); };
    show();
    // Pressing Back or Escape twice can make the browser close it without asking. If it's still needed, it comes back.
    d.addEventListener("close", show);
    return () => { d.removeEventListener("close", show); d.close(); };
  }, []);
  return (
    <dialog ref={box} class={p.wide ? "wide" : ""} aria-label={p.title} onCancel={(e) => { e.preventDefault(); p.onClose(); }} 
      onPointerDown={(e) => { pressed.current = e.target; }} onClick={(e) => { if (e.target === box.current && pressed.current === box.current && !p.hold) p.onClose(); }}>
      <div class="sheet">
        <header><h2>{p.title}</h2><button class="quiet" onClick={p.onClose}>Close</button></header>
        <div class="body">{p.children}</div>
        <Message />
        {p.foot && <footer>{p.foot}</footer>}
      </div>
    </dialog>
  );
}

/** The last thing that happened, with an Undo button. An open window has its own, since it covers the page. */
export function Message() {
  const { toast } = useApp();
  return <div class="toast" role="status">{toast && <p><span>{toast.text}</span>{toast.undo && <button onClick={toast.undo}>Undo</button>}<button aria-label="Dismiss" onClick={hush}>×</button></p>}</div>;
}

export function Field({ label, hint, children }: { label: string; hint?: ComponentChildren; children: ComponentChildren }) {
  return <label class="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}

/** Browsers report a half-typed year as a real date ("0002-01-15") and a half-cleared one as empty, so both wait until they mean it. */
export function DayInput({ value, onPick, label }: { value: Day | null; onPick: (d: Day | null) => void; label: string }) {
  return <input type="date" aria-label={label} value={value ?? ""} min="2000-01-01" max="2099-12-31"
    onChange={(e) => { const v = e.currentTarget.value; if (v >= "2000" && v < "2100" && v !== value) onPick(v); }}
    onBlur={(e) => {
      const box = e.currentTarget;
      if (!box.value && !box.validity.badInput && value) onPick(null); else if (box.value !== (value ?? "")) box.value = value ?? "";
    }} />;
}
export function WhenInput({ value, onPick }: { value: When | null; onPick: (w: When | null) => void }) {
  const day = value && dayOf(value), time = value && timeOf(value);
  return (
    <div class="pair">
      <DayInput label="Due date" value={day} onPick={(d) => onPick(d && when(d, time))} />
      <input type="time" aria-label="Time due" value={time ?? ""} disabled={!day}
        onChange={(e) => { const v = e.currentTarget.value; if (day && v && v !== time) onPick(when(day, v)); }}
        onBlur={(e) => { if (day && time && !e.currentTarget.value && !e.currentTarget.validity.badInput) onPick(day); }} />
    </div>
  );
}

/** A number box that lets go of bad input instead of saving it. */
export function NumberInput({ value, onSet, label, min = 0, max, step = "any", placeholder }: { value: number | null; onSet: (n: number | null) => void; label: string; min?: number; max?: number; step?: string; placeholder?: string }) {
  return <input type="number" inputMode="decimal" aria-label={label} value={value ?? ""} min={min} max={max} step={step} placeholder={placeholder}
    onChange={(e) => {
      const box = e.currentTarget, n = box.valueAsNumber;
      if (Number.isNaN(n)) { if (!box.validity.badInput) onSet(null); } else if (n >= min && (max === undefined || n <= max)) onSet(n); else box.value = value === null ? "" : String(value);
    }} />;
}

/** One choice out of a few, as a row of buttons. */
export function Choice<T extends string | number>({ label, options, value, onPick }: { label: string; options: readonly (readonly [T, string])[]; value: T; onPick: (v: T) => void }) {
  return (
    <div class="choice" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => <button type="button" key={v} role="radio" aria-checked={v === value} onClick={() => onPick(v)}>{text}</button>)}
    </div>
  );
}

export function ClassSelect({ courses, value, onPick, none = "No class", label = "Class", more }: { courses: Course[]; value: string; onPick: (id: string) => void; none?: string | null; label?: string; more?: [string, string][] }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onPick(e.currentTarget.value)}>
      {none !== null && <option value="">{none}</option>}
      {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      {more?.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
    </select>
  );
}

/** The round button that ticks something off. */
export function Tick({ done, onClick, name }: { done: boolean; onClick: () => void; name: string }) {
  return <button class="tick" aria-label={done ? `Mark ${name} as not done` : `Mark ${name} as done`} aria-pressed={done} onClick={onClick}><i /></button>;
}

export function Sources({ task }: { task: Task }) {
  const names = [...new Set(task.sources.filter((s) => s.due !== null || task.sources.length === 1).map((s) => FROM[s.from]))];
  return <>{names.map((n) => <span class="tag" key={n}>{n}</span>)}</>;
}
