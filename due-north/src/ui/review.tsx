// Looking over what was found in a file or an email, before any of it is added.

import { h, Fragment, useMemo, useRef, useState } from "../../vendor/preact.js";
import { readBrightspace, type BrightspaceItem } from "../brightspace.js";
import { sayDay, sayWhen, type Day, type When } from "../days.js";
import { newId } from "../match.js";
import { readText, type Unused } from "../readText.js";
import { applyLines, classFor, classInFile, fromBrightspace, fromReading, isOldClass, looksLikeEmail, nameFor, remember, reviewLines, type Candidate, type Group, type Line } from "../review.js";
import { addCourse, emptyState, type State } from "../state.js";
import { kindOf } from "../things.js";
import type { Course } from "../types.js";
import { Choice, ClassSelect, DayInput, Dialog, Field, Fold, FROM, Icon, Meta, WhenInput, plural } from "./parts.js";
import { change, useApp } from "./store.js";

export type Found = { kind: "brightspace"; where?: string; items: BrightspaceItem[]; opensOnly: number } | { kind: "syllabus" | "email"; where?: string; text: string };

/** Works out what a file or pasted text is, unless it's known already. */
export const lookInside = (text: string, where?: string, kind?: "syllabus" | "email"): Found => (/^\ufeff?\s*BEGIN:VCALENDAR/i.test(text) ? { kind: "brightspace", where, ...readBrightspace(text) } : { kind: kind ?? (looksLikeEmail(text) ? "email" : "syllabus"), where, text });

/** What the person changed about a line before adding it. */
interface Edit { title?: string; due?: When | null; course?: string | null }

const GROUPS: Record<Group, [title: string, about: string]> = {
  different: ["Different from your list", ""], new: ["New", ""],
  unsure: ["Might not be deadlines", "Tick any that are."], past: ["Already past", "Tick any you still need to do."],
  gone: ["Not on Brightspace any more", "Tick to take them off your list."], same: ["Already on your list", ""], ignored: ["You deleted these before", "Tick to bring them back."],
};

