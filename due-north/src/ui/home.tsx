// The Home screen: how the week is going, what's next, and everything after that.

import { h, Fragment, useState } from "../../vendor/preact.js";
import { checkIsDue } from "../check.js";
import { addDays, daysBetween, listDay, sayDue, sayLeft, sayTime, sayWhen, timeLeft, timeOf, today as todayIs, weekday, WEEKDAYS, type Day } from "../days.js";
import { byDay, finished, headingFor, movedLately, readAgo, weekSoFar, type DayGroup, type Row } from "../list.js";
import { clashOf } from "../match.js";
import { isEmpty, patch } from "../state.js";
import type { Course, Task } from "../types.js";
import type { Open } from "./app.js";
import type { IconName } from "./icons.js";
import { Empty, FROM, Gear, Icon, KIND, KIND_ICON, Tick, Tile, colourOf, plural } from "./parts.js";
import { Scene } from "./scene.js";
import { Sources, Welcome } from "./setup.js";
import { change, useApp } from "./store.js";

export function HomeScreen({ open, id }: { open: Open; id: string | null }) {
  const { state, today } = useApp(), [showDone, setShowDone] = useState(false), [far, setFar] = useState(false);
  if (isEmpty(state)) return <Welcome />;

  const course = state.courses.find((c) => c.id === id), mine = course ? state.tasks.filter((t) => t.course === course.id) : state.tasks;
  const week = weekSoFar(mine, today), done = finished(mine), study = studyToday(state, today).filter((x) => !course || x.task.course === course.id);
  const all = byDay(mine, today), groups = study.length && !all.some((g) => g.day === today) ? withToday(all, today) : all;
  // Anything more than four weeks off stays folded, so a whole semester doesn't bury what's near.
  const isFar = (g: DayGroup) => !course && !!g.day && daysBetween(today, g.day) > 28, shown = far ? groups : groups.filter((g) => !isFar(g)), hidden = groups.filter((g) => !shown.includes(g));
  const first = groups.find((g) => g.day && g.rows.length)?.rows[0];
  return (
    <div class="home">
      <Scene done={week.done} left={week.left} courses={state.courses}>
        <div class="over">
          <div class="bar">
            {state.courses.length > 1 ? <label class="chooser class" style={colourOf(course)}><select aria-label="Show" value={course?.id ?? ""} onChange={(e) => { const v = e.currentTarget.value; location.hash = v ? `home/${v}` : "home"; }}><option value="">All classes</option>{state.courses.map((c) => <option key={c.id} value={c.id}>{c.short}</option>)}</select><Icon name="caret-down-bold" /></label> : <span />}
            <Gear />
          </div>
          <h1>{week.big}</h1>
          <p>{week.small}{week.late > 0 && <span class="late-pill">{week.late} late</span>}</p>
        </div>
      </Scene>
      <Strip groups={groups} today={today} />
      <Fixes open={open} course={course} />
      <div class="list">
        {!state.tasks.length ? <section class="sources-now"><h2>Now add your due dates</h2><p>Start with whichever is easiest. You check everything before it's added.</p><Sources open={open} /></section>
          : !groups.length && <Empty icon="tent" title="All clear"><p>Nothing left to do{course ? ` for ${course.short}` : ""}. If that seems wrong, a due date might not be on here yet.</p><button class="strong" onClick={() => open.add({ course: course?.id })}>Add something</button></Empty>}
        {shown.map((g) => (
          <section key={g.key} id={`day-${g.key}`} class={g.key === "late" ? "late" : ""}>
            <h2>{g.title}{g.away && <small>{g.away}</small>}{g.key === "none" && <small>Ask, or check the syllabus again</small>}</h2>
            <ul class="rows">
              {g.rows.map((r) => <RowCard key={r.id} row={r} today={today} open={open} first={r === first} late={g.key === "late"} />)}
              {g.day === today && study.map((x) => <StudyCard key={x.session.id} {...x} />)}
            </ul>
          </section>
        ))}
        {hidden.length > 0 && <p><button class="wide" onClick={() => setFar(true)}>Show {hidden.reduce((n, g) => n + g.rows.length, 0)} more, up to {headingFor(hidden.at(-1)!.day!, today).title}</button></p>}
        {done.length > 0 && (
          <section class="done">
            <h2><button class="fold" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}><Icon name={showDone ? "caret-down-bold" : "caret-right-bold"} />Finished ({done.length})</button></h2>
            {showDone && <ul class="rows">{done.map((t) => (
              <li key={t.id} class="row" style={colourOf(state.courses.find((c) => c.id === t.course))}><button class="open" onClick={() => open.task(t.id)}><Tile icon={KIND_ICON[t.kind]} /><span class="words"><b class="title">{t.title}</b><span class="meta"><span>{state.courses.find((c) => c.id === t.course)?.short ?? KIND[t.kind]}</span></span></span></button><Tick done name={t.title} onClick={() => tick(t)} /></li>))}</ul>}
          </section>
        )}
      </div>
    </div>
  );
}

