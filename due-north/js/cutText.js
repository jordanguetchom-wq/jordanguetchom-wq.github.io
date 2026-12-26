// Cuts a document into blocks, rows and cells, and an email down to the part that was written this time.
import { findDates, findTimes } from "./findDates.js";
import { findThings } from "./things.js";
export function clean(text) {
    return text.normalize("NFKC").replace(/\r\n?|[\u2028\u2029\f\v]/g, "\n").replace(/[\u00ad\u200b-\u200d\ufeff]/g, "").replace(/[\uf0b7\uf0a7▪●◦■►➢]/g, "•")
        .replace(/[ \t]*(?:\.[ \t]?){5,}[ \t]*/g, "\t") // "Final exam ........ 30%"
        .replace(/^[ \t]*(?:page\s+\d{1,3}(?:\s*(?:of|\/)\s*\d{1,3})?|\d{1,3}\s+of\s+\d{1,3})[ \t]*(?:\n|$)/gim, "") // "Page 3 of 7" in the middle of a table
        .replace(/^([ \t]*)(?:(?:assignments?|homework|work)[ \t]+)?due:[ \t]+(?!(?:by|on|at|before|the|(?:sun|mon|tue|wed|thu|fri|sat|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)\b)([a-z][^\n\t]{4,80}?),?[ \t]+(?:due(?:[ \t]+by)?|by)\b/gim, "$1$2 due") // "Assignment due: Chapter 5 post, by Sunday"
        .replace(/^([ \t]*(?:[•*o–-]|\d{1,2}[.)]|[a-z][.)]))[ ]*\t+/gm, "$1 "); // a bullet isn't a table cell
}
const ABBREVIATION = /(?:^|[\s(])(?:Dr|Mr|Ms|Mrs|Prof|No|Ch|Chap|Sec|Fig|vs|approx|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec|Mon|Tues?|Wed|Thurs?|Fri|Sat|Sun|St|Rm|Bldg|e\.g|i\.e|pp?|Vol|Eq|Dept)\.$/i;
const STARTS_WITH_DATE = /^\s*(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+)?(?:\d{1,2}\/\d{1,2}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d)/i;
const A_DATE = /\b(?:\d{1,2}\/\d{1,2}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2})\b/i;
const CALENDAR_WORD = /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|mon|tue|wed|thu|fri|sat|sun)[a-z]*\b/i;
/** Does this line finish what the one above it started? Null if the words alone don't say. */
export function carriesOn(above, line) {
    if (/^(?:[•▪*]|\d{1,2}[.)]\s|[-–]\s)/.test(line) || (STARTS_WITH_DATE.test(line) && /^[^:]{4,24}:\s/.test(line)))
        return false; // "Friday 2/26: Exam 1" is a new entry
    if (/^[a-z(&/]/.test(line) || /(?:[-–—,&:/(]|\b(?:and|or|of|to|for|the|an?|by|on|at|in|with|due|is|are|be)|\b(?:sun|mon|tues?|wed|thur?s?|fri|sat)\.?|^(?:sun|mon|tues|wednes|thurs|fri|satur)day)$/i.test(above))
        return true;
    return STARTS_WITH_DATE.test(line) ? false : null;
}
function sentences(text) {
    const out = [];
    let start = 0;
    for (const m of text.matchAll(/[.!?]\s+(?=[A-Z0-9"“(•])/g)) {
        const end = m.index + 1, so = text.slice(start, end), rest = text.slice(m.index + m[0].length);
        if (ABBREVIATION.test(so) || (/\b(?:march|april|may|june|july)\.$/i.test(so) && /^\d/.test(rest)) || /^\s*\d{1,2}\.$/.test(so) || (/[ap]\.m\.$/i.test(so) && CALENDAR_WORD.test(rest)) || /^\d/.test(rest) && /\b\d+\.$/.test(so))
            continue;
        out.push(so);
        start = m.index + m[0].length;
    }
    return [...out, text.slice(start)].map((s) => s.trim()).filter(Boolean);
}
/** The name a list item starts with: a few words and a full stop, but not "Show your work." */
const ITEM_NAME = /^(?:•\s*)?(?:(?:\d{1,2}|[a-z])[.)]\s+)?(?!(?:read|show|submit|see|use|bring|write|complete|no|not|none|please|attend|check|turn|hand|upload|do|don['’]t|late|optional|required|online|individual|group)\b)([A-Z][^.:;,!?•]{2,50})\.$/i;
function nameOf(sentence) {
    const name = ITEM_NAME.exec(sentence)?.[1];
    return name && name.split(" ").length < 7 && !A_DATE.test(name) && !/\b(?:is|are|was|will|must|may|can|has|have|due|you|your|we|i|this|these|it)\b/i.test(name) ? name : null;
}
/** Blocks of rows. Lines that a page margin cut in half are joined again. */
export function toBlocks(text) {
    const blocks = [];
    for (const chunk of text.split(/\n[ \t\u00a0]*\n+/)) {
        const lines = chunk.split("\n").filter((l) => l.trim());
        if (!lines.length)
            continue;
        const widest = Math.max(...lines.map((l) => l.length)), joined = [];
        /** "Reading: Chapter 2" and "Sunday Jan 17: Quiz due" start something new. */
        const isEntry = (line) => /^\s*[A-Z][A-Za-z]*(?: [A-Za-z]+){0,2}:\s/.test(line) || (STARTS_WITH_DATE.test(line) && /^[^:]{4,24}:\s/.test(line));
        for (const [n, line] of lines.entries()) {
            const last = joined.at(-1);
            const cutOff = last !== undefined && !(STARTS_WITH_DATE.test(last) && STARTS_WITH_DATE.test(line)) && !last.includes("\t") && !line.includes("\t") && !/^\s*(?:•|\*|-\s|\d+[.)]\s)/.test(line) && (/(?:\b(?:on|by|at|the|is|are|and|or|of|to|for|before|from|with|an?|in|be|(?:is|are|be)\s+due)|,)\s*$/i.test(last) || /^\s*[a-z]/.test(line)
                || (/(?:sun|mon|tues|wednes|thurs|fri|satur)day$/i.test(last) && (CALENDAR_WORD.test(line) || /^\s*\d/.test(line)))
                || (lines[n - 1].length > 60 && lines[n - 1].length > widest * 0.75 && !isEntry(line) && !/[.:;!?]\s*$/.test(last) && !(A_DATE.test(last) && A_DATE.test(line)) && !findThings(line).some((t) => t.at < 3)));
            // "Fri 1/22 Topic: sorting. Due in Canvas:" and then the list on the next line
            const inList = last !== undefined && STARTS_WITH_DATE.test(last) && !/^\s*(?:•|week\b)/i.test(line) && !STARTS_WITH_DATE.test(line) && !`${last}${line}`.includes("\t")
                && (lines[n - 1].length > 60 || /:\s*$/.test(last)) && (/\bdue\b[^:]{0,14}:/i.test(last) || /^\s*due\b[^:]{0,14}:/i.test(line));
            if (cutOff || inList)
                joined[joined.length - 1] = `${last.trimEnd()} ${line.trim()}`;
            else
                joined.push(line);
        }
        let isTable = false;
        blocks.push(joined.flatMap((line) => {
            const cells = line.replace(/ {4,}/g, "\t").split("\t").map((c) => c.trim()), filled = cells.filter(Boolean).length;
            if (filled > 1)
                isTable = true;
            if (filled > 1 || (isTable && !cells[0] && line.includes("\t")))
                return [{ cells, raw: line }]; // one entry in the last column is still in that column
            return sentences(line.trim()).map((s, i, all) => {
                const name = !i && all.length > 1 ? nameOf(s) : null;
                return name ? { cells: [name], raw: name, isName: true } : { cells: [s], raw: s };
            });
        }));
    }
    return joinNamesToDates(blocks);
}
/** A name on one line and its date on the next, like "Final exam" over "Monday, May 3, 7:30 PM". Put them on one line. */
function joinNamesToDates(blocks) {
    const isDate = (r) => r.cells.length === 1 && STARTS_WITH_DATE.test(r.raw) && !/[a-z]{3}/i.test(r.raw.replace(/\([^)]*\)|\b(?:class)?room\s+\S+/gi, "").replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|mon|tue|wed|thu|fri|sat|sun)[a-z]*|noon|midnight|and\b/gi, ""));
    const plain = (r) => r.raw.replace(/\([^)]*\)/g, "").trim(); // "Exam 1 (covers chapters 1/2/3)"
    const isName = (r) => r.cells.length === 1 && !A_DATE.test(plain(r)) && plain(r).split(/\s+/).length < 9 && !/[.;,]$/.test(r.raw) && findThings(plain(r)).length > 0;
    const join = (name, date) => { const raw = `${name.raw.replace(/[\s:]+$/, "")}: ${date.raw}`; return { cells: [raw], raw }; };
    const out = [];
    for (const block of blocks) {
        const above = out.at(-1), heading = above?.at(-1);
        // Unless that name already belongs to a date above it.
        const taken = above?.some(isDate) || (above?.length === 1 && out.at(-2)?.length === 1 && isDate(out.at(-2)[0]));
        if (block.length === 1 && isDate(block[0]) && above && heading && isName(heading) && !taken) {
            above[above.length - 1] = join(heading, block[0]);
            continue;
        }
        const rows = [];
        for (let i = 0; i < block.length;) {
            let end = i;
            while (end < block.length && (isDate(block[end]) || isName(block[end])))
                end++;
            // Only when it starts with a name and ends with a date. The other way round, each date leads what's under it.
            const nameFirst = end > i && isName(block[i]) && isDate(block[end - 1]);
            for (; i < end; i++)
                if (nameFirst && isDate(block[i]) && rows.length)
                    rows.push(join(rows.pop(), block[i]));
                else
                    rows.push(block[i]);
            if (i < block.length)
                rows.push(block[i++]);
        }
        out.push(rows);
    }
    return out;
}
export function openEmail(text, today) {
    const subject = /^\s*Subject:\s*(.+)$/im.exec(text)?.[1].replace(/^(?:\s*(?:re|fwd?):)+\s*/i, "").trim() ?? "";
    // The day it was sent decides what "Friday" means.
    const dated = [...(/^\s*(?:Date|Sent):\s*(.+)$/im.exec(text)?.slice(1) ?? []), ...text.split("\n").slice(0, 8).filter((l) => /\b20\d\d\b/.test(l) && findTimes(l).length && l.split(/\s+/).length < 14)];
    const sent = dated.map((l) => findDates(l, { today, loose: false })[0]?.day).find(Boolean) ?? today;
    const older = /^\s*(?:On\b.{5,120}\bwrote:|-{2,}\s*(?:Original|Forwarded) Message.*|_{10,})\s*$/im.exec(text);
    const body = (older && older.index > 40 ? text.slice(0, older.index) : text).split("\n").filter((l) => !/^\s*(?:>|(?:From|To|Cc|Bcc|Date|Sent|Subject|Reply-To):)/i.test(l)).join("\n");
    return { body, subject, sent };
}
