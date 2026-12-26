// The Settings screen: your classes, the semester dates, reminders and backups.

import { h, Fragment, useState } from "../../vendor/preact.js";
import { toCalendar, type CalendarOptions } from "../calendarOut.js";
import { sayDay } from "../days.js";
import { dueOf } from "../match.js";
import { addCourse, COLOURS, emptyState, fromBackup, merge, patch, removeCourse, toBackup, type State } from "../state.js";
import type { Course } from "../types.js";
import type { Open } from "./app.js";
import { DayInput, Dialog, Field, Icon, Top, colourNumber, colourOf, plural } from "./parts.js";
import { InstallTip } from "./install.js";
import { phone } from "./phone.js";
import { ReminderSettings } from "./reminders.js";
import { saveFile } from "./files.js";
import { change, useApp } from "./store.js";

export function SettingsScreen({ open }: { open: Open }) {
  const { state, today } = useApp(), [name, setName] = useState(""), [editing, setEditing] = useState<string | null>(null), [reminders, setReminders] = useState(false);
  const [backup, setBackup] = useState<State | null>(null), [problem, setProblem] = useState(""), [clearing, setClearing] = useState(false), year = today.slice(0, 4);
  const add = () => { if (name.trim()) { change((s) => addCourse(s, name, today).state, `Added ${name.trim()}`); setName(""); } };
  const setTerm = (more: Partial<State["term"]>) => { const term = { ...state.term, ...more }; if (term.start < term.end) change((s) => ({ ...s, term })); };
  const load = async (file: File | undefined) => { if (!file) return; setProblem(""); try { setBackup(fromBackup(await file.text(), today)); } catch (e) { setProblem((e as Error).message); } };
  const editee = state.courses.find((c) => c.id === editing);
  return (
    <div class="settings">
      <Top title="Settings" />
      <section class="group"><h2>Your classes</h2>
      <ul class="courses">{state.courses.map((c) => {
        const mine = state.tasks.filter((t) => t.course === c.id), left = mine.filter((t) => !t.done);
        return <li key={c.id} style={colourOf(c)}><button onClick={() => setEditing(c.id)} aria-label={`Edit ${c.name}`}><i /><span class="words"><b>{c.name}</b><small>{left.length ? `${left.length} to do` : "Nothing to do"}{left.some((t) => !dueOf(t)) && `, ${left.filter((t) => !dueOf(t)).length} with no date`}{c.checked && `, checked ${sayDay(c.checked, year)}`}</small></span><Icon name="pencil-simple-bold" /></button></li>;
      })}</ul>
      <form class="pair" onSubmit={(e) => { e.preventDefault(); add(); }}><input type="text" aria-label="New class" placeholder="ME 310 Thermodynamics" value={name} onInput={(e) => setName(e.currentTarget.value)} /><button disabled={!name.trim()}>Add class</button></form>
      {state.courses.length > 0 && <p><button onClick={open.check}><Icon name="list-checks" />Do a check-up of every class</button></p>}</section>

      <section class="group"><h2>This semester</h2>
        <div class="grid"><div class="field"><span>First day</span><DayInput label="First day of classes" value={state.term.start} onPick={(d) => d && setTerm({ start: d })} /></div><div class="field"><span>Last day</span><DayInput label="Last day of classes" value={state.term.end} onPick={(d) => d && setTerm({ end: d })} /></div></div>
        <p class="grey">"Week 5" and dates with no year are worked out from these.</p></section>

      <section class="group"><h2>Reminders</h2>
        {phone ? <><ReminderSettings /><p>You can also put your due dates in your phone's calendar.</p></> : <p>A website can't buzz your phone while it's closed. Your phone's calendar can, so send your due dates there.</p>}
        <p><button disabled={!state.tasks.some((t) => !t.done && dueOf(t))} onClick={() => setReminders(true)}>Send to my calendar</button></p></section>

      <section class="group"><h2>Backup</h2>
        <p>Everything is kept {phone ? "on this phone, and in its Google backup if you have that on" : "in this browser, on this device"}. A backup file keeps it safe and moves it to your other devices.{state.lastBackup && ` Last saved ${sayDay(state.lastBackup, year)}.`}</p>
        <p class="buttons"><button onClick={async () => { if (await saveFile(`due-north-backup-${today}.json`, toBackup(state, today), "application/json")) change((s) => ({ ...s, lastBackup: today })); }}>Save a backup</button>
          <label class="button">Open a backup<input type="file" onChange={(e) => { void load(e.currentTarget.files?.[0]); e.currentTarget.value = ""; }} /></label></p>
        {problem && <p class="notice bad" role="alert"><span>{problem}</span></p>}</section>

      {!phone && <section class="group"><h2>On your home screen</h2><InstallTip always /></section>}
      <section class="group"><h2>Start over</h2><p>For a new term, or to hand this device to someone else.</p>
        {clearing ? <p class="buttons"><span>Delete all {plural(state.courses.length, "class", "classes")} and {plural(state.tasks.length, "task")}?</span><button onClick={() => setClearing(false)}>Keep them</button><button class="danger" onClick={() => { change(() => emptyState(today), "Everything deleted"); setClearing(false); }}>Delete everything</button></p>
          : <p><button class="danger" disabled={!state.courses.length && !state.tasks.length} onClick={() => setClearing(true)}>Delete everything</button></p>}</section>

      {editee && <CourseSheet key={editee.id} course={editee} count={state.tasks.filter((t) => t.course === editee.id).length} onClose={() => setEditing(null)} />}
      {reminders && <Reminders state={state} onClose={() => setReminders(false)} />}
      {backup && (
        <Dialog title="Open a backup" onClose={() => setBackup(null)}>
          <p>It holds {plural(backup.courses.length, "class", "classes")} and {plural(backup.tasks.length, "task")}. What should happen to what's here now?</p>
          <p class="buttons"><button class="strong" onClick={() => { change((s) => merge(s, backup), "Backup combined"); setBackup(null); }}>Combine the two</button><button onClick={() => { change(() => backup, "Backup opened"); setBackup(null); }}>Replace what's here</button></p>
          <p class="grey">Combining keeps the newest version of each thing, so it's right for keeping a phone and a laptop in step.</p>
        </Dialog>
      )}
    </div>
  );
}

