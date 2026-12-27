// Adding things: type one in, or read a whole calendar, syllabus or email.

import { h, Fragment, useEffect, useRef, useState, type ComponentChildren } from "../../vendor/preact.js";
import { midSentence, sayDay, sayDue, type When } from "../days.js";
import { fileText } from "../files.js";
import { applyChange, dueOf, planImport, setDate, type Incoming } from "../match.js";
import { readQuick } from "../quickAdd.js";
import type { Kind, Task } from "../types.js";
import { ClassSelect, Dialog, Field, Fold, KIND, WhenInput, plural } from "./parts.js";
import { phone } from "./phone.js";
import { lookInside, Review, type Found } from "./review.js";
import { Sources } from "./setup.js";
import { change, useApp } from "./store.js";

export type AddView = "menu" | "brightspace" | "syllabus" | "email";
const TITLES: Record<AddView, string> = { menu: "Add something", brightspace: "Brightspace calendar", syllabus: "Add a syllabus", email: "Paste an email" };

export function AddSheet({ files = [], text: given, view: start = "menu", kind, course = null, onClose }: { files?: File[]; text?: string; view?: AddView; kind?: Kind; course?: string | null; onClose: () => void }) {
  const [view, setView] = useState<AddView>(given ? "email" : start), [queue, setQueue] = useState<File[]>([]), [found, setFound] = useState<Found | null>(null);
  const [busy, setBusy] = useState(""), [problem, setProblem] = useState(""), [text, setText] = useState(given ?? ""), [leaving, setLeaving] = useState(false);

  const read = async ([file, ...rest]: File[]) => {
    setQueue(rest); setProblem(""); setFound(null); setBusy(`Reading ${file.name}`);
    try {
      const result = await fileText(new Uint8Array(await file.arrayBuffer()), (page, of) => setBusy(`Reading ${file.name}, page ${page} of ${of}`));
      setFound(lookInside(result.text, file.name));
    } catch (e) { setProblem(`${file.name}: ${(e as Error).message}`); }
    setBusy("");
  };
  const paste = () => { try { setProblem(""); setFound(lookInside(text, undefined, view === "email" ? "email" : "syllabus")); } catch (e) { setProblem((e as Error).message); } };
  const next = () => { if (queue.length) void read(queue); else onClose(); };
  useEffect(() => { if (given) paste(); }, []);
  // Files can be dropped in at any point. If something is being looked over, they wait their turn.
  useEffect(() => { if (files.length) { if (found || busy) setQueue([...queue, ...files]); else void read([...files, ...queue]); } }, [files]);

  if (found) return (
    <Review key={found.where ?? "pasted"} found={found} course={course} more={queue.length} onDone={next} leaving={leaving} onStay={() => setLeaving(false)}
      onClose={() => (leaving ? onClose() : setLeaving(true))} onBack={() => { setFound(null); setLeaving(false); }} />
  );
  const choose = (words: string, strong = true) => <label class={`button wide${strong ? " strong" : ""}`}>{words}<input type="file" multiple onChange={(e) => { const list = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ""; if (list.length) void read(list); }} /></label>;
  const box = (label: string, hint: string) => <><Field label={label}><textarea rows={view === "email" ? 9 : 5} value={text} onInput={(e) => setText(e.currentTarget.value)} placeholder={hint} /></Field><button class={`wide${view === "email" || text.trim() ? " strong" : ""}`} disabled={!text.trim()} onClick={paste}>Find the dates</button></>;
  return (
    <Dialog title={view === "menu" && kind === "exam" ? "Add an exam" : TITLES[view]} onClose={onClose} onBack={view !== start ? () => { setProblem(""); setView(start); } : undefined}>
      {busy ? <p class="busy" role="status"><i />{busy}...</p> : <>
        {problem && <div class="notice urgent" role="alert"><span>{problem}</span>{queue.length > 0 && <button onClick={next}>Read the next file</button>}</div>}
        {view === "menu" && <>
          <AddOne course={course} kind={kind} onDone={onClose}><h3 class="or">Or bring in a lot at once</h3><Sources open={setView} only={["brightspace", "syllabus", "email"]} /></AddOne>
        </>}
        {view === "brightspace" && <>
          <p>One file has the due dates for every class you're in.{!phone && " It's easiest on a computer."}</p>
          <ol class="steps-list">
            <li><span>Open Brightspace in a browser, not its app, and go to <b>Calendar</b>.</span></li>
            <li><span>Press <b>Subscribe</b>, then pick <b>All Calendars and Tasks</b>.</span></li>
            <li><span>Press <b>Download</b>{phone && ", then open the file with Due North"}.</span></li>
          </ol>
          {choose(phone ? "I have the file already" : "Choose that file")}
          <Fold title="Mine looks different">
            <p><b>No Subscribe button?</b> Open Settings on that page, tick Enable Calendar Feeds, and save.</p>
            <p><b>Only a link?</b> Copy it and open it in a new tab. You get the same file, ending in .ics. Keep the link private, since anyone who has it can see your calendar.</p>
          </Fold>
          <p class="grey">Do this again any time to catch changes. Nothing gets added twice.</p>
        </>}
        {view === "syllabus" && <>
          <p>It finds the due dates, the exams and the grade weights. You check them before anything is added.</p>
          {choose("Choose a PDF or Word file", !text.trim())}
          <p class="grey">You can pick several at once, one for each class.{phone && " Or in any other app, press Share and pick Due North."}</p>
          <Fold title="Paste the text instead">{box("Text of the syllabus", "Paste the whole thing, or just the schedule")}</Fold>
        </>}
        {view === "email" && <><p>Useful when a prof moves a deadline. If it's already on your list, it asks which date is right.{phone && " From your mail app, you can also select the text, press Share and pick Due North."}</p>{box("The email", "Paste the whole email here")}</>}
      </>}
    </Dialog>
  );
}

/** Type it the way you'd say it. It fills in the class, date and type, and you can fix any of them before adding it. */
export function AddOne({ course = null, kind, id = "what", onDone, children }: { course?: string | null; kind?: Kind; id?: string; /** Called once it's added. Without it, the box clears for the next one. */ onDone?: () => void; children?: ComponentChildren }) {
  const { state, today } = useApp(), box = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(""), [fixed, setFixed] = useState<{ course?: string | null; due?: When | null; kind?: Kind }>({});
  useEffect(() => { if (onDone && matchMedia("(pointer: fine)").matches) box.current?.focus(); }, []); // on a phone the keyboard would cover the other choices

  const quick = text.trim() ? readQuick(text, { today, term: state.term, courses: state.courses }) : null, title = quick?.title || (quick && kind === "exam" ? "Exam" : "");
  const due = fixed.due !== undefined ? fixed.due : quick?.due ?? null, repeat = fixed.due === undefined ? quick?.repeat : null;
  const item = quick && title ? { title, kind: fixed.kind ?? (quick.kind === "other" && kind ? kind : quick.kind), course: fixed.course !== undefined ? fixed.course : quick.course ?? course, due, from: "you" as const, note: "" } satisfies Incoming : null;
  const match = item && !repeat ? planImport(state.tasks.filter((t) => !t.done), [item])[0] : null, twin = match?.task ? state.tasks.find((t) => t.id === match.task) : undefined;
  const isNewDate = twin && due && match!.what !== "same", says = (t: Task) => { const d = dueOf(t); return d ? `due ${midSentence(sayDue(d, today))}` : "with no due date"; };

  const clear = (stay: boolean) => { setText(""); setFixed({}); if (stay || !onDone) box.current?.focus(); else onDone(); };
  const add = (stay = false) => {
    if (!item) return;
    const dates = repeat ?? [due];
    change((s) => ({ ...s, tasks: dates.reduce((list, d) => applyChange(list, { what: "new", item: { ...item, due: d } }, today), s.tasks) }),
      dates.length > 1 ? `Added ${title}, ${dates.length} times` : `Added ${title}${due ? `, due ${midSentence(sayDue(due, today))}` : ", no due date yet"}`);
    clear(stay);
  };
  const redate = () => { change((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === twin!.id ? setDate(t, due, today) : t)) }), `${twin!.title} is now due ${midSentence(sayDue(due!, today))}`); clear(false); };
  const name = state.courses.find((c) => c.id === course)?.short ?? state.courses[0]?.short ?? "Thermo";
  return (<>
    <form class="add-one" onSubmit={(e) => { e.preventDefault(); if (!twin) add(); else if (isNewDate) redate(); }}>
      <label class="field big" for={id}><span>{kind === "exam" ? "Which exam, and when?" : "What's due?"}</span>
        <input id={id} ref={box} type="text" value={text} autocomplete="off" enterKeyHint="done" placeholder={kind === "exam" ? `${name} midterm Feb 12 2pm` : `${name} HW 4 Friday 5pm`} onInput={(e) => setText(e.currentTarget.value)} />
        {!text && <small>Type it how you'd say it.</small>}</label>
      {quick && <div class="filled">
        {!title && <p class="notice"><span>Give it a name too, like HW 4.</span></p>}
        {repeat ? <p class="repeat"><b>{plural(repeat.length, "time")}</b>, {sayDay(repeat[0], today)} to {sayDay(repeat.at(-1)!, today)}</p>
          : <div class="field"><span>Due{due && <b> {midSentence(sayDue(due, today))}</b>}</span><WhenInput value={due} onPick={(d) => setFixed({ ...fixed, due: d })} /></div>}
        {quick.note && fixed.due === undefined && <p class="notice urgent"><span>{quick.note}</span></p>}
        <div class="grid">
          <Field label="Class"><ClassSelect courses={state.courses} value={item?.course ?? ""} onPick={(v) => setFixed({ ...fixed, course: v || null })} /></Field>
          <Field label="Type"><select value={item?.kind ?? "homework"} onChange={(e) => setFixed({ ...fixed, kind: e.currentTarget.value as Kind })}>{(Object.keys(KIND) as Kind[]).map((k) => <option key={k} value={k}>{KIND[k]}</option>)}</select></Field>
        </div>
        {twin ? (
          <div class="notice stack"><p>{twin.title}{twin.course && ` for ${state.courses.find((c) => c.id === twin.course)?.short}`} is already on your list, {says(twin)}.</p>
            {isNewDate && <button class="strong" type="submit">Change it to {midSentence(sayDue(due!, today))}</button>}<button type="button" onClick={() => add()}>Add as a separate one</button></div>
        ) : <div class="buttons"><button class="strong" disabled={!item}>{title ? `Add ${title}` : "Add"}</button>{onDone && <button type="button" disabled={!item} onClick={() => add(true)}>Add, then another</button>}</div>}
      </div>}
    </form>
    {!quick && children}
  </>);
}
