// Reads .ics calendar files, the format Brightspace, Google and Apple all share (RFC 5545).

import { when, type When } from "./days.js";

export interface CalendarEvent {
  uid: string;
  title: string;
  start: When;
  place: string;
  description: string;
  link: string;
  repeats: boolean;
  cancelled: boolean;
  /** The name of the calendar the event is in. */
  calendar: string;
}

const pad = (n: number) => String(n).padStart(2, "0");
const local = (d: Date): When => when(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, `${pad(d.getHours())}:${pad(d.getMinutes())}`);
const unescape = (s: string) => s.replace(/\\([nN,;\\])/g, (_, c: string) => (c.toLowerCase() === "n" ? "\n" : c)).trim();

/** How far a named zone is from UTC at a moment, in ms. */
function offset(utc: number, zone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(utc);
  const n = (type: string) => +(parts.find((p) => p.type === type)?.value ?? 0);
  return Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute")) - Math.floor(utc / 60000) * 60000;
}

/** Turn "20270123T055900Z" into the time on this device's clock. */
function readTime(value: string, params: string): When | null {
  const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)\d{0,2}(Z)?)?/.exec(value.trim());
  if (!m) return null;
  const day = `${m[1]}-${m[2]}-${m[3]}`;
  if (!m[4]) return day;
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  if (m[6]) return local(new Date(wall));
  const zone = /TZID="?([^";:]+)/i.exec(params)?.[1];
  if (zone) try {
    const first = wall - offset(wall, zone);
    return local(new Date(wall - offset(first, zone)));
  } catch { /* A zone name this browser doesn't know. Take the time as written. */ }
  return when(day, `${m[4]}:${m[5]}`);
}

export function readCalendar(text: string): CalendarEvent[] {
  if (!/BEGIN:VCALENDAR/i.test(text)) {
    throw new Error(/<html|<!doctype/i.test(text)
      ? "That's a saved web page, not the calendar file. If the link opened a sign-in page, sign in to Brightspace first and try the link again."
      : "That doesn't look like a calendar file. It should end in .ics.");
  }
  const events: CalendarEvent[] = [];
  let calendar = "", props: Record<string, { value: string; params: string }> | null = null, depth = 0;
  // Long lines are folded: a line that starts with a space continues the one before.
  for (const line of text.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n")) {
    const m = /^([A-Za-z-]+)((?:;(?:[^":;]|"[^"]*")*)*):(.*)$/.exec(line);
    if (!m) continue;
    const name = m[1].toUpperCase(), value = m[3];
    if (name === "BEGIN" && /^(VEVENT|VTODO)$/i.test(value)) { props = {}; depth = 0; }
    else if (name === "BEGIN" && props) depth++; // an alarm inside an event
    else if (name === "END" && props && depth > 0) depth--;
    else if (name === "END" && props) {
      const p = props, at = p.DTSTART ?? p.DUE ?? p.DTEND;
      const start = at && readTime(at.value, at.params);
      if (start) events.push({
        uid: p.UID?.value ?? "", title: unescape(p.SUMMARY?.value ?? "").replace(/\s+/g, " "), start,
        place: unescape(p.LOCATION?.value ?? ""), description: unescape(p.DESCRIPTION?.value ?? ""), link: p.URL?.value ?? "",
        repeats: "RRULE" in p, cancelled: /^cancelled$/i.test(p.STATUS?.value ?? ""), calendar,
      });
      props = null;
    } else if (props && depth === 0) props[name] ??= { value, params: m[2] };
    else if (!props && name === "X-WR-CALNAME") calendar = unescape(value);
  }
  return events;
}
