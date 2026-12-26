// Reads the due dates out of a syllabus or an email.
//
// How it works:
//   1. The text is cut into blocks (separated by blank lines), rows and cells (separated by tabs).
//   2. In each row it looks for work ("HW 2", "Midterm 1") and for dates.
//   3. Each piece of work gets the best date: one right next to it, else the row's, else the line above.
//   4. Anything doubtful gets a note. Nothing is added to the list until the person says so.

import { WEEKDAYS, addDays, dayOf, daysBetween, mondayOf, sayShort, sortKey, timeOf, weekday, when, type Day, type When } from "./days.js";
import { findDates, findTimes, isDayFirst, type DateHit, type DateRules } from "./findDates.js";
import { sameThing } from "./match.js";
import { tidyTitle } from "./quickAdd.js";
import { findThings, identify, kindOf, type Thing } from "./things.js";
import type { Kind } from "./types.js";
import { findWeights, type Weight } from "./weights.js";

export type { Weight } from "./weights.js";
export interface Found {
  title: string;
  kind: Kind;
  due: When | null;
  /** False when it might not be a deadline at all. */
  sure: boolean;
  /** Reasons to look twice. */
  checks: string[];
  /** The words it came from. */
  quote: string;
  /** Every date, for "due every Friday". */
  repeat?: When[];
}
export interface Reading { found: Found[]; weights: Weight[]; /** Something wrong with the whole document. */ warning?: string }
export interface ReadOptions { kind: "syllabus" | "email"; today: Day; term: { start: Day; end: Day } | null; /** Read every date in this year. */ year?: number }

// ---------- words that matter ----------

