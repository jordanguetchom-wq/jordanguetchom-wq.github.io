// Everything the app remembers, and the rules for changing it. No screens and no browser in here.

import { addDays, makeDay, mondayOf, weekday, type Day, type When } from "./days.js";
import { SCALE } from "./grades.js";
import { tidyCourseName } from "./brightspace.js";
import { dueOf, newId, sameThing } from "./match.js";
import { pickClass } from "./sameClass.js";
import type { Category, Course, From, GradeBook, Grip, Kind, Plan, Reminders, Source, Task } from "./types.js";

export interface Term { name: string; start: Day; end: Day }
export interface State {
  version: 1;
  term: Term;
  courses: Course[];
  tasks: Task[];
  plans: Plan[];
  /** Brightspace ids of things the person deleted, and names of classes they left out, so the next import skips them. */
  ignored: string[];
  /** Ids of deleted things and when, so merging an old backup doesn't bring them back. */
  deleted: Record<string, number>;
  lastBrightspace: Day | null;
  lastBackup: Day | null;
  reminders: Reminders;
  /** True while the made-up semester is loaded. */
  sample: boolean;
}

export const USUAL_REMINDERS: Reminders = { evening: "19:00", hours: 3, study: "16:00", weekly: "17:00" };
/** The choices for how long before something is due. 0 is off. */
export const REMINDER_HOURS: readonly number[] = [0, 1, 2, 3, 6, 12];

/** How many colours there are for classes. */
export const COLOURS = 8;

/** Most US terms start on a Monday in mid January, May or late August. It's only a starting guess. */
export function guessTerm(today: Day): Term {
  const year = +today.slice(0, 4), from = today.slice(5);
  const monday = (y: number, month: number, day: number) => { const d = makeDay(y, month, day)!; return weekday(d) === 1 ? d : addDays(mondayOf(d), 7); };
  const friday = (y: number, month: number, day: number) => { const d = makeDay(y, month, day)!; return addDays(d, (5 - weekday(d) + 7) % 7); };
  if (from >= "12-15" || from <= "05-10") { const y = from >= "12-15" ? year + 1 : year; return { name: `Spring ${y}`, start: monday(y, 1, 8), end: friday(y, 5, 1) }; }
  if (from <= "08-14") return { name: `Summer ${year}`, start: monday(year, 5, 8), end: friday(year, 8, 1) };
  return { name: `Fall ${year}`, start: monday(year, 8, 22), end: friday(year, 12, 8) };
}

export const emptyState = (today: Day): State => ({ version: 1, term: guessTerm(today), courses: [], tasks: [], plans: [], ignored: [], deleted: {}, lastBrightspace: null, lastBackup: null, reminders: USUAL_REMINDERS, sample: false });
export const blankGrades = (): GradeBook => ({ categories: [], scale: SCALE.map(([letter, from]) => [letter, from]), target: "A" });
export const isEmpty = (s: State): boolean => !s.courses.length && !s.tasks.length;

// ---------- classes and tasks ----------

export function addCourse(s: State, name: string, today: Day, labels: string[] = []): { state: State; course: Course } {
  const used = new Set(s.courses.map((c) => c.colour));
  const colour = Array.from({ length: COLOURS }, (_, i) => i).find((i) => !used.has(i)) ?? s.courses.length % COLOURS;
  const course: Course = { id: newId(), ...tidyCourseName(name), colour, labels, checked: null, grades: blankGrades(), added: today, updated: Date.now() };
  return { state: { ...s, courses: [...s.courses, course] }, course };
}

/** Change one item in a list. */
export const patch = <T extends { id: string; updated: number }>(list: T[], id: string, change: Partial<T>): T[] =>
  list.map((x) => (x.id === id ? { ...x, ...change, updated: Date.now() } : x));

