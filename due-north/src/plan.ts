// Turns an exam into a study plan.
//
// How it works:
//   1. Shaky topics get three visits, okay ones two, solid ones one. Coming back to something a few days
//      later sticks better than one long session, so visits to the same topic are never on the same day.
//   2. The visits are lined up: every topic's first visit, then second visits, then third.
//   3. That line is stretched over the days there are, giving busy days less.
//   4. If it doesn't all fit, third visits go first, then second ones, and it says what's missing.

import { addDays, listDay, weekday, type Day } from "./days.js";
import { dueOf, newId } from "./match.js";
import type { Grip, Plan, Session, Task, Topic } from "./types.js";

const VISITS: Record<Grip, number> = { 1: 3, 2: 2, 3: 1 };
/** Less than this isn't worth sitting down for, in minutes. */
const SHORTEST = 25;

export interface PlanRequest {
  exam: Day;
  topics: Topic[];
  /** The most to study in one day, in minutes. */
  perDay: number;
  daysOff: number[];
  /** The first day to study. */
  start: Day;
  /** Sessions already done, which are kept as they are. */
  finished: Session[];
  /** Minutes free on a day. */
  roomOn: (day: Day) => number;
}
/** A visit that didn't fit. */
export interface Left { topic: string; name: string; visit: number }

export function makePlan(r: PlanRequest): { sessions: Session[]; left: Left[] } {
  const days: { day: Day; room: number }[] = [];
  for (let day = r.start; day < r.exam; day = addDays(day, 1)) {
    if (r.daysOff.includes(weekday(day))) continue;
    const already = r.finished.filter((s) => s.day === day).reduce((sum, s) => sum + s.minutes, 0);
    const room = Math.min(r.perDay, r.roomOn(day)) - already;
    if (room >= SHORTEST) days.push({ day, room });
  }
  const sessions = [...r.finished], left: Left[] = [];
  const add = (topic: string | null, title: string, spot: { day: Day; room: number }, minutes: number) => {
    sessions.push({ id: newId(), topic, title, day: spot.day, minutes, done: false });
    spot.room -= minutes;
  };

  // Step 1 and 2: the line of visits, shakiest topics first.
  const long = r.perDay >= 75 || r.perDay === 45 ? 45 : 30, topics = [...r.topics].sort((a, b) => a.grip - b.grip);
  const visits: { topic: Topic; visit: number; minutes: number }[] = [];
  for (const visit of [1, 2, 3]) for (const topic of topics) {
    if (visit <= VISITS[topic.grip] && visit > r.finished.filter((s) => s.topic === topic.id).length) visits.push({ topic, visit, minutes: visit === 1 ? long : 30 });
  }

  // Step 4 comes early: work out what fits before spreading it.
  const total = days.reduce((sum, d) => sum + d.room, 0), needs = () => visits.reduce((sum, v) => sum + v.minutes, 0);
  const lastDay = days.at(-1), firstOnly = visits.filter((v) => v.visit === 1).reduce((sum, v) => sum + v.minutes, 0);
  const review = !lastDay || !r.topics.length ? 0 : [60, 30].map((m) => Math.min(m, lastDay.room)).find((m) => firstOnly + m <= total) ?? 0;
  while (visits.length && needs() + review > total) { const v = visits.pop()!; left.unshift({ topic: v.topic.id, name: v.topic.name, visit: v.visit }); }
  if (review && lastDay) add(null, "Practice test and review", lastDay, review);

  // Step 3: each visit's place in the line decides its place in the calendar.
  const size = needs(), room = days.reduce((sum, d) => sum + d.room, 0);
  let passed = 0;
  const targets = visits.map((v) => {
    const wanted = ((passed + v.minutes / 2) / size) * room;
    passed += v.minutes;
    let sum = 0;
    return days.findIndex((d) => (sum += d.room) >= wanted);
  });
  visits.forEach((v, i) => {
    const before = sessions.filter((s) => s.topic === v.topic.id).map((s) => s.day).sort().at(-1) ?? "";
    const spot = days.filter((d) => d.room >= v.minutes && d.day > before)
      .sort((a, b) => Math.abs(days.indexOf(a) - targets[i]) - Math.abs(days.indexOf(b) - targets[i]))[0];
    if (spot) add(v.topic.id, v.topic.name, spot, v.minutes); else left.push({ topic: v.topic.id, name: v.topic.name, visit: v.visit });
  });
  return { sessions: sessions.sort((a, b) => a.day.localeCompare(b.day) || +(a.topic === null) - +(b.topic === null)), left };
}

/** How many minutes are free on each day, once other deadlines and other exams have had their share. */
export function minutesOn({ tasks, plans, exam, perDay }: { tasks: Task[]; plans: Plan[]; exam: string; perDay: number }): (day: Day) => number {
  const share = new Map<Day, number>(), promised = new Map<Day, number>();
  const cut = (day: Day, to: number) => share.set(day, (share.get(day) ?? 1) * to);
  for (const t of tasks) {
    const due = dueOf(t);
    if (!due || t.done || t.id === exam || t.kind === "reading" || t.kind === "other") continue;
    const day = listDay(due), isPlanned = plans.some((p) => p.task === t.id);
    cut(day, 0.5);
    if (t.kind !== "exam") cut(addDays(day, -1), 0.5);
    else if (!isPlanned) cut(addDays(day, -1), 0); // leave the night before another exam alone
  }
  for (const p of plans) if (p.task !== exam) for (const s of p.sessions) if (!s.done) promised.set(s.day, (promised.get(s.day) ?? 0) + s.minutes);
  return (day) => Math.max(0, Math.floor(perDay * (share.get(day) ?? 1)) - (promised.get(day) ?? 0));
}
