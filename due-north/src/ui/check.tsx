// The weekly check: one class at a time, a minute or two in all.

import { h, useState } from "../../vendor/preact.js";
import { weeklyCheck } from "../check.js";
import { sayWhen, sayShort } from "../days.js";
import { clashOf, dueOf } from "../match.js";
import { movedLately, readAgo } from "../list.js";
import { patch } from "../state.js";
import type { Task } from "../types.js";
import type { Open } from "./app.js";
import { AddOne } from "./add.js";
import { Dialog, Icon } from "./parts.js";
import { change, show, useApp } from "./store.js";

export function CheckSheet({ open, onClose }: { open: Open; onClose: () => void }) {
  const { state, today } = useApp(), [at, setAt] = useState(0), year = today.slice(0, 4);
  const [start] = useState(() => state.courses.map((c) => c.id)); // the order stays put while ticking through
  const all = weeklyCheck(state, today), c = all.find((x) => x.course.id === start[at]);
  if (!c) return null;
  const isLast = at === start.length - 1, ago = readAgo(state.lastBrightspace, today);
  const next = () => {
    change((s) => ({ ...s, courses: patch(s.courses, c.course.id, { checked: today }) }));
    if (isLast) { onClose(); show("All checked. See you next week."); } else setAt(at + 1);
  };
  const when = (t: Task) => clashOf(t)?.map((d) => sayWhen(d.due, year)).join(" or ") ?? (dueOf(t) ? sayWhen(dueOf(t)!, year) : "No due date yet");
  const line = (t: Task, note: string | null) => <li key={t.id}><button class="title" onClick={() => open.task(t.id)}>{t.title}</button><span>{when(t)}</span>{note && <small>{note}</small>}</li>;
  const block = (title: string, tasks: Task[], bad = false, note: (t: Task) => string | null = () => null) => tasks.length > 0 && <section class="group"><h3 class={bad ? "bad" : ""}>{title}</h3><ul class="short">{tasks.map((t) => line(t, note(t)))}</ul></section>;
  const wasMoved = (t: Task) => { const was = movedLately(t, today); return was ? `Was ${sayWhen(was, year)}` : null; };
  return (
    <Dialog title={c.course.name} course={c.course} onClose={onClose} onBack={at > 0 ? () => setAt(at - 1) : undefined} foot={<button class="strong wide" onClick={next}><Icon name="check-bold" />{isLast ? "Looks right, finish" : "Looks right, next class"}</button>}>
      <p class="steps" role="img" aria-label={`Class ${at + 1} of ${start.length}`}>{start.map((id, i) => <i key={id} class={i <= at ? "on" : ""} />)}</p>
      <p>Does this match what your prof has said?</p>
      {at === 0 && <p class="notice"><span>{ago ? `Brightspace was last read ${ago}.` : "You haven't added your Brightspace calendar yet."} A fresh file catches anything that moved.</span> <button onClick={() => { onClose(); open.add({ view: "brightspace" }); }}>{ago ? "Read it again" : "Add it"}</button></p>}
      {c.quiet && <p class="notice bad"><span>Nothing is due in the next two weeks{c.next ? `. The next thing is ${c.next.title}, ${sayWhen(dueOf(c.next)!, year)}` : ", or at any point after that"}. Does that sound right? If not, look at the syllabus or your last few emails from this class.</span></p>}
      {block("Late", c.late, true)}
      {block("Two different dates", c.clashes, true)}
      {block("Next two weeks", c.soon.filter((t) => !c.clashes.includes(t)))}
      {block("Moved since your last check", c.moved, false, wasMoved)}
      {block("New since your last check", c.fresh.filter((t) => !c.moved.includes(t)))}
      {block("Still no due date", c.undated)}
      <section class="group"><h3>Something missing?</h3><AddOne key={c.course.id} id="missing" course={c.course.id} /></section>
      {c.course.checked && <p class="grey">Last checked {sayShort(c.course.checked)}.</p>}
    </Dialog>
  );
}
