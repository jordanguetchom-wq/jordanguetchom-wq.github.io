// The Due screen: every deadline from every class in one list.

import { h, Fragment, useRef, useState } from "../../vendor/preact.js";
import { checkIsDue } from "../check.js";
import { daysBetween, sayDay, sayTime, sayWhen, timeOf, today as todayIs, type Day } from "../days.js";
import { finished, listSections, movedLately, readAgo, type Row, type Section } from "../list.js";
import { applyChange, clashOf, dueOf, planImport, setDate, type Incoming } from "../match.js";
import { readQuick } from "../quickAdd.js";
import { sampleState } from "../sample.js";
import { isEmpty, patch } from "../state.js";
import type { Task } from "../types.js";
import type { Open } from "./app.js";
import { InstallTip } from "./install.js";
import { ClassTag, FROM, Sources, Tick, colourOf, plural } from "./parts.js";
import { change, useApp } from "./store.js";
import { WeekBars } from "./weeks.js";

export function DueScreen({ open }: { open: Open }) {
  const { state, today } = useApp();
  const [only, setOnly] = useState<string | null>(null), [showDone, setShowDone] = useState(false);
  if (isEmpty(state)) return <Welcome open={open} />;

  const course = state.courses.some((c) => c.id === only) ? only : null;
  const mine = course ? state.tasks.filter((t) => t.course === course) : state.tasks;
  const sections = listSections(mine, today), done = finished(mine);
  const clashes = state.tasks.filter((t) => clashOf(t));
  const ago = readAgo(state.lastBrightspace, today), stale = state.lastBrightspace !== null && daysBetween(state.lastBrightspace, today) >= 7;
  return (
    <div class="due">
      <header class="top"><h1>Due</h1><button class="strong" onClick={() => open.add()}>Import</button></header>
      <QuickAdd course={course} />
      <div class="side">
        <div class="notices">
          {clashes.length > 0 && <p class="notice bad"><span>{clashes.length === 1 ? `${clashes[0].title} has two different dates` : `${clashes.length} things have two different dates`}</span> <button onClick={() => open.task(clashes[0].id)}>{clashes.length === 1 ? "Settle it" : "Settle the first"}</button></p>}
          {checkIsDue(state, today) && <p class="notice"><span>Weekly check, {plural(state.courses.length, "class", "classes")}</span> <button onClick={open.check}>Start</button></p>}
          {stale && <p class="notice"><span>Brightspace was last read {ago}. Things may have moved.</span> <button onClick={() => open.add()}>Read it again</button></p>}
        </div>
        <aside class="ahead">
          <h2>Weeks ahead</h2>
          <WeekBars count={6} small />
          <p><a href="#weeks">See what's in each week</a></p>
          {ago && !stale && <p class="grey">Brightspace was read {ago}. <button class="link" onClick={() => open.add()}>Read it again</button></p>}
        </aside>
      </div>
      {state.courses.length > 1 && (
        <div class="filter" role="group" aria-label="Show one class">
          <button aria-pressed={!course} onClick={() => setOnly(null)}>All</button>
          {state.courses.map((c) => <button key={c.id} class="class" style={colourOf(c)} aria-pressed={course === c.id} onClick={() => setOnly(course === c.id ? null : c.id)}>{c.short}</button>)}
        </div>
      )}
      <div class="list">
        {!sections.length && <p class="empty">Nothing left to do{course ? " for this class" : ""}. If that seems wrong, a deadline may not be on the list yet.</p>}
        {sections.map((s) => <SectionList key={s.key} section={s} today={today} open={open} all={!!course} />)}
        <StudyToday today={today} hidden={sections.some((s) => s.key === "today") || !!course} />
        {done.length > 0 && (
          <section class="done">
            <h2><button class="fold" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>Done ({done.length})</button></h2>
            {showDone && <ul class="rows">{done.map((t) => (
              <li key={t.id}><Tick done name={t.title} onClick={() => tick(t)} /><div><button class="title" onClick={() => open.task(t.id)}>{t.title}</button><p class="meta"><ClassTag course={state.courses.find((c) => c.id === t.course)} /></p></div></li>))}</ul>}
          </section>
        )}
      </div>
    </div>
  );
}

const tick = (t: Task) => change((s) => ({ ...s, tasks: patch(s.tasks, t.id, { done: t.done ? null : Date.now() }) }), t.done ? undefined : `Done: ${t.title}`);
const tickStep = ({ task, step }: Row) => change((s) => ({ ...s, tasks: patch(s.tasks, task.id, { steps: task.steps.map((x) => (x.id === step!.id ? { ...x, done: true } : x)) }) }), `Done: ${step!.title}`);

