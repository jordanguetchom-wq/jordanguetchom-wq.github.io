// Works out what each column of a table is for, from its headings.

import { WEEKDAYS } from "./days.js";
import { findTimes } from "./findDates.js";
import { findThings } from "./things.js";

export type Role = "date" | "due" | "assigned" | "work" | "topic" | "week" | "day" | null;
export interface Column {
  role: Role;
  /** "HW" in a column called "HW Due" that only lists numbers. */
  noun: string | null;
  /** The weekday it's about, 0 for Sunday: a grid with a column for each, or a heading like "Due Friday by 5 PM". */
  weekday?: number;
  time?: string;
  /** Its numbers count weeks, not lectures. */
  isWeeks?: boolean;
  /** "Topics/Due Dates": what class is about and what's due, in the same column. */
  isMixed?: boolean;
}

/** The columns of a table, from its headings. Null if this isn't a row of headings, or if none of them is about dates. */
export function readHeader(cells: string[]): Column[] | null {
  const columns = readHeadings(cells);
  return columns && columns.filter((c) => c.role).length >= 2 && columns.some((c) => c.role && c.role !== "work" && c.role !== "topic") ? columns : null;
}

export function readHeadings(headings: string[]): Column[] | null {
  // "Lecture Topics (room 204)" and "Date '27" are still headings.
  const times = headings.map((h) => findTimes(h)[0]), cells = headings.map((h, i) => (times[i] ? h.slice(0, times[i].at) + h.slice(times[i].end) : h).replace(/(?<=\S\s*)\((?![^)]*\bdue\b)[^)]*\)/gi, " ").replace(/(?<=[a-z]\s*)(?:['’]\d\d|\b20\d\d)\b/gi, " "))
    .map((c) => (c.trim().split(/\s+/).length > 5 ? c.split(/[:;]/)[0] : c)); // "Assignment Due: Quizzes before class; others as noted"
  if (cells.length < 2 || cells.some((c) => c.trim().split(/\s+/).length > 5 || /\d/.test(c))) return null;
  // One weekday on its own is part of a date. A grid has several, or a Week column beside it.
  const isWeekday = (c: string) => /^(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?$/i.test(c.trim());
  if (cells.filter(isWeekday).length === 1 && !cells.some((c) => /^(?:week|wk)/i.test(c.trim()))) return null;
  return cells.map((cell, i): Column => {
    const c = cell.trim(), noun = findThings(c)[0]?.text ?? null;
    const day = /\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/i.exec(c)?.[1], weekday = day ? WEEKDAYS.findIndex((w) => w.toLowerCase().startsWith(day.toLowerCase())) : undefined;
    if (isWeekday(c)) return { role: "day", noun: null, weekday };
    const role: Role = /\bread/i.test(c) ? "topic" : /\bdue\b|deadline|\b(?:hand|turn)(?:ed)?[\s-]+in\b|\bsubmi(?:t|ssions?)\b|^deliverables?$/i.test(c) ? "due"
      : /\b(?:assign(?:ed|s)?|out|posted|released|given|available|issued)\b/i.test(c) ? "assigned"
      : /^(?:dates?|days?|when|(?:class|meeting)\s+dates?)$/i.test(c) ? "date"
      : /^(?:weeks?(?:\s+of)?|wk|(?:week\s+)?(?:begins|beginning|starts|starting|commencing)|#|no\.?|class|lectures?|lec\.?|session|module)$/i.test(c) ? "week"
      : noun || /^(?:assessments?|activit(?:y|ies)|graded\s+work|to\s?-?do)$/i.test(c) ? "work"
      : /topic|content|subject|material|chapter|section|reading|notes?|description|lecture|agenda|activit|plan\b/i.test(c) ? "topic" : null;
    const isWork = role === "due" || role === "work";
    return { role, noun, isWeeks: /^(?:weeks?|wk)\.?\s*#?$/i.test(c), isMixed: role === "due" && /\b(?:topics?|content|lectures?|materials?)\b/i.test(c), weekday: isWork ? weekday : undefined, time: isWork ? times[i]?.time : undefined };
  });
}
