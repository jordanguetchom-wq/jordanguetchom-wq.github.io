// The Workload screen: each coming week is a mountain, and the taller it is, the more work it holds.

import { h, Fragment, useEffect, useRef, useState } from "../../vendor/preact.js";
import { addDays, daysBetween, mondayOf, sayDay, sayShort, type Day } from "../days.js";
import type { Course, Task } from "../types.js";
import { USUAL_HOURS, weeksAhead, type Load, type Week } from "../weeks.js";
import type { Open } from "./app.js";
import { ClassTag, Empty, Icon, KIND, KIND_ICON, Tile, Top, colourOf, plural } from "./parts.js";
import { useApp } from "./store.js";

const round = (n: number) => (n < 10 ? Math.round(n * 2) / 2 : Math.round(n));
const sayHours = (n: number) => `${round(n)} h`;
const sayWeek = (start: Day) => { const end = addDays(start, 6); return `${sayShort(start)} – ${start.slice(5, 7) === end.slice(5, 7) ? +end.slice(8) : sayShort(end)}`; };
const nameOf = (w: Week, weeks: Week[]) => (w === weeks[0] ? "This week" : w === weeks[1] ? "Next week" : sayWeek(w.start));
const holds = (w: Week) => [w.hours > 0 && `about ${plural(round(w.hours), "hour")} of work`, w.exams > 0 && plural(w.exams, "exam")].filter(Boolean).join(" and ");
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function WorkloadScreen({ open }: { open: Open }) {
  const { state, today } = useApp(), [picked, setPicked] = useState<Day | null>(null);
  const count = Math.max(6, Math.min(20, Math.floor(daysBetween(mondayOf(today), state.term.end) / 7) + 1)), weeks = weeksAhead(state.tasks, state.plans, today, count);
  const shown = weeks.find((w) => w.start === picked) ?? weeks[0], heavy = weeks.find((w) => w.heavy), task = (id: string) => state.tasks.find((t) => t.id === id);
  const advice = (w: Week) => w.advice && `Start ${task(w.advice.task)?.kind === "exam" ? "studying for " : ""}${task(w.advice.task)?.title} ${w.advice.week === weeks[0].start ? "this week" : w.advice.week === weeks[1].start ? "next week" : `the week of ${sayShort(w.advice.week)}`}, while it's quieter.`;
  if (!weeks.some((w) => w.loads.length)) return (
    <div class="workload"><Top title="Workload" /><Empty icon="mountains" title="No climbs yet"><p>Once your due dates are in, this shows which weeks will be heavy, early enough to do something about it.</p><button class="strong" onClick={() => open.add()}>Add due dates</button></Empty></div>
  );
  return (
    <div class="workload">
      <Top title="Workload" />
      {heavy ? (
        <button class="callout" onClick={() => setPicked(heavy.start)}><Tile icon="warning" /><span class="words"><b>{heavy === weeks[0] ? "This is a tough week" : heavy === weeks[1] ? "Next week is a tough one" : `The week of ${sayShort(heavy.start)} is a tough one`}</b><span>{cap(holds(heavy))}. {advice(heavy)}</span></span></button>
      ) : <p class="lead">No heavy weeks coming up.</p>}
      <Range weeks={weeks} shown={shown} onPick={setPicked} />
      <p class="key">Taller means more work. <span><Icon name="flag-pennant" /> is an exam.</span> Press a week to see what's in it.</p>
      <section class="week" aria-live="polite">
        <h2>{nameOf(shown, weeks)}{shown !== weeks[0] && shown !== weeks[1] ? null : <small>{sayWeek(shown.start)}</small>}</h2>
        {shown.loads.length ? <>
          <p>{holds(shown) ? `${cap(holds(shown))}.` : "Nothing big."}{shown !== heavy && shown.heavy && ` ${advice(shown) ?? ""}`}</p>
          {shown.hours > 0 && <Split week={shown} courses={state.courses} />}
          <ul class="rows">{shown.loads.map((l) => <LoadCard key={l.id} load={l} task={state.tasks.find((t) => t.id === l.task)} course={state.courses.find((c) => c.id === l.course)} open={open} today={today} />)}</ul>
        </> : <p>Nothing on the list for this week.</p>}
      </section>
      <p class="grey">The hours are rough guesses: {(["homework", "quiz", "lab", "exam", "project"] as const).map((k) => `${KIND[k].toLowerCase()} ${USUAL_HOURS[k]}`).join(", ")}. Open anything on your list to put in your own number.</p>
    </div>
  );
}

