// Dates that leave out the month, because it's written somewhere else: the squares of a wall calendar,
// and schedules that say "Jan. 14 Tu" once and after that only "16 Th", "21 Tu".
import { addDays, makeDay, weekday } from "./days.js";
import { WEEKDAY, findDates, weekdayNumber } from "./findDates.js";
const MONTH_NAME = /\b(january|february|march|april|may|june|july|august|september|october|november|december)\b(?!\s*\d{1,2}\b)(?:,?\s+(20\d\d))?/i;
const JUST_A_MONTH = /^(jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*\.?$/i;
const LETTERS = { M: 1, T: 2, TU: 2, W: 3, TH: 4, R: 4, F: 5, SA: 6, SU: 0 };
const NAME = `(?:${WEEKDAY}|(M|TU|T|W|TH|R|F|SA|SU)\\.?)(?![a-z])`;
const DAY = "(\\d{1,2})(?:st|nd|rd|th)?";
const NUMBER_THEN_NAME = new RegExp(`^${DAY}[\\s,(]+${NAME}\\)?`, "i"), NAME_THEN_NUMBER = new RegExp(`^${NAME}[\\s,]+${DAY}(?![\\d/:.%-])`, "i");
const JUST_A_NUMBER = new RegExp(`^${DAY}$`), JUST_A_NAME = new RegExp(`^${NAME}$`, "i");
const toWeekday = (long, short) => (long ? weekdayNumber(long) : LETTERS[short.toUpperCase()]);
/** Give it the rows in order. It remembers the month they're in. */
export function loneDays(rules) {
    let page = null; // the month at the top of a wall calendar
    let last = null, rowsAgo = 0; // the last date in a schedule
    const inMonth = (name, day) => findDates(`${name} ${day}`, rules)[0]?.day ?? null;
    return {
        /** "February 2027" over a wall calendar. */
        heading(text) {
            const m = text.split(/\s+/).length < 10 ? MONTH_NAME.exec(text) : null;
            if (m)
                page = { name: m[1], year: m[2] ? `, ${m[2]}` : "", last: 0 };
        },
        /** The 11 in one of its squares. */
        square(n) {
            if (!page || (!page.last && n > 15) || n < page.last - 15)
                return []; // the edges of the months before and after
            page.last = Math.max(page.last, n);
            const hit = findDates(`${page.name} ${n}${page.year}`, rules)[0];
            return hit ? [{ ...hit, at: 0, end: String(n).length }] : [];
        },
        /** The date a row of a schedule starts with, if it only gives the day. The weekday has to fit, or it's some other number. */
        inRow(cells, dates) {
            rowsAgo++;
            const written = dates.flat().find((h) => !h.from && !h.week);
            if (written) {
                last = written.day;
                rowsAgo = 0;
                return null;
            }
            if (dates.flat().length)
                return null;
            const start = cells.findIndex(Boolean), month = JUST_A_MONTH.exec(cells[start] ?? "");
            if (month) {
                last = inMonth(month[1], 1);
                rowsAgo = 0;
            }
            if (!last || rowsAgo > 12)
                return null;
            for (let i = month ? start + 1 : start; i >= 0 && i < Math.min(cells.length, start + 4); i++) {
                const text = cells[i], one = NUMBER_THEN_NAME.exec(text), other = one ? null : NAME_THEN_NUMBER.exec(text);
                const beside = JUST_A_NUMBER.test(text) ? [cells[i + 1], cells[i - 1]].map((c) => JUST_A_NAME.exec(c ?? "")).find(Boolean) : null;
                const day = one ? +one[1] : other ? +other[3] : beside ? +text.replace(/\D/g, "") : 0;
                const said = one ? toWeekday(one[2], one[3]) : other ? toWeekday(other[1], other[2]) : beside ? toWeekday(beside[1], beside[2]) : -1;
                if (!day)
                    continue;
                // The same month, or the next one if the numbers have started over.
                const next = addDays(`${last.slice(0, 7)}-28`, 4), base = day >= +last.slice(8) ? last : next;
                const found = makeDay(+base.slice(0, 4), +base.slice(5, 7), day);
                if (!found || weekday(found) !== said)
                    continue;
                last = found;
                rowsAgo = 0;
                return { cell: i, hit: { at: 0, end: (one ?? other)?.[0].length ?? text.length, day: found, time: null, saysWeekday: said } };
            }
            return null;
        },
    };
}
