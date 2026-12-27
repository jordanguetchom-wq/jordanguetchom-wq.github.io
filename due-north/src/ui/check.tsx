// The weekly check: one class at a time, a minute or two in all.

import { h, useState } from "../../vendor/preact.js";
import { weeklyCheck, type CheckLine } from "../check.js";
import { daysBetween, sayWhen } from "../days.js";
import { dueOf } from "../match.js";
import { movedLately, readAgo } from "../list.js";
import { patch } from "../state.js";
import type { Open } from "./app.js";
import { AddOne } from "./add.js";
import { Dialog, Fold, Icon, Meta } from "./parts.js";
import { change, show, useApp } from "./store.js";

export function CheckSheet({ open, onClose }: { open: Open; onClose: () => void }) {
  const { state, today } = useApp(), [at, setAt] = useState(0);
  const [start] = useState(() => state.courses.map((c) => c.id)); // the order stays put while ticking through
  const all = weeklyCheck(state, today), c = all.find((x) => x.course.id === start[at]);
  if (!c) return null;
  const isLast = at === start.length - 1, ago = readAgo(state.lastBrightspace, today);
  const next = () => {
    change((s) => ({ ...s, courses: patch(s.courses, c.course.id, { checked: today }) }));
    if (isLast) { onClose(); show("All checked. See you next week."); } else setAt(at + 1);
  };
  const stale = at === 0 && (!state.lastBrightspace || daysBetween(state.lastBrightspace, today) >= 7);
  const about = ({ task, note }: CheckLine) => note === "late" ? <span class="look">Late</span> : note === "clash" ? <span class="look">Two different dates</span> : note === "new" ? <span>New</span> : note === "moved" ? <span>Moved{movedLately(task, today) && `, was ${sayWhen(movedLately(task, today)!, today)}`}</span> : null;
  return (
    <Dialog title={c.course.name} onClose={onClose} onBack={at > 0 ? () => setAt(at - 1) : undefined} foot={<button class="strong wide" onClick={next}><Icon name="check-bold" />{isLast ? "Looks right, finish" : "Looks right, next class"}</button>}>
      <p class="steps" role="img" aria-label={`Class ${at + 1} of ${start.length}`}>{start.map((id, i) => <i key={id} class={i <= at ? "on" : ""} />)}</p>
      {stale && <p class="notice"><span>{ago ? `Brightspace was last read ${ago}, so some of this may have moved.` : "Your Brightspace calendar isn't on here yet."}</span> <button onClick={() => { onClose(); open.add({ view: "brightspace" }); }}>{ago ? "Read it again" : "Add it"}</button></p>}
      <p class="lead">{c.quiet ? "Nothing in the next two weeks. Does that sound right?" : "Does this match what your prof has said?"}</p>
      {c.quiet && <p class="grey">{c.next && `The next thing is ${c.next.title}, ${sayWhen(dueOf(c.next)!, today)}. `}If something's missing, it'll be in the syllabus or your last few emails.</p>}
      {c.lines.length > 0 && <ul class="rows">{c.lines.map((l) => (
        <li key={l.task.id} class="row"><button class="open" onClick={() => open.task(l.task.id)}><b class="title">{l.task.title}</b><Meta><span>{dueOf(l.task) ? sayWhen(dueOf(l.task)!, today) : "No due date yet"}</span>{about(l)}</Meta></button></li>))}</ul>}
      <Fold title="Something's missing"><AddOne key={c.course.id} id="missing" course={c.course.id} /></Fold>
    </Dialog>
  );
}
