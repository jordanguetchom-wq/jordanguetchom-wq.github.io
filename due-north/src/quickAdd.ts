// The "type it" box: "Thermo HW 4 Friday 11:59pm" becomes a class, a title and a date.

import { addDays, listDay, weekday, when, type Day, type When } from "./days.js";
import { findDates, findTimes } from "./findDates.js";
import { kindOf } from "./things.js";
import type { Kind } from "./types.js";

export interface Named { id: string; name: string; short: string; labels: string[] }
export interface Quick {
  title: string;
  course: string | null;
  due: When | null;
  kind: Kind;
  note?: string;
  /** Every date, for "every Friday". */
  repeat?: When[];
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** "ME 4431" out of "ME 4431-01 Spring 2027". */
export function courseCode(name: string): [letters: string, digits: string] | null {
  for (const m of name.matchAll(/\b([A-Za-z]{2,5})[\s-]?(\d{3,4}[A-Za-z]?)\b/g)) if (!/^(fall|spring|summer|winter|term|class|room|rm|hall|bldg|suite|lab|floor|week|unit|ch|page|pages|day)$/i.test(m[1])) return [m[1], m[2]];
  return null;
}

/** Which class a piece of text is about, and the words that say so. */
export function findCourse<C extends Named>(text: string, courses: C[]): { course: C; at: number; end: number } | null {
  let best: { course: C; at: number; end: number; score: number } | null = null;
  const consider = (course: C, score: number, re: RegExp) => {
    const m = re.exec(text);
    if (m && (!best || score > best.score || (score === best.score && m.index < best.at))) best = { course, at: m.index, end: m.index + m[0].length, score };
  };
  const phrase = (s: string) => new RegExp(`(?<![A-Za-z0-9])${escape(s.trim()).replace(/\s+/g, "\\s+")}(?![A-Za-z0-9])`, "i");
  for (const c of courses) {
    for (const label of [c.name, ...c.labels]) {
      if (label.trim().length > 2) consider(c, /\S\s+\S/.test(label.trim()) ? 5 : 3, phrase(label));
      const code = courseCode(label);
      if (code) {
        consider(c, 4, new RegExp(`(?<![A-Za-z])${code[0]}[\\s-]?${code[1]}(?![0-9])`, "i"));
        consider(c, 2, new RegExp(`(?<![A-Za-z0-9/:.-])${code[1]}(?![0-9A-Za-z/:.])`, "i"));
      }
    }
    if (c.short.trim()) consider(c, 3, phrase(c.short));
    // "thermo" for Thermodynamics: the first word that isn't the code, cut short.
    const first = c.name.replace(/\b[A-Za-z]{2,5}[\s-]?\d{3,4}[A-Za-z]?\b/g, " ").match(/[A-Za-z]{4,}/)?.[0];
    if (first) for (const m of text.matchAll(/[A-Za-z]{4,}/g)) {
      const typed = m[0].toLowerCase().replace(/s$/, ""), full = first.toLowerCase().replace(/s$/, "");
      if (full.startsWith(typed) || (typed.startsWith(full) && typed.length - full.length < 3)) consider(c, 1, new RegExp(`(?<![A-Za-z])${m[0]}(?![A-Za-z])`));
    }
  }
  return best && { course: (best as { course: C }).course, at: (best as { at: number }).at, end: (best as { end: number }).end };
}

/** Trim the joining words and punctuation left at the ends once the date and class are gone. */
export function tidyTitle(text: string): string {
  let t = text.replace(/\s+/g, " ").trim(), before = "";
  while (t !== before) {
    before = t;
    t = t.replace(/^(?:[\s,;:.|•*–—-]+|(?:due|by|on|at|for|in|the|is|are|and|will be|must be)\s+(?=\S))/i, "")
      .replace(/(?:[\s,;:|•*(–—-]+|\s(?:is|are|will be|must be)?\s*(?:due(?:\s+date)?|by|on|at|for|in|before|and|is|are|the))$/i, "")
      .replace(/^(?:due|by|on|at|for|before)$/i, "").trim();
  }
  return t && (t[0].toUpperCase() + t.slice(1)).replace(/\bhw(?=\s?#?\d|\s|$)/gi, "HW");
}

const cut = (text: string, at: number, end: number) => `${text.slice(0, at)} ${text.slice(end)}`;

export function readQuick(input: string, on: { today: Day; term: { start: Day; end: Day } | null; courses: Named[] }): Quick {
  let text = input;
  const result: Quick = { title: "", course: null, due: null, kind: "other" };

  // "every Friday" and "Fridays"
  const every = /\b(?:every|each)\s+(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b|\b(sun|mon|tues|wednes|thurs|fri|satur)days\b/i.exec(text);
  if (every) {
    const target = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].indexOf((every[1] ?? every[2]).slice(0, 3).toLowerCase());
    text = cut(text, every.index, every.index + every[0].length);
    const time = findTimes(text, true)[0];
    if (time) text = cut(text, time.at, time.end);
    const last = on.term && on.term.end > on.today ? on.term.end : addDays(on.today, 15 * 7);
    result.repeat = [];
    for (let d = on.today; d <= last; d = addDays(d, 1)) if (weekday(d) === target) result.repeat.push(when(d, time?.time));
    result.due = result.repeat[0] ?? null;
  } else {
    const hits = findDates(text, { today: on.today, term: on.term, loose: true });
    const hit = hits.find((h) => /\b(?:due|by)\s*(?:on\s+)?$/i.test(text.slice(0, h.at))) ?? hits.at(-1);
    if (hit) {
      text = cut(text, hit.at, hit.end);
      result.due = when(hit.day, hit.time);
      result.note = hit.wrongWeekday ? "That weekday and date don't match. Check the date." : hit.note;
    } else {
      const time = findTimes(text, true)[0];
      if (time) { text = cut(text, time.at, time.end); result.due = when(on.today, time.time); result.note = "No day given, so this is for today."; }
    }
  }

  const found = findCourse(text, on.courses);
  if (found) {
    result.course = found.course.id;
    const lead = /\b(?:for|in)\s+$/i.exec(text.slice(0, found.at))?.[0].length ?? 0; // "for thermo"
    const rest = cut(text, found.at - lead, found.end);
    // "Program 4" in a class called Programming: without the class name only "4" is left, so it was the title too.
    if (!/\d/.test(rest) || /[a-z]{2}/i.test(rest)) text = rest;
  }
  result.title = tidyTitle(text);
  result.kind = kindOf(result.title);
  return result;
}

/** Whether a due date has gone by. */
export const isPast = (due: When, now: Day): boolean => listDay(due) < now;