/** `forGood` means the next Brightspace import should leave it out too. */
export function removeTask(s: State, id: string, at = Date.now(), forGood = true): State {
  const task = s.tasks.find((t) => t.id === id);
  if (!task) return s;
  const uids = forGood ? task.sources.flatMap((x) => (x.uid ? [x.uid] : [])) : [];
  return { ...s, tasks: s.tasks.filter((t) => t.id !== id), plans: s.plans.filter((p) => p.task !== id), ignored: [...new Set([...s.ignored, ...uids])], deleted: { ...s.deleted, [id]: at } };
}

/** Remove a class. Its work goes with it, or stays on the list without a class. */
export function removeCourse(s: State, id: string, keepWork: boolean): State {
  let next = s;
  if (keepWork) next = { ...s, tasks: s.tasks.map((t) => (t.course === id ? { ...t, course: null, updated: Date.now() } : t)) };
  else for (const t of s.tasks) if (t.course === id) next = removeTask(next, t.id);
  const labels = keepWork ? [] : s.courses.find((c) => c.id === id)?.labels ?? [];
  return { ...next, ignored: [...new Set([...next.ignored, ...labels])], courses: next.courses.filter((c) => c.id !== id), deleted: { ...next.deleted, [id]: Date.now() } };
}

// ---------- reading saved data ----------
// A backup can come from an older version or a half-finished download, so every field is checked on the way in.

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const list = <T>(v: unknown, read: (o: Raw) => T | null): T[] => (Array.isArray(v) ? v.filter(isObject).map(read).filter((x): x is NonNullable<typeof x> => x !== null) : []);
const text = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : fallback);
const number = (v: unknown, fallback: number): number => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const maybeNumber = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const oneOf = <T>(v: unknown, options: readonly T[], fallback: T): T => (options.includes(v as T) ? (v as T) : fallback);
const readWhen = (v: unknown): When | null => { const m = typeof v === "string" ? /^(\d{4})-(\d\d)-(\d\d)(?:T([01]\d|2[0-3]):[0-5]\d)?$/.exec(v) : null; return m && makeDay(+m[1], +m[2], +m[3]) ? m[0] : null; };
const readDay = (v: unknown): Day | null => { const w = readWhen(v); return w && w.length === 10 ? w : null; };

const KINDS: readonly Kind[] = ["homework", "quiz", "exam", "project", "lab", "reading", "other"];
const FROMS: readonly From[] = ["brightspace", "syllabus", "email", "you"];

function readSource(o: Raw, today: Day): Source {
  const source: Source = { from: oneOf(o.from, FROMS, "you"), due: readWhen(o.due), seen: readDay(o.seen) ?? today };
  for (const key of ["where", "quote", "uid"] as const) if (typeof o[key] === "string") source[key] = o[key];
  const moved = readDay(o.moved);
  if (moved) { source.moved = moved; source.was = readWhen(o.was); }
  return source;
}
function readTask(o: Raw, today: Day): Task | null {
  if (!text(o.id) || !text(o.title)) return null;
  const settled = isObject(o.settled) ? { due: readWhen(o.settled.due), over: strings(o.settled.over).filter((w) => readWhen(w)) } : null;
  return {
    id: text(o.id), title: text(o.title), course: text(o.course) || null, kind: oneOf(o.kind, KINDS, "homework"), hours: maybeNumber(o.hours), done: maybeNumber(o.done), note: text(o.note),
    steps: list(o.steps, (s) => (text(s.id) ? { id: text(s.id), title: text(s.title), due: readDay(s.due), done: s.done === true } : null)),
    sources: list(o.sources, (s) => readSource(s, today)), settled, added: readDay(o.added) ?? today, updated: number(o.updated, 0),
  };
}
function readGrades(v: unknown): GradeBook {
  const blank = blankGrades();
  if (!isObject(v)) return blank;
  const scale = Array.isArray(v.scale) ? v.scale.filter((r): r is [string, number] => Array.isArray(r) && typeof r[0] === "string" && typeof r[1] === "number") : [];
  return {
    categories: list(v.categories, (c): Category | null => (text(c.id) ? {
      id: text(c.id), name: text(c.name), weight: Math.max(0, number(c.weight, 0)), dropLowest: Math.max(0, number(c.dropLowest, 0)), byPoints: c.byPoints === true, extra: c.extra === true,
      items: list(c.items, (i) => (text(i.id) ? { id: text(i.id), name: text(i.name), score: maybeNumber(i.score), outOf: number(i.outOf, 100) } : null)),
    } : null)),
    scale: scale.length ? scale.map(([letter, from]) => [letter, from]) : blank.scale, target: text(v.target, blank.target),
  };
}

