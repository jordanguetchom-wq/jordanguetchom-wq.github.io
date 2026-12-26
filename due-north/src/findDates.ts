// Finds dates and times in ordinary text: "Fri, Jan 22 at 11:59 PM", "9/14", "next Tuesday".
//
// It works in two steps. First, a handful of patterns each pick out one way of writing a date.
// Then every time ("5pm", "noon") is attached to the date right next to it.

import { MONTHS, WEEKDAYS, addDays, daysBetween, makeDay, mondayOf, weekday, type Day } from "./days.js";

export interface DateRules {
  /** What "Friday" and "tomorrow" count from. */
  today: Day;
  /** The school term. It settles which year "Sept 14" is in. */
  term?: { start: Day; end: Day } | null;
  /** Use this year for every date that doesn't name one. */
  year?: number;
  /** Also read "Friday", "tomorrow", "in 3 days". Right for a quick note or an email. In a syllabus,
   *  "Friday" is usually just when the class meets. */
  loose: boolean;
  /** 22/1 instead of 1/22. */
  dayFirst?: boolean;
}

export interface DateHit {
  at: number;
  end: number;
  day: Day;
  /** The first day, when the text gives a range like "Jan 25-29". `day` is then the last one. */
  from?: Day;
  /** True for "week of April 19" and "week 5", where the day isn't given. */
  week?: boolean;
  /** Counted from the first day of class, because the text only gives a week's number. */
  isCounted?: boolean;
  /** "23:59", or null if the text gives no time. */
  time: string | null;
  /** Something worth double-checking. */
  note?: string;
  /** The weekday written next to the date, 0 for Sunday. */
  saysWeekday?: number;
  /** True when that weekday and the date can't both be right. */
  wrongWeekday?: boolean;
}

/** Loose about the endings, since "Febuary" and "Septemeber" are common typos. */
const MONTH = "(jan[uary]*|feb[ruay]*|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:em[ber]*)?|oct(?:ob[er]*)?|nov(?:em[ber]*)?|dec(?:em[ber]*)?)\\.?";
export const WEEKDAY = "(sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:s|nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?)\\.?";
/** Schedules also use single letters. R is Thursday. */
const LETTERS: Record<string, number> = { M: 1, T: 2, TU: 2, W: 3, TH: 4, R: 4, F: 5, S: 6, SA: 6, SU: 0 };
const TH = "(?:st|nd|rd|th)?";
const TO = "\\s*(?:-|–|—|to|through|thru|until)\\s*";
const COUNT: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

const monthNumber = (word: string) => MONTHS.findIndex((m) => m.toLowerCase().startsWith(word.toLowerCase().slice(0, 3))) + 1;
export const weekdayNumber = (word: string) => WEEKDAYS.findIndex((w) => w.toLowerCase().startsWith(word.toLowerCase().slice(0, 3)));
const fullYear = (y: string) => (y.length === 2 ? 2000 + +y : +y);

/** "You may 1) ask..." and "HW 2 may be late" are not about May. */
const isVerb = (month: string, next: string, loose: boolean) =>
  /^(may|march)$/.test(month) && (!loose || /^\s*(?:\)|(?:be|not|have|need|also|only|use|take|submit|turn|do|include|require|want|still|get|ask|work)\b)/i.test(next));

/** Pick the year for a date that doesn't name one. */
function settle(month: number, day: number, rules: DateRules): Day | null {
  if (rules.year) return makeDay(rules.year, month, day);
  const around = +(rules.loose ? rules.today : rules.term?.start ?? rules.today).slice(0, 4);
  const options = [around - 1, around, around + 1].map((y) => makeDay(y, month, day)).filter((d): d is Day => d !== null);
  // A quick note is about something coming up, so take the next time that date comes round.
  if (rules.loose) return options.find((d) => daysBetween(rules.today, d) >= -30) ?? options.at(-1) ?? null;
  // Otherwise take the year that lands nearest the middle of the term.
  const middle = rules.term ? addDays(rules.term.start, Math.round(daysBetween(rules.term.start, rules.term.end) / 2)) : addDays(rules.today, 60);
  return options.sort((a, b) => Math.abs(daysBetween(middle, a)) - Math.abs(daysBetween(middle, b)))[0] ?? null;
}