function CourseSheet({ course, count, onClose }: { course: Course; count: number; onClose: () => void }) {
  const [removing, setRemoving] = useState(false), edit = (more: Partial<Course>) => change((s) => ({ ...s, courses: patch(s.courses, course.id, more) }));
  const remove = (keep: boolean) => { change((s) => removeCourse(s, course.id, keep), `Removed ${course.name}`); onClose(); };
  return (
    <Dialog title={course.name} course={course} onClose={onClose}>
      <Field label="Name"><input type="text" value={course.name} onChange={(e) => edit({ name: e.currentTarget.value.trim() || course.name })} /></Field>
      <Field label="Short name" hint="Shown on the list, and what you can type in the box."><input type="text" maxLength={20} value={course.short} onChange={(e) => edit({ short: e.currentTarget.value.trim() || course.short })} /></Field>
      <div class="field"><span>Colour</span><div class="swatches" role="radiogroup" aria-label="Colour">{Array.from({ length: COLOURS }, (_, i) => <button type="button" key={i} role="radio" aria-checked={course.colour === i} aria-label={["Blue", "Orange", "Teal", "Yellow", "Pink", "Green", "Purple", "Gold"][i]} style={colourNumber(i)} onClick={() => edit({ colour: i })} />)}</div></div>
      {removing ? <div class="notice bad stack"><p>{count ? `It has ${plural(count, "task")}. Remove those too?` : `Remove ${course.name}?`}</p><p class="buttons">{count > 0 && <button onClick={() => remove(true)}>Keep the tasks</button>}<button class="danger" onClick={() => remove(false)}>{count ? "Remove everything" : "Remove it"}</button><button onClick={() => setRemoving(false)}>Cancel</button></p></div>
        : <p><button class="danger" onClick={() => setRemoving(true)}>Remove this class</button></p>}
    </Dialog>
  );
}

function Reminders({ state, onClose }: { state: State; onClose: () => void }) {
  const [on, setOn] = useState<CalendarOptions>({ dayBefore: true, hoursBefore: 3, study: state.plans.length > 0 });
  return (
    <Dialog title="Send to my calendar" onClose={onClose} foot={<button class="strong" onClick={() => { void saveFile("due-north.ics", toCalendar(state, on), "text/calendar"); }}>Save the calendar file</button>}>
      <label class="check"><input type="checkbox" checked={on.dayBefore} onChange={(e) => setOn({ ...on, dayBefore: e.currentTarget.checked })} /><span>Remind me the day before</span></label>
      <Field label="And on the day"><select value={on.hoursBefore} onChange={(e) => setOn({ ...on, hoursBefore: +e.currentTarget.value })}><option value={0}>No reminder</option>{[1, 2, 3, 6].map((n) => <option key={n} value={n}>{plural(n, "hour")} before</option>)}</select></Field>
      {state.plans.length > 0 && <label class="check"><input type="checkbox" checked={on.study} onChange={(e) => setOn({ ...on, study: e.currentTarget.checked })} /><span>Include study sessions</span></label>}
      <h3>Then open the file</h3>
      <p><b>iPhone:</b> open the file and choose Add All. If you don't see that, email the file to yourself and open it from Mail.</p>
      <p><b>Android or Google Calendar:</b> on a computer, go to calendar.google.com, then Settings, then Import. Google uses its own reminder times, so set those there too.</p>
      <p class="grey">Put them in a calendar of their own. When things change, you can empty it and add a new file.</p>
    </Dialog>
  );
}