function SectionList({ section, today, open, all }: { section: Section; today: Day; open: Open; all: boolean }) {
  // Anything more than four weeks off stays folded, so a whole semester doesn't bury what's near.
  const [more, setMore] = useState(false), near = section.days.filter((d) => !d.day || daysBetween(today, d.day) <= 28);
  const days = all || more || section.key !== "later" ? section.days : near, hidden = section.count - days.reduce((sum, d) => sum + d.rows.length, 0);
  return (
    <section class={section.key}>
      <h2>{section.title}{section.key === "none" && <small>Ask, or check the syllabus again</small>}</h2>
      {days.map(({ day, rows }) => (
        <div class="day" key={day ?? "none"}>
          {day && <DaysLeft day={day} today={today} />}
          <ul class="rows">{rows.map((r) => <RowLine key={r.id} row={r} today={today} open={open} />)}</ul>
        </div>
      ))}
      {hidden > 0 && <p class="further"><button onClick={() => setMore(true)}>Show {hidden} more, up to {sayDay(section.days.at(-1)!.day!, today.slice(0, 4))}</button></p>}
      {section.key === "today" && <StudyToday today={today} />}
    </section>
  );
}

/** The big number: how many days are left. */
export function DaysLeft({ day, today }: { day: Day; today: Day }) {
  const n = daysBetween(today, day), size = Math.abs(n) > 99 ? " long" : "";
  return (
    <p class={`left${n < 0 ? " over" : n === 0 ? " now" : ""}${size}`}>
      <b>{Math.abs(n)}</b><span>{n === -1 ? "day late" : n < 0 ? "days late" : n === 1 ? "day" : "days"}</span><time dateTime={day}>{sayDay(day, today.slice(0, 4)).split(/(?<=^\w+,) /).map((part) => <Fragment key={part}><span>{part}</span> </Fragment>)}</time>
    </p>
  );
}

function RowLine({ row, today, open }: { row: Row; today: Day; open: Open }) {
  const { state } = useApp(), { task, step, due } = row, title = step ? step.title : task.title;
  const clash = step ? null : clashOf(task), moved = step || clash ? null : movedLately(task, today), time = due && timeOf(due);
  const now = new Date(), isOver = time && row.due!.slice(0, 10) === today && todayIs(now) === today && time !== "00:00" && now.getHours() * 60 + now.getMinutes() > +time.slice(0, 2) * 60 + +time.slice(3);
  return (
    <li>
      <Tick done={false} name={title} onClick={() => (step ? tickStep(row) : tick(task))} />
      <div>
        <button class="title" onClick={() => open.task(task.id)}>{title}</button>
        {time && <time class={isOver ? "bad" : ""}>{time === "00:00" ? "Midnight" : sayTime(time)}</time>}
        <p class="meta">
          <ClassTag course={state.courses.find((c) => c.id === task.course)} />
          {step ? <span>Step of {task.title}</span> : <Sources task={task} />}
          {!step && task.steps.length > 0 && <span>{task.steps.filter((s) => s.done).length} of {plural(task.steps.length, "step")} done</span>}
        </p>
        {clash && <p class="bad">Two dates: {clash.map((d, i) => <Fragment key={i}>{i > 0 && ", "}{d.sources.length ? [...new Set(d.sources.map((s) => FROM[s.from]))].join(" and ") : "You"} says {sayWhen(d.due, today.slice(0, 4))}</Fragment>)}. Using the earlier one until you pick.</p>}
        {moved && <p class="moved">Moved from {sayWhen(moved, today.slice(0, 4))}</p>}
      </div>
    </li>
  );
}

/** Today's study sessions. They only show on the day, so they don't bury the deadlines. */
function StudyToday({ today, hidden }: { today: Day; hidden?: boolean }) {
  const { state } = useApp();
  const all = state.plans.flatMap((plan) => { const task = state.tasks.find((t) => t.id === plan.task); return task && !task.done ? plan.sessions.filter((x) => x.day === today && !x.done).map((x) => ({ plan, task, x })) : []; });
  if (hidden || !all.length) return null;
  return (
    <div class="study">
      <h3>Study today</h3>
      <ul class="rows">{all.map(({ plan, task, x }) => (
        <li key={x.id}>
          <Tick done={false} name={x.title} onClick={() => change((s) => ({ ...s, plans: patch(s.plans, plan.id, { sessions: plan.sessions.map((y) => (y.id === x.id ? { ...y, done: true } : y)) }) }), `Done: ${x.title}`)} />
          <div><a class="title" href="#exams">{x.title}</a><time>{x.minutes} min</time><p class="meta"><ClassTag course={state.courses.find((c) => c.id === task.course)} /><span>For {task.title}</span></p></div>
        </li>))}
      </ul>
    </div>
  );
}