/** Does the document write 22/1 rather than 1/22? Only numbers over 12 can tell. */
export function isDayFirst(text: string): boolean {
  let dayFirst = 0, monthFirst = 0;
  for (const m of text.matchAll(/(?<![\d/.])(\d{1,2})\/(\d{1,2})(?![\d.]|\/\d{3})/g)) {
    const a = +m[1], b = +m[2];
    if (a > 12 && a <= 31 && b >= 1 && b <= 12) dayFirst++;
    if (b > 12 && b <= 31 && a >= 1 && a <= 12) monthFirst++;
  }
  return dayFirst > monthFirst;
}

export function findDates(text: string, rules: DateRules): DateHit[] {
  const hits: DateHit[] = [];
  const free = (at: number, end: number) => hits.every((h) => end <= h.at || at >= h.end);
  const add = (hit: DateHit | null) => { if (hit && free(hit.at, hit.end)) hits.push(hit); };
  const each = (pattern: string, use: (m: RegExpMatchArray, at: number, end: number) => DateHit | null, flags = "gi") => {
    for (const m of text.matchAll(new RegExp(pattern, flags))) add(use(m, m.index!, m.index! + m[0].length));
  };
  const said = (day: Day | null, word: string | undefined, rest: Omit<DateHit, "day" | "time">): DateHit | null => {
    if (!day) return null;
    const hit: DateHit = { ...rest, day, time: null };
    const n = word ? LETTERS[word.toUpperCase()] ?? weekdayNumber(word) : -1;
    if (n >= 0) { hit.saysWeekday = n; hit.wrongWeekday = weekday(rest.from ?? day) !== n; }
    return hit;
  };
  const between = (from: Day | null, to: Day | null, word: string | undefined, at: number, end: number) =>
    from && to && from < to && daysBetween(from, to) < 200 ? said(to, word, { at, end, from }) : null;

  // 2027-01-22 and 2027/1/22
  each("\\b(20\\d\\d)[-/](\\d\\d?)[-/](\\d\\d?)\\b", (m, at, end) => said(makeDay(+m[1], +m[2], +m[3]), undefined, { at, end }));

  // Jan 25 - Jan 29, 2027 and Jan 25-29
  each(`(?:\\b${WEEKDAY},?\\s+)?\\b${MONTH}\\s*(\\d{1,2})${TH}${TO}(?:${WEEKDAY},?\\s+)?(?:${MONTH}\\s*)?(\\d{1,2})${TH}(?![\\d:]|\\s*(?:[ap]\\.?m|%))(?:,?\\s+(20\\d\\d))?`, (m, at, end) => {
    const from = monthNumber(m[2]), to = m[5] ? monthNumber(m[5]) : from;
    const pinned = m[7] ? { ...rules, year: +m[7] } : rules;
    const last = settle(to, +m[6], pinned);
    let first = settle(from, +m[3], pinned);
    if (first && last && first > last) first = makeDay(+last.slice(0, 4) - 1, from, +m[3]); // Dec 28 - Jan 3
    return between(first, last, m[1], at, end);
  });

  // Fri, Jan 22nd, 2027
  each(`(?:\\b${WEEKDAY},?\\s+(?:the\\s+)?)?(?<!\\d-)\\b${MONTH}(?:\\s*|-)(\\d{1,2})${TH}(?![\\d]|:\\d)(?:(?:,\\s*|\\s+)(20\\d\\d)\\b)?`, (m, at, end) =>
    isVerb(m[2], text.slice(end), rules.loose) ? null
      : said(m[4] ? makeDay(+m[4], monthNumber(m[2]), +m[3]) : settle(monthNumber(m[2]), +m[3], rules), m[1], { at, end }));

  // More days in the same month: "February 11 and 25", "Jan 11, 13, 15"
  for (const first of [...hits]) for (let hit = first; ;) {
    const more = /^(?:,\s*(?:and\s+|&\s*)?|\s+(?:and|&)\s+)(\d{1,2})(?:st|nd|rd|th)?(?=\s*(?:$|[,.;)\n]|(?:and|&|at|in|from)\b))/i.exec(text.slice(hit.end));
    const day = more && +more[1] > +hit.day.slice(8) ? makeDay(+hit.day.slice(0, 4), +hit.day.slice(5, 7), +more[1]) : null;
    if (!day || hit.from || !/[a-z]/i.test(text.slice(first.at, first.end))) break;
    const next: DateHit = { at: hit.end + more![0].length - more![1].length, end: hit.end + more![0].length, day, time: null };
    if (!free(next.at, next.end)) break;
    hits.push(hit = next);
  }

  // 22 January 2027, 22-Jan, the 3rd of March
  each(`(?:\\b${WEEKDAY},?\\s+)?(?:\\bthe\\s+)?(?<![\\d.:/])\\b(\\d{1,2})${TH}(?:\\s+of)?[\\s-]+${MONTH}(?![a-z])(?:,?[\\s-]+(20\\d\\d)\\b)?`, (m, at, end) =>
    isVerb(m[3], text.slice(end), rules.loose) ? null
      : said(m[4] ? makeDay(+m[4], monthNumber(m[3]), +m[2]) : settle(monthNumber(m[3]), +m[2], rules), m[1], { at, end }));

  // 1/22, 01/22/27, M 1/25, 1/25-1/29
  const slash = (a: string, b: string, y?: string): Day | null => {
    const [month, day] = rules.dayFirst ? [+b, +a] : [+a, +b];
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return y ? makeDay(fullYear(y), month, day) : settle(month, day, rules);
  };
  const NUMERIC = "(\\d{1,2})\\/(\\d{1,2})(?:\\/(20\\d\\d|\\d\\d))?";
  const NOT_A_DATE = "(?![\\d/]|\\.\\d|-\\d+\\s*(?:unc|unf|thread|nc\\b|nf\\b)|-?\\s*(?:inch|in\\.|\"|”|″|of\\b|points?\\b|pts?\\b|credits?\\b|%|thread|scale|lb|hp\\b|letter\\b|grade\\b))";
  const LEAD = `(?:(?<![A-Za-z0-9])(?:${WEEKDAY}|(M|Tu|T|W|Th|R|F|Sa|Su|S)\\.?),?\\s+)?(?<![\\d/.$])`;
  each(`${LEAD}${NUMERIC}${TO}${NUMERIC}${NOT_A_DATE}`, (m, at, end) => {
    const last = slash(m[6], m[7], m[8]);
    return between(slash(m[3], m[4], m[5] ?? m[8]), last, m[1] ?? m[2], at, end);
  });
  each(`${LEAD}${NUMERIC}${NOT_A_DATE}`, (m, at, end) => {
    if (/\b(?:highest|lowest|best|worst|top)\s+$/i.test(text.slice(0, at))) return null; // "highest 3/5"
    // "S" or "T" in ordinary text is only a weekday when it's a capital.
    const word = m[1] ?? (m[2] && /^[A-Z]/.test(m[2]) ? m[2] : undefined);
    return said(slash(m[3], m[4], m[5]), word, { at, end });
  });

  // 1-22-27, 1-22-2027 and 1.22.2027. With only two parts, "1-22" could just as well be pages.
  const near = +(rules.term?.start ?? rules.today).slice(0, 4);
  each("(?<![\\d.-])(\\d{1,2})-(\\d{1,2})-(20\\d\\d|\\d\\d)(?![\\d-])|(?<![\\d.-])(\\d{1,2})\\.(\\d{1,2})\\.(20\\d\\d)(?![\\d.]\\d)", (m, at, end) => {
    const [a, b, y] = m[1] ? [m[1], m[2], m[3]] : [m[4], m[5], m[6]];
    return Math.abs(fullYear(y) - near) < 3 ? said(slash(a, b, y), undefined, { at, end }) : null;
  });

  // "May 4 (Tuesday)" and "March 3, Wednesday"
  for (const h of hits) {
    const m = h.saysWeekday === undefined && !h.from ? new RegExp(`^(?:\\s*\\(\\s*|,?\\s+)${WEEKDAY}(?![a-z])(?!\\s+(?:sections?|class|labs?|groups?)\\b)\\s*\\)?`, "i").exec(text.slice(h.end)) : null;
    if (!m || /^(?:sat|sun|mon|wed)$/.test(m[1]) || !free(h.end + 1, h.end + m[0].length)) continue;
    const end = h.end + m[0].trimEnd().length;
    Object.assign(h, said(h.day, m[1], { at: h.at, end }));
  }

  if (rules.loose) {
    const now = rules.today, on = weekday(now), nextMonday = addDays(mondayOf(now), 7);
    each("\\b(?:today|tonight|tonite)\\b", (m, at, end) => ({ at, end, day: now, time: /night|nite/i.test(m[0]) ? "23:59" : null }));
    each("\\b(?:tomorrow|tmrw|tmr|tmw)\\b", (_m, at, end) => ({ at, end, day: addDays(now, 1), time: null }));
    each("\\bin\\s+(\\d{1,2}|an?|one|two|three|four|five|six)\\s+(day|week)s?\\b", (m, at, end) => {
      const n = COUNT[m[1].toLowerCase()] ?? +m[1];
      return { at, end, day: addDays(now, n * (m[2].toLowerCase() === "week" ? 7 : 1)), time: null };
    });
    // Wednesday of next week, next week on Wednesday
    each(`\\b(?:${WEEKDAY}\\s+(?:of\\s+)?next\\s+week|next\\s+week,?\\s+(?:on\\s+)?${WEEKDAY})(?![a-z])`, (m, at, end) =>
      ({ at, end, day: addDays(nextMonday, (weekdayNumber(m[1] ?? m[2]) + 6) % 7), time: null }));
    each("\\b(?:the\\s+)?end\\s+of\\s+(the|this|next)\\s+week\\b", (m, at, end) => {
      const friday = addDays(nextMonday, -3);
      return { at, end, day: /next/i.test(m[1]) || friday < now ? addDays(friday, 7) : friday, time: null };
    });
    each("\\bnext\\s+week\\b(?!\\s+of)", (_m, at, end) => ({ at, end, from: nextMonday, day: addDays(nextMonday, 4), week: true, time: null }));
    // Thursday the 11th
    each(`\\b${WEEKDAY},?\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)\\b(?!\\s+(?:of|${MONTH}))`, (m, at, end) => {
      const next = Array.from({ length: 100 }, (_, i) => addDays(now, i)).filter((d) => +d.slice(8) === +m[2]);
      return said(next.find((d) => weekday(d) === weekdayNumber(m[1])) ?? next[0] ?? null, m[1], { at, end });
    });
    // Friday, this Friday, next Friday, a week from Friday
    each(`\\b(?:(a\\s+week\\s+from|this|next|on)\\s+(?:coming\\s+)?)?${WEEKDAY}(?![a-z])`, (m, at, end) => {
      const lead = (m[1] ?? "").toLowerCase(), target = weekdayNumber(m[2]);
      if (/^(sat|sun|mon|wed)$/.test(m[2]) && !lead && at === 0 && text.length > m[0].length + 25) return null; // "sat" can be a verb
      const ahead = (target - on + 7) % 7 || 7;
      let day = addDays(now, ahead), note: string | undefined;
      if (lead === "next") {
        // The one in next week, counting weeks from Monday.
        day = addDays(mondayOf(now), 7 + ((target + 6) % 7));
        note = `"Next ${WEEKDAYS[target]}" can mean two things. Check the date.`;
      } else if (lead.startsWith("a")) day = addDays(day, 7);
      else if (target === on) note = `Read as next ${WEEKDAYS[target]}, since today is ${WEEKDAYS[target]}.`;
      return { at: lead === "on" ? at + m[0].length - m[2].length : at, end, day, time: null, note };
    });
    each(`\\bthe\\s+(\\d{1,2})(?:st|nd|rd|th)\\b`, (m, at, end) => {
      for (let i = 0, d = now; i < 62; i++, d = addDays(d, 1)) if (+d.slice(8) === +m[1]) return { at, end, day: d, time: null };
      return null;
    });
  }

  // "Week of April 19" means some day that week.
  for (const h of hits) if (!h.from && /\b(?:week\s+(?:of|beginning|starting)|w\/o)\s*$/i.test(text.slice(0, h.at))) { h.from = h.day; h.day = addDays(h.day, 4); h.week = true; }

  hits.sort((a, b) => a.at - b.at);
  attachTimes(text, hits, rules.loose);
  return hits;
}

