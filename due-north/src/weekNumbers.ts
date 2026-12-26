// Turns "week 5" and "Friday of week 3" into dates, for a syllabus that numbers its weeks.
//
// If a week has a date beside it anywhere in the document, that settles it, and the others are counted from there.
// If none has, they're all counted from the first day of class.

import { addDays, mondayOf, type Day } from "./days.js";
import { WEEKDAY, attachTimes, weekdayNumber, type DateHit } from "./findDates.js";

/** A line that numbers a week, or a break between two of them. In the order they come up. */
export interface WeekLine { number: number | null; date: Day | null; isBreak: boolean }
export interface TermWeeks {
  /** Its Monday, and a note if that had to be counted from another week. */
  monday(n: number): { day: Day; note?: string };
  /** The Monday of week 1, unless the document dates its weeks itself. */
  first: Day | null;
}

export function countWeeks(lines: WeekLine[], dayOne: Day): TermWeeks {
  const dated = new Map<number, Day>(), pushed: number[] = [];
  let last = 0, afterBreak = false;
  for (const l of lines) {
    if (l.number === null) { afterBreak ||= l.isBreak; continue; }
    if (afterBreak && last && l.number === last + 1) pushed.push(l.number); // week 8, a break with no number, week 9
    afterBreak = false; last = l.number;
    if (l.date && !dated.has(l.number)) dated.set(l.number, mondayOf(l.date));
  }
  const known = [...dated.keys()].sort((a, b) => a - b);
  return {
    first: known.length ? null : mondayOf(dayOne),
    monday(n) {
      if (dated.has(n)) return { day: dated.get(n)! };
      const base = known.filter((k) => k < n).at(-1) ?? known[0] ?? 1, back = n < base;
      const breaks = pushed.filter((p) => p > Math.min(n, base) && p <= Math.max(n, base)).length;
      return {
        day: addDays(dated.get(base) ?? mondayOf(dayOne), 7 * (n - base + (back ? -breaks : breaks))),
        note: known.length ? `Counted from week ${base}, the nearest one with a date. Check it.` : undefined,
      };
    },
  };
}

const NUMBERS = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen".split(" ");
const ORDINALS = "first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth".split(" ");
/** "3" or "three" */
export const WEEK_NUMBER = `(?:\\d{1,2}|${NUMBERS.join("|")})`;
export const toNumber = (word: string) => (/^\d/.test(word) ? parseInt(word) : (NUMBERS.indexOf(word.toLowerCase()) + 1) || ORDINALS.indexOf(word.toLowerCase()) + 1);

/** "Friday of", "the end of", or nothing. */
const LEAD = `(?:\\b(?:${WEEKDAY}(?:\\s+(?:night|evening|morning|afternoon))?|(?:the\\s+)?(end|close|start|beginning))(?:\\s+(?:of|in|during)\\s+|\\s*[,(]\\s*|\\s+)(?:the\\s+)?)?`;
/** ", Friday" or "(Friday)" or "on Friday" */
const TAIL = `(?:(?:\\s*[,(–—-]\\s*|\\s+)(?:on\\s+)?(?:the\\s+)?${WEEKDAY}(?![a-z])\\)?)?`;
/** "Two hours per week" and "every second week" count something else, and "except week 14" leaves one out. */
const NOT_A_COUNT = "(?<!\\b(?:per|each|every|one|a|except|except\\s+(?:for|in|during)|excluding)\\s+)";
const END = "(?![\\d%]|\\s*%|[/:.]\\d)";
const ONE = new RegExp(`${LEAD}${NOT_A_COUNT}\\b(?:weeks?|wks?\\.?)\\s*#?\\s*(\\d{1,2}|${NUMBERS.join("|")})\\b${END}${TAIL}`, "gi");
const NTH = new RegExp(`${LEAD}${NOT_A_COUNT}\\b(\\d{1,2}(?:st|nd|rd|th)|${ORDINALS.join("|")})\\s+week\\b(?:\\s+of\\s+(?:the\\s+)?(?:class(?:es)?|semester|term|quarter|course|school|instruction)\\b)?(?!\\s+of\\b)${TAIL}`, "gi");
const LIST = new RegExp(`\\b(?:weeks|wks\\.?)\\s*#?\\d{1,2}(?:(?:\\s*,\\s*(?:and\\s+|&\\s*)?|\\s*(?:\\band\\b|&)\\s*)#?\\d{1,2}${END})+`, "gi");
const RANGE = new RegExp(`\\b(?:weeks?|wks?\\.?)\\s*#?(\\d{1,2})\\s*(?:-|–|—|to|through|thru)\\s*(?:week\\s*)?#?(\\d{1,2})${END}`, "gi");

/** Every week number in the text, as the days it stands for. */
export function findWeeks(text: string, weeks: TermWeeks): DateHit[] {
  const hits: DateHit[] = [];
  const add = (at: number, end: number, n: number, weekday?: string, edge?: string, last = n) => {
    if (n > 20 || last > 20 || last < n || hits.some((h) => at < h.end && end > h.at)) return;
    const { day: monday, note } = weeks.monday(n), hit = { at, end, time: null, note, isCounted: weeks.first !== null };
    if (weekday) hits.push({ ...hit, day: addDays(monday, (weekdayNumber(weekday) + 6) % 7) });
    else if (edge) hits.push({ ...hit, day: /^(?:end|close)$/i.test(edge) ? addDays(monday, 4) : monday });
    else hits.push({ ...hit, from: monday, day: addDays(weeks.monday(last).day, 4), week: true });
  };
  for (const m of text.matchAll(LIST)) [...m[0].matchAll(/\d+/g)].forEach((n, i) => add(i ? m.index + n.index : m.index, m.index + n.index + n[0].length, +n[0]));
  for (const m of text.matchAll(RANGE)) add(m.index, m.index + m[0].length, +m[1], undefined, undefined, +m[2]);
  for (const re of [ONE, NTH]) for (const m of text.matchAll(re)) add(m.index, m.index + m[0].length, toNumber(m[3]), m[1] ?? m[4], m[2]);
  hits.sort((a, b) => a.at - b.at);
  attachTimes(text, hits, false);
  return hits;
}

/** That weekday (0 for Sunday), in the week a date or a range is about. */
export function dayInWeek(week: DateHit, weekday: number): Day {
  const day = addDays(mondayOf(week.from ?? week.day), (weekday + 6) % 7), next = addDays(day, 7);
  return week.from && day < week.from && next <= week.day ? next : day; // some weeks run from Thursday to Wednesday
}

/** Weekdays on their own. Under a heading like "Week 3", "Thursday" is the Thursday of that week. */
export function findWeekdays(text: string, week: DateHit): DateHit[] {
  const hits: DateHit[] = [];
  for (const m of text.matchAll(new RegExp(`\\b${WEEKDAY}(?![a-z])`, "gi"))) {
    if (/^(?:sun|mon|wed|sat)\.?$/.test(m[0])) continue; // "wed" and "sat" are words too
    hits.push({ at: m.index, end: m.index + m[0].length, day: dayInWeek(week, weekdayNumber(m[1])), time: null, note: week.note, isCounted: week.isCounted });
  }
  attachTimes(text, hits, false);
  return hits;
}
