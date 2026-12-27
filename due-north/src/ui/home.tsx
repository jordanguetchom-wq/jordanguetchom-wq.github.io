// The Home screen: how the week is going, what's next, and the days after that.

import { h } from "../../vendor/preact.js";
import { checkIsDue } from "../check.js";
import { daysBetween, listDay, sayDue, sayLeft, sayTime, sayWhen, timeLeft, timeOf, today as todayIs, type Day } from "../days.js";
import { finished, homeList, movedLately, readAgo, weekSoFar, type Row } from "../list.js";
import { clashOf } from "../match.js";
import { isEmpty, patch } from "../state.js";
import type { Course, Task } from "../types.js";
import type { Open } from "./app.js";
import { Empty, Fold, Gear, Icon, KIND, Meta, Tick } from "./parts.js";
import { Scene } from "./scene.js";
import { Sources, Welcome } from "./setup.js";
import { change, useApp } from "./store.js";

export function HomeScreen({ open, id }: { open: Open; id: string | null }) {
  const { state, today } = useApp();
  if (isEmpty(state)) return <Welcome />;

  const course = state.courses.find((c) => c.id === id), mine = course ? state.tasks.filter((t) => t.course === course.id) : state.tasks;
  const week = weekSoFar(mine, today), done = finished(mine), { next, soon, later, noDate } = homeList(mine, state.plans, today), nextDay = next && listDay(next.due!);
  const lines = (rows: Row[], under: Under) => <ul class="rows">{rows.map((r) => <Line key={r.id} row={r} under={under} today={today} open={open} oneClass={!!course} />)}</ul>;
  return (
    <div class="home">
      <Scene done={week.done.length} left={week.left.length}>
        <div class="over">
          <div class="bar">
            {state.courses.length > 1 ? <label class="chooser"><select aria-label="Show" value={course?.id ?? ""} onChange={(e) => { const v = e.currentTarget.value; location.hash = v ? `home/${v}` : "home"; }}><option value="">All classes</option>{state.courses.map((c) => <option key={c.id} value={c.id}>{c.short}</option>)}</select><Icon name="caret-down-bold" /></label> : <span />}
            <Gear />
          </div>
          <h1>{week.big}</h1>
          <p>{week.small}{week.late > 0 && <span class="late-pill">{week.late} late</span>}</p>
        </div>
      </Scene>
      <div class="now">
        {next && <NextUp row={next} today={today} open={open} oneClass={!!course} />}
        <HeadsUp open={open} course={course} />
      </div>
      <div class="list">
        {!state.tasks.length ? <section class="sources-now"><h2>Now add your due dates</h2><p>Start with whichever is easiest. You check everything before it's added.</p><Sources open={open} /></section>
          : !next && !soon.length && !noDate.length && <Empty icon="tent" title="All clear"><p>Nothing left to do{course ? ` for ${course.short}` : ""}. If that seems wrong, a due date might not be on here yet.</p><button class="strong" onClick={() => open.add({ course: course?.id })}>Add something</button></Empty>}
        {/* A reminder can lead to a day. If what's next is due that day too, it leads to that instead. */}
        {soon.map((g) => <section key={g.key} id={g.key === nextDay ? undefined : `day-${g.key}`} class={g.key === "late" ? "late" : ""}><h2>{g.title}{g.away && <small>{g.away}</small>}</h2>{lines(g.rows, g.key === "late" ? "late" : "day")}</section>)}
        {/* One class is a short list, so all of it shows. */}
        {later.length > 0 && (course ? <section><h2>Later</h2>{lines(later, "later")}</section> : <Fold title="Later" value={later.length}>{lines(later, "later")}</Fold>)}
        {noDate.length > 0 && <Fold title="No due date yet" value={noDate.length}><p class="grey">Ask, or check the syllabus again.</p>{lines(noDate, "none")}</Fold>}
        {done.length > 0 && <Fold title="Finished" value={done.length}><ul class="rows done">{done.map((t) => (
          <li key={t.id} class="row"><Tick done name={t.title} onClick={() => tick(t)} /><button class="open" onClick={() => open.task(t.id)}><b class="title">{t.title}</b><Meta><span>{state.courses.find((c) => c.id === t.course)?.short ?? KIND[t.kind]}</span></Meta></button></li>))}</ul></Fold>}
      </div>
    </div>
  );
}

