import type { Day, When } from "./days.js";

export type Kind = "homework" | "quiz" | "exam" | "project" | "lab" | "reading" | "other";
/** Where a due date came from. "you" means it was typed in by hand. */
export type From = "brightspace" | "syllabus" | "email" | "you";

/** One place that gave a due date for a task. A task can have several, and they may disagree. */
export interface Source {
  from: From;
  due: When | null;
  /** The day it was last read. */
  seen: Day;
  /** File name or email subject. */
  where?: string;
  /** The words it was read from, so they can be checked. */
  quote?: string;
  /** Brightspace's own id for the event. */
  uid?: string;
  /** What this same source said before it changed, and when that was noticed. */
  was?: When | null;
  moved?: Day;
}

export interface Step { id: string; title: string; due: Day | null; done: boolean }

export interface Task {
  id: string;
  title: string;
  course: string | null;
  kind: Kind;
  /** Hours of work, if the person changed the usual guess for its kind. */
  hours: number | null;
  done: number | null;
  note: string;
  steps: Step[];
  sources: Source[];
  /** The person's answer when sources disagreed: the date to use, and the ones they turned down. */
  settled: { due: When | null; over: When[] } | null;
  added: Day;
  updated: number;
}

export interface GradeItem { id: string; name: string; score: number | null; outOf: number }
export interface Category {
  id: string;
  name: string;
  weight: number;
  items: GradeItem[];
  dropLowest: number;
  /** Count items by their points. Otherwise each one counts the same. */
  byPoints: boolean;
  /** Adds to the grade without counting towards the total. */
  extra: boolean;
}
export interface GradeBook {
  categories: Category[];
  /** Lowest percentage for each letter, highest first. */
  scale: [letter: string, from: number][];
  target: string;
}

export interface Course {
  id: string;
  name: string;
  /** What to call it in a tight space: "Thermo". */
  short: string;
  /** Which of the eight colours it wears. */
  colour: number;
  /** Names other places use for it, so the next import finds it by itself. */
  labels: string[];
  /** The last time the weekly check covered it. */
  checked: Day | null;
  grades: GradeBook;
  added: Day;
  updated: number;
}

/** Which reminders the phone app shows. Times are like "19:00", and null is off. */
export interface Reminders {
  /** What's due tomorrow. */
  evening: string | null;
  /** How many hours before something is due. 0 is off. */
  hours: number;
  /** Days with a study session. */
  study: string | null;
  /** Sundays: the week ahead. */
  weekly: string | null;
}

export type Grip = 1 | 2 | 3;
export interface Topic { id: string; name: string; /** 1 shaky, 2 okay, 3 solid */ grip: Grip }
export interface Session { id: string; topic: string | null; title: string; day: Day; minutes: number; done: boolean }
export interface Plan {
  id: string;
  task: string;
  topics: Topic[];
  /** The most to study in one day, in minutes. */
  perDay: number;
  /** Weekdays with no studying, 0 for Sunday. */
  daysOff: number[];
  start: Day;
  sessions: Session[];
  updated: number;
}