interface TimeHit { at: number; end: number; time: string; note?: string }

/** Every clock time in the text. A range like "8:00-10:00 AM" counts from its start. */
export function findTimes(text: string, loose = false): TimeHit[] {
  const out: TimeHit[] = [];
  const add = (at: number, end: number, hour: number, minute: string | undefined, note?: string) => {
    if (hour > 23 || out.some((t) => at < t.end && end > t.at)) return;
    out.push({ at, end, time: `${String(hour).padStart(2, "0")}:${minute ?? "00"}`, note });
  };
  const each = (re: RegExp, use: (m: RegExpMatchArray, at: number, end: number) => void) => { for (const m of text.matchAll(re)) use(m, m.index!, m.index! + m[0].length); };
  const to24 = (hour: number, half: string) => (hour % 12) + (half.toLowerCase() === "p" ? 12 : 0);

  each(/\b(\d{1,2})(?::(\d\d))?\s*(?:([ap])\.?m\.?)?\s*(?:-|–|—|to|until)\s*(\d{1,2})(?::(\d\d))?\s*([ap])\.?m\b\.?/gi, (m, at, end) => {
    if (+m[1] > 12 || +m[4] > 12) return;
    let start = to24(+m[1], m[3] ?? m[6]);
    if (!m[3] && start > to24(+m[4], m[6])) start = to24(+m[1], "a"); // 11:00-1:00 PM starts in the morning
    add(at, end, start, m[2]);
  });
  each(/\b(\d{1,2})(?::(\d\d))?\s*([ap])\.?m\b\.?/gi, (m, at, end) => { if (+m[1] <= 12) add(at, end, to24(+m[1], m[3]), m[2]); });
  each(/\b(\d{1,2}):(\d\d)([ap])\b/gi, (m, at, end) => { if (+m[1] <= 12) add(at, end, to24(+m[1], m[3]), m[2]); });
  each(/\b(\d{1,2}):([0-5]\d)(?::[0-5]\d)?\b(?!\s*[ap]\.?m)(?:\s*(?:-|–|—|to|until)\s*\d{1,2}:[0-5]\d\b)?/gi, (m, at, end) => {
    const hour = +m[1];
    if (hour > 12 || m[1].length === 2 && m[1][0] === "0") add(at, end, hour, m[2]);
    else if (hour === 12 || hour < 7 || (hour === 11 && m[2] === "59")) add(at, end, to24(hour, "p"), m[2], hour === 11 ? undefined : "AM or PM isn't written. Read as PM.");
    else add(at, end, hour, m[2], "AM or PM isn't written. Read as AM.");
  });
  each(/\bnoon\b/gi, (_m, at, end) => add(at, end, 12, "00"));
  each(/\bmidnight\b/gi, (_m, at, end) => add(at, end, 23, "59", "\"Midnight\" is read as the end of that day."));
  each(/\b(?:end\s+of\s+(?:the\s+)?day|eod)\b/gi, (_m, at, end) => add(at, end, 23, "59"));
  each(/\b(?:close\s+of\s+business|cob)\b/gi, (_m, at, end) => add(at, end, 17, "00"));
  // "by 5"
  if (loose) each(/(?<=\b(?:by|at|before)\s|@\s?)(\d{1,2})(?![\d:/%]|\s*(?:st|nd|rd|th|points?|pts|pages?|days?|weeks?)\b)/gi, (m, at, end) => {
    const hour = +m[1];
    if (hour >= 1 && hour <= 12) add(at, end, hour < 8 || hour === 12 ? to24(hour, "p") : hour, "00", `Read as ${hour < 8 || hour === 12 ? "PM" : "AM"}.`);
  });
  return out.sort((a, b) => a.at - b.at);
}

/** Give each date the time written beside it, if there is one, and stretch the hit to cover both. */
export function attachTimes(text: string, hits: DateHit[], loose: boolean): void {
  const joins = /^[\s,.;:()@|–—-]*(?:(?:due|by|at|before|from|no later than|on|starting|of)[\s,:(]*)*$/i;
  const used = new Set<TimeHit>();
  const times = findTimes(text, loose);
  for (const after of [true, false]) for (const hit of hits) {
    if (hit.time) continue;
    const near = times.filter((t) => !used.has(t)).find((t) => {
      const gap = after ? (t.at >= hit.end ? text.slice(hit.end, t.at) : null) : (t.end <= hit.at ? text.slice(t.end, hit.at) : null);
      return gap !== null && gap.length < 28 && joins.test(gap);
    });
    if (!near) continue;
    used.add(near);
    hit.time = near.time;
    hit.note ??= near.note;
    hit.at = Math.min(hit.at, near.at);
    hit.end = Math.max(hit.end, near.end);
    if (text[hit.end] === ")" && text.slice(hit.at, hit.end).includes("(")) hit.end++;
  }
}