const tick = (t: Task) => change((s) => ({ ...s, tasks: patch(s.tasks, t.id, { done: t.done ? null : Date.now() }) }), t.done ? undefined : `Done: ${t.title}`);
const titleOf = ({ task, step, study }: Row) => (study ? `Study ${study.session.title}` : step ? step.title : task.title);
/** Ticks off whatever the line is: a task, one step of it, or some studying. */
function finish({ task, step, study }: Row) {
  if (study) change((s) => ({ ...s, plans: patch(s.plans, study.plan.id, { sessions: study.plan.sessions.map((x) => (x.id === study.session.id ? { ...x, done: true } : x)) }) }), `Done: ${study.session.title}`);
  else if (step) change((s) => ({ ...s, tasks: patch(s.tasks, task.id, { steps: task.steps.map((x) => (x.id === step.id ? { ...x, done: true } : x)) }) }), `Done: ${step.title}`);
  else tick(task);
}
const isOver = (due: string, today: Day) => timeLeft(due, new Date()) === "time's up" && listDay(due) === today && todayIs() === today;

/** The one thing to do next, with a button that says what the circles in the list do. */
function NextUp({ row, today, open, oneClass }: { row: Row; today: Day; open: Open; oneClass: boolean }) {
  const { state } = useApp(), { task, step } = row, due = row.due!, course = state.courses.find((c) => c.id === task.course), over = isOver(due, today), left = timeLeft(due, new Date());
  return (
    <section class="next" id={`day-${listDay(due)}`} aria-label="Next up">
      <button class="open" onClick={() => open.task(task.id)}>
        <span class="when"><span>Next up</span>{over ? <span class="look">Time's up</span> : left && <span>{left}</span>}</span>
        <b class="title">{titleOf(row)}</b>
        <Meta>{!oneClass && <span>{course?.short ?? KIND[task.kind]}</span>}{step && <span>{task.title}</span>}<span>{sayDue(due, today)}</span></Meta>
      </button>
      <Tick done={false} name={titleOf(row)} words="Mark as done" onClick={() => finish(row)} />
    </section>
  );
}

/** What a line is under decides what it still has to say: a day only needs the time. */
type Under = "late" | "day" | "later" | "none";

function Line({ row, under, today, open, oneClass }: { row: Row; under: Under; today: Day; open: Open; oneClass: boolean }) {
  const { state } = useApp(), { task, step, study, due } = row, course = state.courses.find((c) => c.id === task.course), isTask = !step && !study;
  const clash = isTask && clashOf(task), moved = isTask && !clash ? movedLately(task, today) : null, time = due && timeOf(due);
  const when = study ? `${study.session.minutes} min` : !due ? "" : under === "late" ? sayLeft(daysBetween(today, listDay(due))) : under === "later" ? sayWhen(due, today) : time ? (time === "00:00" ? "Midnight" : sayTime(time)) : "";
  return (
    <li class="row">
      <Tick done={false} name={titleOf(row)} onClick={() => finish(row)} />
      <button class="open" onClick={() => (study ? (location.hash = "exams") : open.task(task.id))}>
        <b class="title">{titleOf(row)}</b>
        <Meta>
          {!oneClass && <span>{course?.short ?? KIND[task.kind]}</span>}
          {!isTask && <span>{task.title}</span>}
          {clash ? <span class="look">Two different dates</span> : when && <span class={due && (under === "late" || isOver(due, today)) ? "look" : ""}>{when}</span>}
          {moved && <span>was {sayWhen(moved, today)}</span>}
        </Meta>
      </button>
    </li>
  );
}

/** The most useful thing to sort out, one at a time: dates that disagree, then the weekly check, then an old Brightspace file. */
function HeadsUp({ open, course }: { open: Open; course: Course | undefined }) {
  const { state, today } = useApp(), clash = state.tasks.find((t) => clashOf(t) && (!course || t.course === course.id));
  const say = (title: string, about: string, go: () => void) => <button class="heads-up" onClick={go}><Icon name="flag-pennant" /><span class="words"><b>{title}</b><small>{about}</small></span><Icon name="caret-right-bold" /></button>;
  if (clash) return say(`${clash.title} has two different dates`, "Pick the right one", () => open.task(clash.id));
  if (course) return null;
  if (checkIsDue(state, today)) return say("Weekly check-up", "2 minutes, so nothing gets missed", open.check);
  if (state.lastBrightspace && daysBetween(state.lastBrightspace, today) >= 7) return say("Get the latest from Brightspace", `Last read ${readAgo(state.lastBrightspace, today)}, dates may have moved`, () => open.add({ view: "brightspace" }));
  return null;
}
