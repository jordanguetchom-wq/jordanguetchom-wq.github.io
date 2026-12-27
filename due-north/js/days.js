// Plain calendar days. Everything is kept as text like "2027-01-15", with no time zones involved,
// so a due date never slips by a day when the clocks change or the laptop's clock is off.
const MS_PER_DAY = 86_400_000;
const pad = (n, width = 2) => String(n).padStart(width, "0");
const toMs = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const fromMs = (ms) => new Date(ms).toISOString().slice(0, 10);
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** Null for days that don't exist, like February 30. */
export function makeDay(y, m, d) {
    const day = `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
    return m >= 1 && m <= 12 && d >= 1 && d <= 31 && fromMs(toMs(day)) === day ? day : null;
}
export const addDays = (d, n) => fromMs(toMs(d) + n * MS_PER_DAY);
/** How many days from a to b. */
export const daysBetween = (a, b) => Math.round((toMs(b) - toMs(a)) / MS_PER_DAY);
/** 0 is Sunday. */
export const weekday = (d) => new Date(toMs(d)).getUTCDay();
export const mondayOf = (d) => addDays(d, -((weekday(d) + 6) % 7));
export const today = (now = new Date()) => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
/** This minute: "2027-01-15T09:05". */
export const nowIs = (now = new Date()) => `${today(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
export const dayOf = (w) => w.slice(0, 10);
export const timeOf = (w) => (w.length > 10 ? w.slice(11, 16) : null);
export const when = (day, time) => (time ? `${day}T${time}` : day);
/** The day to list something under. "Friday 12:00 AM" is really Thursday night, a classic way to miss a deadline. */
export const listDay = (w) => (timeOf(w) === "00:00" ? addDays(dayOf(w), -1) : dayOf(w));
/** For sorting: no time counts as the end of the day. */
export const sortKey = (w) => (w ? listDay(w) + (timeOf(w) === "00:00" ? "T24:00" : `T${timeOf(w) ?? "23:59"}`) : "9999");
/** "Fri, Jan 15". The year is only there when that's over half a year from now, so last spring's dates can't pass for this spring's. */
export function sayDay(d, now = d) {
    const short = `${WEEKDAYS[weekday(d)].slice(0, 3)}, ${MONTHS[+d.slice(5, 7) - 1].slice(0, 3)} ${+d.slice(8, 10)}`;
    return Math.abs(daysBetween(now, d)) <= 183 ? short : `${short}, ${d.slice(0, 4)}`;
}
/** "Jan 15" */
export const sayShort = (d) => `${MONTHS[+d.slice(5, 7) - 1].slice(0, 3)} ${+d.slice(8, 10)}`;
/** "11:59 PM" */
export function sayTime(t) {
    const hour = +t.slice(0, 2);
    return `${hour % 12 || 12}:${t.slice(3, 5)} ${hour < 12 ? "AM" : "PM"}`;
}
/** "Fri, Jan 15, 11:59 PM" */
export const sayWhen = (w, now) => sayDay(dayOf(w), now) + (timeOf(w) ? `, ${sayTime(timeOf(w))}` : "");
/** "tomorrow", "in 4 days", "3 days late" */
export function sayLeft(n) {
    if (n === 0)
        return "today";
    if (n === 1)
        return "tomorrow";
    if (n < 0)
        return `${-n} day${n === -1 ? "" : "s"} late`;
    return `in ${n} days`;
}
/** "Tonight at 11:59 PM", "Friday at 5:00 PM", "Mon, Jan 25" */
export function sayDue(w, now) {
    // Midnight belongs to the evening before it, so that's the day to name.
    const day = listDay(w), time = timeOf(w), n = daysBetween(now, day);
    const name = n === 0 ? (time === "00:00" || (time && time >= "18:00") ? "Tonight" : "Today") : n === 1 ? "Tomorrow" : n === -1 ? "Yesterday" : n > 1 && n < 7 ? WEEKDAYS[weekday(day)] : sayDay(day, now);
    return time ? `${name} at ${time === "00:00" ? "midnight" : sayTime(time)}` : name;
}
/** For the middle of a sentence: "tomorrow at 5:00 PM", but still "Friday at 5:00 PM". */
export const midSentence = (due) => due.replace(/^(Tonight|Today|Tomorrow|Yesterday)/, (w) => w.toLowerCase());
/** "9 hours left", for the last 24 of them. Null if it's further off, or has no time. */
export function timeLeft(w, now) {
    if (!timeOf(w))
        return null;
    const [y, m, d] = dayOf(w).split("-").map(Number), [hour, minute] = timeOf(w).split(":").map(Number);
    const left = Math.ceil((new Date(y, m - 1, d, hour, minute).getTime() - now.getTime()) / 60_000), say = (n, what) => `${n} ${what}${n === 1 ? "" : "s"}`;
    if (left <= 0)
        return "time's up";
    if (left > 24 * 60)
        return null;
    if (left >= 180)
        return `${say(Math.round(left / 60), "hour")} left`;
    return `${[left >= 60 && say(Math.floor(left / 60), "hour"), left % 60 && say(left % 60, "minute")].filter(Boolean).join(" ")} left`;
}
