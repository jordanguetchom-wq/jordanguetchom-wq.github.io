// Works out which term a syllabus is for. Most dates in one don't say the year.

import { addDays, weekday, type Day } from "./days.js";
import { findDates, type DateHit, type DateRules } from "./findDates.js";

export interface Term { start: Day; end: Day }
export const overlap = (a: Term, b: Term): boolean => a.end >= b.start && a.start <= b.end;

/** "Spring 2027" or "Jan 11 - May 7, 2027" written in the document itself. */
export function termIn(text: string): (Term & { name: string }) | null {
  const m = /\b(spring|summer|fall|autumn|winter)(?:\s+(?:semester|term|quarter|session))?,?\s+(?:of\s+)?(?:'|’)?(20\d\d|\d\d)\b/i.exec(text) ?? null;
  const flipped = m ? null : /\b(20\d\d)\s+(spring|summer|fall|autumn|winter)\b/i.exec(text);
  const season = (m?.[1] ?? flipped?.[2])?.toLowerCase(), digits = m?.[2] ?? flipped?.[1];
  if (!season || !digits) return null;
  const year = digits.length === 2 ? 2000 + +digits : +digits;
  const [from, to] = season === "spring" ? ["01-05", "05-31"] : season === "summer" ? ["05-10", "08-31"] : season === "winter" ? ["01-01", "03-31"] : ["08-15", "12-31"];
  return { name: `${season[0].toUpperCase()}${season.slice(1)} ${year}`, start: `${year}-${from}`, end: `${year}-${to}` };
}

/** The term the dates belong to. New dates sometimes go into a syllabus that still has an old term's name on it. */
export function pickTerm(text: string, written: Term | null, mine: Term | null, rules: DateRules): Term | null {
  if (!written || !mine || overlap(written, mine)) return mine ?? written;
  const inside = (term: Term) => findDates(text, { ...rules, term }).filter((h) => (h.from ?? h.day) >= addDays(term.start, -7) && h.day <= addDays(term.end, 7)).length;
  return inside(mine) > 2 * inside(written) ? mine : written;
}

/** Do the weekdays written next to the dates fit another year better? Then someone reused an old syllabus. */
export function yearByWeekdays(hits: DateHit[]): { year: number; not: number } | null {
  const said = hits.filter((h) => h.saysWeekday !== undefined && !h.from);
  if (said.length < 3) return null;
  const years = said.map((h) => +h.day.slice(0, 4)), count = (y: number) => years.filter((x) => x === y).length;
  const year = [...years].sort((a, b) => count(b) - count(a))[0], score = (y: number) => said.filter((h) => weekday(`${y}${h.day.slice(4)}`) === h.saysWeekday).length / said.length;
  if (score(year) > 0.5) return null;
  const better = [year - 1, year - 2, year + 1, year - 3].map((y) => ({ year: y, fits: score(y) })).sort((a, b) => b.fits - a.fits)[0];
  return better.fits >= 0.75 ? { year: better.year, not: year } : null;
}
