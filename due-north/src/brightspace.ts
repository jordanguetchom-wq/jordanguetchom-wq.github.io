// Turns a Brightspace calendar file into a list of things to hand in.
//
// Brightspace writes up to three events for one quiz: "Quiz 1 - Available", "Quiz 1 - Due" and
// "Quiz 1 - Availability Ends". Only one of those is the deadline, so they are put back together here.

import { readCalendar, type CalendarEvent } from "./calendarFile.js";
import { sayWhen, type When } from "./days.js";
import { courseCode } from "./quickAdd.js";
import { findThings } from "./things.js";

export interface BrightspaceItem {
  uid: string;
  title: string;
  /** The class, exactly as the file names it. */
  course: string | null;
  due: When;
  /** False for events that might just be a lecture or an office hour. */
  sure: boolean;
  note?: string;
}

const MARK = /\s*[-–—:(]\s*(due(?:\s+date)?|availab(?:le|ility)(?:\s+(?:starts?|ends?|begins?|until|from|date))?|opens?|closes?|starts?(?:\s+date)?|ends?(?:\s+date)?)\s*\)?\s*$/i;
type Mark = "due" | "closes" | "opens" | null;
const markOf = (title: string): Mark => {
  const word = MARK.exec(title)?.[1].toLowerCase();
  return !word ? null : word.startsWith("due") ? "due" : /end|until|close/.test(word) ? "closes" : "opens";
};

/** Every class has a number, and links back to Brightspace contain it: ".../d2l/le/calendar/6606/event/..." */
const classNumber = (e: CalendarEvent): string | null => {
  const links = `${e.link} ${e.description}`;
  return (/[?&]ou=(\d+)/.exec(links) ?? /\/d2l\/(?:home|le\/[\w-]+)\/(\d+)/.exec(links))?.[1] ?? null;
};

export function readBrightspace(text: string): { items: BrightspaceItem[]; opensOnly: number } {
  const events = readCalendar(text).filter((e) => !e.cancelled && !e.repeats && e.title);
  if (!events.length) throw new Error("That calendar file is empty. In Brightspace, try choosing All Calendars before you download it.");

  const read = events.map((e) => {
    const mark = markOf(e.title);
    let title = e.title.replace(MARK, "").trim();
    const bracket = /^\[([^\]]+)\]\s*|\s*\[([^\]]+)\]$/.exec(title);
    const inBrackets = bracket?.[1] ?? bracket?.[2];
    if (inBrackets) title = title.replace(bracket![0], "").trim();
    // On a deadline the "location" is the class. On an ordinary event it can be a room.
    const place = e.place && (mark || courseCode(e.place)) ? e.place : null;
    const named = place ?? (inBrackets && courseCode(inBrackets) ? inBrackets : null) ?? (courseCode(e.calendar) ? e.calendar : null);
    return { e, mark, title, named, number: classNumber(e) };
  });
  // The name that goes with each class number, for events that don't give one. Deadlines have the last word.
  const names = new Map<string, string>();
  for (const r of [...read].sort((a, b) => Number(!!a.mark) - Number(!!b.mark))) if (r.number && r.named) names.set(r.number, r.named);

  const groups = new Map<string, { title: string; course: string | null; due: CalendarEvent[]; closes: CalendarEvent[]; opens: CalendarEvent[]; plain: CalendarEvent[] }>();
  for (const { e, mark, title, named, number } of read) {
    const course = (mark && named) || (number && names.get(number)) || named || (number && `Class ${number}`) || null;
    const key = `${course}|${title.toLowerCase()}`;
    const g = groups.get(key) ?? { title, course, due: [], closes: [], opens: [], plain: [] };
    groups.set(key, g);
    g[mark ?? "plain"].push(e);
  }

  const items: BrightspaceItem[] = [];
  let opensOnly = 0;
  for (const { title, course, due, closes, opens, plain } of groups.values()) {
    const add = (e: CalendarEvent, sure: boolean, note?: string) => items.push({ uid: e.uid, title, course, due: e.start, sure, note });
    if (due.length) {
      const late = due.length === 1 && closes.length === 1 && closes[0].start > due[0].start ? `Stays open until ${sayWhen(closes[0].start)}.` : undefined;
      for (const e of due) add(e, true, late);
    } else if (closes.length) for (const e of closes) add(e, true, "Brightspace gives no due date, so this is when it closes.");
    else if (plain.length) for (const e of plain) add(e, findThings(title).length > 0);
    else opensOnly += opens.length;
  }
  return { items: items.sort((a, b) => a.due.localeCompare(b.due)), opensOnly };
}

/** "ME 4431-01 Heat Transfer Spring 2027" becomes "ME 4431 Heat Transfer", or "Heat Transfer" for short. */
export function tidyCourseName(raw: string): { name: string; short: string } {
  const season = "(?:spring|summer|fall|autumn|winter)";
  let s = raw.replace(/\([^)]*\)/g, " ").replace(new RegExp(`\\b${season}\\b[\\s'’]*(?:20)?\\d\\d\\b|\\b20\\d\\d\\s*${season}\\b|\\b${season}\\b`, "gi"), " ")
    .replace(/\bsec(?:tion)?\.?\s*#?\w{1,4}\b/gi, " ").replace(/\s+/g, " ").trim();
  const code = courseCode(s), tag = code && `${code[0].toUpperCase()} ${code[1].toUpperCase()}`;
  if (code) s = s.replace(new RegExp(`${code[0]}[\\s-]?${code[1]}(?:[-.\\s]+0\\d{1,2}\\b)?`, "i"), " ");
  const title = s.replace(/\s+/g, " ").replace(/^[\s:;,.–—-]+|[\s:;,.–—-]+$/g, "");
  const name = [tag, title].filter(Boolean).join(" ") || raw.trim();
  let short = title && title.length <= 16 ? title : tag ?? "";
  if (!short) for (const word of title.split(" ")) { if (short && `${short} ${word}`.length > 16) break; short = short ? `${short} ${word}` : word; }
  return { name, short: short || name };
}