function readReminders(v: unknown): Reminders {
  if (!isObject(v)) return USUAL_REMINDERS;
  const time = (key: "evening" | "study" | "weekly") => (v[key] === null || /^([01]\d|2[0-3]):[0-5]\d$/.test(text(v[key])) ? (v[key] as string | null) : USUAL_REMINDERS[key]);
  return { evening: time("evening"), hours: oneOf(v.hours, REMINDER_HOURS, USUAL_REMINDERS.hours), study: time("study"), weekly: time("weekly") };
}

export function readState(raw: unknown, today: Day): State {
  const blank = emptyState(today);
  if (!isObject(raw)) return blank;
  const courses = list(raw.courses, (o): Course | null => (text(o.id) && text(o.name) ? {
    id: text(o.id), name: text(o.name), short: text(o.short) || tidyCourseName(text(o.name)).short, colour: Math.abs(Math.trunc(number(o.colour, 0))) % COLOURS,
    labels: strings(o.labels), checked: readDay(o.checked), grades: readGrades(o.grades), added: readDay(o.added) ?? today, updated: number(o.updated, 0),
  } : null));
  const hasCourse = (id: string | null) => courses.some((c) => c.id === id);
  const tasks = list(raw.tasks, (o) => readTask(o, today)).map((t) => (hasCourse(t.course) ? t : { ...t, course: null }));
  const plans = list(raw.plans, (o): Plan | null => (text(o.id) && tasks.some((t) => t.id === o.task) ? {
    id: text(o.id), task: text(o.task), perDay: number(o.perDay, 90), daysOff: Array.isArray(o.daysOff) ? o.daysOff.filter((d): d is number => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6) : [],
    start: readDay(o.start) ?? today, updated: number(o.updated, 0),
    topics: list(o.topics, (t) => (text(t.id) ? { id: text(t.id), name: text(t.name), grip: oneOf<Grip>(t.grip, [1, 2, 3], 2) } : null)),
    sessions: list(o.sessions, (s) => { const day = readDay(s.day); return text(s.id) && day ? { id: text(s.id), topic: text(s.topic) || null, title: text(s.title), day, minutes: number(s.minutes, 30), done: s.done === true } : null; }),
  } : null));
  const term = isObject(raw.term) ? raw.term : {}, start = readDay(term.start), end = readDay(term.end);
  return {
    version: 1, courses, tasks, plans,
    term: start && end && start < end ? { name: text(term.name), start, end } : blank.term,
    ignored: strings(raw.ignored),
    deleted: isObject(raw.deleted) ? Object.fromEntries(Object.entries(raw.deleted).filter((e): e is [string, number] => typeof e[1] === "number")) : {},
    lastBrightspace: readDay(raw.lastBrightspace), lastBackup: readDay(raw.lastBackup), reminders: readReminders(raw.reminders), sample: raw.sample === true,
  };
}

// ---------- backups ----------

export const toBackup = (s: State, today: Day): string => JSON.stringify({ app: "due-north", version: 1, saved: today, state: { ...s, lastBackup: today } }, null, 1);

export function fromBackup(file: string, today: Day): State {
  let raw: unknown;
  try { raw = JSON.parse(file); } catch { /* handled below */ }
  if (!isObject(raw) || raw.app !== "due-north" || !isObject(raw.state)) throw new Error("That isn't a Due North backup. Backups are named due-north-backup and end in .json.");
  if (number(raw.version, 1) > 1) throw new Error("That backup is from a newer version of Due North. Reload the app to update it, then try again.");
  return readState(raw.state, today);
}

