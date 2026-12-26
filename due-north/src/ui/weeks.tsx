// The Weeks screen: how much work each coming week holds, to see the bad ones early.

import { h, Fragment, useState } from "../../vendor/preact.js";
import { addDays, daysBetween, mondayOf, sayDay, sayShort, type Day } from "../days.js";
import type { Course } from "../types.js";
import { USUAL_HOURS, weeksAhead, type Load, type Week } from "../weeks.js";
import type { Open } from "./app.js";
import { ClassTag, KIND, colourOf, plural } from "./parts.js";
import { useApp } from "./store.js";

const sayHours = (n: number) => `${n < 10 ? Math.round(n * 2) / 2 : Math.round(n)} h`;
const sayWeek = (start: Day) => { const end = addDays(start, 6); return `${sayShort(start)} – ${start.slice(5, 7) === end.slice(5, 7) ? +end.slice(8) : sayShort(end)}`; };

export function WeeksScreen({ open }: { open: Open }) {
  const { state, today } = useApp();
  const left = Math.max(6, Math.min(20, Math.floor(daysBetween(mondayOf(today), state.term.end) / 7) + 1));
  const [count, setCount] = useState(8), busy = state.courses.filter((c) => state.tasks.some((t) => t.course === c.id && !t.done));
  return (
    <div class="weeks">
      <header class="top"><h1>Weeks</h1></header>
      <p class="lead">Hours of work due each week. Press a week to see what's in it.</p>
      {busy.length > 1 && <p class="legend">{busy.map((c) => <ClassTag key={c.id} course={c} />)}</p>}
      <WeekBars count={Math.min(count, left)} open={open} />
      {left > count && <p><button onClick={() => setCount(20)}>Show the rest of the term</button></p>}
      <p class="grey">The hours are rough guesses: {(["homework", "quiz", "lab", "exam", "project"] as const).map((k) => `${KIND[k].toLowerCase()} ${USUAL_HOURS[k]}`).join(", ")}. Open anything on the list to put in your own number. An exam with a study plan counts by its study sessions.</p>
    </div>
  );
}

/** One bar per week, split by class. */
export function WeekBars({ count, small, open }: { count: number; small?: boolean; open?: Open }) {
  const { state, today } = useApp(), [shown, setShown] = useState<Day | null>(null);
  const weeks = weeksAhead(state.tasks, state.plans, today, count), most = Math.max(10, ...weeks.map((w) => w.hours));
  return (
    <ol class={`bars${small ? " small" : ""}`}>
      {weeks.map((w, i) => {
        const name = i === 0 ? "This week" : i === 1 ? "Next week" : sayWeek(w.start), isOpen = shown === w.start;
        const row = <><span class="week">{name}{!small && i < 2 && <small>{sayWeek(w.start)}</small>}</span><Bar week={w} most={most} courses={state.courses} /></>;
        return (
          <li key={w.start} class={w.heavy ? "heavy" : ""}>
            {small ? <div class="bar-row">{row}</div> : <button class="bar-row" aria-expanded={isOpen} onClick={() => setShown(isOpen ? null : w.start)}>{row}</button>}
            {w.heavy && !small && <p class="bad">{w.exams > 1 ? `Heavy week: ${w.exams} exams.` : "Heavy week."}{w.advice && ` Start ${state.tasks.find((t) => t.id === w.advice!.task)?.title} ${w.advice.week === weeks[0].start ? "this week" : `the week of ${sayShort(w.advice.week)}`}, while it's quieter.`}</p>}
            {isOpen && (w.loads.length ? <ul class="loads">{w.loads.map((l) => <LoadLine key={l.id} load={l} course={state.courses.find((c) => c.id === l.course)} open={open} year={today.slice(0, 4)} />)}</ul> : <p class="empty">Nothing on the list for this week.</p>)}
          </li>
        );
      })}
    </ol>
  );
}

function Bar({ week, most, courses }: { week: Week; most: number; courses: Course[] }) {
  // Always the same order, so a class keeps its place from week to week.
  const pieces = [...courses, undefined].map((c) => {
    const mine = week.loads.filter((l) => (c ? l.course === c.id : !courses.some((x) => x.id === l.course)) && l.hours > 0);
    return { c, hours: mine.reduce((sum, l) => sum + l.hours, 0), titles: mine.map((l) => l.title) };
  }).filter((p) => p.hours > 0);
  return (
    <span class="bar">
      {pieces.map((p) => <i key={p.c?.id ?? "none"} style={{ ...colourOf(p.c), flexBasis: `${(p.hours / most) * 100}%` }} data-tip={`${p.c?.short ?? "No class"}, ${sayHours(p.hours)}: ${p.titles.slice(0, 3).join(", ")}${p.titles.length > 3 ? ` and ${p.titles.length - 3} more` : ""}`} />)}
      <b>{week.hours ? sayHours(week.hours) : week.exams ? plural(week.exams, "exam") : week.loads.length ? "Light" : "Nothing"}</b>
    </span>
  );
}

function LoadLine({ load, course, open, year }: { load: Load; course: Course | undefined; open?: Open; year: string }) {
  return <li><time>{sayDay(load.day, year)}</time><button class="title" onClick={() => open?.task(load.task)}>{load.title}</button><ClassTag course={course} /><span class="grey">{load.hours ? `${load.guess ? "about " : ""}${sayHours(load.hours)}` : "exam day"}</span></li>;
}
