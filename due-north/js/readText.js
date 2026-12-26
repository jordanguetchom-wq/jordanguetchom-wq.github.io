// Reads the due dates out of a syllabus or an email.
//
// How it works:
//   1. The text is cut into blocks (separated by blank lines), rows and cells (separated by tabs).
//   2. In each row it looks for work ("HW 2", "Midterm 1") and for dates.
//   3. Each piece of work gets the best date: one right next to it, else the row's, else the line above.
//   4. Anything doubtful gets a note. Nothing is added to the list until the person says so.
import { readHeader } from "./columns.js";
import { clean, openEmail, toBlocks } from "./cutText.js";
import { dueLists, partsByDay } from "./labels.js";
import { WEEKDAYS, addDays, dayOf, daysBetween, mondayOf, sayShort, sortKey, timeOf, weekday, when } from "./days.js";
import { findDates, findTimes, isDayFirst } from "./findDates.js";
import { loneDays } from "./loneDays.js";
import { sameThing } from "./match.js";
import { tidyTitle } from "./quickAdd.js";
import { detailsOf, findThings, identify, kindOf } from "./things.js";
import { JUST_A_LABEL, LATER, blank, cutBetween, nameLabel, plainName, singular, titleOf, wholeEntry, withoutDue } from "./titles.js";
import { tellsWhen } from "./undated.js";
import { WEEK_NUMBER, countWeeks, dayInWeek, findWeekdays, findWeeks, toNumber } from "./weekNumbers.js";
import { findWeights } from "./weights.js";
import { overlap, pickTerm, termIn, yearByWeekdays } from "./whichTerm.js";
// ---------- words that matter ----------
const DUE = /\b(?:due|deadlines?|closes|close(?=\s+(?:(?:on|at|by)\s+)?(?:\w+days?|\u0001|\d|noon|midnight))|submit(?:ted)?|submission|turn(?:ed)?\s+in|hand(?:ed)?\s+in|no\s+later\s+than|collected)\b/i;
/** Before a date, these mean it isn't the deadline: "assigned 1/13", "instead of Friday". */
const NOT_THIS_DATE = /\b(?:assigned|issued|posted|released|available|opens?|out|starts?|starting|begins?|beginning|after|since|from|instead\s+of|rather\s+than|was|were|originally|not|given|handed\s+out|updated|revised|cover(?:s|ing)?|through)\s*(?:on\s+|due\s+)?[(:]?\s*$/i;
const THIS_DATE = /\b(?:due(?:\s+(?:date|on|by|at))*|by|deadline|before|no\s+later\s+than|until|to|submit(?:ted)?)\s*(?:is\s+|on\s+)?[:(–—-]?\s*$/i;
/** Before the work, these mean it's only being talked about: "Review for Exam 1", "Late homework". */
const TALK_BEFORE = /\b(?:review(?:ing)?(?:\s+(?:for|of|session))?|prep(?:are|aration)?(?:\s+for)?|practice|sample|study(?:ing)?(?:\s+(?:for|guide))?(?:\s+for)?|return(?:ed|ing)?|go\s+over|discuss(?:ion)?(?:\s+of)?|before|after|missed|miss|no|introduc(?:e|tion)(?:\s+to)?|intro(?:\s+to)?|begin|start|work\s+on|assign|post(?:ed)?|release|hand\s+out|make-?up|solutions?(?:\s+(?:to|for))?|feedback\s+on|questions?\s+(?:on|about|for)|late|help\s+with|overview\s+of|example|previous|old|for\s+each|topics?\s+for|material\s+for|cover(?:ed)?\s+(?:on|in))\s+(?:(?:the|for|your|an?|this|all|of|to)\s+)*$|\b(?:(?:review|prep(?:are|aration)?|study(?:ing)?)\s+for\s+(?:the\s+)?(?:[a-z]+\s+){1,2}|(?:begin|start|continue|assign)\s+(?:the\s+)?[a-z]+\s+)$/i;
/** These always rule it out: "If you miss an exam, contact me before March 1". */
const NEVER = /\b(?:miss(?:ed|ing)?|no|late|if)\s+(?:(?:the|for|your|an?|this|any)\s+)*$/i;
/** "Sign up for presentations", but not "the deadline for the proposal". */
const FOR = /(?<!\b(?:deadlines?|dates?|times?|days?|extension|schedule))\s+for\s+(?:(?:the|your|an?|this|our|all)\s+)*$/i;
/** After it, the same: "HW 2 solutions", "Exam 1 returned". */
const TALK_AFTER = /^\s*(?:['’]s\s+)?(?:sessions?\b|at\s+this\s+time\b|work\b(?!\s*sheet)|covers?\b|[-–(:]?\s*(?:review|prep\b|solutions?|key\b|returned|graded|back\b(?!\s+(?:to|until|by|one|an?)\b)|assigned|issued|distributed|posted|released|out\b|handed\s+(?:out|back)|available|overview|intro|(?:work|writing|build|studio|open|practice)\s*(?:day|time|session)s?|kick-?off|topics?\b|ideas|guidelines|description|instructions|rubric|teams?\b|groups?\b|sign-?up|q\s*&\s*a|help|discussion\b|workshop|time\b(?!\s+(?:and|is|will|to)\b)|week\b(?!\s+of\s+\u0001)|policy|grades?\b))/i;
/** What a Due column says when nothing is due, or when it only lists reading. */
const NOTHING = /^\W*(?:none|no\b|nothing|n\/?a\b|holiday|(?:spring|fall|winter|thanksgiving)\s+(?:break|recess)|break|ch(?:apter|ap|\.)|sec(?:tion|\.)|pp?\.|pages?|read)/i;
const DAY_NAME = /\b(sun|mon|tue|wed|thu|fri|sat)(?:day|s|sday|nesday|r|rs|rsday|urday)?\b/i;
/** Work that was dealt with already. */
const FINISHED = /\b(?:returned|graded|solutions?|answer\s+key|assigned|issued|posted|released|out|available|review)\b/i;
const DAY_OFF = /\bno\s+(?:class|lecture|lab|school)|\bholiday|\b(?:spring|fall|winter|thanksgiving)\s+(?:break|recess)|\bclosed\b|\bwithdraw|\bto\s+drop\b|\badd\/drop|\bclasses\s+(?:begin|start|end|resume)|\b(?:first|last)\s+(?:day|week)(?=\s+(?:of|to|for)\b|\s*$)|\boffice\s+hours/i;
const OPTIONAL = /\b(?:not\s+graded|ungraded|optional|(?:for\s+)?practice\s+only|\(practice)\b/i;
const IN_CLASS = /\b(?:(?:start|beginning|end)\s+of|in|during)[\s-]+(?:the\s+)?(?:class|lab|lecture|recitation)\b/i;
const EVERY = /\b(?:every|each)\s+(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b|\b(sun|mon|tues|wednes|thurs|fri|satur)day(?:s\b|\s+(?:nights|evenings|afternoons|mornings)\b)|\b(sun|mon|tues|wednes|thurs|fri|satur)day(?:\s+(?:night|evening|morning|afternoon))?\s+of\s+(?:the\s+)?(?:following|next|each|every)\s+week\b/i;
/** "Listening: Episode 5: Project X" and "For example, a report due May 1" aren't about work to hand in. */
const NOT_ABOUT_WORK = /^\W*(?:(?:readings?|listen(?:ing)?|watch(?:ing)?|view(?:ing)?|videos?|resources?)\s*:|for\s+(?:instance|example)\b|e\.g\.)/i;
/** "Classes begin January 11" */
const DAY_ONE = /\b(?:first\s+day\s+of\s+(?:class(?:es)?|the\s+(?:semester|term)|school)|(?:class(?:es)?|instruction|semester|term)\s+(?:begins?|starts?))\b/i;
const WEEK_OFF = /\b(?:spring|winter)\s+(?:break|recess)\b|\breading\s+week\b/i;
/** "The topic statement is due" and then a date. */
const IS_DUE = /([a-z][^,;:.\u0001]{2,45}?)\s+(?:is|are|will\s+be)\s+due\s+(?:(?:on|by|no\s+later\s+than)\s+)?(?=\u0001)/gi;
/** Titles that need the heading above them to make sense. */
const VAGUE = /^(?:(?:rough|first|second|final|revised|complete|corrected|full)\s+)*(?:draft|version|copy|submission)(?:\s+for\s+.{3,24})?$/i;
/** A list under one of these is a list of things to do, even if the names are unusual. */
const KEY_DATES = /\b(?:due|deadlines?|key\s+dates|important\s+dates|assignments?|deliverables?|milestones?|graded\s+work)\b/i;
/** What gets handed in, when that isn't the name of the work: "Upload a PDF by Friday". */
const JUST_A_FILE = /^(?:it|them|this|that|both|everything|all|work|(?:(?:single|one)\s+)?(?:pdfs?|files?|documents?|cop(?:y|ies)|answers?|solutions?|responses?))$/i;
const EXCEPT = /\b(?:except|excluding|skipping|but\s+not|not)\b[^.]*$/i;
const PLAIN_HEADING = /^(?:exams?|homework|(?:major\s+)?assignments?|grading|project|policies|quizzes|labs?|.*\b(?:schedule|dates|calendar|course|syllabus)\b.*)$/i;
/** "Week 3" and "Week Three" */
const WEEK_NAME = new RegExp(`\\b(?:week|wk\\.?)\\s*#?(${WEEK_NUMBER})\\b(?![/:]\\d)`, "gi");
const WEEK_TITLE = new RegExp(`^\\W*(?:(?:week|wk\\.?)\\s*#?${WEEK_NUMBER}|(?:finals?|exam)\\s+week)\\b[\\s(:,–—-]*`, "i");
// ---------- the reader ----------
const quoteOf = (r) => r.raw.replace(/\s*\t+\s*/g, "  ·  ").replace(/^[\s·•*–-]+|[\s·]+$/g, "").slice(0, 240);
/** Nothing but punctuation between them: "week 5 (Wednesday, February 10)". */
const isBeside = (text, a, b) => /^[\s,;:()–—-]*(?:(?:on|is|of|begins|beginning|starts|starting)\b[\s,:]*)?$/i.test(text.slice(Math.min(a.end, b.end), Math.max(a.at, b.at)));
const SESSION = "This could be the lab session, not something due.", OPTIONAL_CHECK = "It looks optional.";
const OUTSIDE = "This is outside the term dates you set.";
const TOPIC_CHECK = "It's in the topic column, so it could just be what class is about that day.";
export function readText(input, on) {
    const text = clean(input), isEmail = on.kind === "email";
    const mail = isEmail ? openEmail(text, on.today) : null;
    const written = isEmail ? null : termIn(text);
    const rules = { today: mail?.sent ?? on.today, term: on.term, year: on.year, loose: isEmail, dayFirst: isDayFirst(text) };
    rules.term = pickTerm(text, written, on.term, rules);
    const blocks = toBlocks(mail?.body ?? text);
    const found = [], unused = [], allHits = [];
    const usual = []; // "homework is due Fridays at 11:59 PM"
    const weekOnly = new Map(); // found, but the text only gives the week
    const undated = []; // "due one week after the lab"
    const inPassing = new Set(); // weekdays that may only be class days
    let weekOne;
    let usedDays = new Set(); // the dates in this row that became tasks
    const lone = loneDays(rules);
    const weekOf = new Map(), finalsWeek = [], alsoFinal = []; // "Exam 3 (the final exam)"
    let quoteStart = "", quoteEnd = ""; // the line this row gets its date from, if that's another one
    let header = null;
    let heading = null; // a date that stands alone above its work
    let weekLabel = null; // the last "Week 3: Beams", which goes for everything under it
    let labelNumber = null, weekNumber = null; // that 3, and the week the current row is in
    let tableDate = null; // the last date in the schedule table
    let section = "", isNamed = false; // the last heading, like "Instruction set (20%)", and whether it's the name of a list item
    let lastThing = mail ? findThings(mail.subject)[0] ?? null : null; // what "the new due date" is about
    const studied = blocks.map((block) => block.map(study)), weeks = countWeeks(studied.flat().map(weekLine), dayOne());
    studied.flat().forEach(placeWeeks);
    const dated = new Map(studied.flat().map((r) => [r.date, r]));
    const isSchedule = studied.flat().filter((r) => !r.isTable && r.date && leadsWithDate(r)).length > 4;
    for (const rows of studied) {
        attachDueLines(rows);
        const listed = rows.filter((r) => r.date && !r.isProse);
        let above = null;
        for (const r of rows) {
            if (r.isHeader || r.skip)
                continue;
            const quote = quoteOf(r);
            usedDays = new Set();
            if (isHeading(r)) {
                section = r.raw.replace(/\([^)]*\)/g, "").replace(/[\s:–—-]+$/, "").trim();
                isNamed = r.isName;
                if (!isNamed && r === rows[0])
                    weekLabel = null;
            }
            if (r.date && r.isTable)
                tableDate = r.date;
            weekNumber = weekLine(r).number;
            if (r.date && !r.isTable && leadsWithDate(r)) {
                weekLabel = r.date.week ? r.date : null;
                labelNumber = weekNumber;
            }
            // The date this row is about, if the work in it doesn't have one of its own.
            let date = r.date, borrowed = false;
            if (date || r.cells.some((c) => c.hits.length)) { /* it has its own dates to go by */ }
            else if (!r.isProse) {
                const isSibling = (q) => (r.isTable && q.isTable) || (r.isName && q.isName) || (/^•/.test(r.raw) && /^•/.test(q.raw)); // two table rows, or two items in a list
                if (listed.length === 1 && !isSibling(listed[0]))
                    date = listed[0].date; // a block with one date is one entry, whichever line the date is on
                else if (above && !r.isName) {
                    date = above;
                    borrowed = above !== weekLabel;
                }
                else if (heading ?? weekLabel)
                    date = heading ?? weekLabel;
                else if (r.isTable && header) {
                    date = tableDate;
                    borrowed = true;
                }
            }
            else if (DUE.test(r.raw))
                date = heading ?? (DAY_NAME.test(r.raw) ? weekLabel : null);
            if (r.date && !r.isProse && leadsWithDate(r))
                above = r.date;
            if (date && date === weekLabel)
                weekNumber ??= labelNumber;
            const source = r.date || !date ? null : dated.get(date);
            quoteStart = source ? `${quoteOf(source).slice(0, 100)} … ` : "";
            quoteEnd = r.dueLine ? ` … ${quoteOf(r.dueLine)}` : "";
            // "Thursday" in a line about one week is the Thursday of that week.
            if (date?.from && daysBetween(date.from, date.day) < 8)
                for (const c of r.cells)
                    if (c.hits.every((h) => h.from)) {
                        const days = findWeekdays(c.masked, date);
                        days.forEach((h) => inPassing.add(h));
                        addHits(c, days);
                    }
            if (r.dueLine && !r.cells[0].things.length) {
                add({ title: plainName(r.raw), hit: date, thing: null, cue: true, quote });
                continue;
            }
            if (!(r.isTable ? readNamedRow(r, quote) || readKeyDate(r, quote) : readDueLists(r, quote)))
                for (const cell of r.cells) {
                    // The column can say which day of that week: a Monday/Wednesday/Friday grid, or "Due Friday by 5 PM".
                    const { weekday: day, time } = cell.column;
                    const own = date && day !== undefined ? { ...date, day: dayInWeek(date, day), from: undefined, week: undefined, wrongWeekday: false } : date;
                    const near = own && time && !own.time ? { ...own, time } : own;
                    const parts = near?.from && daysBetween(near.from, near.day) < 8 ? partsByDay(cell.text) : [];
                    if (!parts.length) {
                        readCell(cell, r, near, borrowed, quote);
                        continue;
                    }
                    // "M: read chapter 2; W: quiz 1; F: lab report", all in one week's cell
                    for (const part of parts) {
                        const hits = findDates(part.text, rules), masked = blank(part.text, hits);
                        readCell({ text: part.text, masked, hits, things: findThings(masked), column: { ...cell.column, isMixed: false } }, r, { ...near, day: dayInWeek(near, part.weekday), from: undefined, week: undefined, wrongWeekday: false }, borrowed, quote);
                    }
                }
            noteUnused(r, quote);
        }
        const only = rows.length === 1 && !rows[0].isTable ? rows[0] : null;
        heading = only?.date && (!only.cells[0].things.length || only.date === weekLabel) && !only.isProse && (only.raw.length < 60 || only.date.week) ? only.date : null;
    }
    // ---------- one row ----------
    function study(row) {
        const isTable = row.cells.length > 1, possible = isTable ? readHeader(row.cells) : null, raw = row.raw.trim();
        const isProse = !isTable && raw.split(/\s+/).length > 4 && !/^•/.test(raw) && !/[(:–—-]\s*$/.test(WEEK_TITLE.exec(raw)?.[0] ?? "") && (/[.!?]["”)]?$/.test(raw) || /\b(?:is|are|will|must|should|may|can|has|have|you|your|we|i)\b/i.test(raw));
        if (!isTable)
            lone.heading(raw);
        if (possible) {
            header = possible;
            tableDate = null;
        }
        else if (isProse && raw.split(/\s+/).length > 8)
            header = null;
        const cells = row.cells.map((cell, i) => {
            const number = isTable && header?.[i]?.role === "day" ? /^(\d{1,2})(?![\d/:.%-])/.exec(cell) : null;
            const isDateCell = isTable && header?.[i]?.role === "date" && /^\d{1,2}\.\d{1,2}$/.test(cell); // "1.14" for January 14
            const hits = number ? lone.square(+number[1]) : findDates(isDateCell ? cell.replace(".", "/") : cell, rules), masked = blank(cell, hits);
            return { text: cell, masked, hits, things: findThings(masked), column: (isTable && header?.[i]) || { role: null, noun: null } };
        });
        const day = possible || isProse || cells.some((c) => c.column.role === "day") ? null : lone.inRow(row.cells, cells.map((c) => c.hits));
        if (day)
            addHits(cells[day.cell], [day.hit]);
        allHits.push(...cells.flatMap((c) => c.hits));
        return { raw, cells, isTable, hasDue: isTable && !!header?.some((c) => c.role === "due"), isHeader: !!possible, isProse, date: rowDate(cells), dueLine: null, isName: !!row.isName, skip: false };
    }
    function addHits(c, hits) {
        if (!hits.length)
            return;
        c.hits = [...c.hits, ...hits].sort((a, b) => a.at - b.at);
        c.masked = blank(c.text, c.hits);
        c.things = findThings(c.masked);
    }
    /** What a line says about how the weeks are numbered. */
    function weekLine(r) {
        const column = r.cells.find((c) => c.column.isWeeks);
        if (column) {
            const number = /^(?:week|wk\.?)?\s*#?(\d{1,2})(?![\d/]|-\d+\/)/i.exec(column.text)?.[1];
            const hit = r.cells.find((c) => c.hits.length && /^(?:date|week)$/.test(c.column.role ?? ""))?.hits[0];
            return { number: number ? +number : null, date: hit ? hit.from ?? hit.day : null, isBreak: WEEK_OFF.test(r.raw) };
        }
        for (const c of r.cells)
            for (const m of c.text.matchAll(WEEK_NAME)) {
                const hit = c.hits.find((h) => isBeside(c.text, h, { at: m.index, end: m.index + m[0].length }));
                if (hit || m.index < 4)
                    return { number: toNumber(m[1]), date: hit ? hit.from ?? hit.day : null, isBreak: false };
            }
        return { number: null, date: null, isBreak: !r.isProse && WEEK_OFF.test(r.raw) };
    }
    /** The first day of class: what the person said, else what the document says, else the first day of term. */
    function dayOne() {
        if (on.weekOne)
            return on.weekOne;
        for (const r of studied.flat())
            for (const c of r.cells) {
                const at = c.text.search(DAY_ONE), hit = at < 0 ? undefined : c.hits.find((h) => h.at > at) ?? (r.isProse ? undefined : r.cells.flatMap((x) => x.hits)[0]);
                if (hit)
                    return hit.from ?? hit.day;
            }
        const start = rules.term?.start ?? on.today;
        return on.year ? `${on.year}${start.slice(4)}` : start;
    }
    /** Turn the week numbers in a line into dates, unless it has a real date to say it better. */
    function placeWeeks(r) {
        if (r.isHeader)
            return;
        coverWholeWeek(r);
        const found = r.cells.map((c) => (c.column.isWeeks && /^#?\d/.test(c.text)
            ? findWeeks(`Week ${c.text}`, weeks).map((h) => ({ ...h, at: Math.max(0, h.at - 5), end: h.end - 5 }))
            : findWeeks(c.text, weeks)));
        if (!found.some((f) => f.length))
            return;
        // An email reads "Friday" as the next one, but not in "Friday of week 3".
        r.cells.forEach((c, i) => { c.hits = c.hits.filter((h) => !found[i].some((w) => h.at < w.end && h.end > w.at)); });
        const isDated = r.cells.some((c) => c.hits.length);
        r.cells.forEach((c, i) => {
            addHits(c, found[i].filter((w) => !isDated || (r.isProse && !c.hits.some((h) => isBeside(c.text, h, w)))));
            // "Weeks 3, 6 and 9, in class on Thursday"
            const open = c.hits.filter((h) => h.week), days = open.length > 1 ? findWeekdays(c.masked, open[0]) : [];
            if (days.length === 1)
                for (const h of open)
                    Object.assign(h, { day: addDays(h.from, (weekday(days[0].day) + 6) % 7), time: h.time ?? days[0].time, from: undefined, week: undefined });
        });
        r.date = rowDate(r.cells);
    }
    /** "Week 3 (January 25, 27, 29): Farms" is about the week, not about its first class. */
    function coverWholeWeek(r) {
        const [c] = r.cells, name = WEEK_TITLE.exec(c.text), [first] = c.hits;
        if (!name || !first || first.at > name[0].length)
            return;
        let n = 1;
        while (c.hits[n] && /^[\s,;&]*(?:and)?[\s&]*$/.test(c.text.slice(c.hits[n - 1].end, c.hits[n].at)))
            n++;
        const from = first.from ?? first.day, { day, end } = c.hits[n - 1];
        if (day === from || daysBetween(from, day) > 7)
            return;
        c.hits.splice(0, n, { ...first, end, from, day, week: true, wrongWeekday: false });
        r.date = rowDate(r.cells);
    }
    /** Keep a list of the dates that went nowhere, so the person can see what might have been missed. */
    function noteUnused(r, quote) {
        const isLecture = !(DUE.test(r.raw) && !usedDays.size) && (r.isTable ? r.cells.some((c) => c.hits.length && c.column.role) || usedDays.size > 0 : isSchedule && leadsWithDate(r));
        const isWork = DUE.test(r.raw) || r.cells.some((c) => c.things.length), lead = (c, h) => c.text.slice(Math.max(0, h.at - 30), h.at);
        for (const c of r.cells)
            for (const h of c.hits) {
                if (usedDays.has(h.day) || (h.from && usedDays.has(h.from)))
                    continue;
                if (inPassing.has(h) ? !DUE.test(r.raw) && !THIS_DATE.test(lead(c, h)) : h.week && usedDays.size && (r.isTable || h.at < 4))
                    continue; // a class day, or the name of a week whose work was found
                const isLong = h.from !== undefined && daysBetween(h.from, h.day) > 14; // the term itself
                const aside = isLecture || isLong || (h.week && !isWork) || DAY_OFF.test(r.raw) || NOT_THIS_DATE.test(lead(c, h));
                unused.push({ day: h.week ? h.from : h.day, quote, aside });
                if (h.isCounted && !aside)
                    weekOne = weeks.first;
            }
    }
    /** Remember what a sentence says about all work of one kind. The first to say something is believed. */
    function noteUsual(name, time, day) {
        const isKnown = findThings(name).length > 0, type = isKnown ? identify(name).type : "word", details = isKnown ? detailsOf(name) : [name.toLowerCase()];
        const said = usual.find((u) => u.type === type && u.details.join() === details.join());
        if (said) {
            said.time ??= time;
            said.weekday ??= day;
        }
        else
            usual.push({ type, details, time, weekday: day });
    }
    /** What those sentences mean for one piece of work. "Programming assignments are due Mondays" is not about HW 3. */
    function usualFor(f) {
        const { type } = identify(f.title), details = detailsOf(f.title), first = f.title.split(" ")[0].toLowerCase();
        const goesFor = (u, d) => u.details.every((w) => d.includes(w));
        const fits = usual.filter((u) => u.type === type && goesFor(u, details)).sort((a, b) => b.details.length - a.details.length);
        // "Weekly reading quizzes are due Sundays" goes for "Quiz 3" too, unless there are reading quizzes as well as others.
        if (!fits.length)
            fits.push(...usual.filter((u) => u.type === type && details.every((w) => u.details.includes(w)) && !found.some((g) => !g.repeat && identify(g.title).type === type && goesFor(u, detailsOf(g.title)))));
        if (!fits.length)
            fits.push(...usual.filter((u) => u.type === "word" && u.details[0] === first));
        if (!fits.length && !/^(?:exam|quiz)$/.test(f.kind) && !/presentation|demo|review/i.test(f.title))
            fits.push(...usual.filter((u) => u.details[0] === "everything"));
        return { type: fits[0]?.type, time: fits.find((u) => u.time)?.time, weekday: fits.find((u) => u.weekday !== undefined)?.weekday };
    }
    /** "Due: January 22" on a line of its own belongs to the name above it. */
    function attachDueLines(rows) {
        rows.forEach((r, i) => {
            if (r.isTable || !r.date || r.cells[0].things.length || !/^\W*(?:due|deadline)\b/i.test(r.raw))
                return;
            const before = rows.slice(Math.max(0, i - 4), i), start = before.findLastIndex((q) => q.skip || q.date) + 1;
            const names = before.slice(start).filter((q, n, all) => !q.isTable && q.raw.split(/\s+/).length < 14 && (!q.isProse || (n === all.length - 1 && q.cells[0].things.length > 0)));
            const name = names.findLast((q) => q.isName) ?? names.find((q) => q.cells[0].things.length) ?? names[0];
            if (!name)
                return;
            name.date = r.date;
            name.dueLine = r;
            r.date = null;
            r.skip = true;
        });
    }
    /** A table with a name column and a Due column: the whole name is the title, even if it's "Gantt chart". */
    function readNamedRow(r, quote) {
        const due = r.cells.find((c) => c.column.role === "due");
        if (!due?.hits.length || due.things.length)
            return false;
        const hit = due.hits.find((h) => /\bdue\b/i.test(due.text.slice(0, h.at))) ?? due.hits[0];
        const counter = r.cells.find((c) => c.column.noun && c !== due && /^#?\d{1,2}$/.test(c.text));
        if (counter) { // a column called "Project" that just says "1"
            const about = r.cells.find((c) => c !== due && c !== counter && c.column.role !== "assigned" && !c.hits.length && /^[a-z][^\t]{3,40}$/i.test(c.text) && !/\d/.test(c.text));
            add({ title: `${tidyTitle(singular(counter.column.noun))} ${counter.text.replace("#", "")}${about ? `: ${about.text}` : ""}`, hit, thing: null, cue: true, quote });
            return true;
        }
        const usable = r.cells.filter((c) => c !== due && /[a-z]{2}/i.test(c.text) && !c.hits.length && c.column.role !== "assigned" && c.column.role !== "week");
        const name = usable.find((c) => c.column.role === "work") ?? usable[0];
        if (!name || name.things.length > 1 || name.text.length > 70)
            return false;
        add({ title: plainName(name.text), hit, thing: name.things[0] ?? null, cue: true, quote });
        return true;
    }
    /** "Case brief #1" beside "January 29th", under a heading like "Key dates". */
    function readKeyDate(r, quote) {
        const [name, ...rest] = r.cells.filter((c) => c.text), dated = rest.filter((c) => c.hits.length);
        if (!KEY_DATES.test(section) || r.cells.some((c) => c.column.role) || !name || name.hits.length || dated.length !== 1)
            return false;
        const isDateOnly = !/[a-z]{3}/i.test(dated[0].masked.replace(/\([^)]*\)/g, "")), isPlain = !name.things.length || TALK_AFTER.test(name.masked.slice(name.things[0].end));
        if (!isDateOnly || !isPlain || !/[a-z]{3}/i.test(name.text) || name.text.split(/\s+/).length > 8 || DAY_OFF.test(name.text) || FINISHED.test(name.text))
            return false;
        add({ title: plainName(name.text), hit: dated[0].hits[0], thing: null, cue: true, quote });
        return true;
    }
    /** "Wed 1/20: Topic: sorting. Due in Canvas: Quiz 2, Homework 1" */
    function readDueLists(r, quote) {
        const names = r.date && !r.date.from && leadsWithDate(r) ? dueLists(r.raw) : [];
        for (const name of names) {
            const own = findDates(name, rules)[0], title = plainName(own ? withoutDue(name.replace(/\(\s*(?=due\b)/i, "")) : name);
            add({ title, hit: own ?? r.date, thing: null, cue: true, quote });
        }
        return names.length > 0;
    }
    // ---------- one cell or sentence ----------
    function readCell(cell, r, nearby, borrowed, quote) {
        const { text: words, masked, column } = cell, example = /\b(?:for\s+(?:example|instance)|e\.g\.)[^.;)]*/i.exec(masked);
        const hits = cell.hits.filter((h) => !example || h.at < example.index || h.at >= example.index + example[0].length); // "(for example, a quiz in week 4)"
        const isDatedExam = hits.length > 0 && cell.things.some((t) => t.kind === "exam");
        if (column.role === "assigned" ? !DUE.test(words) && !isDatedExam : NOT_ABOUT_WORK.test(words) && (!DUE.test(words) || /^\W*(?:for|e\.g\.)/i.test(words)))
            return;
        if (borrowed && !hits.length && LATER.test(words))
            nearby = null; // "Final exam (date TBD)" under another week
        // A column called "HW Due" that just says "3".
        if (column.noun && !cell.things.length && /^#?\d{1,2}(?:\s*(?:,|&|and)\s*#?\d{1,2})*$/.test(words)) {
            for (const n of words.match(/\d+/g))
                if (nearby)
                    add({ title: `${singular(column.noun)} ${n}`, hit: nearby, thing: null, cue: column.role === "due", viaRow: true, borrowed, quote, column });
            return;
        }
        const isTalk = (t, next) => {
            const before = masked.slice(0, t.at).replace(/\bpre\s*[-/]\s*post\s*$/i, ""), after = masked.slice(t.end, next);
            const later = hits.filter((h) => h.at >= t.end && h.at < next);
            if (/^\W*(?:is\s+)?(?:available|open)\b/i.test(after) && (later.length > 1 || later[0]?.from))
                return NEVER.test(before); // open from one date to another
            if (column.isMixed && /^assignments?$/i.test(t.text) && /^\s*due\s*:/i.test(after))
                return true; // a label, not a name
            return NEVER.test(before) || FOR.test(before) || TALK_BEFORE.test(before) || (TALK_AFTER.test(after) && !/\bdue\b[^\u0001]{0,12}\u0001/i.test(after));
        };
        const inBrackets = (t) => masked.lastIndexOf("(", t.at) > masked.lastIndexOf(")", t.at) && masked.indexOf(")", t.end) > 0;
        // Where a table has a Due column, the topics beside it only say what class is about. An exam is still an exam.
        const isTopic = (t) => column.role === "topic" && r.hasDue && !DUE.test(words) && !/^(?:exam|quiz)$/.test(t.kind) && !/presentation/i.test(t.text);
        const real = cell.things.filter((t, i) => !(isTopic(t) && (t.kind === "lab" || !/[ \d]/.test(t.text))) && !isTalk(t, cell.things[i + 1]?.at ?? words.length));
        let things = real.some((t) => !inBrackets(t)) ? real.filter((t) => !inBrackets(t)) : real; // "(same room as Exam 1)" is an aside
        const isFinal = things.length === 1 && things[0].kind === "exam" && cell.things.some((t) => t !== things[0] && inBrackets(t) && identify(t.text).type === "final");
        // "Final project: proposal due Feb 5, report due Apr 20" gives dates for the pieces, not for the project.
        const isWhole = things.length > 1 && /^\s*(?:\([^)]*\))?\s*:[^\u0001]*$/.test(masked.slice(things[0].end, things[1].at));
        const isPiece = (t) => /^(?:project|lab|other)$/.test(t.kind) && !/\d/.test(t.text) && !things[0].text.toLowerCase().includes(t.text.toLowerCase());
        const whole = isWhole && things.slice(1).every(isPiece) ? titleOf(masked.slice(0, things[0].end), column.role !== null, things[0], 0, things[0].end) : "";
        if (whole || (isWhole && isGeneral(things[0])))
            things = things.slice(1);
        // "By 10 PM on the date listed: PS1, January 22; PS2, February 5"
        const clocks = hits.length > 1 && hits.slice(1).every((h) => !h.time) ? findTimes(words) : [];
        if (clocks.length === 1 && clocks[0].at <= hits[0].at && /\b(?:due|submit(?:ted)?|turn(?:ed)?\s+in|upload(?:ed)?|closes?)\b[^.]*\b(?:by|before|at|until)\s*$/i.test(words.slice(0, clocks[0].at)))
            for (const h of hits)
                h.time = clocks[0].time;
        // "Due on Fridays: 1/22, 2/5 and 2/19" is three times, not every week.
        const isListed = hits.length > 1 && !EXCEPT.test(words.slice(0, hits.at(-2).at)) && (/:[^:]*$/.test(words.slice(0, hits[0].at)) || /^[\u0001\s,;&]+$/.test(masked.slice(hits.at(-2).at, hits.at(-1).end).replace(/\band\b/g, "")));
        const isQuiz = things.some((t) => t.kind === "quiz"), isHandout = (e) => !isQuiz && NOT_THIS_DATE.test(words.slice(0, e.index));
        const later = /\b(one|two|three|\d)\s+weeks?\s+(?:later|after)\b/i.exec(words)?.[1]; // "posted on Mondays and due one week later"
        const everies = isListed ? [] : [...words.matchAll(new RegExp(EVERY, "gi"))].filter((e) => (later || !isHandout(e)) && (!e[3] || things.some(isGeneral)));
        if (everies.length && (DUE.test(words) || isQuiz)) {
            everies.forEach((every, i) => {
                const skip = later && isHandout(every) ? ["", "one", "two", "three"].indexOf(later.toLowerCase()) : /\b(?:following|next)\b/i.test(every[0]) ? 1 : 0;
                addRepeat(cell, (everies.length > 1 && things.filter((t) => t.end <= every.index).at(-1)) || (things[0] ?? null), every, words.slice(i ? every.index : 0, everies[i + 1]?.index), quote, skip < 0 ? +later : skip);
            });
            return;
        }
        // Whatever the Due column names is work, even if it's "Gantt chart".
        const unusual = column.role !== "due" || column.isMixed || !nearby || hits.length || (cell.things.length && !things.length && FINISHED.test(words)) ? []
            : words.split(/(?<=[;•])/).filter((s) => !DAY_OFF.test(s)).join("").split(things.length ? /[;•]\s*/ : /[;,•]\s*/).filter((s) => (column.noun && JUST_A_LABEL.test(s)) || (/[a-z]{3}/i.test(s) && s.split(/\s+/).length < 9 && !NOTHING.test(s) && !/^\W*review\b/i.test(s) && !(things.length && findThings(s).length)));
        const addUnusual = () => {
            for (const [i, s] of unusual.entries()) {
                if (/^(?:changes|corrections|edits|revisions?)\s*(?:\([^)]*\))?$/i.test(s) && i)
                    continue; // goes with the one before it
                const next = unusual[i + 1], more = next && /^(?:changes|corrections|edits|revisions?)\s*(?:\([^)]*\))?$/i.test(next) ? `: ${next.toLowerCase()}` : "";
                const title = plainName(nameLabel(withoutDue(s), column.noun)) + more, hit = onDayNamed(s, nearby);
                add({ title, hit: { ...hit, time: hit.time ?? findTimes(s)[0]?.time ?? null }, thing: null, cue: true, viaRow: true, borrowed, quote, column });
            }
        };
        if (unusual.length && !things.length) {
            addUnusual();
            return;
        }
        // "Instruction set due"
        const due = !cell.things.length && !hits.length && nearby ? /^\W*([a-z](?:[^.;:]|\.(?=\s?[#\d])){2,45}?)\s+(?:(?:is|are)\s+)?due\W*$/i.exec(words)?.[1] : undefined;
        if (due) {
            add({ title: plainName(nameLabel(due, null)), hit: nearby, thing: null, cue: true, viaRow: true, borrowed, quote, column });
            return;
        }
        const nth = r.isTable ? [] : readNth(cell, quote);
        if (!things.length && cell.things.length)
            lastThing = cell.things.at(-1); // "I've posted HW 4. It's due Wednesday."
        if (!things.length) {
            if (!nth.length && !(cell.things.length && !r.isProse) && !(r.isTable && r.cells.some((c) => c.things.length)))
                readUnnamed(cell, r, quote);
            return;
        }
        const lead = (h) => words.slice(Math.max(0, h.at - 30), h.at);
        things.forEach((thing, i) => {
            // The stretch of text that belongs to this piece of work.
            const start = i ? cutBetween(masked, things[i - 1].end, thing.at) : 0;
            const end = i < things.length - 1 ? cutBetween(masked, thing.end, things[i + 1].at) : words.length;
            const mine = hits.filter((h) => h.at >= start && h.at < end), part = words.slice(start, end);
            const isTest = thing.kind === "exam" || thing.kind === "quiz";
            const usable = mine.filter((h) => !nth.includes(h) && (!NOT_THIS_DATE.test(lead(h)) || (h.from && /\b(?:from|available|opens?)\s*$/i.test(lead(h))) || (isTest && /\b(?:given|starts?|begins?)\s+(?:on\s+)?$/i.test(lead(h)))));
            lastThing = thing;
            const after = usable.filter((h) => h.at > thing.at);
            const owed = (h) => DUE.test(words.slice(thing.end, Math.max(thing.end, h.at))) || THIS_DATE.test(lead(h));
            const cue = r.dueLine !== null || column.role === "due" || DUE.test(part) || usable.some(owed) || (things.length > 1 && (/^\W*due\b|\b(?:are|both|all)\s+due\b/i.test(words) || (/:\s*$/.test(masked.slice(0, things[0].at)) && DUE.test(masked.slice(0, things[0].at)))));
            if (!hits.length && !nearby && cue && !LATER.test(words)) { // "All homework is due by 11:59 PM", "Homework is due Friday in the week shown"
                const rule = words.slice(Math.max(0, words.search(DUE))), day = /\b(?:following|next|after|before)\b/i.test(rule) ? null : DAY_NAME.exec(rule);
                noteUsual(thing.text, dueTime(words), day ? dayNumber(day[1]) : undefined);
                noteUndated(thing, words, quote);
                return;
            }
            const isList = after.length > 1 && /^[\u0001\s,;&]+$/.test(masked.slice(after[0].at, after.at(-1).end).replace(/\band\b/g, ""));
            if (after.length > 1 && (thing.many || (isList && !/\d/.test(thing.text) && (thing.kind === "homework" || (/s$/i.test(thing.text) && DUE.test(part)))))) {
                const name = tidyTitle(singular(thing.text)), time = after.find((h) => h.time)?.time ?? null;
                after.forEach((hit, n) => add({ title: `${name} ${n + 1}`, hit: { ...hit, time: hit.time ?? time }, thing, cue: true, quote }));
                return;
            }
            // "initial post due Wednesday; replies due Sunday", "post by Thursday, reply by Sunday"
            const dues = after.filter((h) => /\b(?:due|by)\b[^;.]{0,12}$/i.test(lead(h)));
            for (const [n, h] of dues.entries()) {
                const part = n ? tidyTitle(masked.slice(dues[n - 1].end, h.at).replace(/\b(?:due|by)\b.*$/i, "").replace(/^\W*(?:and|with|the)\b/i, "")) : "";
                if (part && part.split(" ").length < 4)
                    add({ title: `${tidyTitle(thing.text)}: ${part.toLowerCase()}`, hit: h, thing: null, cue: true, quote });
            }
            const own = (isTest ? after[0] : after.find(owed) ?? after[0]) ?? usable[0]
                ?? (mine.length ? undefined : hits.find((h) => h.at > thing.at && !NOT_THIS_DATE.test(lead(h)) && things.length > 1 && !(thing.kind === "exam" && r.isTable && nearby && /[;.•]/.test(masked.slice(thing.end, h.at))))
                    ?? hits.findLast((h) => h.end <= thing.at && /^\s*:/.test(words.slice(h.end)))); // "May 1: Exam 3 + make-up exam"
            const hit = own ?? (mine.some((h) => !inPassing.has(h)) || !nearby ? null : mine.length ? nearby : onDayNamed(part, nearby)); // "Exam 1 (opens Thursday)" is due when the rest is
            const from = masked.lastIndexOf(";", thing.at) + 1, to = masked.indexOf(";", thing.end), entry = masked.slice(from, to < 0 ? masked.length : to);
            let title = (column.role === "due" && cell.things.filter((t) => t.at >= from && t.end <= from + entry.length).length === 1 && wholeEntry(entry, thing, from)) || titleOf(masked, column.role !== null, thing, start, end);
            const lab = /^(?:reports?|write-?ups?|memos?|notebooks?|worksheets?)$/i.test(thing.text) ? r.cells.flatMap((c) => c.things).find((t) => t.kind === "lab" && /^lab\D*\d/i.test(t.text)) : null;
            if (whole)
                title = `${whole}: ${title.toLowerCase()}`;
            else if (lab)
                title = `${lab.text} ${singular(thing.text).toLowerCase()}`; // "Lab 1: Safety and meters, report due 1/20"
            else if (VAGUE.test(title) && section && !PLAIN_HEADING.test(section) && (r.isProse || isNamed || findThings(section).length))
                title = `${section}: ${title.toLowerCase()}`;
            if (!hit) {
                const isLater = r.isProse ? LATER.test(words.slice(thing.at)) : r.cells.some((c) => LATER.test(c.text));
                if (r.isProse && /^\W*(?:if|unless|when)\b/i.test(words))
                    return; // "If you miss an exam, you can take the final in finals week"
                const isOptional = /\boptional\b[^.;,]{0,20}$/i.test(masked.slice(0, thing.at));
                if (isLater && !(thing.kind === "homework" && isGeneral(thing)))
                    push({ title, kind: thing.kind, due: null, sure: !isOptional, checks: isOptional ? [OPTIONAL_CHECK] : [], quote });
                else if (!isLater)
                    noteUndated(thing, r.isTable ? r.raw : words, quote);
                return;
            }
            // "due at 5 PM" under a date heading, or "5/5 Final exam, 12:30 PM"
            const clock = hit.time || (own && own.at > thing.at) ? null : findTimes(part)[0] ?? null;
            const dateCell = r.cells.findIndex((c) => c.hits.some((h) => h.day === hit.day && h.from === hit.from)), dateRole = r.cells[dateCell]?.column.role;
            const isWindow = !own && dateCell > r.cells.indexOf(cell) && dateRole !== "week" && dateRole !== "date"; // "Exam 1 | Feb 8 - Feb 10"
            add({ title, hit: clock ? { ...hit, time: clock.time, note: clock.note ?? hit.note } : hit, thing, cue, viaRow: !own && !isWindow, borrowed: borrowed && !own, quote, column, isTopic: isTopic(thing), moved: isEmail && /\bfrom\s*$/i.test(lead(hit)) });
            if (isFinal && found.length)
                alsoFinal.push(found.find((f) => sameThing(f, { title, due: hit.day })) ?? found.at(-1));
        });
        addUnusual();
        if (r.isProse)
            readDue(cell, quote);
    }
    /** Things with unusual names, in a sentence that says when they're due. */
    function readDue(cell, quote) {
        const clauses = [...cell.masked.matchAll(IS_DUE)].filter((m) => !findThings(m[1]).length);
        for (const m of clauses) {
            const hit = cell.hits.find((h) => h.at === m.index + m[0].length);
            if (hit && !usedDays.has(hit.day))
                add({ title: plainName(m[1]), hit, thing: null, cue: true, quote });
        }
    }
    /** "The first is due February 5, the second March 5": numbered copies of whatever was just named. */
    function readNth(cell, quote) {
        const used = [];
        for (const m of cell.masked.matchAll(/\b(first|second|third|fourth|fifth|sixth)\s+(?:one\s+)?(?:(?:is|are|will\s+be)\s+)?(?:due\s+)?(?:(?:on|by)\s+)?(?=\u0001)/gi)) {
            const base = cell.things.filter((t) => t.end <= m.index).at(-1) ?? lastThing, hit = cell.hits.find((h) => h.at === m.index + m[0].length);
            if (!base || !hit)
                continue;
            const name = tidyTitle(singular(base.text.replace(/^(?:first|second|third|fourth|fifth)\s+/i, "").replace(/\s*#?\d+$/, "")));
            add({ title: `${name} ${["first", "second", "third", "fourth", "fifth", "sixth"].indexOf(m[1].toLowerCase()) + 1}`, hit, thing: base, cue: true, quote });
            used.push(hit);
        }
        return used;
    }
    /** "Due Thursday" in a row that only gives the week, or only gives Monday's date. */
    function onDayNamed(words, near) {
        const m = DAY_NAME.exec(words);
        if (!m)
            return near;
        const target = dayNumber(m[1]);
        if (near.from && daysBetween(near.from, near.day) < 8)
            return { ...near, day: dayInWeek(near, target), from: undefined, week: undefined, wrongWeekday: false };
        if (near.from || weekday(near.day) === target)
            return near;
        return { ...near, day: addDays(near.day, (target - weekday(near.day) + 7) % 7), wrongWeekday: false, note: `It says ${WEEKDAYS[target]} next to ${sayShort(near.day)}, so this is the ${WEEKDAYS[target]} after.` };
    }
    /** No work was recognised, but the line says something is due. */
    function readUnnamed(cell, r, quote) {
        const hit = cell.hits.find((h) => !NOT_THIS_DATE.test(cell.text.slice(Math.max(0, h.at - 24), h.at)));
        const { masked } = cell;
        if (!hit) {
            if (cell.hits.length)
                return;
            // "Programs are due at 11:59 PM"
            const word = /^\W*(?:(?:all|the|your)\s+)*([a-z]{3,}?)s?\s+(?:is|are|must\s+be|should\s+be)\s+(?:due|submitted|turned\s+in)\b/i.exec(masked)?.[1];
            if (word)
                noteUsual(word.toLowerCase(), dueTime(masked));
            if (/\b(?:everything|all\s+(?:work|deliverables|files|items|submissions|written\s+work))\b/i.test(masked) && DUE.test(masked))
                noteUsual("everything", dueTime(masked));
            if (!r.cells.some((c) => c.hits.length))
                noteUndated(null, cell.text, quote);
            return;
        }
        const name = (title) => add({ title: plainName(title), hit, thing: null, cue: true, quote });
        // "Scripts are due March 24 and the episode is due April 21"
        if ([...masked.matchAll(IS_DUE)].length > 1) {
            readDue(cell, quote);
            return;
        }
        // "Objectives close on Sundays: Objective 1 on Jan 24, Objective 2 on Feb 7"
        const numbered = [...masked.matchAll(/\b([A-Z][a-z]{2,})\s+#?(\d{1,2})[\s,:–—-]*(?:(?:is\s+)?(?:due|on|by)\s+)*(?=\u0001)/g)];
        if (numbered.length > 1 && numbered.every((m) => m[1] === numbered[0][1]) && /\b(?:due|closes?|deadlines?|submit(?:ted)?|completed?)\b/i.test(masked)) {
            for (const m of numbered)
                add({ title: `${m[1]} ${m[2]}`, hit: cell.hits.find((h) => h.at === m.index + m[0].length), thing: null, cue: true, quote });
            return;
        }
        // "Tentative due dates are January 27, February 10, and April 14"
        const listed = cell.hits.filter((h) => h.at >= hit.at);
        if (listed.length > 1 && DUE.test(cell.text) && /^[\u0001\s,;&]+$/.test(masked.slice(hit.at, listed.at(-1).end).replace(/\band\b/g, ""))) {
            const said = tidyTitle(masked.slice(0, masked.search(DUE))), base = said && said.split(" ").length < 4 && !/^(?:tentative|these|those|important|other|all|the|they)\b/i.test(said) ? said : lastThing?.text ?? section;
            if (base)
                listed.forEach((h, n) => add({ title: `${tidyTitle(singular(base).replace(/^(?:your|the)\s+/i, ""))} ${n + 1}`, hit: h, thing: null, cue: true, quote }));
            return;
        }
        // "Part 1 (free vibration): Feb 26" under the heading "MATLAB project"
        const piece = /^\W*((?:part|phase|stage|step|checkpoint|section)\s+(?:\d{1,2}|[ivx]+|[a-e])\b[^\u0001:–]{0,40})/i.exec(masked)?.[1];
        if (piece && !r.isTable && section && findThings(section).length && !PLAIN_HEADING.test(section))
            return name(`${section}: ${piece[0].toLowerCase()}${piece.slice(1).trim()}`);
        const wanted = /\bdeadline\s+for\s+(?:(?:the|your|an?)\s+)?([a-z][\w' -]{2,40}?)\s*(?:\bis\b|\bon\b|[:–—-]|\u0001)/i.exec(masked)?.[1];
        if (wanted)
            return name(wanted);
        const slot = /\bsign\s+up\s+for\s+(?:an?\s+|your\s+)?([\w' -]{3,30}?)\s+(?:by|before|no\s+later)/i.exec(masked)?.[1];
        if (slot)
            return name(`Sign up for ${/^slot|time/i.test(slot) ? "a " : ""}${slot}`);
        const asked = /\b(?:submit|turn\s+in|hand\s+in|send\s+(?:me|us)|upload|complete|fill\s+out|sign|return|bring|finish)\s+(?:in\s+)?(?:(?:your|the|an?|this|that|all|me|us)\s+)*([a-z][\w' -]{1,45}?)\s*(?:\b(?:by|before|no\s+later\s+than|due|on|to|via)\b|\u0001)/i.exec(masked)?.[1].trim();
        if (asked && JUST_A_FILE.test(asked))
            return section && !PLAIN_HEADING.test(section) ? name(section) : undefined;
        if (asked && asked.split(" ").length < 7)
            return name(tidyTitle(asked));
        const passive = /^(?:.*?[,;]\s*)?(?:(?:also|and|the|your|all|our)[\s,]+)*([a-z][^,;\u0001]{2,45}?)\s+(?:must|should|needs?\s+to|has\s+to|have\s+to|(?:is|are)\s+to)\s+be\s+(?:[a-z]+\s+){1,3}?(?:by|before|no\s+later\s+than|on)\b/i.exec(masked)?.[1];
        if (passive && passive.split(" ").length < 7)
            return name(tidyTitle(passive));
        if (!DUE.test(cell.text))
            return;
        const before = tidyTitle(masked.slice(0, masked.search(DUE)).replace(/\u0001+/g, " ").replace(/\b(?:must|should|needs?\s+to|can|may|will)\s+be\s*$/i, ""));
        if (before && before.split(" ").length < 7 && !/^(?:it|they|this|that|all|new|everything|payment|tuition|now|if|please|you|i)\b/i.test(before))
            return name(before);
        if (lastThing && (isEmail || !r.isTable) && /\b(?:it|new)\b/i.test(cell.text))
            add({ title: tidyTitle(lastThing.text), hit, thing: lastThing, cue: true, quote });
    }
    /** "due every Friday" */
    function addRepeat(cell, thing, every, part, quote, skipWeeks) {
        const target = dayNumber(every[1] ?? every[2] ?? every[3]);
        const title = tidyTitle(thing ? singular(thing.text) : cell.masked.slice(0, Math.max(0, cell.masked.search(DUE))));
        if (!title || title.split(" ").length > 6)
            return;
        if (/^(?:they|it|these|this|those|all)\b/i.test(title)) {
            unused.push({ day: null, quote, aside: false });
            return;
        }
        const time = findTimes(part)[0];
        if (thing)
            noteUsual(thing.text, time?.time, target);
        const term = rules.term ?? { start: on.today, end: addDays(on.today, 105) }, repeat = [];
        const from = [addDays(mondayOf(term.start), 7 * skipWeeks), term.start, on.today, cell.hits[0]?.day ?? ""].sort().at(-1); // "starting January 14"
        for (let d = from; d <= term.end; d = addDays(d, 1))
            if (weekday(d) === target)
                repeat.push(when(d, time?.time));
        for (const h of cell.hits)
            usedDays.add(h.day);
        if (repeat.length)
            push({ title, kind: thing?.kind ?? kindOf(title), due: repeat[0], sure: true, checks: time?.note ? [time.note] : [], quote, repeat });
    }
    /** "Lab reports are due one week after the lab": worth pointing out, even though there's no date in it. */
    function noteUndated(thing, words, quote) {
        if (tellsWhen(words, thing !== null && happensOn(thing.kind, thing.text)))
            undated.push({ thing, quote });
    }
    function add({ title, hit, thing, cue, quote, viaRow, borrowed, column, isTopic, moved }) {
        const kind = thing?.kind ?? kindOf(title), checks = [];
        const onlyWeek = hit.from && (viaRow || hit.week) ? `It only gives the week (${sayShort(hit.from)} to ${sayShort(hit.day)}), so this is the start of it. Check the exact day.` : "";
        let day = hit.day, sure = true;
        if (onlyWeek) {
            day = hit.from;
            checks.push(onlyWeek);
        }
        else if (hit.from && !moved)
            checks.push(`It gives a range (${sayShort(hit.from)} to ${sayShort(hit.day)}), and this is the last day. Check that's right.`);
        if (hit.wrongWeekday && !hit.from)
            checks.push(`It says ${WEEKDAYS[hit.saysWeekday]}, but ${sayShort(day)} is a ${WEEKDAYS[weekday(day)]}.`);
        if (hit.note)
            checks.push(hit.note);
        if (isTopic) {
            sure = false;
            checks.push(TOPIC_CHECK);
        }
        else if (!cue && !happensOn(kind, title)) {
            if (borrowed)
                sure = false;
            if (kind === "lab" && !/report|write|memo|pre-?lab/i.test(title)) {
                sure = false;
                checks.push(SESSION);
            }
            else {
                checks.push("It doesn't say \"due\", so this could be the day it's assigned.");
                if (kind === "project" && !/\d/.test(title) && title.split(" ").length < 2 && column?.role !== "work")
                    sure = false;
            }
        }
        if (OPTIONAL.test(`${title} ${quote.length < 90 ? quote : ""}`)) {
            sure = false;
            checks.push(OPTIONAL_CHECK);
        }
        if (borrowed)
            checks.push("The date comes from the line above.");
        if (on.term && !on.year && rules.term === on.term && (day < addDays(on.term.start, -14) || day > addDays(on.term.end, 14)))
            checks.push(OUTSIDE);
        usedDays.add(hit.day).add(day);
        if (hit.isCounted)
            weekOne = weeks.first;
        const item = { title, kind, due: when(day, hit.time), sure, checks, quote: `${quoteStart}${quote}${quoteEnd}` };
        if (onlyWeek && daysBetween(day, hit.day) < 8)
            weekOnly.set(item, { monday: mondayOf(day), check: onlyWeek });
        if (weekNumber)
            weekOf.set(item, weekNumber);
        if (hit.from && thing && /^finals$/i.test(thing.text))
            finalsWeek.push(item);
        else
            push(item);
    }
    function push(item) {
        if (!item.title)
            return;
        const isSession = (f) => f.checks.includes(SESSION) || f.checks.includes(TOPIC_CHECK);
        const inWeek = (f, g) => { const w = weekOnly.get(f); return w !== undefined && mondayOf(dayOf(g.due)) === w.monday; };
        const twin = found.find((f) => !f.repeat && !item.repeat && isSession(f) === isSession(item) && sameThing(f, item) && (!f.due || !item.due || dayOf(f.due) === dayOf(item.due) || inWeek(f, item) || inWeek(item, f)));
        if (!twin) {
            found.push(item);
            return;
        }
        if (twin.due && item.due && weekOnly.has(twin) !== weekOnly.has(item)) { // one only gives the week, and the other gives the day
            const { due, checks, quote } = weekOnly.has(twin) ? item : twin;
            weekOnly.delete(twin);
            Object.assign(twin, { due, checks, quote, sure: twin.sure || item.sure });
            return;
        }
        // Mentioned twice. Keep the best of both.
        const vague = (c) => /doesn't say "due"|line above/.test(c), isClearer = twin.checks.some(vague) && !item.checks.some(vague);
        if (!twin.due || (item.due && !timeOf(twin.due) && timeOf(item.due))) {
            twin.due = item.due ?? twin.due;
            twin.quote = item.quote;
        }
        else if (isClearer)
            twin.quote = item.quote;
        if (!/\d/.test(twin.title) && (isClearer || /\d/.test(item.title)))
            twin.title = item.title;
        twin.checks = [...new Set([...twin.checks, ...item.checks])].filter((c) => !vague(c) || (twin.checks.includes(c) && item.checks.includes(c)));
        twin.sure ||= item.sure;
    }
    // ---------- finishing touches ----------
    // "May 3-7: Finals" on the school's calendar only counts if nothing better turned up.
    if (!found.some((f) => identify(f.title).type === "final"))
        for (const f of finalsWeek.slice(0, 1))
            push(f);
    // "The homework on chapter 1 is due Tuesday of week 2" says nothing new if it's due every Tuesday.
    const isSameFinal = (f) => identify(f.title).type === "final" && alsoFinal.some((g) => g !== f && g.due && (!f.due || weekOnly.has(f) || dayOf(f.due) === dayOf(g.due)));
    // But a full list of dates knows better than the rule: it leaves out the breaks.
    const isCovered = (f) => !f.repeat && !/\d/.test(f.title) && found.some((g) => g.repeat?.some((d) => f.due && dayOf(d) === dayOf(f.due)) && g.title === f.title && found.filter((x) => !x.repeat && x.title === f.title).length < g.repeat.length / 2);
    // "Exams and quizzes will be announced", when the exams have dates
    const saysNothing = (f) => !f.due && !f.repeat && /^(?:exam|quiz)$/i.test(f.title) && (f.kind === "quiz" || found.some((g) => g.due && g.kind === "exam" && identify(g.title).type !== "final"));
    // What class is about, when another line says when it's due
    const isRepeated = (f) => f.checks.includes(TOPIC_CHECK) && found.some((g) => g !== f && !g.checks.includes(TOPIC_CHECK) && sameThing(f, g));
    for (const f of found)
        if (!f.repeat && f.due && /\bfirst\b/i.test(f.quote)) { // "The first one is due January 29"
            const g = found.find((g) => g.repeat && g.title === f.title), rest = g?.repeat.filter((d) => dayOf(d) >= dayOf(f.due));
            if (g && rest?.length && dayOf(rest[0]) === dayOf(f.due))
                Object.assign(g, { repeat: rest, due: rest[0] });
        }
    found.splice(0, found.length, ...found.filter((f) => !isCovered(f) && !isSameFinal(f) && !isRepeated(f) && !saysNothing(f)));
    // The same name three times or more is something that comes back, not one thing with three dates.
    const sameName = (f) => found.filter((g) => !g.repeat && g.due && g.title.toLowerCase() === f.title.toLowerCase());
    const series = new Set(found.filter((f) => !f.repeat && f.due && !/\d/.test(f.title) && (sameName(f).length > 2 || (sameName(f).length > 1 && !/^(?:exam|project)$/.test(f.kind) && sameName(f).every((g) => weekOf.has(g))))));
    for (const f of found) {
        const said = usualFor(f), week = weekOnly.get(f);
        if (week && said.weekday !== undefined) {
            f.due = when(addDays(week.monday, (said.weekday + 6) % 7), timeOf(f.due));
            f.checks = f.checks.map((c) => (c === week.check ? `It only gives the week. Another line says this kind of work is due on a ${WEEKDAYS[said.weekday]}.` : c));
        }
        // Labs with a rule for when they're due are something to hand in.
        if (said.type === "lab" && f.checks.includes(SESSION)) {
            f.sure = true;
            f.checks = f.checks.filter((c) => c !== SESSION);
        }
        if (said.time && f.sure && f.due && !timeOf(f.due) && !f.repeat && !IN_CLASS.test(f.quote))
            f.due = when(f.due, said.time);
        const other = f.sure && !f.repeat && f.due && !series.has(f) ? found.find((g) => g !== f && g.sure && !g.repeat && g.due && dayOf(g.due) !== dayOf(f.due) && sameThing(f, g)) : null;
        if (other)
            f.checks.push(`It also gives ${sayShort(dayOf(other.due))} for this.`);
        if (other && f.checks.includes(OUTSIDE) && !other.checks.includes(OUTSIDE))
            f.sure = false; // left over from another term
        if (f.repeat && found.filter((g) => !g.repeat && g.kind === f.kind && isAlike(f.title, g.title)).length > 1) {
            f.sure = false;
            f.checks.push("Separate dates were found too, so adding this could double up.");
        }
    }
    for (const f of series)
        if (weekOf.has(f))
            f.title = `Week ${weekOf.get(f)} ${/^[A-Z][a-z]+(?:$| [a-z])/.test(f.title) ? f.title[0].toLowerCase() + f.title.slice(1) : f.title}`;
    for (const { thing, quote } of undated) {
        // Not if the dates turned up somewhere else, like "Homework is due at the start of class" above a list of homework.
        const type = thing && identify(thing.text).type;
        if (!thing || !found.some((f) => f.due && (isGeneral(thing) ? identify(f.title).type === type : sameThing(f, { title: thing.text, due: null }))))
            unused.push({ day: null, quote, aside: false });
    }
    found.sort((a, b) => sortKey(a.due).localeCompare(sortKey(b.due)));
    let warning;
    if (written && on.term && !on.year && !overlap(written, on.term))
        warning = rules.term === on.term
            ? `This syllabus says ${written.name}, but its dates fit your current term, so that's how they were read. Check a few of them.`
            : `This syllabus says ${written.name}, which isn't your current term. If it was reused, check every date.`;
    const reused = !isEmail && !warning && yearByWeekdays(allHits);
    if (reused)
        warning = `The weekdays in this syllabus fit ${reused.year}, not ${reused.not}. It may be an old one, so check every date.`;
    const seen = new Set(), listed = unused.filter((u) => !seen.has(u.day + u.quote) && seen.add(u.day + u.quote)).sort((a, b) => (a.day ?? "9").localeCompare(b.day ?? "9"));
    return { found, unused: listed, weights: isEmail ? [] : findWeights(studied.flat().map((r) => (r.isTable ? r.cells.map((c) => c.masked.replace(/\u0001+/g, " ")).join("\t") : r.raw))), warning, weekOne };
}
/** Could one be a shorter name for the other? "Reading quiz" and "Quiz 3" could. "Reading responses" and "HW 3" couldn't. */
function isAlike(a, b) {
    const nameless = (s) => !findThings(s).length;
    if (nameless(a) || nameless(b))
        return detailsOf(a).some((w) => detailsOf(b).includes(w));
    const [x, y] = [detailsOf(a), detailsOf(b)];
    return x.every((w) => y.includes(w)) || y.every((w) => x.includes(w));
}
const dayNumber = (word) => ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].indexOf(word.slice(0, 3).toLowerCase());
/** A short line on its own that names what comes next. */
const isHeading = (r) => !r.isTable && !r.isProse && !r.cells[0].hits.length && !DUE.test(r.raw) && r.raw.split(/\s+/).length < 9 && !/^•|[.;,]$/.test(r.raw);
/** "Jan 25: moments, HW 2" and not "HW 2: Jan 25". */
const leadsWithDate = (r) => r.isTable || (r.date !== null && (r.date.at < 14 || r.date.at <= (WEEK_TITLE.exec(r.raw)?.[0].length ?? 0)) && !r.cells[0].things.some((t) => t.at < r.date.at));
/** These happen on their date, so nobody writes "due" next to it. */
const happensOn = (kind, title) => kind === "exam" || kind === "quiz" || /presentation|demo|evaluation|design review|milestone|deliverable/i.test(title);
/** In "Exams open at 8 AM and close at 11:59 PM", the second one. */
const dueTime = (text) => (findTimes(text.slice(Math.max(0, text.search(DUE))))[0] ?? findTimes(text)[0])?.time;
/** "Homework" and "Lab reports", but not "HW 3" or "the lab report". */
const isGeneral = (t) => !/\d/.test(t.text) && /s$|^(?:home\s?work|hw)$/i.test(t.text);
/** The date a row is about, with the time from a Time column if there is one. */
function rowDate(cells) {
    const date = pickDate(cells);
    if (!date || date.time || cells.length < 2)
        return date;
    const clock = cells.filter((c) => !c.hits.length).flatMap((c) => { const t = findTimes(c.text); return t.length === 1 && !/[a-z]{3}/i.test(blank(c.text, t)) ? t : []; });
    return clock.length === 1 ? { ...date, time: clock[0].time } : date;
}
/** In the Due column, else the Date column, else one that stands before or apart from the work. */
function pickDate(cells) {
    if (cells.length === 1 && /^\W*(?:available|opens?|starts?|ends?|closes?)\b/i.test(cells[0].text))
        return null;
    const usable = cells.filter((c) => c.column.role !== "assigned");
    /** "Jan 11, 13, 15" in a date column covers all three days. */
    const span = (c) => {
        const [first] = c.hits, last = c.hits.at(-1);
        if (c.column.role === "week" && !first.from)
            return { ...first, from: first.day, day: addDays(first.day, 4) };
        return c.hits.length > 1 && !/[a-z]/i.test(c.masked) && last.day > first.day ? { ...first, from: first.from ?? first.day, day: last.day, wrongWeekday: false } : first;
    };
    for (const role of ["due", "date", "week"]) {
        const c = usable.find((u) => u.column.role === role && u.hits.length);
        if (c)
            return span(c);
    }
    for (const c of usable) {
        const first = c.hits.find((h) => !NOT_THIS_DATE.test(c.text.slice(Math.max(0, h.at - 24), h.at)));
        if (first && (!c.things.length || first.at < c.things[0].at))
            return c.things.length ? first : c.hits[0] === first ? span(c) : first;
    }
    return null;
}
