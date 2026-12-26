// Keeps one entry per assignment, however many places mention it.
//
// A task doesn't store "the" due date. It stores what each source said, and the date is worked out from that.
// If the sources agree, that's the date. If they don't, the task is flagged and the earliest one holds
// (being early is the safe way to be wrong) until the person settles it.

import { dayOf, sortKey, timeOf, type Day, type When } from "./days.js";
import { identify } from "./things.js";
import type { From, Kind, Source, Task } from "./types.js";

/** Something an import found. */
export interface Incoming {
  title: string;
  kind: Kind;
  course: string | null;
  due: When | null;
  from: From;
  where?: string;
  quote?: string;
  uid?: string;
  note?: string;
}

/** What an incoming item would do to the list. */
export interface Change {
  /** new: not on the list yet. same: already there. dated: fills in a missing date or time.
   *  moved: this source gave another date before. clash: a different source says otherwise.
   *  ignored: the person threw it away last time. */
  what: "new" | "same" | "dated" | "moved" | "clash" | "ignored";
  item: Incoming;
  task?: string;
  /** The date on the list now. */
  before?: When | null;
}

export const newId = (): string => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** Do two dates mean the same deadline? A missing time doesn't count as a difference. */
export function agree(a: When, b: When): boolean {
  if (dayOf(a) === dayOf(b) && (!timeOf(a) || !timeOf(b) || timeOf(a) === timeOf(b))) return true;
  // 11:59 PM Friday and 12:00 AM Saturday
  return !!timeOf(a) && !!timeOf(b) && Math.abs(Date.parse(`${a}Z`) - Date.parse(`${b}Z`)) <= 60_000;
}

/** Words that split one project into separate things to hand in. */
const STAGES = new Set("draft proposal presentation report poster outline milestone progress abstract demo prototype memo paper essay revision redo part bonus practice reply".split(" "));

/** "4.3 1" for "Sec 4.3 Pt 1". */
const partOf = (title: string) => [...title.matchAll(/\b\d+\.\d+\b|\b(?:pt|part)\.?\s*(\d+)/gi)].map((m) => m[1] ?? m[0]).join(" ");

/** Are these the same piece of work? Only makes sense inside one class. */
export function sameThing(a: { title: string; due: When | null }, b: { title: string; due: When | null }): boolean {
  const x = identify(a.title), y = identify(b.title);
  if (x.type !== y.type) return false;
  const [p, q] = [partOf(a.title), partOf(b.title)];
  if (p && q && p !== q) return false;
  const sameDay = a.due !== null && b.due !== null && dayOf(a.due) === dayOf(b.due);
  const stages = (words: string[]) => words.map((w) => w.replace(/ies$/, "y").replace(/s$/, "")).filter((w) => STAGES.has(w) && !(x.type === "lab" && w === "report")).sort().join(" ");
  if (stages(x.words) !== stages(y.words) && !(sameDay && (!stages(x.words) || !stages(y.words)))) return false;
  if (x.number || y.number) return x.number && y.number ? x.number === y.number : sameDay;
  if (x.type === "final") return true;
  const digits = (words: string[]) => words.filter((w) => /^\d+$/.test(w)), [m, n] = [digits(x.words), digits(y.words)];
  if (m.length && n.length && !m.some((d) => n.includes(d))) return false; // "Ch. 2 quiz" and "Ch. 6 quiz"
  const shared = x.words.filter((w) => y.words.includes(w)).length, all = new Set([...x.words, ...y.words]).size;
  if (all === 0) return sameDay || x.type === "exam"; // "Midterm" twice is one midterm. "Quiz" twice is two quizzes.
  return shared / all >= (x.type === "other" || !sameDay ? 0.6 : 0.3) || (sameDay && (!x.words.length || !y.words.length));
}

/** Every different date still in play for a task, earliest first, with who says so. */
export function datesOf(task: Task): { due: When; sources: Source[] }[] {
  const out: { due: When; sources: Source[] }[] = [];
  const settled = task.settled, turnedDown = (w: When) => settled?.over.some((o) => agree(o, w)) ?? false;
  const said = task.sources.filter((s): s is Source & { due: When } => s.due !== null && !turnedDown(s.due));
  // Dates with a time go first, so a bare "Jan 22" joins "Jan 22, 11:59 PM" and not the other way round.
  for (const s of said.sort((a, b) => Number(!!timeOf(b.due)) - Number(!!timeOf(a.due)))) {
    const group = out.find((g) => agree(g.due, s.due));
    if (group) group.sources.push(s); else out.push({ due: s.due, sources: [s] });
  }
  if (settled?.due && !out.some((g) => agree(g.due, settled.due!))) out.push({ due: settled.due, sources: [] });
  return out.sort((a, b) => sortKey(a.due).localeCompare(sortKey(b.due)));
}
export const dueOf = (task: Task): When | null => datesOf(task)[0]?.due ?? null;
/** The competing dates, when there's more than one and the task isn't finished. */
export function clashOf(task: Task): { due: When; sources: Source[] }[] | null {
  const dates = datesOf(task);
  return dates.length > 1 && !task.done ? dates : null;
}