export function Review({ found, more, course: from, onDone, onClose, onBack, leaving, onStay }: { found: Found; more: number; /** The class it was opened for, if any. */ course?: string | null; onDone: () => void; onClose: () => void; onBack: () => void; leaving: boolean; onStay: () => void }) {
  const app = useApp(), today = app.today;
  // Real work never gets mixed into the made-up semester.
  const [base] = useState<State>(() => (app.state.sample ? emptyState(today) : app.state));
  const isCalendar = found.kind === "brightspace";
  const [kind, setKind] = useState(found.kind), [inYear, setInYear] = useState<number | undefined>(), [saidYear, setSaidYear] = useState(false), [weekOne, setWeekOne] = useState<Day | undefined>();
  const labels = useMemo(() => (isCalendar ? [...new Set(found.items.map((i) => i.course ?? ""))] : [""]), []);
  const [guess] = useState(() => (isCalendar ? { pick: "", name: "" } : classFor(found.text, base, found.kind)));
  const [name, setName] = useState(guess.name);
  // For each class named in the file: a class id, "new", "skip", "" for no class, or "ask" when it can't tell.
  const [picks, setPicks] = useState<Record<string, string>>(() => Object.fromEntries(labels.map((l) => [l, isCalendar ? (l ? classInFile(l, found.items, base, today) : "") : base.courses.some((c) => c.id === from) ? from! : guess.pick])));
  const asking = picks[""] === "ask", madeIds = useRef<Record<string, string>>({});
  const [ticks, setTicks] = useState<Record<string, Partial<Pick<Line, "on" | "answer">>>>({}), [edits, setEdits] = useState<Record<string, Edit>>({});
  const [extra, setExtra] = useState<{ from: Unused; made: Candidate }[]>([]), [editing, setEditing] = useState<string | null>(null);

  // The list as it would be with the new classes in it. It's only kept if they press the button.
  const { draft, ids } = useMemo(() => {
    let draft = base;
    const ids: Record<string, string> = {};
    for (const l of labels) {
      const title = isCalendar ? l : name.trim();
      if (picks[l] !== "new" || !title) { ids[l] = picks[l] === "new" ? "" : picks[l]; continue; }
      const made = addCourse(draft, title, today, isCalendar ? [l] : []);
      ids[l] = madeIds.current[l] ??= made.course.id; // the same id every time this runs
      draft = { ...made.state, courses: made.state.courses.map((c) => (c.id === made.course.id ? { ...c, id: ids[l] } : c)) };
    }
    return { draft, ids };
  }, [picks, name]);

  const reading = useMemo(() => (isCalendar ? null : readText(found.text, { kind: kind as "syllabus" | "email", today, term: base.term, year: inYear, weekOne })), [kind, inYear, weekOne]);
  /** Everything was read again, so what was ticked or edited may not be there any more. */
  const startOver = () => { setTicks({}); setEdits({}); setExtra([]); };
  const lines = useMemo(() => {
    const course = ids[""] || null;
    const all: Candidate[] = isCalendar ? fromBrightspace(found.items, (l) => ids[l ?? ""] || null) : fromReading(reading!, course, kind, found.where);
    const edited = [...all, ...extra.map((x) => ({ ...x.made, items: x.made.items.map((i) => ({ ...i, course })) }))].map((c, i) => {
      const e = edits[`line-${i}`];
      if (!e) return c;
      const title = e.title ?? c.items[0].title;
      return { ...c, items: c.items.map((item) => ({ ...item, title, kind: e.title ? kindOf(title) : item.kind, course: e.course !== undefined ? e.course : item.course, due: c.items.length === 1 && e.due !== undefined ? e.due : item.due })) };
    });
    return reviewLines(draft, edited, today, isCalendar);
  }, [draft, ids, reading, extra, edits]);
  const picked = lines.map((l) => ({ ...l, ...ticks[l.id] }));
  const { counts } = useMemo(() => applyLines(draft, picked, today), [lines, ticks]);

  const course = draft.courses.find((c) => c.id === ids[""]), weights = (kind === "syllabus" && reading?.weights) || [];
  const hasGrades = !!course?.grades.categories.length, [wants, setWants] = useState<boolean | null>(null), useWeights = !!course && weights.length > 1 && (wants ?? !hasGrades);
  const parts = [counts.added && `Add ${counts.added}`, counts.changed && `${counts.added ? "update" : "Update"} ${counts.changed}`, counts.removed && `${counts.added || counts.changed ? "remove" : "Remove"} ${counts.removed}`].filter(Boolean);
  const label = (parts.length === 1 && counts.added ? `Add ${counts.added} to my list` : parts.join(", ")) || (useWeights ? "Use the grade weights" : "Done");

  const confirm = () => {
    const say = [counts.added && `Added ${counts.added}`, counts.changed && `${counts.added ? "updated" : "Updated"} ${counts.changed}`, counts.removed && `${counts.added || counts.changed ? "removed" : "Removed"} ${counts.removed}`].filter(Boolean).join(", ") || (useWeights ? "Grade weights saved" : "Everything was already up to date");
    change((now) => {
      const start = now.sample ? base : now;
      let s: State = { ...start, courses: [...start.courses, ...draft.courses.filter((c) => !start.courses.some((x) => x.id === c.id))] };
      s.courses = s.courses.map((c) => {
        // Remember what Brightspace calls this class, so next time it needs no asking.
        const news = labels.filter((l) => l && ids[l] === c.id && !c.labels.includes(l));
        const grades = useWeights && c.id === course!.id ? { ...c.grades, categories: weights.map((w) => ({ id: newId(), name: w.name, weight: w.percent, items: [], dropLowest: 0, byPoints: false, extra: w.extra })) } : c.grades;
        const next = news.length || grades !== c.grades ? { ...c, labels: [...c.labels, ...news], grades, updated: Date.now() } : c;
        return ids[""] === c.id ? remember(next, guess.name) : next;
      });
      s = applyLines(s, picked, today).state;
      if (!isCalendar) return s;
      return { ...s, lastBrightspace: today, ignored: [...s.ignored.filter((x) => !labels.includes(x)), ...labels.filter((l) => l && picks[l] === "skip")] };
    }, say);
    onDone();
  };

  const tick = (id: string, more: Partial<Pick<Line, "on" | "answer">>) => setTicks((t) => ({ ...t, [id]: { ...t[id], ...more } }));
  const unused = reading?.unused.filter((u) => !extra.some((x) => x.from.day === u.day && x.from.quote === u.quote)) ?? [], missed = unused.filter((u) => !u.aside), skipped = unused.filter((u) => u.aside);
  const place = (u: Unused) => {
    const title = nameFor(u.quote, today);
    setEditing(`line-${(isCalendar ? 0 : reading!.found.length) + extra.length}`);
    setExtra([...extra, { from: u, made: { sure: true, checks: [], items: [{ title, kind: kindOf(title), course: null, due: u.day, from: kind, where: found.where, quote: u.quote }] } }]);
  };
  const showUnused = (list: Unused[]) => <ul class="unused">{list.map((u, i) => <li key={i}><b>{u.day ? sayDay(u.day, today) : "No date"}</b><blockquote>{u.quote}</blockquote><button onClick={() => place(u)}>Add it</button></li>)}</ul>;

  return (
    <Dialog title={found.where ?? `Pasted ${kind}`} wide hold onClose={onClose} onBack={onBack} foot={leaving
      ? <><span>Leave without adding these?</span><button onClick={onStay}>Stay</button><button class="danger" onClick={onClose}>Leave</button></>
      : <><button class="strong wide" disabled={asking} onClick={confirm}>{label}{more > 0 && `, then read the next ${more === 1 ? "file" : `of ${more}`}`}</button></>}>
      {app.state.sample && <p class="notice"><span>Adding this clears the sample semester, and anything you put in it.</span></p>}
      {isCalendar ? <ClassPicker labels={labels} picks={picks} nameOf={(l) => draft.courses.find((c) => c.id === ids[l])?.short ?? "No class"} state={base} today={today} found={found.items} onPick={(l, v) => setPicks({ ...picks, [l]: v })} /> : <>
        <Field label="Which class is this for?"><ClassSelect courses={base.courses} value={picks[""]} more={[["new", "A new class"], ...(asking ? [["ask", "Pick one"] as [string, string]] : [])]} onPick={(v) => setPicks({ "": v })} /></Field>
        {picks[""] === "new" && <Field label="What's it called?"><input type="text" value={name} placeholder="ME 310 Thermodynamics" onChange={(e) => setName(e.currentTarget.value)} /></Field>}
        {reading?.weekOne && <div class="field"><span>Week 1 is the week of</span><DayInput label="Week 1 is the week of" value={reading.weekOne} onPick={(d) => { if (d) { setWeekOne(d); startOver(); } }} />
          <small>Some of this only gives a week number, so check this date. After a break week it doesn't mention, dates could be a week early.</small></div>}
      </>}
      {asking && <p class="notice urgent"><span>Which class is this from? Pick it above, so it changes the right one.</span></p>}
      {reading?.warning && !saidYear && <p class="notice urgent"><span>{reading.warning}</span></p>}
      {!lines.length && isCalendar && <p class="empty">{found.items.length ? "Every class in this file is set to Leave out." : "Nothing in this file has a deadline yet."}</p>}
      {!lines.length && !isCalendar && <p class="empty">No deadlines found in this. {unused.length ? "It did see something, listed below." : "If it has some, try pasting just the schedule."}</p>}

      {(Object.keys(GROUPS) as Group[]).map((g) => {
        const mine = picked.filter((l) => l.group === g), [title, about] = GROUPS[g];
        if (!mine.length) return null;
        const classOf = (l: Line) => (l.group === "different" ? draft.tasks.find((t) => t.id === l.changes.find((c) => c.what !== "same")?.task)?.course : isCalendar ? l.items[0].course : null);
        const list = <ul class="lines">{mine.map((l) => <LineView key={l.id} line={l} today={today} course={draft.courses.find((c) => c.id === classOf(l))} classes={isCalendar ? draft.courses : []} edit={edits[l.id]} isOpen={editing === l.id}
          onTick={(more) => tick(l.id, more)} onEdit={(e) => { setEdits({ ...edits, [l.id]: { ...edits[l.id], ...e } }); if (l.group === "past" || l.group === "unsure") tick(l.id, { on: true }); }} onOpen={() => setEditing(editing === l.id ? null : l.id)} />)}</ul>;
        if (g === "same" || g === "ignored") return <Fold key={g} title={title} about={about} value={mine.length}>{list}</Fold>;
        const all = mine.every((l) => l.on);
        return <section key={g} class={`group ${g}`}><h3>{title} ({mine.length}){mine.length > 1 && <button class="link" onClick={() => setTicks({ ...ticks, ...Object.fromEntries(mine.map((l) => [l.id, { ...ticks[l.id], on: !all }])) })}>{all ? "Untick all" : "Tick all"}</button>}</h3>{about && <p class="grey">{about}</p>}{list}</section>;
      })}

      {weights.length > 1 && <label class="check"><input type="checkbox" checked={useWeights} disabled={!course} onChange={(e) => setWants(e.currentTarget.checked)} />
        <span><b>{course ? `Set up the grade calculator too${hasGrades ? ", in place of what's there" : ""}` : "To set up the grade calculator too, pick a class above"}</b><small>{weights.map((w) => `${w.name} ${w.percent}%`).join(", ")}</small></span></label>}

      {missed.length > 0 && <Fold title={`${plural(missed.length, "line")} it couldn't place`} about="Have a look, in case one matters">{showUnused(missed)}</Fold>}
      {skipped.length > 0 && <Fold title={`${plural(skipped.length, "date")} it skipped`} about="Like class days and days off">{showUnused(skipped)}</Fold>}
      {!isCalendar && <Fold title="Do the dates look wrong?">
        <div class="field"><span>This is</span><Choice label="This is" value={kind} options={[["syllabus", "A syllabus"], ["email", "An email"]] as const} onPick={(k) => { setKind(k); startOver(); }} /></div>
        {kind === "syllabus" && <Field label="Dates are in"><select value={inYear ?? ""} onChange={(e) => { setInYear(e.currentTarget.value ? +e.currentTarget.value : undefined); setSaidYear(true); setWeekOne(undefined); startOver(); }}><option value="">Work it out</option>{[-2, -1, 0, 1].map((n) => +base.term.start.slice(0, 4) + n).map((y) => <option key={y} value={y}>{y}</option>)}</select></Field>}
      </Fold>}
      {isCalendar && found.opensOnly > 0 && <p class="grey">Left out {plural(found.opensOnly, "thing")} that only {found.opensOnly === 1 ? "says when it opens" : "say when they open"}.</p>}
    </Dialog>
  );
}

function ClassPicker({ labels, picks, nameOf, state, today, found, onPick }: { labels: string[]; picks: Record<string, string>; /** What a class will be called on the list. */ nameOf: (label: string) => string; state: State; today: Day; found: BrightspaceItem[]; onPick: (label: string, v: string) => void }) {
  const isNumber = (l: string) => /^Class \d+$/.test(l), mine = (l: string) => found.filter((i) => (i.course ?? "") === l), kept = labels.filter((l) => picks[l] !== "skip"), out = labels.length - kept.length;
  const about = (l: string) => `${plural(mine(l).length, "item")}${l && isOldClass(l, found, state, today) ? ", all from before this term" : isNumber(l) ? `, like ${mine(l).slice(0, 3).map((i) => i.title).join(", ")}` : ""}`;
  if (!labels.some(Boolean)) return labels.length && state.courses.length ? <Field label="Which class is this for?"><ClassSelect label="Which class is this for?" courses={state.courses} value={picks[""]} onPick={(v) => onPick("", v)} /></Field> : null;
  return (
    <Fold title={`${plural(labels.filter(Boolean).length, "class", "classes")} in this file`} about={[...new Set(kept.map(nameOf)), out && `${out} left out`].filter(Boolean).join(", ")} open={labels.some(isNumber)}>
      {labels.some(isNumber) && <p class="grey">This file has numbers in place of class names. You can rename them later in Settings, and it'll remember.</p>}
      <ul class="mapping">{labels.map((l) => (
        <li key={l}><span><b>{l || "No class given"}</b> <small>{about(l)}</small></span>
          <ClassSelect label={`Class for ${l || "items with no class"}`} courses={state.courses} value={picks[l]} none={l ? null : "No class"} more={[...(l ? [["new", "Add as a new class"] as [string, string]] : []), ["skip", "Leave out"]]} onPick={(v) => onPick(l, v)} /></li>))}
      </ul>
    </Fold>
  );
}

function LineView({ line, today, course, classes, edit, isOpen, onTick, onEdit, onOpen }: { line: Line; today: Day; course: Course | undefined; classes: Course[]; edit?: Edit; isOpen: boolean; onTick: (more: Partial<Pick<Line, "on" | "answer">>) => void; onEdit: (e: Edit) => void; onOpen: () => void }) {
  const item = line.items[0], main = line.changes.find((c) => c.what !== "same") ?? line.changes[0], many = line.items.length;
  const says = (w: When | null | undefined) => (w ? sayWhen(w, today) : "no date"), canEdit = line.group !== "gone" && line.group !== "same";
  return (
    <li class={`${line.on ? "" : "off"}${isOpen ? " opened" : ""}`}>
      <label class="check"><input type="checkbox" checked={line.on} disabled={line.group === "same"} onChange={(e) => onTick({ on: e.currentTarget.checked })} />
        <span><b class="title">{item.title}</b><Meta>{course && <span>{course.short}</span>}{line.group !== "different" && <span>{many > 1 ? `${many} times, ${sayDay(line.items[0].due!.slice(0, 10), today)} to ${sayDay(line.items.at(-1)!.due!.slice(0, 10), today)}` : item.due ? sayWhen(item.due, today) : "No due date yet"}</span>}</Meta></span></label>
      {canEdit && <button class="round" aria-expanded={isOpen} aria-label={isOpen ? `Finish editing ${item.title}` : `Edit ${item.title}`} onClick={onOpen}><Icon name={isOpen ? "check-bold" : "pencil-simple-bold"} /></button>}
      <div class="detail">
        {line.group === "different" && (main.what === "dated" ? <p>It had no date. This says <b>{says(item.due)}</b>.</p> : <>
          <p>Your list says <b>{says(main.before)}</b>. {FROM[item.from]} {main.what === "moved" ? "now says" : "says"} <b>{says(item.due)}</b>.</p>
          <Choice label={`Date for ${item.title}`} value={line.answer} options={[["new", "Use the new date"], ["old", "Keep mine"], ["flag", "Decide later"]] as const} onPick={(answer) => onTick({ answer, on: true })} /></>)}
        {line.checks.map((c) => <p class={item.from === "brightspace" ? "grey" : "look"} key={c}>{c}</p>)}
        {/* The words it was read from, where they help to decide. Otherwise they're under the pencil. */}
        {item.quote && line.group !== "same" && (isOpen || line.group === "unsure" || line.checks.length > 0) && <blockquote>{item.quote}</blockquote>}
        {isOpen && <div class="edit"><input type="text" aria-label="Name" value={edit?.title ?? item.title} onChange={(e) => onEdit({ title: e.currentTarget.value.trim() || item.title })} />{many === 1 && <WhenInput value={item.due} onPick={(due) => onEdit({ due })} />}{classes.length > 0 && <ClassSelect courses={classes} value={item.course ?? ""} onPick={(v) => onEdit({ course: v || null })} />}</div>}
      </div>
    </li>
  );
}
