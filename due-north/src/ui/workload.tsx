// The Workload screen: each coming week is a mountain, and the taller it is, the more work it holds.

import { h, Fragment, useEffect, useRef, useState } from "../../vendor/preact.js";
import { addDays, daysBetween, mondayOf, sayShort, weekday, WEEKDAYS, type Day } from "../days.js";
import { USUAL_HOURS, weeksAhead, type Week } from "../weeks.js";
import type { Open } from "./app.js";
import { Empty, Fold, Icon, KIND, Meta, Top, plural } from "./parts.js";
import { useApp } from "./store.js";

const round = (n: number) => (n < 10 ? Math.round(n * 2) / 2 : Math.round(n));
const sayWeek = (start: Day) => { const end = addDays(start, 6); return `${sayShort(start)} – ${start.slice(5, 7) === end.slice(5, 7) ? +end.slice(8) : sayShort(end)}`; };
const nameOf = (w: Week, weeks: Week[]) => (w === weeks[0] ? "This week" : w === weeks[1] ? "Next week" : sayWeek(w.start));
const holds = (w: Week) => [w.hours > 0 && `about ${plural(round(w.hours), "hour")}`, w.exams > 0 && plural(w.exams, "exam")].filter(Boolean).join(" and ");

export function WorkloadScreen({ open }: { open: Open }) {
  const { state, today } = useApp(), [picked, setPicked] = useState<Day | null>(null);
  const count = Math.max(6, Math.min(20, Math.floor(daysBetween(mondayOf(today), state.term.end) / 7) + 1)), weeks = weeksAhead(state.tasks, state.plans, today, count);
  const shown = weeks.find((w) => w.start === picked) ?? weeks[0], heavy = weeks.find((w) => w.heavy), early = heavy?.advice && state.tasks.find((t) => t.id === heavy.advice!.task);
  if (!weeks.some((w) => w.loads.length)) return (
    <div class="workload"><Top title="Workload" /><Empty icon="mountains" title="No climbs yet"><p>Once your due dates are in, this shows which weeks will be heavy, early enough to do something about it.</p><button class="strong" onClick={() => open.add()}>Add due dates</button></Empty></div>
  );
  return (
    <div class="workload">
      <Top title="Workload" />
      <p class="lead">{!heavy ? "No tough weeks coming up." : <>
        <b class="look">{heavy === weeks[0] ? "This week is a tough one." : heavy === weeks[1] ? "Next week is a tough one." : `The week of ${sayShort(heavy.start)} is a tough one.`}</b>
        {early && ` Start ${early.kind === "exam" ? "studying for " : ""}${early.title} ${heavy.advice!.week === weeks[0].start ? "this week" : heavy.advice!.week === weeks[1].start ? "next week" : `the week of ${sayShort(heavy.advice!.week)}`}, while it's quieter.`}</>}</p>
      <Range weeks={weeks} shown={shown} onPick={setPicked} />
      <section class="week" aria-live="polite">
        <h2>{nameOf(shown, weeks)}<small>{holds(shown)}</small></h2>
        {shown.loads.length ? <ul class="rows">{shown.loads.map((l) => (
          <li key={l.id} class="row"><button class="open" onClick={() => open.task(l.task)}>
            <b class="title">{l.title}</b><Meta>{l.course && <span>{state.courses.find((c) => c.id === l.course)?.short}</span>}{l.what !== "study" && <span>{WEEKDAYS[weekday(l.day)]}</span>}</Meta>
          </button><span class="takes">{l.hours ? `${round(l.hours)} h` : "Exam"}</span></li>))}</ul> : <p class="grey">Nothing on the list for this week.</p>}
      </section>
      <Fold title="Where the hours come from"><p>They're rough guesses: {(["homework", "quiz", "lab", "exam", "project"] as const).map((k) => `${KIND[k].toLowerCase()} ${USUAL_HOURS[k]}`).join(", ")}. Open anything on your list to put in your own number.</p></Fold>
    </div>
  );
}

const COLUMN = 60, GROUND = 200, TALLEST = 150;

/** The mountains. An orange one is a tough week, and a flag is an exam. */
function Range({ weeks, shown, onPick }: { weeks: Week[]; shown: Week; onPick: (d: Day) => void }) {
  const most = Math.max(10, ...weeks.map((w) => w.hours)), tall = (w: Week) => (w.hours ? Math.max(10, (w.hours / most) * TALLEST) : 0);
  const box = useRef<HTMLOListElement>(null), moved = useRef(false);
  useEffect(() => { if (moved.current) box.current?.querySelector("[aria-pressed=true]")?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" }); moved.current = true; }, [shown.start]);
  const peaks = weeks.map((w, i) => ({ w, x: (i + 0.5) * COLUMN, top: GROUND - tall(w), size: tall(w) })).filter((p) => p.size).sort((a, b) => b.size - a.size);
  return (
    <div class="range"><div class="track" style={{ minWidth: `${weeks.length * 3.25}em` }}>
      <svg viewBox={`0 0 ${weeks.length * COLUMN} ${GROUND}`} preserveAspectRatio="none" aria-hidden="true">{peaks.map(({ w, x, top, size }) => (
        <g key={w.start} class={`${w === shown ? "on" : ""}${w.heavy ? " heavy" : ""}`}>
          <path class="lit" d={`M${x} ${top}L${x - 42} ${GROUND}H${x + 8}L${x - 3} ${top + size * 0.62}L${x + 6} ${top + size * 0.3}z`} />
          <path class="shade" d={`M${x} ${top}L${x + 42} ${GROUND}H${x + 8}L${x - 3} ${top + size * 0.62}L${x + 6} ${top + size * 0.3}z`} />
        </g>))}
      </svg>
      <ol ref={box}>{weeks.map((w, i) => (
        <li key={w.start}><button aria-pressed={w === shown} aria-label={`${nameOf(w, weeks)}, ${holds(w) || "nothing due"}${w.heavy ? ", a tough one" : ""}`} onClick={() => onPick(w.start)}>
          <span class="hours" style={{ bottom: `${tall(w)}px` }}><b>{w.hours ? `${round(w.hours)}h` : ""}</b>{w.exams > 0 && <Icon name="flag-pennant" />}</span>
          <span class="name"><span>{i === 0 ? "Now" : i === 1 ? "Next" : sayShort(w.start)}</span></span>
        </button></li>))}
      </ol>
    </div></div>
  );
}