const tick = (t: Task) => change((s) => ({ ...s, tasks: patch(s.tasks, t.id, { done: t.done ? null : Date.now() }) }), t.done ? undefined : `Done: ${t.title}`);
const tickStep = ({ task, step }: Row) => change((s) => ({ ...s, tasks: patch(s.tasks, task.id, { steps: task.steps.map((x) => (x.id === step!.id ? { ...x, done: true } : x)) }) }), `Done: ${step!.title}`);

/** The next seven days at a glance. Pressing one jumps to it. */
function Strip({ groups, today }: { groups: DayGroup[]; today: Day }) {
  const { state } = useApp();
  return (
    <ol class="strip" aria-label="The next seven days">{Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((d) => {
      const rows = groups.find((g) => g.day === d)?.rows ?? [];
      return (
        <li key={d}><button class={d === today ? "now" : ""} disabled={!rows.length} aria-label={`${headingFor(d, today).title}, ${rows.length ? `${plural(rows.length, "thing")} due` : "nothing due"}`} onClick={() => document.getElementById(`day-${d}`)?.scrollIntoView({ behavior: "smooth" })}>
          <span>{WEEKDAYS[weekday(d)].slice(0, 3)}</span><b>{+d.slice(8)}</b><i>{rows.slice(0, 4).map((r) => <i key={r.id} style={colourOf(state.courses.find((c) => c.id === r.task.course))} />)}</i>
        </button></li>
      );
    })}</ol>
  );
}

/** Things worth sorting out, one card each: dates that disagree, the weekly check, an old Brightspace file. */
function Fixes({ open, course }: { open: Open; course: Course | undefined }) {
  const { state, today } = useApp(), ago = readAgo(state.lastBrightspace, today);
  const clashes = state.tasks.filter((t) => clashOf(t) && (!course || t.course === course.id));
  const cards: { key: string; icon: IconName; title: string; about: string; kind: string; go: () => void }[] = clashes.map((t) => ({ key: t.id, icon: "signpost", kind: "warn", title: `${t.title} has two different dates`, about: "Pick the right one", go: () => open.task(t.id) }));
  if (!course && checkIsDue(state, today)) cards.push({ key: "check", icon: "list-checks", kind: "good", title: "Weekly check-up", about: "2 minutes, so nothing gets missed", go: open.check });
  if (!course && state.lastBrightspace && daysBetween(state.lastBrightspace, today) >= 7) cards.push({ key: "stale", icon: "calendar-dots", kind: "good", title: "Get the latest from Brightspace", about: `Last read ${ago}, dates may have moved`, go: () => open.add({ view: "brightspace" }) });
  if (!cards.length) return null;
  return <ul class={`fixes${cards.length === 1 ? " only" : ""}`}>{cards.map((c) => <li key={c.key}><button class={c.kind} onClick={c.go}><Tile icon={c.icon} /><span class="words"><b>{c.title}</b><small>{c.about}</small></span><Icon name="caret-right-bold" /></button></li>)}</ul>;
}

