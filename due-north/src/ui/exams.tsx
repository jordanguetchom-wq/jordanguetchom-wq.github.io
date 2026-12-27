// The Exams screen: the days left until each one, and a study plan for it.

import { h, Fragment, useMemo, useState } from "../../vendor/preact.js";
import { addDays, daysBetween, listDay, midSentence, sayDay, sayDue, WEEKDAYS, type Day } from "../days.js";
import { clashOf, dueOf, newId } from "../match.js";
import { makePlan, minutesOn, type Left } from "../plan.js";
import { patch } from "../state.js";
import type { Grip, Plan, Session, Task, Topic } from "../types.js";
import type { Open } from "./app.js";
import { DayInput, Dialog, Empty, Field, Fold, Icon, Meta, Tick, Top, plural } from "./parts.js";
import { change, useApp } from "./store.js";

export function ExamsScreen({ open }: { open: Open }) {
  const { state, today } = useApp(), [planning, setPlanning] = useState<string | null>(null);
  const exams = state.tasks.filter((t) => t.kind === "exam" && !t.done).sort((a, b) => (dueOf(a) ?? "9999").localeCompare(dueOf(b) ?? "9999"));
  const ahead = exams.filter((t) => { const d = dueOf(t); return !d || listDay(d) >= today; }), over = exams.filter((t) => !ahead.includes(t));
  return (
    <div class="exams">
      <Top title="Exams" />
      {over.length > 0 && <p class="notice"><span>{over.length === 1 ? `${over[0].title} has passed.` : `${over.length} exams have passed.`}</span> <button onClick={() => change((s) => ({ ...s, tasks: s.tasks.map((t) => (over.some((o) => o.id === t.id) ? { ...t, done: Date.now(), updated: Date.now() } : t)) }), over.length === 1 ? `Done: ${over[0].title}` : `Marked ${over.length} as done`)}>Mark {over.length === 1 ? "it" : "them"} as done</button></p>}
      {ahead.length ? <>
        {/* The next one is open. Opening another closes it. */}
        <div class="exam-list">{ahead.map((t, i) => <Exam key={t.id} task={t} plan={state.plans.find((p) => p.task === t.id)} today={today} open={open} isFirst={i === 0} onPlan={() => setPlanning(t.id)} />)}</div>
        <p><button onClick={() => open.add({ kind: "exam" })}><Icon name="plus-bold" />Add an exam</button></p></>
        : <Empty icon="graduation-cap" title="No exams yet"><p>Add one and it counts down the days, then spreads your studying around everything else that's due.</p><button class="strong" onClick={() => open.add({ kind: "exam" })}>Add an exam</button></Empty>}
      {planning && <Planner key={planning} task={state.tasks.find((t) => t.id === planning)!} onClose={() => setPlanning(null)} />}
    </div>
  );
}

function Exam({ task, plan, today, open, isFirst, onPlan }: { task: Task; plan: Plan | undefined; today: Day; open: Open; isFirst: boolean; onPlan: () => void }) {
  const { state } = useApp(), due = dueOf(task), day = due && listDay(due), days = day ? daysBetween(today, day) : null, [all, setAll] = useState(false);
  const left = plan?.sessions.filter((x) => !x.done) ?? [], missed = left.filter((x) => x.day < today), late = day ? left.filter((x) => x.day >= day) : [];
  const coming = left.filter((x) => x.day >= today), shown = all ? coming : coming.slice(0, 1), finished = plan ? plan.sessions.length - left.length : 0;
  const [date, time] = due ? sayDue(due, today).split(" at ") : ["No date yet"]; // the time only shows on the one that's open
  const replan = () => change((s) => ({ ...s, plans: s.plans.map((p) => (p.id === plan!.id ? build(s.tasks, s.plans, task, { ...p, start: today }).plan : p)) }), "Study plan redone from today");
  return (
    <details class="exam" name="exam" open={isFirst}>
      <summary>
        <span class="count"><b>{days ?? "?"}</b><small>{days === 1 ? "day" : "days"}</small></span>
        <span class="words"><b class="title">{task.title}</b><Meta><span>{state.courses.find((c) => c.id === task.course)?.short ?? "No class"}</span><span>{date}{time && <i class="at"> at {time}</i>}</span>{clashOf(task) && <span class="look">Two different dates</span>}</Meta></span>
        <Icon name="caret-down-bold" />
      </summary>
      <div class="inside">
        {(missed.length > 0 || late.length > 0) && <p class="notice urgent"><span>{late.length ? "The exam is earlier than this plan expected." : `${plural(missed.length, "session")} got missed.`}</span> <button onClick={replan}>Re-plan from today</button></p>}
        {plan && plan.sessions.length > 0 && <p class="far-along"><span class="progress"><i style={{ width: `${(finished / plan.sessions.length) * 100}%` }} /></span><small>{finished} of {plural(plan.sessions.length, "study session")} done</small></p>}
        {plan && coming.length > 0 && <ul class="rows">{shown.map((x) => <SessionLine key={x.id} plan={plan} session={x} today={today} />)}</ul>}
        {coming.length > 1 && <p><button class="link" onClick={() => setAll(!all)}>{all ? "Show just the next one" : `Show all ${coming.length} sessions`}</button></p>}
        <p class="buttons">
          {day && day > today && <button class={plan ? "" : "strong"} onClick={onPlan}>{plan ? "Change the plan" : "Make a study plan"}</button>}
          <button onClick={() => open.task(task.id)}>{clashOf(task) ? "Pick the right date" : due ? "Edit the exam" : "Add the date"}</button>
        </p>
      </div>
    </details>
  );
}

function SessionLine({ plan, session: x, today }: { plan: Plan; session: Session; today: Day }) {
  const tick = () => change((s) => ({ ...s, plans: patch(s.plans, plan.id, { sessions: plan.sessions.map((y) => (y.id === x.id ? { ...y, done: true } : y)) }) }), `Done: ${x.title}`);
  return <li class="row"><Tick done={false} name={x.title} onClick={tick} /><span class="words"><b class="title">{x.title}</b><Meta><span>{sayDue(x.day, today)}</span><span>{x.minutes} min</span></Meta></span></li>;
}

const sayMinutes = (m: number) => (m < 60 ? `${m} minutes` : m === 60 ? "1 hour" : `${m / 60} hours`);

/** Work out the sessions for a plan, keeping the ones already done. */
function build(tasks: Task[], plans: Plan[], task: Task, plan: Plan): { plan: Plan; left: Left[] } {
  const { sessions, left } = makePlan({ exam: listDay(dueOf(task)!), topics: plan.topics, perDay: plan.perDay, daysOff: plan.daysOff, start: plan.start, finished: plan.sessions.filter((x) => x.done), roomOn: minutesOn({ tasks, plans, exam: task.id, perDay: plan.perDay }) });
  return { plan: { ...plan, sessions, updated: Date.now() }, left };
}

function Planner({ task, onClose }: { task: Task; onClose: () => void }) {
  const { state, today } = useApp(), exam = listDay(dueOf(task)!);
  const [plan, setPlan] = useState<Plan>(() => {
    const old = state.plans.find((p) => p.task === task.id), early = addDays(exam, -14);
    return old ? { ...old, start: old.start > today ? old.start : today } : { id: newId(), task: task.id, topics: [], perDay: 60, daysOff: [], start: early > today ? early : today, sessions: [], updated: 0 };
  });
  const [text, setText] = useState("");
  const set = (more: Partial<Plan>) => setPlan({ ...plan, ...more }), setTopic = (id: string, more: Partial<Topic>) => set({ topics: plan.topics.map((t) => (t.id === id ? { ...t, ...more } : t)) });
  const typed = (): Topic[] => text.split(/\n|;/).map((n) => n.replace(/^[\s•*\-–\d.)]+(?=\S)/, "").trim()).filter(Boolean).map((name) => ({ id: newId(), name, grip: 2 as Grip }));
  const add = () => { set({ topics: [...plan.topics, ...typed()] }); setText(""); };
  const save = () => {
    const last = text.trim() ? build(state.tasks, state.plans, task, { ...plan, topics: [...plan.topics, ...typed()] }) : made; // topics still in the box count too
    change((s) => ({ ...s, plans: [...s.plans.filter((p) => p.task !== task.id), last.plan] }), "Study plan saved"); onClose();
  };
  const made = useMemo(() => build(state.tasks, state.plans, task, plan), [plan]);
  const days = [...new Set(made.plan.sessions.map((x) => x.day))], total = made.plan.sessions.reduce((sum, x) => sum + x.minutes, 0);
  const missing = made.left.filter((l) => l.visit === 1), fewer = made.left.length - missing.length;
  return (
    <Dialog title={`Study for ${task.title}`} wide hold onClose={onClose} foot={<>
      {state.plans.some((p) => p.task === task.id) && <button onClick={() => { change((s) => ({ ...s, plans: s.plans.filter((p) => p.task !== task.id) }), "Study plan deleted"); onClose(); }}>Delete the plan</button>}
      <button class="strong" disabled={!plan.topics.length && !text.trim()} onClick={save}>Save the plan</button></>}>
      <section class="group"><h3>What's on the exam?</h3>
        <form class="pair" onSubmit={(e) => { e.preventDefault(); add(); }}><textarea rows={plan.topics.length ? 1 : 3} aria-label="Topics" placeholder={plan.topics.length ? "Another topic" : "One topic per line"} value={text} onInput={(e) => setText(e.currentTarget.value)} /><button disabled={!text.trim()}>Add</button></form>
        {plan.topics.length > 0 && <p class="grey">How well do you know each one? Shaky ones get more sessions.</p>}
        <ul class="topics">{plan.topics.map((t) => (
          <li key={t.id}><input type="text" aria-label="Topic" value={t.name} onChange={(e) => { const name = e.currentTarget.value.trim(); if (name) setTopic(t.id, { name }); else e.currentTarget.value = t.name; }} />
            <select aria-label={`How well you know ${t.name}`} value={t.grip} onChange={(e) => setTopic(t.id, { grip: +e.currentTarget.value as Grip })}><option value={1}>Shaky</option><option value={2}>Okay</option><option value={3}>Solid</option></select>
            <button class="round" aria-label={`Remove ${t.name}`} onClick={() => set({ topics: plan.topics.filter((x) => x.id !== t.id) })}><Icon name="x-bold" /></button></li>))}
        </ul>
      </section>
      <Fold title="How much, and when" about={`${sayMinutes(plan.perDay)} a day at most, from ${midSentence(sayDue(plan.start, today))}${plan.daysOff.length ? `, no ${[...plan.daysOff].sort((a, b) => (a || 7) - (b || 7)).map((d) => `${WEEKDAYS[d]}s`).join(" or ")}` : ""}`}>
        <Field label="Most in one day"><select value={plan.perDay} onChange={(e) => set({ perDay: +e.currentTarget.value })}>{[30, 45, 60, 90, 120, 180].map((m) => <option key={m} value={m}>{sayMinutes(m)}</option>)}</select></Field>
        <div class="field"><span>Start on</span><DayInput label="Start on" value={plan.start} onPick={(d) => { if (d && d >= today && d < exam) set({ start: d }); }} /></div>
        <div class="field"><span>Days off</span><div class="choice" role="group" aria-label="Days off">{[1, 2, 3, 4, 5, 6, 0].map((d) => <button type="button" key={d} aria-pressed={plan.daysOff.includes(d)} aria-label={WEEKDAYS[d]} onClick={() => set({ daysOff: plan.daysOff.includes(d) ? plan.daysOff.filter((x) => x !== d) : [...plan.daysOff, d] })}>{WEEKDAYS[d].slice(0, 2)}</button>)}</div></div>
      </Fold>
      {plan.topics.length > 0 && (
        <section class="group"><h3>Your plan</h3>
          {missing.length > 0 && <p class="look">There's no room for {missing.map((l) => l.name).join(", ")}. Start sooner, allow more in a day, or take fewer days off.</p>}
          {total > 0 && <p class="grey">{Math.round(total / 6) / 10} hours over {plural(days.length, "day")}{fewer > 0 && `. ${plural(fewer, "repeat visit")} didn't fit`}.</p>}
          <ul class="preview">{days.map((d) => <li key={d}><time>{sayDay(d, today)}</time><span>{made.plan.sessions.filter((x) => x.day === d).map((x) => <span key={x.id} class={x.done ? "struck" : ""}>{x.title} <small>{x.minutes} min</small></span>)}</span></li>)}</ul>
        </section>
      )}
    </Dialog>
  );
}