/** Combine two devices. The newest edit of each thing wins, and what either one deleted stays deleted. */
export function merge(mine: State, theirs: State): State {
  if (mine.sample || isEmpty(mine)) return { ...theirs, deleted: mine.sample ? theirs.deleted : { ...mine.deleted, ...theirs.deleted } };
  if (theirs.sample || isEmpty(theirs)) return mine;
  const deleted: Record<string, number> = { ...mine.deleted };
  for (const [id, at] of Object.entries(theirs.deleted)) deleted[id] = Math.max(at, deleted[id] ?? 0);
  const survives = (x: { id: string; updated: number }) => !(deleted[x.id] >= x.updated);
  const newest = <T extends { id: string; updated: number }>(a: T[], b: T[]): T[] => {
    const all = new Map(a.map((x) => [x.id, x]));
    for (const x of b) { const other = all.get(x.id); if (!other || x.updated > other.updated) all.set(x.id, x); }
    return [...all.values()].filter(survives);
  };

  // If both devices were set up by hand, the same class has two ids. Treat them as one.
  const sameId = new Map<string, string>();
  for (const c of theirs.courses) {
    if (mine.courses.some((m) => m.id === c.id)) continue;
    const twin = pickClass(c.name, mine.courses.filter((m) => !theirs.courses.some((t) => t.id === m.id)));
    if (twin) sameId.set(c.id, twin.id);
  }
  const mineById = new Map(mine.courses.map((c) => [c.id, c]));
  const courses = newest(mine.courses, theirs.courses.map((c) => {
    const twin = mineById.get(sameId.get(c.id) ?? "");
    if (!twin) return c;
    const [first, second] = c.updated > twin.updated ? [c, twin] : [twin, c];
    return { ...first, id: twin.id, colour: twin.colour, labels: [...new Set([...twin.labels, ...c.labels])], grades: first.grades.categories.length ? first.grades : second.grades, updated: Math.max(c.updated, twin.updated) + 1 };
  }));

  // Same for tasks.
  const sameTask = new Map<string, string>(), pairs: Task[] = [], theirIds = new Set(theirs.tasks.map((t) => t.id)), myIds = new Set(mine.tasks.map((t) => t.id));
  const moved = theirs.tasks.map((t) => (t.course && sameId.has(t.course) ? { ...t, course: sameId.get(t.course)! } : t));
  const theirTasks = moved.filter((t) => {
    if (myIds.has(t.id)) return true;
    const twin = mine.tasks.find((m) => !theirIds.has(m.id) && ![...sameTask.values()].includes(m.id) && m.course === t.course && sameThing({ title: m.title, due: dueOf(m) }, { title: t.title, due: dueOf(t) }));
    if (!twin) return true;
    sameTask.set(t.id, twin.id);
    pairs.push({ ...twin, done: twin.done ?? t.done, hours: twin.hours ?? t.hours, note: [...new Set([twin.note, t.note])].filter(Boolean).join("\n"), steps: twin.steps.length >= t.steps.length ? twin.steps : t.steps,
      sources: [...twin.sources, ...t.sources.filter((s) => !twin.sources.some((x) => x.from === s.from))], updated: Math.max(twin.updated, t.updated) + 1 });
    return false;
  });
  const tasks = newest(mine.tasks, [...theirTasks, ...pairs]).map((t) => (courses.some((c) => c.id === t.course) ? t : { ...t, course: null }));

  const plans = newest(mine.plans, theirs.plans.map((p) => (sameTask.has(p.task) ? { ...p, task: sameTask.get(p.task)! } : p))).sort((a, b) => b.updated - a.updated);
  return {
    ...mine, deleted, courses, tasks,
    plans: plans.filter((p, i) => tasks.some((t) => t.id === p.task) && plans.findIndex((q) => q.task === p.task) === i),
    ignored: [...new Set([...mine.ignored, ...theirs.ignored])],
    lastBrightspace: [mine.lastBrightspace, theirs.lastBrightspace].filter((d) => d !== null).sort().at(-1) ?? null,
  };
}
