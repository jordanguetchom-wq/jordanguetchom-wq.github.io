// Works out every reminder the phone app should show, when, and what it says.
// The Android side only has to ring them, so it doesn't need to know what homework is.

import { checkIsDue } from "./check.js";
import { addDays, dayOf, daysBetween, listDay, midSentence, mondayOf, sayDue, sayLeft, sayTime, sayWhen, sortKey, timeOf, weekday, WEEKDAYS, type Day, type When } from "./days.js";
import { clashOf, dueOf } from "./match.js";
import type { State } from "./state.js";
import type { Step, Task } from "./types.js";
import { weeksAhead } from "./weeks.js";

export interface Reminder {
  /** When to show it, by the phone's own clock: "2027-01-14T19:00". */
  at: When;
  /** It's no use after this, so a phone that was off skips it. */
  until: When;
  title: string;
  /** Can be several lines. */
  text: string;
  /** The screen it opens, or "check" for the check-up. */
  open: string;
  /** Set when it's about one whole task. Then it can have a Done button. */
  task?: string;
}

/** Anything with a date: a task, or a step of one. */
interface Thing { task: Task; step: Step | null; title: string; due: When }

/** When to bring up something that's due today but has no time. */
const MORNING = "09:00";
/** Nothing rings from 11 PM to 8 AM. */
const NIGHT = "23:00", WAKE = "08:00", LAST_CALL = "21:00";

export function remindersFor(s: State, now: When): Reminder[] {
  if (s.sample) return [];
  const on = s.reminders, all: Reminder[] = [], things = undone(s.tasks);
  const course = (t: Task) => s.courses.find((c) => c.id === t.course)?.short, tag = (t: Task) => (course(t) ? ` (${course(t)})` : "");

  /** One reminder for everything on a day: about the thing itself if it's alone, or a list. */
  const together = (day: Day, list: Thing[], at: When, until: When, word: string) => {
    const [first] = list;
    if (list.length === 1) all.push({ at, until, title: first.title, text: about(first, dayOf(at), course(first.task)), open: `task/${first.task.id}`, ...(first.step ? {} : { task: first.task.id }) });
    else if (list.length) all.push({ at, until, title: `${list.length} things due ${word}`, text: list.map((x) => `${x.title}${tag(x.task)}${timeOf(x.due) ? `, ${sayClock(x.due)}` : ""}`).join("\n"), open: `day/${day}` });
  };

  for (const [day, list] of groupBy(things, (x) => listDay(x.due))) {
    if (on.evening) together(day, list, `${addDays(day, -1)}T${on.evening}`, `${day}T00:00`, "tomorrow");
    if (on.hours) {
      together(day, list.filter((x) => !timeOf(x.due)), `${day}T${MORNING}`, `${addDays(day, 1)}T00:00`, "today");
      for (const x of list) if (timeOf(x.due)) together(day, [x], notAtNight(hoursBefore(x.due, on.hours), x.due), x.due, "");
    }
  }

  if (on.study) {
    const sessions = s.plans.flatMap((p) => { const exam = s.tasks.find((t) => t.id === p.task); return exam && !exam.done ? p.sessions.filter((x) => !x.done).map((x) => ({ ...x, exam })) : []; });
    for (const [day, list] of groupBy(sessions, (x) => x.day)) {
      const [first] = list, due = dueOf(first.exam), at = `${day}T${on.study}`, until = `${addDays(day, 1)}T00:00`, time = sayMinutes(list.reduce((sum, x) => sum + x.minutes, 0));
      if (list.length > 1) all.push({ at, until, title: `${time} of studying today`, text: list.map((x) => `${x.title}, ${sayMinutes(x.minutes)} (${x.exam.title})`).join("\n"), open: "exams" });
      else all.push({ at, until, title: first.topic ? `Study ${first.title} for ${time}` : `${first.title}, ${time}`, text: [due ? `${first.exam.title} is ${sayLeft(daysBetween(day, listDay(due)))}` : `For ${first.exam.title}`, course(first.exam)].filter(Boolean).join(" · "), open: "exams" });
    }
  }

  if (on.weekly) {
    const today = dayOf(now), weeks = weeksAhead(s.tasks, s.plans, today, 30);
    for (let sunday = addDays(mondayOf(today), 6); sunday <= s.term.end; sunday = addDays(sunday, 7)) {
      const monday = addDays(sunday, 1), list = things.filter((x) => listDay(x.due) >= monday && listDay(x.due) < addDays(monday, 7)), check = checkIsDue(s, sunday);
      if (!list.length && !check) continue;
      const lines = list.map((x) => `${WEEKDAYS[weekday(listDay(x.due))].slice(0, 3)}: ${x.title}${tag(x.task)}`), short = lines.length > 6 ? [...lines.slice(0, 5), `and ${lines.length - 5} more`] : lines;
      all.push({
        at: `${sunday}T${on.weekly}`, until: `${addDays(monday, 1)}T00:00`, open: check ? "check" : "home",
        title: list.length ? `${weeks.find((w) => w.start === monday)?.heavy ? "A tough" : "The"} week ahead: ${list.length} thing${list.length === 1 ? "" : "s"} due` : "Nothing due this coming week?",
        text: list.length ? [...short, ...(check ? ["It's also time for your check-up. It takes 2 minutes."] : [])].join("\n") : "Do a quick check-up to be sure nothing's missing.",
      });
    }
  }
  return all.filter((r) => r.at > now).sort((a, b) => a.at.localeCompare(b.at) || a.title.localeCompare(b.title));
}

