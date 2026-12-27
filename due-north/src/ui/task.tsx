// Everything about one task. Changes save as you make them.

import { h, Fragment, useState } from "../../vendor/preact.js";
import { midSentence, sayDay, sayDue, sayWhen, sayShort, sortKey } from "../days.js";
import { clashOf, dueOf, newId, setDate, settle } from "../match.js";
import { patch, removeTask } from "../state.js";
import type { Kind, Step, Task } from "../types.js";
import { USUAL_HOURS } from "../weeks.js";
import { ClassSelect, DayInput, Dialog, FROM, Field, Fold, Icon, KIND, NumberInput, Tick, WhenInput } from "./parts.js";
import { change, useApp } from "./store.js";

export function TaskSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const { state, today } = useApp(), task = state.tasks.find((t) => t.id === id);
  if (!task) return null;
  const edit = (more: Partial<Task>) => change((s) => ({ ...s, tasks: patch(s.tasks, id, more) }));
  const swap = (next: Task, say?: string) => change((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === id ? next : t)) }), say);
  // "Quiz" every Friday is a task for each week. Offer to delete the rest along with this one.
  const later = task.done ? [] : state.tasks.filter((t) => t.title === task.title && t.course === task.course && !t.done && sortKey(dueOf(t)) >= sortKey(dueOf(task)));
  const clash = clashOf(task), due = dueOf(task), named = task.sources.filter((s) => s.from !== "you" || s.due), from = [...new Set(named.filter((s) => s.due).map((s) => ({ brightspace: "Brightspace", syllabus: "the syllabus", email: "an email", you: "you" })[s.from]))];
  // What's filled in shows right away, and the rest waits under More. That's decided once, so nothing jumps around while typing.
  const [has] = useState({ steps: task.steps.length > 0, note: !!task.note });
  const steps = <Steps task={task} edit={edit} />, note = <Field label="Notes"><textarea rows={3} value={task.note} onInput={(e) => edit({ note: e.currentTarget.value })} /></Field>;
  return (
    <Dialog title={task.title} onClose={onClose} foot={<>
      <button class="slim" onClick={() => { change((s) => removeTask(s, id), `Deleted ${task.title}`); onClose(); }}>Delete</button>
      <button class="strong" onClick={() => { change((s) => ({ ...s, tasks: patch(s.tasks, id, { done: task.done ? null : Date.now() }) }), task.done ? undefined : `Done: ${task.title}`); onClose(); }}>{task.done ? "Not done after all" : <><Icon name="check-bold" />Mark as done</>}</button></>}>
      {clash && (
        <div class="notice urgent stack">
          <p><b>Two different dates. Which one is right?</b></p>
          {clash.map((d) => <button key={d.due} onClick={() => swap(settle(task, d.due), `${task.title} is due ${sayWhen(d.due, today)}`)}>{sayWhen(d.due, today)}<small>{d.sources.map((s) => FROM[s.from]).join(", ") || "Your choice"}</small></button>)}
        </div>
      )}
      <div class="field"><span>Due{due && <b> {midSentence(sayDue(due, today))}</b>}</span><WhenInput value={due} onPick={(d) => swap(setDate(task, d, today))} />
        <small>{!due ? "It waits under \"No due date yet\" until you add one." : !clash && from.length > 0 && `From ${from.join(" and ")}`}</small></div>
      <Field label="Class"><ClassSelect courses={state.courses} value={task.course ?? ""} onPick={(v) => edit({ course: v || null })} /></Field>
      {task.kind === "exam" && <p><a class="button wide" href="#exams" onClick={onClose}>Plan the studying</a></p>}
      {has.steps && steps}
      {has.note && note}
      <Fold title="More" about={["Name", "type", !has.steps && "steps", !has.note && "notes"].filter(Boolean).join(", ")}>
        <Field label="Name"><input type="text" value={task.title} onChange={(e) => { const title = e.currentTarget.value.trim(); if (title) edit({ title }); else e.currentTarget.value = task.title; }} /></Field>
        <div class="grid">
          <Field label="Type"><select value={task.kind} onChange={(e) => edit({ kind: e.currentTarget.value as Kind })}>{(Object.keys(KIND) as Kind[]).map((k) => <option key={k} value={k}>{KIND[k]}</option>)}</select></Field>
          <Field label="Hours it takes" hint={task.hours === null ? `Guessing ${USUAL_HOURS[task.kind]}` : undefined}><NumberInput label="Hours it takes" value={task.hours} max={200} placeholder={String(USUAL_HOURS[task.kind])} onSet={(hours) => edit({ hours })} /></Field>
        </div>
        {!has.steps && steps}
        {!has.note && note}
        {named.length > 0 && (
          <section class="origins"><h3>Where the date came from</h3>
            {named.map((s, i) => (
              <div key={i}><p><b>{FROM[s.from]}:</b> {s.due ? sayWhen(s.due, today) : "no date given"} <span class="grey">{s.from === "you" ? "on" : "read"} {sayShort(s.seen)}</span></p>
                {s.moved && s.was && <p class="grey">It said {sayWhen(s.was, today)} until {sayDay(s.moved, today)}.</p>}{s.quote && <blockquote>{s.quote}</blockquote>}</div>))}
          </section>
        )}
        {later.length > 2 && <p><button onClick={() => { change((s) => later.reduce((all, t) => removeTask(all, t.id), s), `Deleted ${task.title}, ${later.length} times`); onClose(); }}>Delete this and the {later.length - 1} after it</button></p>}
      </Fold>
    </Dialog>
  );
}

function Steps({ task, edit }: { task: Task; edit: (more: Partial<Task>) => void }) {
  const [name, setName] = useState("");
  const set = (id: string, more: Partial<Step>) => edit({ steps: task.steps.map((s) => (s.id === id ? { ...s, ...more } : s)) });
  const add = () => { if (name.trim()) { edit({ steps: [...task.steps, { id: newId(), title: name.trim(), due: null, done: false }] }); setName(""); } };
  return (
    <section class="breakdown"><h3>Steps</h3>
      {!task.steps.length && <p class="grey">Split something big into steps with their own dates.</p>}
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
