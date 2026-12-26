// Finds the grading breakdown in a syllabus: "Homework 20%, Quizzes 10%, ...".
const GRADED = /home\s?work|\bhw|assign|problem|quiz|exam|mid-?term|test|final|\blabs?\b|laborator|project|participa|attend|paper|essay|present|discuss|report|reading|journal|clicker|activit|exercise|design|proposal|peer|reflection|portfolio|worksheet|practic|team|memo|notebook|recitation|tutorial|engagement|extra credit|bonus/i;
const NOT_A_PART = /\blate\b|penalt|deduct|below|above|at least|minimum|curve|per day|each day|\blos(?:e|es|t)\b|reduc|\btotal\b|or (?:higher|better|more|less)|\bscore|passing/i;
function tidy(text) {
    return text.replace(/\([^)]*\)?/g, " ").replace(/^.*[:.!?]\s+(?=\S)/, "").replace(/^.*\b(?:made\s+up\s+of|consists?\s+of|based\s+on|comes?\s+from|determined\s+by|includes?)\s+/i, "").replace(/^(?:[\s•*–—,;:.\d)-]+|and\s+|the\s+|an?\s+|plus\s+|(?:two|three|four|five|six|seven|eight|nine|ten)\s+)+/i, "")
        .replace(/[\s:.=–—(@,;-]+$/, "").replace(/\s+(?:is|are|will be)?\s*(?:worth|count(?:s|ing)?(?: for)?|makes? up|for)$/i, "").replace(/\s+/g, " ").trim();
}
/** `rows` are whole lines or sentences, with tabs between table cells. */
export function findWeights(rows) {
    const all = [], each = [];
    const add = (raw, percent) => {
        const name = tidy(raw);
        if (percent <= 0 || percent > 100 || name.length < 3 || name.length > 48 || name.split(" ").length > 7 || NOT_A_PART.test(name) || /^[A-F][+-]?$/.test(name))
            return;
        if (!all.some((r) => r.name.toLowerCase() === name.toLowerCase()))
            all.push({ name: name[0].toUpperCase() + name.slice(1), percent, extra: /extra credit|bonus/i.test(name), known: GRADED.test(name) });
    };
    // A percentage, but not the end of a range like 90-92%, and not "20% each".
    const PERCENT = /(?<![\d.≥>]|\d\s?[-–—]\s?|[≥>]\s)(\d{1,3}(?:\.\d+)?)\s*%(?!\s*(?:each|apiece))/g;
    for (const row of rows) {
        const line = row.replace(/\([^()]*\beach\b[^()]*\)/gi, " "), found = [...line.matchAll(PERCENT)];
        // "Homework (20%), Quizzes (10%)" on one line: take it apart at the commas.
        const parts = found.length > 1 ? line.split(/[,;•]|(?<=%\)?)\s+and\s+|\s+and\s+(?=[A-Z])/).filter((p) => [...p.matchAll(PERCENT)].length === 1) : found.length ? [line] : [];
        for (const part of parts) {
            const m = [...part.matchAll(PERCENT)].at(-1), before = part.slice(0, m.index), after = part.slice(m.index + m[0].length);
            add(/[a-z]{2}/i.test(tidy(before)) ? before : after, +m[1]);
        }
    }
    // "Midterms 25% each" doesn't say how many there are, but whatever the rest leaves over does.
    for (const row of rows)
        for (const m of row.replace(/\([^()]*\beach\b[^()]*\)/gi, " ").matchAll(/([a-z][\w' -]{2,40}?)[\s:(–-]+(\d{1,2}(?:\.\d+)?)\s*%\s*(?:each|apiece)\b/gi)) {
            const name = tidy(m[1]).replace(/\s+(?:is|are)$/i, "");
            if (GRADED.test(name))
                each.push({ name: name[0].toUpperCase() + name.slice(1), percent: +m[2], extra: false });
        }
    const sum = (list) => list.reduce((s, r) => s + (r.extra ? 0 : r.percent), 0), isWhole = (list) => Math.abs(sum(list) - 100) < 0.6;
    const strip = (list) => list.map(({ name, percent, extra }) => ({ name, percent, extra }));
    const known = all.filter((r) => r.known);
    if (known.length > 1 && isWhole(known))
        return strip(known);
    const left = 100 - sum(known), times = left / (each[0]?.percent ?? Infinity);
    if (each.length === 1 && known.length && times > 1.5 && times < 8 && Math.abs(times - Math.round(times)) < 0.01) {
        const list = strip(known), where = rows.join("\n").toLowerCase(), at = (name) => where.indexOf(name.toLowerCase());
        return [...list, { ...each[0], percent: left }].sort((a, b) => at(a.name) - at(b.name));
    }
    // Other percentages can sneak in, and some parts have unusual names. Look for a run that adds up to 100.
    let best = [];
    for (const list of [known, all]) {
        for (let i = 0; i < list.length; i++)
            for (let j = i + 2; j <= list.length; j++) {
                const run = list.slice(i, j);
                if (isWhole(run) && run.length > best.length && run.filter((r) => r.known).length * 2 >= run.length)
                    best = run;
            }
        if (best.length)
            return strip(best);
    }
    return known.length > 1 && sum(known) > 50 && sum(known) < 110 ? strip(known) : [];
}