/** Made up, for when there's nothing on the list to show yet. */
const MADE_UP: Reminder[] = [
  { at: "", until: "", open: "home", title: "HW 4", text: "Due tomorrow at 11:59 PM · Thermo" },
  { at: "", until: "", open: "home", title: "The week ahead: 5 things due", text: "Mon: HW 5 (Thermo)\nWed: Quiz 2 (Dynamics)" },
];

/** Two to show before they're turned on: the first ones about something that's due. */
export function twoToShow(s: State, now: When): Reminder[] {
  const due = remindersFor(s, now).filter((r) => /^(task|day)\//.test(r.open));
  return due.length ? due.slice(0, 2) : MADE_UP;
}

/** One to show right away: the next thing due, as it stands now. */
export function oneNow(s: State, now: When): Reminder {
  const next = s.sample ? undefined : undone(s.tasks).find((x) => sortKey(x.due) > sortKey(now));
  return next ? { at: "", until: "", open: `task/${next.task.id}`, title: next.title, text: about(next, dayOf(now), s.courses.find((c) => c.id === next.task.course)?.short) } : MADE_UP[0];
}

const undone = (tasks: Task[]): Thing[] => tasks.filter((t) => !t.done).flatMap((task): Thing[] => {
  const due = dueOf(task), steps = task.steps.flatMap((step) => (step.due && !step.done ? [{ task, step, title: step.title, due: step.due }] : []));
  return due ? [{ task, step: null, title: task.title, due }, ...steps] : steps;
}).sort((a, b) => sortKey(a.due).localeCompare(sortKey(b.due)) || a.title.localeCompare(b.title));

/** "Due tomorrow at 11:59 PM · Statics", as seen from a day. */
function about(x: Thing, day: Day, course: string | undefined): string {
  const when = sayDue(x.due, day), other = x.step ? undefined : clashOf(x.task)?.[1];
  // An exam isn't due. It just happens.
  const start = x.task.kind === "exam" && !x.step ? when : `Due ${midSentence(when)}`;
  return [`${start}${other ? `, or ${sayWhen(other.due, day)}` : ""}${x.step ? `, for ${x.task.title}` : ""}`, course].filter(Boolean).join(" · ");
}

const sayClock = (w: When) => (timeOf(w) === "00:00" ? "midnight" : sayTime(timeOf(w)!));
/** "1 hour 30 minutes" */
function sayMinutes(n: number): string {
  const say = (count: number, what: string) => (count ? [`${count} ${what}${count === 1 ? "" : "s"}`] : []);
  return [...say(Math.floor(n / 60), "hour"), ...say(n % 60, "minute")].join(" ");
}

function hoursBefore(w: When, hours: number): When {
  const [hour, minute] = timeOf(w)!.split(":"), left = +hour - hours, back = Math.floor(left / 24);
  return `${addDays(dayOf(w), back)}T${String(left - back * 24).padStart(2, "0")}:${minute}`;
}
/** What would ring at night waits for 8 AM. If that's under an hour before it's due, it rings at 9 PM the evening before instead. */
function notAtNight(at: When, due: When): When {
  const day = dayOf(at), time = timeOf(at)!, morning = `${day}T${WAKE}`;
  if (time >= NIGHT) return `${day}T${LAST_CALL}`;
  if (time >= WAKE) return at;
  return morning <= hoursBefore(due, 1) ? morning : `${addDays(day, -1)}T${LAST_CALL}`;
}

function groupBy<T>(list: T[], key: (x: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const x of list) groups.set(key(x), [...(groups.get(key(x)) ?? []), x]);
  return groups;
}