function RowCard({ row, today, open, first, late }: { row: Row; today: Day; open: Open; first: boolean; late: boolean }) {
  const { state } = useApp(), { task, step, due } = row, title = step ? step.title : task.title, course = state.courses.find((c) => c.id === task.course);
  const clash = step ? null : clashOf(task), moved = step || clash ? null : movedLately(task, today), time = due && timeOf(due), left = due && timeLeft(due, new Date()), isOver = left === "time's up" && listDay(due!) === today && todayIs() === today;
  const when = !due ? "" : late ? sayLeft(daysBetween(today, listDay(due))) : first ? sayDue(due, today) : time ? (time === "00:00" ? "Midnight" : sayTime(time)) : "";
  const finish = () => (step ? tickStep(row) : tick(task));
  return (
    <li class={`row${first ? " first" : ""}`} style={colourOf(course)}>
      <button class="open" onClick={() => open.task(task.id)}>
        <Tile icon={step ? "flag-pennant" : KIND_ICON[task.kind]} />
        <span class="words">
          {first && <span class="next">Next up</span>}
          <b class="title">{title}</b>
          <span class="meta"><span>{course?.short ?? KIND[task.kind]}</span>{when && <span class={late || isOver ? "bad" : ""}>{when}</span>}</span>
          {step && <span class="extra">Step of {task.title}</span>}
          {!step && task.steps.length > 0 && <span class="extra">{task.steps.filter((s) => s.done).length} of {plural(task.steps.length, "step")} done</span>}
          {clash && <span class="extra">{clash.map((d, i) => <Fragment key={i}>{i > 0 && ", "}{d.sources.length ? [...new Set(d.sources.map((s) => FROM[s.from]))].join(" and ") : "You"} says {sayWhen(d.due, today)}</Fragment>)}</span>}
          {moved && <span class="extra">Moved from {sayWhen(moved, today)}</span>}
        </span>
      </button>
      {first ? <div class="acts"><Tick done={false} name={title} words="Mark as done" onClick={finish} />{left && !isOver && <span>{left}</span>}</div> : <Tick done={false} name={title} onClick={finish} />}
    </li>
  );
}

type Study = ReturnType<typeof studyToday>[number];
/** Study sessions only show on the day, so they don't bury the deadlines. */
const studyToday = (s: ReturnType<typeof useApp>["state"], today: Day) => s.plans.flatMap((plan) => {
  const task = s.tasks.find((t) => t.id === plan.task && !t.done);
  return task ? plan.sessions.filter((x) => x.day === today && !x.done).map((session) => ({ plan, task, session })) : [];
});
const withToday = (groups: DayGroup[], today: Day): DayGroup[] => { const late = groups.filter((g) => g.key === "late"); return [...late, { key: today, day: today, rows: [], ...headingFor(today, today) }, ...groups.filter((g) => !late.includes(g))]; };

function StudyCard({ plan, task, session: x }: Study) {
  const { state } = useApp(), course = state.courses.find((c) => c.id === task.course);
  const finish = () => change((s) => ({ ...s, plans: patch(s.plans, plan.id, { sessions: plan.sessions.map((y) => (y.id === x.id ? { ...y, done: true } : y)) }) }), `Done: ${x.title}`);
  return (
    <li class="row" style={colourOf(course)}>
      <a class="open" href="#exams"><Tile icon="brain" /><span class="words"><b class="title">Study {x.title}</b><span class="meta"><span>{course?.short ?? "Study"}</span><span>{x.minutes} min for {task.title}</span></span></span></a>
      <Tick done={false} name={x.title} onClick={finish} />
    </li>
  );
}