/** Type it the way you'd say it. What it understood shows underneath before anything is added. */
export function QuickAdd({ course, id = "quick" }: { course: string | null; id?: string }) {
  const { state, today } = useApp();
  const [text, setText] = useState(""), box = useRef<HTMLInputElement>(null);
  const quick = text.trim() ? readQuick(text, { today, term: state.term, courses: state.courses }) : null;
  const item = quick && quick.title ? { title: quick.title, kind: quick.kind, course: quick.course ?? course, due: quick.due, from: "you" as const, note: "" } satisfies Incoming : null;
  const match = item && !quick!.repeat ? planImport(state.tasks.filter((t) => !t.done), [item])[0] : null, twin = match?.task ? state.tasks.find((t) => t.id === match.task) : undefined;
  const year = today.slice(0, 4), says = (t: Task) => { const due = dueOf(t); return due ? `due ${sayWhen(due, year)}` : "with no due date"; };

  const finish = () => { setText(""); box.current?.focus(); };
  const add = () => {
    if (!item || !quick) return;
    const dates = quick.repeat ?? [item.due];
    change((s) => ({ ...s, tasks: dates.reduce((list, due) => applyChange(list, { what: "new", item: { ...item, due } }, today), s.tasks) }),
      dates.length > 1 ? `Added ${item.title}, ${dates.length} times` : `Added ${item.title}${item.due ? `, due ${sayWhen(item.due, year)}` : ", no due date yet"}`);
    finish();
  };
  const redate = () => { change((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === twin!.id ? setDate(t, item!.due, today) : t)) }), `${twin!.title} is now due ${sayWhen(item!.due!, year)}`); finish(); };
  const isNewDate = twin && item!.due && match!.what !== "same";
  return (
    <form class="quick" onSubmit={(e) => { e.preventDefault(); if (!twin) add(); else if (isNewDate) redate(); }}>
      <label for={id} class="hidden">Add something</label>
      <div class="pair"><input id={id} ref={box} type="text" value={text} autocomplete="off" enterKeyHint="done" placeholder={`${state.courses[0]?.short ?? "Thermo"} HW 4 Friday 5pm`} onInput={(e) => setText(e.currentTarget.value)} />{!twin && <button class="strong" disabled={!item}>Add</button>}</div>
      {quick && (
        <p class="heard" aria-live="polite">
          {item ? <b>{item.title}</b> : "Give it a name too, like HW 4."}
          {item && <ClassTag course={state.courses.find((c) => c.id === item.course)} />}
          {quick.repeat ? <span>{plural(quick.repeat.length, "time")}, {sayDay(quick.repeat[0], year)} to {sayDay(quick.repeat.at(-1)!, year)}</span> : <span>{quick.due ? sayWhen(quick.due, year) : "No due date yet"}</span>}
          {quick.note && <span class="bad">{quick.note}</span>}
        </p>
      )}
      {twin && (
        <div class="notice"><span>{twin.title}{twin.course && ` for ${state.courses.find((c) => c.id === twin.course)?.short}`} is already on your list, {says(twin)}.</span>
          {isNewDate && <button class="strong" type="submit">Change it to {sayWhen(item!.due!, year)}</button>}<button type="button" onClick={add}>Add as a separate one</button></div>
      )}
    </form>
  );
}

function Welcome({ open }: { open: Open }) {
  const { today } = useApp();
  return (
    <div class="welcome">
      <h1>Every due date, in one list</h1>
      <p>Start with whichever of these you have. You check everything before it's added.</p>
      <InstallTip />
      <ul class="doors">
        <li><button onClick={() => open.add()}><b>Brightspace</b><span>One calendar file covers all your classes. It shows you where to find it.</span></button></li>
        <li><button onClick={() => open.add()}><b>A syllabus or an email</b><span>Drop in the PDF or Word file, or paste the text. The dates get pulled out for you.</span></button></li>
      </ul>
      <QuickAdd course={null} />
      <p class="more">Just looking? <button class="link" onClick={() => change(() => sampleState(today))}>Open a made-up semester</button>. You can clear it whenever you like.</p>
      <p class="small">There's no account. Everything stays on this device.</p>
    </div>
  );
}
