// Reminders in the phone app: turning them on at the end of setup, and choosing which ones in Settings.

import { h, Fragment, useEffect, type ComponentChildren } from "../../vendor/preact.js";
import { nowIs, sayDue, type Day } from "../days.js";
import { remindersFor, type Reminder } from "../reminders.js";
import { REMINDER_HOURS, USUAL_REMINDERS } from "../state.js";
import type { Reminders } from "../types.js";
import { Icon, plural } from "./parts.js";
import { phone } from "./phone.js";
import { change, hush, useApp } from "./store.js";

/** What to show someone who has nothing on their list yet. */
const EXAMPLES: Reminder[] = [
  { at: "", until: "", open: "home", title: "HW 4", text: "Due tomorrow at 11:59 PM · Thermo" },
  { at: "", until: "", open: "home", title: "The week ahead: 5 things due", text: "Mon: HW 5 (Thermo)\nWed: Quiz 2 (Dynamics)" },
];

/** The last step of setup. The phone only asks once or twice, so this says what it's for first. */
export function TurnOn() {
  const { state, today } = useApp(), next = state.tasks.length ? remindersFor(state, nowIs()).slice(0, 2) : [];
  useEffect(hush, []); // the message about what was just added would cover the button
  return (
    <>
      <h1>Want a heads-up before things are due?</h1>
      <p>You'll hear about it the evening before, and again a few hours before. You can change that in Settings.</p>
      <ul class="peeks">{(next.length ? next : EXAMPLES).map((r) => <Peek key={r.at + r.title} r={r} today={today} />)}</ul>
      <footer><button class="strong wide" onClick={() => phone?.allowReminders()}><Icon name="bell-ringing" />Turn on reminders</button><a class="button wide" href="#home">Not now</a></footer>
    </>
  );
}

/** A reminder, the way it looks on the phone. */
const Peek = ({ r, today }: { r: Reminder; today: Day }) => (
  <li class="peek"><img src="icons/icon.svg" alt="" width="40" height="40" /><span class="words"><small>Due North{r.at && ` · ${sayDue(r.at, today)}`}</small><b>{r.title}</b><span>{r.text}</span></span></li>
);

export function ReminderSettings() {
  const { state, today } = useApp(), on = state.reminders, next = remindersFor(state, nowIs())[0];
  const set = (more: Partial<Reminders>) => change((s) => ({ ...s, reminders: { ...s.reminders, ...more } }));
  const clock = (key: "evening" | "study" | "weekly", title: string, about: string) => (
    <Switch title={title} about={about} on={on[key] !== null} onFlip={(v) => set({ [key]: v ? USUAL_REMINDERS[key] : null })}>
      <input type="time" aria-label={`Time for ${title.toLowerCase()}`} value={on[key] ?? ""} onChange={(e) => { if (e.currentTarget.value) set({ [key]: e.currentTarget.value }); }} />
    </Switch>
  );
  if (phone?.reminders() !== "on") return <div class="notice stack"><p>Your phone isn't showing reminders from Due North yet.</p><p><button class="strong" onClick={() => phone?.allowReminders()}><Icon name="bell-ringing" />Turn on reminders</button></p></div>;
  return (
    <>
      <ul class="switches">
        {clock("evening", "The evening before", "What's due tomorrow")}
        <Switch title="On the day" about="How long before it's due" on={on.hours > 0} onFlip={(v) => set({ hours: v ? USUAL_REMINDERS.hours : 0 })}>
          <select aria-label="How long before" value={on.hours} onChange={(e) => set({ hours: +e.currentTarget.value })}>{REMINDER_HOURS.filter(Boolean).map((n) => <option key={n} value={n}>{plural(n, "hour")}</option>)}</select>
        </Switch>
        {clock("study", "Study days", "What's in your study plan")}
        {clock("weekly", "Sundays", "The week ahead")}
      </ul>
      {next ? <p class="grey">The next one is {sayDue(next.at, today).replace(/^To/, "to")}: {next.title}.</p> : <p class="grey">Nothing to remind you about right now.</p>}
      <p class="grey">Things with no time come up at 9 AM. Nothing rings between 11 PM and 8 AM.</p>
      <p><button onClick={() => phone?.remindNow(JSON.stringify(next ?? EXAMPLES[0]))}>Show me one now</button></p>
    </>
  );
}

function Switch({ title, about, on, onFlip, children }: { title: string; about: string; on: boolean; onFlip: (on: boolean) => void; children: ComponentChildren }) {
  return (
    <li class="switch">
      <label><b>{title}</b><input type="checkbox" role="switch" checked={on} onChange={(e) => onFlip(e.currentTarget.checked)} /></label>
      <div><small>{about}</small>{on && children}</div>
    </li>
  );
}
