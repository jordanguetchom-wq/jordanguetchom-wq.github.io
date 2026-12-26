// Writes the deadlines as a calendar file (.ics), so a phone's own calendar can do the reminding.
// A website can't ring a reminder while it's closed. A calendar app can.

import { addDays, dayOf, sayWhen, timeOf, type Day, type When } from "./days.js";
import { clashOf, dueOf } from "./match.js";
import type { State } from "./state.js";
import type { From } from "./types.js";

export interface CalendarOptions { dayBefore: boolean; /** 0 for none. */ hoursBefore: number; /** Include study sessions. */ study: boolean }

const SAID: Record<From, string> = { brightspace: "Brightspace says", syllabus: "syllabus says", email: "email says", you: "you said" };
const escape = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n");

/** Lines can't be longer than 75 bytes. The rest goes on the next line, after a space. */
function fold(line: string): string {
  const size = (s: string) => new TextEncoder().encode(s).length;
  let out = "", room = 75;
  for (const letter of line) {
    if (size(letter) > room) { out += "\r\n "; room = 74; }
    out += letter;
    room -= size(letter);
  }
  return out;
}

export function toCalendar(s: State, on: CalendarOptions, now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, "");
  const events: { id: string; title: string; when: When; notes: string; updated: number; minutes?: number }[] = [];
  for (const t of s.tasks) {
    const due = dueOf(t), course = s.courses.find((c) => c.id === t.course)?.short, name = (title: string) => (course ? `${title} (${course})` : title);
    if (t.done) continue;
    const clash = clashOf(t)?.flatMap((d) => d.sources.map((x) => `${SAID[x.from]} ${sayWhen(d.due)}`));
    if (due) events.push({ id: t.id, title: name(t.title), when: due, notes: [clash ? `Two dates for this: ${clash.join(", ")}.` : "", t.note].filter(Boolean).join("\n"), updated: t.updated });
    for (const step of t.steps) if (step.due && !step.done) events.push({ id: step.id, title: name(step.title), when: step.due, notes: `A step of ${t.title}.`, updated: t.updated });
  }
  if (on.study) for (const p of s.plans) {
    const task = s.tasks.find((t) => t.id === p.task), course = s.courses.find((c) => c.id === task?.course)?.short;
    if (task && !task.done) for (const x of p.sessions) if (!x.done) events.push({ id: x.id, title: `Study: ${x.title}${course ? ` (${course})` : ""}`, when: x.day, notes: `${x.minutes} minutes for ${task.title}.`, updated: p.updated });
  }

  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Due North//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:Due North"];
  const compact = (d: Day) => d.replace(/-/g, "");
  for (const e of events.sort((a, b) => a.when.localeCompare(b.when))) {
    const day = dayOf(e.when), time = timeOf(e.when), isStudy = e.title.startsWith("Study:");
    lines.push("BEGIN:VEVENT", `UID:${e.id}@due-north`, `DTSTAMP:${stamp}`, `SEQUENCE:${Math.max(0, Math.floor(e.updated / 60_000) - 28_000_000)}`, `SUMMARY:${escape(e.title)}`);
    // No time zone, so it shows the same clock time wherever the phone is.
    if (time) lines.push(`DTSTART:${compact(day)}T${time.replace(":", "")}00`, "DURATION:PT0S");
    else lines.push(`DTSTART;VALUE=DATE:${compact(day)}`, `DTEND;VALUE=DATE:${compact(addDays(day, 1))}`, "TRANSP:TRANSPARENT");
    if (e.notes) lines.push(`DESCRIPTION:${escape(e.notes)}`);
    const remind = (trigger: string) => lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escape(e.title)}`, `TRIGGER:${trigger}`, "END:VALARM");
    // An all-day event starts at midnight, so 15 hours before is 9 AM the day before.
    if (on.dayBefore && !isStudy) remind(time ? "-P1D" : "-PT15H");
    if (on.hoursBefore && time) remind(`-PT${on.hoursBefore}H`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