const DUE = /\b(?:due|deadlines?|submit(?:ted)?|submission|turn(?:ed)?\s+in|hand(?:ed)?\s+in|no\s+later\s+than|collected)\b/i;
/** Before a date, these mean it isn't the deadline: "assigned 1/13", "instead of Friday". */
const NOT_THIS_DATE = /\b(?:assigned|issued|posted|released|available|opens?|out|starts?|starting|begins?|beginning|after|since|from|instead\s+of|rather\s+than|was|were|originally|not|given|handed\s+out|updated|revised|cover(?:s|ing)?|through)\s*(?:on\s+|due\s+)?[(:]?\s*$/i;
const THIS_DATE = /\b(?:due(?:\s+(?:date|on|by|at))*|by|deadline|before|no\s+later\s+than|until|to|submit(?:ted)?)\s*(?:is\s+|on\s+)?[:(–—-]?\s*$/i;
/** Before the work, these mean it's only being talked about: "Review for Exam 1", "Late homework". */
const TALK_BEFORE = /\b(?:review(?:ing)?(?:\s+(?:for|of|session))?|prep(?:are|aration)?(?:\s+for)?|practice|sample|study(?:ing)?(?:\s+(?:for|guide))?(?:\s+for)?|return(?:ed|ing)?|go\s+over|discuss(?:ion)?(?:\s+of)?|before|after|missed|miss|no|introduc(?:e|tion)(?:\s+to)?|intro(?:\s+to)?|begin|start|work\s+on|assign|post(?:ed)?|release|hand\s+out|make-?up|solutions?(?:\s+(?:to|for))?|feedback\s+on|questions?\s+(?:on|about|for)|late|help\s+with|overview\s+of|example|previous|old|for\s+each|topics?\s+for|material\s+for|cover(?:ed)?\s+(?:on|in))\s+(?:(?:the|for|your|an?|this|all|of|to)\s+)*$/i;
/** These always rule it out: "If you miss an exam, contact me before March 1". */
const NEVER = /\b(?:miss(?:ed|ing)?|no|late|if)\s+(?:(?:the|for|your|an?|this|any)\s+)*$/i;
/** "Sign up for presentations", but not "the deadline for the proposal". */
const FOR = /(?<!\b(?:deadlines?|dates?|times?|days?|extension|schedule))\s+for\s+(?:(?:the|your|an?|this|our|all)\s+)*$/i;
/** After it, the same: "HW 2 solutions", "Exam 1 returned". */
const TALK_AFTER = /^\s*(?:['’]s\s+)?[-–(:]?\s*(?:review|prep\b|solutions?|key\b|returned|graded|back\b|assigned|issued|distributed|posted|released|out\b|handed\s+(?:out|back)|available|overview|intro|work\s*(?:day|time|session)|kick-?off|topics?\b|ideas|guidelines|description|instructions|rubric|teams?\b|groups?\b|sign-?up|q\s*&\s*a|help|discussion\b|workshop|time\b(?!\s+and)|policy|covers?\b|grades?\b)/i;
/** What a Due column says when nothing is due, or when it only lists reading. */
const NOTHING = /^\W*(?:none|no\b|nothing|n\/?a\b|holiday|(?:spring|fall|winter|thanksgiving)\s+(?:break|recess)|break|ch(?:apter|ap|\.)|sec(?:tion|\.)|pp?\.|pages?|read)/i;
const DAY_NAME = /\b(sun|mon|tue|wed|thu|fri|sat)(?:day|s|sday|nesday|r|rs|rsday|urday)?\b/i;
const OPTIONAL = /\b(?:not\s+graded|ungraded|optional|(?:for\s+)?practice\s+only|\(practice)\b/i;
const IN_CLASS = /\b(?:(?:start|beginning|end)\s+of|in|during)[\s-]+(?:the\s+)?(?:class|lab|lecture|recitation)\b/i;
const LATER = /\bTB[DA]\b|\bto\s+be\s+(?:announced|determined|arranged|scheduled|decided)\b/i;
const EVERY = /\b(?:every|each)\s+(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b|\b(sun|mon|tues|wednes|thurs|fri|satur)day(?:s\b|\s+(?:nights|evenings|afternoons|mornings)\b)/i;
/** Titles that need the heading above them to make sense. */
const VAGUE = /^(?:(?:rough|first|second|final|revised|complete|corrected)\s+)*(?:draft|version|copy|submission)$/i;
const PLAIN_HEADING = /^(?:exams?|homework|(?:major\s+)?assignments?|grading|project|policies|quizzes|labs?|.*\b(?:schedule|dates|calendar|course|syllabus)\b.*)$/i;

// ---------- table headers ----------

type Role = "date" | "due" | "assigned" | "work" | "topic" | "week" | "day" | null;
export interface Column {
  role: Role;
  /** "HW" in a column called "HW Due" that only lists numbers. */
  noun: string | null;
  /** For a grid with a column per weekday, 0 for Sunday. */
  weekday?: number;
}

export function readHeader(cells: string[]): Column[] | null {
  if (cells.length < 2 || cells.some((c) => c.trim().split(/\s+/).length > 5 || /\d/.test(c))) return null;
  const columns = cells.map((cell): Column => {
    const c = cell.trim(), noun = findThings(c)[0]?.text ?? null;
    if (/^(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?$/i.test(c)) return { role: "day", noun: null, weekday: WEEKDAYS.findIndex((w) => w.toLowerCase().startsWith(c.toLowerCase().slice(0, 3))) };
    const role: Role = /\bread/i.test(c) ? "topic" : /\bdue\b|deadline/i.test(c) ? "due"
      : /\b(?:assigned|out|posted|released|given|available|issued)\b/i.test(c) ? "assigned"
      : /^(?:dates?|days?|when|class\s+dates?|meeting\s+dates?)$/i.test(c) ? "date"
      : /^(?:weeks?(?:\s+of)?|wk|#|no\.?|class|lectures?|lec\.?|session|module)$/i.test(c) ? "week"
      : noun || /^(?:assessments?|activit(?:y|ies)|graded\s+work|to\s?-?do)$/i.test(c) ? "work"
      : /topic|content|subject|material|chapter|section|reading|notes?|description|lecture/i.test(c) ? "topic" : null;
    return { role, noun };
  });
  return columns.filter((c) => c.role).length >= 2 && columns.some((c) => c.role && c.role !== "work" && c.role !== "topic") ? columns : null;
}

// ---------- cutting text into pieces ----------

interface Row { cells: string[]; raw: string }

function clean(text: string): string {
  return text.normalize("NFKC").replace(/\r\n?|[\u2028\u2029\f\v]/g, "\n").replace(/[\u00ad\u200b-\u200d\ufeff]/g, "").replace(/[\uf0b7\uf0a7▪●◦■►➢]/g, "•")
    .replace(/[ \t]*(?:\.[ \t]?){5,}[ \t]*/g, "\t"); // "Final exam ........ 30%"
}

const ABBREVIATION = /(?:^|[\s(])(?:Dr|Mr|Ms|Mrs|Prof|No|Ch|Chap|Sec|Fig|vs|approx|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec|Mon|Tues?|Wed|Thurs?|Fri|Sat|Sun|St|Rm|Bldg|e\.g|i\.e|pp?|Vol|Eq|Dept)\.$/i;
const STARTS_WITH_DATE = /^\s*(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+)?(?:\d{1,2}\/\d{1,2}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d)/i;
const A_DATE = /\b(?:\d{1,2}\/\d{1,2}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2})\b/i;
const CALENDAR_WORD = /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|mon|tue|wed|thu|fri|sat|sun)[a-z]*\b/i;

function sentences(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  for (const m of text.matchAll(/[.!?]\s+(?=[A-Z0-9"“(•])/g)) {
    const end = m.index! + 1, so = text.slice(start, end), rest = text.slice(m.index! + m[0].length);
    if (ABBREVIATION.test(so) || (/[ap]\.m\.$/i.test(so) && CALENDAR_WORD.test(rest)) || /^\d/.test(rest) && /\b\d+\.$/.test(so)) continue;
    out.push(so);
    start = m.index! + m[0].length;
  }
  return [...out, text.slice(start)].map((s) => s.trim()).filter(Boolean);
}

/** Blocks of rows. Lines that a page margin cut in half are joined again. */
function toBlocks(text: string): Row[][] {
  const blocks: Row[][] = [];
  for (const chunk of text.split(/\n[ \t\u00a0]*\n+/)) {
    const lines = chunk.split("\n").filter((l) => l.trim());
    if (!lines.length) continue;
    const widest = Math.max(...lines.map((l) => l.length)), joined: string[] = [];
    for (const line of lines) {
      const last = joined.at(-1);
      const cutOff = last !== undefined && !(STARTS_WITH_DATE.test(last) && STARTS_WITH_DATE.test(line)) && !last.includes("\t") && !line.includes("\t") && !/^\s*(?:•|\*|-\s|\d+[.)]\s)/.test(line) && (
        /(?:\b(?:on|by|at|the|is|are|and|or|of|to|for|before|from|with|an?|in|be|(?:is|are|be)\s+due)|,)\s*$/i.test(last) || /^\s*[a-z]/.test(line)
        || (/(?:sun|mon|tues|wednes|thurs|fri|satur)day$/i.test(last) && (CALENDAR_WORD.test(line) || /^\s*\d/.test(line)))
        || (last.length > 60 && last.length > widest * 0.75 && !/[.:;!?]\s*$/.test(last) && !(A_DATE.test(last) && A_DATE.test(line)) && !findThings(line).some((t) => t.at < 3)));
      if (cutOff) joined[joined.length - 1] = `${last!.trimEnd()} ${line.trim()}`; else joined.push(line);
    }
    blocks.push(joined.flatMap((line) => {
      const cells = line.replace(/ {4,}/g, "\t").split("\t").map((c) => c.trim());
      return cells.filter(Boolean).length > 1 ? [{ cells, raw: line }] : sentences(line.trim()).map((s) => ({ cells: [s], raw: s }));
    }));
  }
  return joinNamesToDates(blocks);
}

/** A name on one line and its date on the next, like "Final exam" over "Monday, May 3, 7:30 PM". Put them on one line. */
function joinNamesToDates(blocks: Row[][]): Row[][] {
  const isDate = (r: Row) => r.cells.length === 1 && STARTS_WITH_DATE.test(r.raw) && !/[a-z]{3}/i.test(r.raw.replace(/\([^)]*\)/g, "").replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|mon|tue|wed|thu|fri|sat|sun)[a-z]*|noon|midnight|and\b/gi, ""));
  const isName = (r: Row) => r.cells.length === 1 && !A_DATE.test(r.raw) && r.raw.split(/\s+/).length < 9 && !/[.;,]$/.test(r.raw) && findThings(r.raw).length > 0;
  const join = (name: Row, date: Row): Row => { const raw = `${name.raw.replace(/[\s:]+$/, "")}: ${date.raw}`; return { cells: [raw], raw }; };
  const out: Row[][] = [];
  for (const block of blocks) {
    const above = out.at(-1), heading = above?.at(-1);
    // Unless that name already belongs to a date above it.
    const taken = above?.some(isDate) || (above?.length === 1 && out.at(-2)?.length === 1 && isDate(out.at(-2)![0]));
    if (block.length === 1 && isDate(block[0]) && above && heading && isName(heading) && !taken) { above[above.length - 1] = join(heading, block[0]); continue; }
    const rows: Row[] = [];
    for (let i = 0; i < block.length;) {
      let end = i;
      while (end < block.length && (isDate(block[end]) || isName(block[end]))) end++;
      // Only when it starts with a name and ends with a date. The other way round, each date leads what's under it.
      const nameFirst = end > i && isName(block[i]) && isDate(block[end - 1]);
      for (; i < end; i++) if (nameFirst && isDate(block[i]) && rows.length) rows.push(join(rows.pop()!, block[i])); else rows.push(block[i]);
      if (i < block.length) rows.push(block[i++]);
    }
    out.push(rows);
  }
  return out;
}

// ---------- the year ----------

/** "Spring 2027" or "Jan 11 - May 7, 2027" written in the document itself. */
function termIn(text: string): { name: string; start: Day; end: Day } | null {
  const m = /\b(spring|summer|fall|autumn|winter)(?:\s+(?:semester|term|quarter|session))?,?\s+(?:of\s+)?(?:'|’)?(20\d\d|\d\d)\b/i.exec(text) ?? null;
  const flipped = m ? null : /\b(20\d\d)\s+(spring|summer|fall|autumn|winter)\b/i.exec(text);
  const season = (m?.[1] ?? flipped?.[2])?.toLowerCase(), digits = m?.[2] ?? flipped?.[1];
  if (!season || !digits) return null;
  const year = digits.length === 2 ? 2000 + +digits : +digits;
  const [from, to] = season === "spring" ? ["01-05", "05-31"] : season === "summer" ? ["05-10", "08-31"] : season === "winter" ? ["01-01", "03-31"] : ["08-15", "12-31"];
  return { name: `${season[0].toUpperCase()}${season.slice(1)} ${year}`, start: `${year}-${from}`, end: `${year}-${to}` };
}

/** Do the weekdays written next to the dates fit another year better? Then someone reused an old syllabus. */
function yearByWeekdays(hits: DateHit[]): { year: number; fits: number } | null {
  const said = hits.filter((h) => h.saysWeekday !== undefined && !h.from);
  if (said.length < 3) return null;
  const year = +said[0].day.slice(0, 4), score = (y: number) => said.filter((h) => weekday(`${y}${h.day.slice(4)}`) === h.saysWeekday).length / said.length;
  if (score(year) > 0.5) return null;
  const better = [year - 1, year - 2, year + 1, year - 3].map((y) => ({ year: y, fits: score(y) })).sort((a, b) => b.fits - a.fits)[0];
  return better.fits >= 0.75 ? better : null;
}

// ---------- email ----------

function openEmail(text: string, today: Day): { body: string; subject: string; sent: Day } {
  const subject = /^\s*Subject:\s*(.+)$/im.exec(text)?.[1].replace(/^(?:\s*(?:re|fwd?):)+\s*/i, "").trim() ?? "";
  // The day it was sent decides what "Friday" means.
  const dated = [...(/^\s*(?:Date|Sent):\s*(.+)$/im.exec(text)?.slice(1) ?? []), ...text.split("\n").slice(0, 8).filter((l) => /\b20\d\d\b/.test(l) && findTimes(l).length && l.split(/\s+/).length < 14)];
  const sent = dated.map((l) => findDates(l, { today, loose: false })[0]?.day).find(Boolean) ?? today;
  const older = /^\s*(?:On\b.{5,120}\bwrote:|-{2,}\s*(?:Original|Forwarded) Message.*|_{10,})\s*$/im.exec(text);
  const body = (older && older.index > 40 ? text.slice(0, older.index) : text).split("\n").filter((l) => !/^\s*(?:>|(?:From|To|Cc|Bcc|Date|Sent|Subject|Reply-To):)/i.test(l)).join("\n");
  return { body, subject, sent };
}

// ---------- the reader ----------

const singular = (s: string) => s.replace(/quizzes/gi, (m) => m.slice(0, 4)).replace(/\b(exam|term|test|final|homework|assignment|report|project|paper|set)s\b/gi, "$1");
const blank = (text: string, hits: { at: number; end: number }[]) => hits.reduce((t, h) => t.slice(0, h.at) + "\u0001".repeat(h.end - h.at) + t.slice(h.end), text);

interface Cell { text: string; masked: string; hits: DateHit[]; things: Thing[]; column: Column }
interface RowInfo {
  raw: string;
  cells: Cell[];
  isTable: boolean;
  isHeader: boolean;
  /** An ordinary sentence. It never lends its date to the lines around it. */
  isProse: boolean;
  date: DateHit | null;
  /** Its date came from a "Due:" line underneath. */
  owed: boolean;
  skip: boolean;
}

export function readText(input: string, on: ReadOptions): Reading {
  const text = clean(input), isEmail = on.kind === "email";
  const mail = isEmail ? openEmail(text, on.today) : null;
  const written = isEmail ? null : termIn(text);
  const rules: DateRules = { today: mail?.sent ?? on.today, term: written ?? on.term, year: on.year, loose: isEmail, dayFirst: isDayFirst(text) };
  const blocks = toBlocks(mail?.body ?? text);
  const found: Found[] = [], allHits: DateHit[] = [], usualTime = new Map<string, string>();

  let header: Column[] | null = null;
  let heading: DateHit | null = null;   // a date that stands alone above its work
  let tableDate: DateHit | null = null; // the last date in the schedule table
  let section = "";                     // the last heading, like "Instruction set (20%)"
  let lastThing: Thing | null = mail ? findThings(mail.subject)[0] ?? null : null; // what "the new due date" is about

  for (const block of blocks) {
    const rows = block.map(study);
    attachDueLines(rows);
    const listed = rows.filter((r) => r.date && !r.isProse);
    let above: DateHit | null = null;

    for (const r of rows) {
      if (r.isHeader || r.skip) continue;
      const quote = r.raw.replace(/\s*\t+\s*/g, "  ·  ").replace(/^[\s·]+|[\s·]+$/g, "").slice(0, 240);
      if (isHeading(r)) section = r.raw.replace(/\([^)]*\)/g, "").replace(/[\s:–—-]+$/, "").trim();
      if (r.date && r.isTable) tableDate = r.date;

      // The date this row is about, if the work in it doesn't have one of its own.
      let date = r.date, borrowed = false;
      if (!date && !r.isProse) {
        if (listed.length === 1) date = listed[0].date; // a block with one date is one entry, whichever line the date is on
        else if (above) { date = above; borrowed = true; }
        else date = heading ?? (r.isTable && header ? tableDate : null);
      } else if (!date && DUE.test(r.raw)) date = heading;
      if (r.date && !r.isProse && leadsWithDate(r)) above = r.date;

      if (r.owed && !r.cells[0].things.length) { add({ title: tidyTitle(plainName(r.raw)), hit: date!, thing: null, cue: true, quote }); continue; }
      if (r.isTable && readNamedRow(r, quote)) continue;
      for (const cell of r.cells) {
        // In a Monday/Wednesday/Friday grid, the column says which day of that week.
        const day = cell.column.weekday;
        const own = date && day !== undefined ? { ...date, day: addDays(mondayOf(date.from ?? date.day), (day + 6) % 7), from: undefined, wrongWeekday: false } : date;
        readCell(cell, r, own, borrowed, quote);
      }
    }
    const only = rows.length === 1 && !rows[0].isTable ? rows[0] : null;
    heading = only?.date && !only.cells[0].things.length && !only.isProse && only.raw.length < 60 ? only.date : null;
  }

  // ---------- one row ----------

  function study(row: Row): RowInfo {
    const isTable = row.cells.length > 1, possible = isTable ? readHeader(row.cells) : null, raw = row.raw.trim();
    const isProse = !isTable && raw.split(/\s+/).length > 4 && !/^•/.test(raw) && (/[.!?]["”)]?$/.test(raw) || /\b(?:is|are|will|must|should|may|can|has|have|you|your|we|i)\b/i.test(raw));
    if (possible) { header = possible; tableDate = null; } else if (isProse && raw.split(/\s+/).length > 8) header = null;
    const cells = row.cells.map((cell, i): Cell => {
      const hits = findDates(cell, rules), masked = blank(cell, hits);
      return { text: cell, masked, hits, things: findThings(masked), column: (isTable && header?.[i]) || { role: null, noun: null } };
    });
    allHits.push(...cells.flatMap((c) => c.hits));
    return { raw, cells, isTable, isHeader: !!possible, isProse, date: rowDate(cells), owed: false, skip: false };
  }

  /** "Due: January 22" on a line of its own belongs to the name above it. */
  function attachDueLines(rows: RowInfo[]): void {
    rows.forEach((r, i) => {
      if (r.isTable || !r.date || r.cells[0].things.length || !/^\W*(?:due|deadline)\b/i.test(r.raw)) return;
      const before = rows.slice(Math.max(0, i - 4), i), start = before.findLastIndex((q) => q.skip || q.date) + 1;
      const names = before.slice(start).filter((q) => !q.isTable && !q.isProse && q.raw.split(/\s+/).length < 14);
      const name = names.find((q) => q.cells[0].things.length) ?? names[0];
      if (!name) return;
      name.date = r.date; name.owed = true; r.date = null; r.skip = true;
    });
  }

  /** A table with a name column and a Due column: the whole name is the title, even if it's "Gantt chart". */
  function readNamedRow(r: RowInfo, quote: string): boolean {
    const due = r.cells.find((c) => c.column.role === "due");
    if (!due?.hits.length || due.things.length) return false;
    const usable = r.cells.filter((c) => c !== due && /[a-z]{2}/i.test(c.text) && !c.hits.length && c.column.role !== "assigned" && c.column.role !== "week");
    const name = usable.find((c) => c.column.role === "work") ?? usable[0];
    if (!name || name.things.length > 1 || name.text.length > 70) return false;
    add({ title: tidyTitle(plainName(name.text)), hit: due.hits.find((h) => /\bdue\b/i.test(due.text.slice(0, h.at))) ?? due.hits[0], thing: name.things[0] ?? null, cue: true, quote });
    return true;
  }

  // ---------- one cell or sentence ----------

  function readCell(cell: Cell, r: RowInfo, nearby: DateHit | null, borrowed: boolean, quote: string): void {
    const { text: words, masked, hits, column } = cell;
    if (column.role === "assigned" && !DUE.test(words)) return;
    // A column called "HW Due" that just says "3".
    if (column.noun && !cell.things.length && /^#?\d{1,2}(?:\s*(?:,|&|and)\s*#?\d{1,2})*$/.test(words)) {
      for (const n of words.match(/\d+/g)!) if (nearby) add({ title: `${singular(column.noun)} ${n}`, hit: nearby, thing: null, cue: column.role === "due", viaRow: true, borrowed, quote, column });
      return;
    }
    const isTalk = (t: Thing, next: number) => {
      const before = masked.slice(0, t.at), after = masked.slice(t.end, next);
      const later = hits.filter((h) => h.at >= t.end && h.at < next);
      if (/^\W*(?:is\s+)?(?:available|open)\b/i.test(after) && (later.length > 1 || later[0]?.from)) return NEVER.test(before); // open from one date to another
      return NEVER.test(before) || FOR.test(before) || TALK_BEFORE.test(before) || (TALK_AFTER.test(after) && !/\bdue\b[^\u0001]{0,12}\u0001/i.test(after));
    };
    const inBrackets = (t: Thing) => masked.lastIndexOf("(", t.at) > masked.lastIndexOf(")", t.at) && masked.indexOf(")", t.end) > 0;
    const real = cell.things.filter((t, i) => !isTalk(t, cell.things[i + 1]?.at ?? words.length));
    const things = real.some((t) => !inBrackets(t)) ? real.filter((t) => !inBrackets(t)) : real; // "(same room as Exam 1)" is an aside
    const every = EVERY.exec(words);
    if (every && (DUE.test(words) || things.some((t) => t.kind === "quiz"))) return addRepeat(cell, things[0] ?? null, every, quote);
    if (!things.length && column.role === "due" && nearby && !hits.length && !cell.things.length) {
      // Whatever the Due column names is work, even if it's "Gantt chart".
      for (const piece of words.split(/[;,•]\s*/)) if (/[a-z]{3}/i.test(piece) && piece.split(/\s+/).length < 8 && !NOTHING.test(piece)) add({ title: tidyTitle(plainName(piece)), hit: onDayNamed(piece, nearby), thing: null, cue: true, viaRow: true, borrowed, quote, column });
      return;
    }
    if (!things.length) return cell.things.length && !r.isProse ? undefined : readUnnamed(cell, r, quote);

    const lead = (h: DateHit) => words.slice(Math.max(0, h.at - 30), h.at);
    things.forEach((thing, i) => {
      // The stretch of text that belongs to this piece of work.
      const start = i ? cutBetween(masked, things[i - 1].end, thing.at) : 0;
      const end = i < things.length - 1 ? cutBetween(masked, thing.end, things[i + 1].at) : words.length;
      const mine = hits.filter((h) => h.at >= start && h.at < end), part = words.slice(start, end);
      const usable = mine.filter((h) => !NOT_THIS_DATE.test(lead(h)) || (h.from && /\b(?:from|available|opens?)\s*$/i.test(lead(h))));
      lastThing = thing;

      const happens = thing.kind === "exam" || thing.kind === "quiz";
      const after = usable.filter((h) => h.at > thing.at);
      const owed = (h: DateHit) => DUE.test(words.slice(thing.end, Math.max(thing.end, h.at))) || THIS_DATE.test(lead(h));
      const cue = r.owed || column.role === "due" || DUE.test(part) || usable.some(owed) || (things.length > 1 && /^\W*due\b|\b(?:are|both|all)\s+due\b/i.test(words));

      if (!hits.length && !nearby && cue && !LATER.test(words)) {
        const time = findTimes(words)[0]; // "All homework is due by 11:59 PM"
        const type = identify(thing.text).type;
        if (time && !usualTime.has(type)) usualTime.set(type, time.time);
        return;
      }
      const isList = after.length > 1 && /^[\u0001\s,;&]+$/.test(masked.slice(after[0].at, after.at(-1)!.end).replace(/\band\b/g, ""));
      if (after.length > 1 && (thing.many || (isList && thing.kind === "homework" && !/\d/.test(thing.text)))) {
        const name = tidyTitle(singular(thing.text));
        after.forEach((hit, n) => add({ title: `${name} ${n + 1}`, hit, thing, cue: true, quote }));
        return;
      }
      // "initial post due Wednesday; replies due Sunday"
      const dues = after.filter((h) => /\bdue\b[^;.]{0,12}$/i.test(lead(h)));
      for (const [n, h] of dues.entries()) {
        const part = n ? tidyTitle(masked.slice(dues[n - 1].end, h.at).replace(/\bdue\b.*$/i, "").replace(/^\W*(?:and|with|the)\b/i, "")) : "";
        if (part && part.split(" ").length < 4) add({ title: `${tidyTitle(thing.text)}: ${part.toLowerCase()}`, hit: h, thing: null, cue: true, quote });
      }
      const own = (happens ? after[0] : after.find(owed) ?? after[0]) ?? usable[0]
        ?? (mine.length ? undefined : hits.find((h) => h.at > thing.at && !NOT_THIS_DATE.test(lead(h)) && things.length > 1));
      const hit = own ?? (mine.length || !nearby ? null : onDayNamed(part, nearby));
      let title = titleOf(cell, thing, start, end);
      if (VAGUE.test(title) && section && !PLAIN_HEADING.test(section) && (r.isProse || findThings(section).length)) title = `${section}: ${title.toLowerCase()}`;
      if (!hit) {
        if (LATER.test(words) || r.cells.some((c) => LATER.test(c.text))) push({ title, kind: thing.kind, due: null, sure: true, checks: [], quote });
        return;
      }
      // "due at 5 PM" under a date heading, or "5/5 Final exam, 12:30 PM"
      const clock = hit.time || (own && own.at > thing.at) ? null : findTimes(part)[0] ?? null;
      add({ title, hit: clock ? { ...hit, time: clock.time, note: clock.note ?? hit.note } : hit, thing, cue, viaRow: !own, borrowed: borrowed && !own, quote, column, moved: isEmail && /\bfrom\s*$/i.test(lead(hit)) });
    });
  }

  /** "Due Thursday" in a row that only gives the week, or only gives Monday's date. */
  function onDayNamed(words: string, near: DateHit): DateHit {
    const m = DAY_NAME.exec(words);
    if (!m) return near;
    const target = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].indexOf(m[1].toLowerCase());
    if (near.from && daysBetween(near.from, near.day) < 8) return { ...near, day: addDays(mondayOf(near.from), (target + 6) % 7), from: undefined, week: undefined, wrongWeekday: false };
    if (near.from || weekday(near.day) === target) return near;
    return { ...near, day: addDays(near.day, (target - weekday(near.day) + 7) % 7), wrongWeekday: false, note: `It says ${WEEKDAYS[target]} next to ${sayShort(near.day)}, so this is the ${WEEKDAYS[target]} after.` };
  }

  /** No work was recognised, but the line says something is due. */
  function readUnnamed(cell: Cell, r: RowInfo, quote: string): void {
    const hit = cell.hits.find((h) => !NOT_THIS_DATE.test(cell.text.slice(Math.max(0, h.at - 24), h.at)));
    if (!hit) return;
    const { masked } = cell, name = (title: string) => add({ title, hit, thing: null, cue: true, quote });
    // "Part 1 (free vibration): Feb 26" under the heading "MATLAB project"
    const piece = /^\W*((?:part|phase|stage|step|checkpoint|section)\s+(?:\d{1,2}|[ivx]+|[a-e])\b[^\u0001:–]{0,40})/i.exec(masked)?.[1];
    if (piece && !r.isTable && section && findThings(section).length && !PLAIN_HEADING.test(section)) return name(`${section}: ${piece[0].toLowerCase()}${piece.slice(1).trim()}`);
    const slot = /\bsign\s+up\s+for\s+(?:an?\s+|your\s+)?([\w' -]{3,30}?)\s+(?:by|before|no\s+later)/i.exec(masked)?.[1];
    if (slot) return name(`Sign up for ${/^slot|time/i.test(slot) ? "a " : ""}${slot}`);
    const asked = /\b(?:submit|turn\s+in|hand\s+in|send\s+(?:me|us)|upload|complete|fill\s+out|sign|return|bring|finish)\s+(?:in\s+)?(?:(?:your|the|an?|this|that|all|me|us)\s+)*([a-z][\w' -]{1,45}?)\s*(?:\b(?:by|before|no\s+later\s+than|due|on|to|via)\b|\u0001)/i.exec(masked)?.[1].trim();
    if (asked && /^(?:it|them|this|that|both|everything|all|work)$/i.test(asked)) return section && !PLAIN_HEADING.test(section) ? name(section) : undefined;
    if (asked && asked.split(" ").length < 7) return name(tidyTitle(asked));
    if (!DUE.test(cell.text)) return;
    const before = tidyTitle(masked.slice(0, masked.search(DUE)).replace(/\u0001+/g, " ").replace(/\b(?:must|should|needs?\s+to|can|may|will)\s+be\s*$/i, ""));
    if (before && before.split(" ").length < 7 && !/^(?:it|they|this|that|all|new|everything|payment|tuition|now|if|please|you|i)\b/i.test(before)) return name(before);
    if (lastThing && (isEmail || !r.isTable) && /\b(?:it|new)\b/i.test(cell.text)) add({ title: tidyTitle(lastThing.text), hit, thing: lastThing, cue: true, quote });
  }

  /** "due every Friday" */
  function addRepeat(cell: Cell, thing: Thing | null, every: RegExpExecArray, quote: string): void {
    const target = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].indexOf((every[1] ?? every[2]).slice(0, 3).toLowerCase());
    const title = tidyTitle(thing ? singular(thing.text) : cell.masked.slice(0, Math.max(0, cell.masked.search(DUE))));
    if (!title || title.split(" ").length > 6) return;
    const time = findTimes(cell.text)[0], term = rules.term ?? { start: on.today, end: addDays(on.today, 105) }, repeat: When[] = [];
    const from = [term.start, on.today, cell.hits[0]?.day ?? ""].sort().at(-1)!; // "starting January 14"
    for (let d = from; d <= term.end; d = addDays(d, 1)) if (weekday(d) === target) repeat.push(when(d, time?.time));
    if (repeat.length) push({ title, kind: thing?.kind ?? kindOf(title), due: repeat[0], sure: true, checks: time?.note ? [time.note] : [], quote, repeat });
  }

  // ---------- adding to the list ----------

  interface Entry { title: string; hit: DateHit; thing: Thing | null; cue: boolean; quote: string; viaRow?: boolean; borrowed?: boolean; column?: Column; moved?: boolean }

  function add({ title, hit, thing, cue, quote, viaRow, borrowed, column, moved }: Entry): void {
    const kind = thing?.kind ?? kindOf(title), checks: string[] = [];
    let day = hit.day, sure = true;
    if (hit.from && (viaRow || hit.week)) { day = hit.from; checks.push(`It only gives the week (${sayShort(hit.from)} to ${sayShort(hit.day)}), so this is the start of it. Check the exact day.`); }
    else if (hit.from && !moved) checks.push(`It gives a range (${sayShort(hit.from)} to ${sayShort(hit.day)}), and this is the last day. Check that's right.`);
    if (hit.wrongWeekday && !hit.from) checks.push(`It says ${WEEKDAYS[hit.saysWeekday!]}, but ${sayShort(day)} is a ${WEEKDAYS[weekday(day)]}.`);
    if (hit.note) checks.push(hit.note);
    const happens = kind === "exam" || kind === "quiz" || /presentation|demo|evaluation/i.test(title); // these happen on the date, no "due" needed
    if (!cue && !happens) {
      if (kind === "lab" && !/report|write|memo|pre-?lab/i.test(title)) { sure = false; checks.push("This could be the lab session, not something due."); }
      else {
        checks.push("It doesn't say \"due\", so this could be the day it's assigned.");
        if (kind === "project" && !/\d/.test(title) && title.split(" ").length < 2 && column?.role !== "work") sure = false;
      }
    }
    if (OPTIONAL.test(`${title} ${quote.length < 90 ? quote : ""}`)) { sure = false; checks.push("It looks optional."); }
    if (borrowed) checks.push("The date comes from the line above.");
    if (on.term && !on.year && !written && (day < addDays(on.term.start, -14) || day > addDays(on.term.end, 14))) checks.push("This is outside the term dates you set.");
    push({ title, kind, due: when(day, hit.time), sure, checks, quote });
  }

  function push(item: Found): void {
    if (!item.title) return;
    const isSession = (f: Found) => f.checks.some((c) => /lab session/.test(c));
    const twin = found.find((f) => !f.repeat && !item.repeat && isSession(f) === isSession(item) && sameThing(f, item) && (!f.due || !item.due || dayOf(f.due) === dayOf(item.due)));
    if (!twin) { found.push(item); return; }
    // Mentioned twice. Keep the best of both.
    const vague = (c: string) => /doesn't say "due"|line above/.test(c);
    if (!twin.due || (item.due && !timeOf(twin.due) && timeOf(item.due))) { twin.due = item.due ?? twin.due; twin.quote = item.quote; }
    if (/\d/.test(item.title) && !/\d/.test(twin.title)) twin.title = item.title;
    twin.checks = [...new Set([...twin.checks, ...item.checks])].filter((c) => !vague(c) || (twin.checks.includes(c) && item.checks.includes(c)));
    twin.sure ||= item.sure;
  }

  // ---------- finishing touches ----------

  for (const f of found) {
    const time = IN_CLASS.test(f.quote) ? null : usualTime.get(identify(f.title).type);
    if (time && f.sure && f.due && !timeOf(f.due) && !f.repeat) f.due = when(f.due, time);
    const other = f.sure && !f.repeat && f.due ? found.find((g) => g !== f && g.sure && !g.repeat && g.due && dayOf(g.due) !== dayOf(f.due!) && sameThing(f, g)) : null;
    if (other) f.checks.push(`It also gives ${sayShort(dayOf(other.due!))} for this.`);
    if (f.repeat && found.filter((g) => !g.repeat && g.kind === f.kind).length > 1) { f.sure = false; f.checks.push("Separate dates were found too, so adding this could double up."); }
  }
  found.sort((a, b) => sortKey(a.due).localeCompare(sortKey(b.due)));

  let warning: string | undefined;
  if (written && on.term && !on.year && (written.end < on.term.start || written.start > on.term.end)) warning = `This syllabus says ${written.name}, which isn't your current term. If it was reused, check every date.`;
  const reused = !isEmail && !warning && yearByWeekdays(allHits);
  if (reused) warning = `The weekdays in this syllabus fit ${reused.year}, not ${allHits[0].day.slice(0, 4)}. It may be an old one, so check every date.`;
  return { found, weights: isEmail ? [] : findWeights(blocks.flat().map((r) => r.raw)), warning };
}

/** A short line on its own that names what comes next. */
const isHeading = (r: RowInfo) => !r.isTable && !r.isProse && !r.cells[0].hits.length && !DUE.test(r.raw) && r.raw.split(/\s+/).length < 9 && !/^•|[.;,]$/.test(r.raw);
/** "Jan 25: moments, HW 2" and not "HW 2: Jan 25". */
const leadsWithDate = (r: RowInfo) => r.isTable || (r.date !== null && r.date.at < 14 && !r.cells[0].things.some((t) => t.at < r.date!.at));
/** Leave out "(15%)" and "(20 points)". */
const plainName = (s: string) => s.replace(/\([^)]*(?:%|\bpoints?|\bpts)[^)]*\)?/gi, " ");

/** The date a row is about: in the Due column, else the Date column, else one that stands before or apart from the work. */
function rowDate(cells: Cell[]): DateHit | null {
  if (cells.length === 1 && /^\W*(?:available|opens?|starts?|ends?|closes?)\b/i.test(cells[0].text)) return null;
  const usable = cells.filter((c) => c.column.role !== "assigned");
  /** "Jan 11, 13, 15" in a date column covers all three days. */
  const span = (c: Cell): DateHit => {
    const [first] = c.hits, last = c.hits.at(-1)!;
    if (c.column.role === "week" && !first.from) return { ...first, from: first.day, day: addDays(first.day, 4) };
    return c.hits.length > 1 && !/[a-z]/i.test(c.masked) && last.day > first.day ? { ...first, from: first.from ?? first.day, day: last.day, wrongWeekday: false } : first;
  };
  for (const role of ["due", "date", "week"] as Role[]) { const c = usable.find((u) => u.column.role === role && u.hits.length); if (c) return span(c); }
  for (const c of usable) {
    const first = c.hits.find((h) => !NOT_THIS_DATE.test(c.text.slice(Math.max(0, h.at - 24), h.at)));
    if (first && (!c.things.length || first.at < c.things[0].at)) return c.things.length ? first : c.hits[0] === first ? span(c) : first;
  }
  return null;
}

/** Where one piece of work ends and the next begins: the last comma, "and" or slash between them. */
function cutBetween(text: string, from: number, to: number): number {
  let cut = to;
  for (const m of text.slice(from, to).matchAll(/[;,/&+|•(]|\band\b|[.:]\s/gi)) cut = from + m.index! + m[0].length;
  // Dates in between belong to whichever side they touch, so never cut through one.
  while (cut < to && text[cut] === "\u0001") cut++;
  return cut;
}

/** "HW 3: Shear and moment" from "Beams, HW 3: Shear and moment due 1/20". */
function titleOf(cell: Cell, thing: Thing, start: number, end: number): string {
  const masked = blank(cell.masked, findTimes(cell.masked));
  const isSentence = cell.column.role === null && (masked.split(" ").length > 9 || /\b(?:is|are|will|has|have|must|should|can|may|there|we|i['’]m|we['’]ll)\b/i.test(masked));
  const name = singular(thing.text);
  if (isSentence) return tidyTitle(name);
  const plain = (s: string) => s.replace(/\u0001+/g, " \u0001 ").replace(/\([^)]*(?:%|points?|pts|in[- ]class|\u0001)[^)]*\)?/gi, " ")
    .replace(/\b(?:in\s+class|(?:at\s+the\s+)?(?:start|beginning|end)\s+of\s+(?:class|lab)|is|are|will\s+be|must\s+be|submit(?:ted)?|turn(?:ed)?\s+in|on\s+(?:brightspace|d2l|canvas|paper))\b/gi, " ")
    .replace(/\b(?:assigned|posted|released|available|opens?|closes?|scheduled|held)\b/gi, " ").replace(LATER, "\u0001").replace(/\b(?:time|date)(?:\s+and\s+(?:time|date))?\b/gi, " ");
  let tail = plain(masked.slice(thing.end, end)).split(/\u0001|\bdue\b|\bdeadline\b/i)[0]
    .replace(/(?:[\s,;:(–—-]|\b(?:on|this|next|(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?)\b\.?)+$/i, "");
  if (tail.length > 42 || !/[a-z0-9]/i.test(tail)) tail = "";
  let lead = plain(masked.slice(start, thing.at)).split(/\u0001|[,;:/|•–—]|\bdue\b/i).at(-1)!.replace(/^[\s\d.)*-]+/, "");
  if (/\d/.test(thing.text) || lead.trim().split(/\s+/).length > 3 || /\b(?:week|wk|the|and|of|for|to|your|our)\b/i.test(lead)) lead = "";
  return tidyTitle(`${lead}${name}${tail}`);
}
