// Everything about one task. Changes save as you make them.

import { h, Fragment, useState } from "../../vendor/preact.js";
import { sayDay, sayDue, sayWhen, sayShort, sortKey } from "../days.js";
import { clashOf, dueOf, newId, setDate, settle } from "../match.js";
import { patch, removeTask } from "../state.js";
import type { Kind, Step, Task } from "../types.js";
import { USUAL_HOURS } from "../weeks.js";
import { ClassSelect, DayInput, Dialog, FROM, FROM_ICON, Field, Icon, KIND, KIND_ICON, NumberInput, Tick, WhenInput } from "./parts.js";
import { change, useApp } from "./store.js";

export function TaskSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const { state, today } = useApp(), task = state.tasks.find((t) => t.id === id);
  if (!task) return null;
  const year = today.slice(0, 4), edit = (more: Partial<Task>) => change((s) => ({ ...s, tasks: patch(s.tasks, id, more) }));
  const swap = (next: Task, say?: string) => change((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === id ? next : t)) }), say);
  // "Quiz" every Friday is a task for each week. Offer to delete the rest along with this one.
  const later = task.done ? [] : state.tasks.filter((t) => t.title === task.title && t.course === task.course && !t.done && sortKey(dueOf(t)) >= sortKey(dueOf(task)));
  const clash = clashOf(task), named = task.sources.filter((s) => s.from !== "you" || s.due);
  return (
    <Dialog title={task.title} course={state.courses.find((c) => c.id === task.course)} icon={KIND_ICON[task.kind]} onClose={onClose} foot={<>
      <button class="danger" onClick={() => { change((s) => removeTask(s, id), `Deleted ${task.title}`); onClose(); }}><Icon name="trash-bold" />Delete</button>
      <button class="strong" onClick={() => { change((s) => ({ ...s, tasks: patch(s.tasks, id, { done: task.done ? null : Date.now() }) }), task.done ? undefined : `Done: ${task.title}`); onClose(); }}>{task.done ? "Not done after all" : <><Icon name="check-bold" />Mark as done</>}</button></>}>
      <Field label="Name"><input type="text" value={task.title} onChange={(e) => { const title = e.currentTarget.value.trim(); if (title) edit({ title }); else e.currentTarget.value = task.title; }} /></Field>
      {clash && (
        <div class="notice bad stack">
          <p><b>Two places disagree. Which one is right?</b></p>
          {clash.map((d) => <button key={d.due} onClick={() => swap(settle(task, d.due), `${task.title} is due ${sayWhen(d.due, year)}`)}>{sayWhen(d.due, year)}<small>{d.sources.map((s) => FROM[s.from]).join(", ") || "Your choice"}</small></button>)}
        </div>
      )}
      <div class="field"><span>Due{dueOf(task) && <b> {sayDue(dueOf(task)!, today)}</b>}</span><WhenInput value={dueOf(task)} onPick={(due) => swap(setDate(task, due, today))} />{!dueOf(task) && <small>It waits under "No due date yet" until you add one.</small>}</div>
      <div class="grid">
        <Field label="Class"><ClassSelect courses={state.courses} value={task.course ?? ""} onPick={(v) => edit({ course: v || null })} /></Field>
        <Field label="Type"><select value={task.kind} onChange={(e) => edit({ kind: e.currentTarget.value as Kind })}>{(Object.keys(KIND) as Kind[]).map((k) => <option key={k} value={k}>{KIND[k]}</option>)}</select></Field>
        <Field label="Hours it takes" hint={task.hours === null ? `Guessing ${USUAL_HOURS[task.kind]}` : undefined}><NumberInput label="Hours it takes" value={task.hours} max={200} placeholder={String(USUAL_HOURS[task.kind])} onSet={(hours) => edit({ hours })} /></Field>
      </div>
      {task.kind === "exam" && <p><a class="button wide" href="#exams" onClick={onClose}><Icon name="brain" />Plan the studying</a></p>}
      <Steps task={task} edit={edit} />
      <Field label="Notes"><textarea rows={3} value={task.note} onInput={(e) => edit({ note: e.currentTarget.value })} /></Field>
      {named.length > 0 && (
        <section class="sources"><h3>Where the date came from</h3>
          {named.map((s, i) => (
            <div key={i}><p><span class="tag"><Icon name={FROM_ICON[s.from]} />{FROM[s.from]}</span> <b>{s.due ? sayWhen(s.due, year) : "No date given"}</b> <span class="grey">{s.from === "you" ? "on" : "read"} {sayShort(s.seen)}</span></p>
              {s.moved && s.was && <p class="grey">It said {sayWhen(s.was, year)} until {sayDay(s.moved, year)}.</p>}{s.quote && <blockquote>{s.quote}</blockquote>}</div>))}
        </section>
      )}
      {later.length > 2 && <p><button class="danger" onClick={() => { change((s) => later.reduce((all, t) => removeTask(all, t.id), s), `Deleted ${task.title}, ${later.length} times`); onClose(); }}>Delete this and the {later.length - 1} after it</button></p>}
    </Dialog>
  );
}

function Steps({ task, edit }: { task: Task; edit: (more: Partial<Task>) => void }) {
  const [name, setName] = useState("");
  const set = (id: string, more: Partial<Step>) => edit({ steps: task.steps.map((s) => (s.id === id ? { ...s, ...more } : s)) });
  const add = () => { if (name.trim()) { edit({ steps: [...task.steps, { id: newId(), title: name.trim(), due: null, done: false }] }); setName(""); } };
  return (
    <section class="steps"><h3>Steps</h3>
      {!task.steps.length && <p class="grey">Split something big into steps with their own dates. Each one shows up on the list.</p>}
      <ul>{task.steps.map((s) => (
        <li key={s.id}>
          <Tick done={s.done} name={s.title} onClick={() => set(s.id, { done: !s.done })} />
          <input type="text" aria-label="Step" value={s.title} onChange={(e) => { const title = e.currentTarget.value.trim(); if (title) set(s.id, { title }); else e.currentTarget.value = s.title; }} />
          <DayInput label={`Date for ${s.title}`} value={s.due} onPick={(due) => set(s.id, { due })} />
          <button class="round" aria-label={`Remove ${s.title}`} onClick={() => edit({ steps: task.steps.filter((x) => x.id !== s.id) })}><Icon name="x-bold" /></button>
        </li>))}
      </ul>
      <form class="pair" onSubmit={(e) => { e.preventDefault(); add(); }}><input type="text" aria-label="New step" placeholder="Outline, first draft..." value={name} onInput={(e) => setName(e.currentTarget.value)} /><button disabled={!name.trim()}>Add step</button></form>
    </section>
  );
}