/** The person has decided. Remember the dates they turned down, so the same disagreement never comes back. */
export function settle(task: Task, due: When | null): Task {
  const over = [...new Set([...(task.settled?.over ?? []), ...task.sources.map((s) => s.due)])].filter((d): d is When => d !== null && (due === null || !agree(d, due)));
  return { ...task, settled: over.length || due === null ? { due, over } : null, updated: Date.now() };
}

/** Change a date by hand. */
export function setDate(task: Task, due: When | null, today: Day): Task {
  const others = task.sources.filter((s) => s.from !== "you");
  const next = { ...task, sources: [...others, { from: "you" as const, due, seen: today }], settled: null, updated: Date.now() };
  return others.length ? settle(next, due) : next;
}

/** The source on a task that an incoming item speaks for. */
const sourceFor = (task: Task, item: Incoming) => task.sources.find((s) => s.from === item.from && item.uid !== undefined && s.uid === item.uid) ?? task.sources.find((s) => s.from === item.from);

/** Work out what an import would change, without changing anything. */
export function planImport(tasks: Task[], items: Incoming[], ignored: string[] = []): Change[] {
  const used = new Set<string>();
  const byId = new Map(tasks.flatMap((t) => t.sources.filter((s) => s.uid).map((s) => [s.uid!, t] as const)));
  // First pass by Brightspace id, so a look-alike title can't take another item's place.
  const sure = items.map((i) => { const t = i.uid ? byId.get(i.uid) : undefined; if (t) used.add(t.id); return t; });
  return items.map((item, i) => {
    const task = sure[i] ?? tasks.filter((t) => !used.has(t.id) && (t.course === item.course || !t.course || !item.course) && sameThing({ title: t.title, due: dueOf(t) }, item))
      .sort((a, b) => Number(b.course === item.course) - Number(a.course === item.course) || Number(!!item.due && !!dueOf(b) && agree(dueOf(b)!, item.due)) - Number(!!item.due && !!dueOf(a) && agree(dueOf(a)!, item.due)))[0];
    if (!task) return { what: item.uid && ignored.includes(item.uid) ? "ignored" : "new", item };
    used.add(task.id);
    const before = dueOf(task), said = sourceFor(task, item)?.due, on = (what: Change["what"]): Change => ({ what, item, task: task.id, before });
    if (item.due === null) return on("same");
    if (before === null) return on(task.settled ? "same" : "dated");
    if (agree(before, item.due)) return on(!timeOf(before) && timeOf(item.due) ? "dated" : "same");
    if (said && !agree(said, item.due)) return on("moved");
    if (task.settled?.over.some((o) => agree(o, item.due!))) return on("same");
    return on("clash");
  });
}

/** Carry out one change. For "moved" and "clash", `answer` picks the new date, the old one, or leaves it flagged. */
export function applyChange(tasks: Task[], change: Change, today: Day, answer: "flag" | "new" | "old" = "flag"): Task[] {
  const { item, what } = change;
  if (what === "ignored") return tasks;
  const fresh: Source = { from: item.from, due: item.due, seen: today };
  for (const key of ["where", "quote", "uid"] as const) if (item[key]) fresh[key] = item[key];
  if (what === "new") {
    return [...tasks, { id: newId(), title: item.title, course: item.course, kind: item.kind, hours: null, done: null, note: item.note ?? "", steps: [], sources: [fresh], settled: null, added: today, updated: Date.now() }];
  }
  return tasks.map((task) => {
    if (task.id !== change.task) return task;
    const old = sourceFor(task, item);
    if (old) {
      if (item.due === null) fresh.due = old.due;
      const changed = old.due !== null && fresh.due !== null && !agree(old.due, fresh.due);
      if (changed) { fresh.was = old.due; fresh.moved = today; } else if (old.moved) { fresh.was = old.was; fresh.moved = old.moved; }
    }
    let next: Task = { ...task, course: task.course ?? item.course, sources: old ? task.sources.map((s) => (s === old ? { ...old, ...fresh } : s)) : [...task.sources, fresh], updated: Date.now() };
    if (what === "clash" || what === "moved") {
      if (answer === "new") next = settle(next, item.due);
      if (answer === "old") next = settle(next, change.before ?? null);
    }
    return next;
  });
}

/** Tasks that were on Brightspace and aren't in the newest file. Only looks at classes and dates the file covers. */
export function goneFrom(tasks: Task[], items: Incoming[], today: Day): Task[] {
  const courses = new Set(items.map((i) => i.course)), found = new Set(planImport(tasks, items).map((c) => c.task));
  const last = items.reduce((max, i) => (i.due && dayOf(i.due) > max ? dayOf(i.due) : max), "");
  return tasks.filter((t) => {
    const due = dueOf(t);
    return !t.done && !found.has(t.id) && courses.has(t.course) && t.sources.some((s) => s.from === "brightspace") && due !== null && dayOf(due) >= today && dayOf(due) <= last;
  });
}