const COLUMN = 60, GROUND = 200, TALLEST = 150;

/** The mountains. A tall one with snow on top is a heavy week, and a flag is an exam. */
function Range({ weeks, shown, onPick }: { weeks: Week[]; shown: Week; onPick: (d: Day) => void }) {
  const most = Math.max(10, ...weeks.map((w) => w.hours)), tall = (w: Week) => (w.hours ? Math.max(10, (w.hours / most) * TALLEST) : 0);
  const box = useRef<HTMLOListElement>(null), moved = useRef(false);
  useEffect(() => { if (moved.current) box.current?.querySelector("[aria-pressed=true]")?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" }); moved.current = true; }, [shown.start]);
  const peaks = weeks.map((w, i) => ({ w, x: (i + 0.5) * COLUMN, top: GROUND - tall(w), size: tall(w) })).filter((p) => p.size).sort((a, b) => b.size - a.size);
  return (
    <div class="range"><div class="track" style={{ minWidth: `${weeks.length * 48}px` }}>
      <svg viewBox={`0 0 ${weeks.length * COLUMN} ${GROUND}`} preserveAspectRatio="none" aria-hidden="true">{peaks.map(({ w, x, top, size }) => (
        <g key={w.start} class={w === shown ? "on" : ""}>
          <path class="lit" d={`M${x} ${top}L${x - 42} ${GROUND}H${x + 8}L${x - 3} ${top + size * 0.62}L${x + 6} ${top + size * 0.3}z`} />
          <path class="shade" d={`M${x} ${top}L${x + 42} ${GROUND}H${x + 8}L${x - 3} ${top + size * 0.62}L${x + 6} ${top + size * 0.3}z`} />
          {w.heavy && <path class="snow" d={`M${x} ${top}L${x - 10.5} ${top + size * 0.25}L${x - 4} ${top + size * 0.2}L${x + 1} ${top + size * 0.29}L${x + 5} ${top + size * 0.2}L${x + 10.5} ${top + size * 0.25}z`} />}
        </g>))}
      </svg>
      <ol ref={box}>{weeks.map((w, i) => (
        <li key={w.start}><button aria-pressed={w === shown} aria-label={`${nameOf(w, weeks)}, ${holds(w) || "nothing due"}${w.heavy ? ", heavy" : ""}`} onClick={() => onPick(w.start)}>
          <span class="hours" style={{ bottom: `${tall(w)}px` }}><b>{w.hours ? `${round(w.hours)}h` : ""}</b>{w.exams > 0 && <Icon name="flag-pennant" />}</span>
          <span class="name">{i === 0 ? "Now" : i === 1 ? "Next" : sayShort(w.start)}</span>
        </button></li>))}
      </ol>
    </div></div>
  );
}

/** How a week splits between classes, always in the same order. */
function Split({ week, courses }: { week: Week; courses: Course[] }) {
  const pieces = [...courses, undefined].map((c) => {
    const mine = week.loads.filter((l) => (c ? l.course === c.id : !courses.some((x) => x.id === l.course)) && l.hours > 0);
    return { c, hours: mine.reduce((sum, l) => sum + l.hours, 0), titles: mine.map((l) => l.title) };
  }).filter((p) => p.hours > 0);
  return (
    <div class="split">
      <span class="bar">{pieces.map((p) => <i key={p.c?.id ?? "none"} style={{ ...colourOf(p.c), flexGrow: p.hours }} title={`${p.c?.short ?? "No class"}, ${sayHours(p.hours)}: ${p.titles.join(", ")}`} />)}</span>
      <ul>{pieces.map((p) => <li key={p.c?.id ?? "none"}>{p.c ? <ClassTag course={p.c} /> : <span class="class">No class</span>} {sayHours(p.hours)}</li>)}</ul>
    </div>
  );
}

function LoadCard({ load, task, course, open, today }: { load: Load; task: Task | undefined; course: Course | undefined; open: Open; today: Day }) {
  return (
    <li class="row" style={colourOf(course)}><button class="open" onClick={() => open.task(load.task)}>
      <Tile icon={load.what === "study" ? "brain" : load.what === "step" ? "flag-pennant" : KIND_ICON[task?.kind ?? "other"]} />
      <span class="words"><b class="title">{load.title}</b><span class="meta">{course && <span>{course.short}</span>}<span>{sayDay(load.day, today)}</span></span></span>
      <span class="takes">{load.hours ? sayHours(load.hours) : "Exam"}</span>
    </button></li>
  );
}
