// Gets plain text out of whatever file the professor posted: PDF, Word, a saved web page or a text file.
// Tables come out as rows with a tab between cells, which is what readText expects.
import { readHeader, readHeadings } from "./columns.js";
/** Sort the bits of text on a page into lines, and note where the white space between lines is wider than usual. */
function linesOf(page) {
    const lines = [];
    const items = page.filter((i) => i.str.trim() && Math.abs(i.transform[1]) < 0.01).map((i) => ({ str: i.str, x: i.transform[4], y: i.transform[5], end: i.transform[4] + i.width, size: Math.abs(i.transform[3]) || i.height || 10 }));
    for (const item of items.sort((a, b) => b.y - a.y || a.x - b.x)) {
        const line = lines.find((l) => Math.abs(l.y - item.y) < Math.max(l.size, item.size) * 0.45);
        if (!line) {
            lines.push({ y: item.y, size: item.size, words: [item], gapBefore: false });
            continue;
        }
        line.words.push(item);
        if (item.size > line.size) {
            line.size = item.size;
            line.y = item.y;
        } // a raised "th" came first
    }
    lines.sort((a, b) => b.y - a.y);
    // How far apart lines normally sit, in letter heights. Anything clearly wider is a break.
    const steps = lines.slice(1).map((l, i) => (lines[i].y - l.y) / l.size), usual = steps.filter((g) => g < 2.4).sort((a, b) => a - b);
    const singleSpaced = usual.filter((g) => g < 1.35).length > usual.length * 0.15;
    const wide = Math.max((singleSpaced ? 1.2 : usual[usual.length >> 1] ?? 1.5) * 1.35, 1.5);
    lines.forEach((line, i) => { line.gapBefore = !i || steps[i - 1] > wide; line.words.sort((a, b) => a.x - b.x); });
    return lines;
}
/** Split a line where there's a wide gap, or where a known column starts. */
function cellsOf(line, stops = []) {
    const cells = [];
    for (const w of line.words) {
        const last = cells.at(-1), gap = last ? w.x - last.x1 : Infinity;
        if (!last || gap > line.size || (gap > line.size * 0.2 && stops.some((x) => Math.abs(x - w.x) < 1.5)))
            cells.push({ text: w.str, x0: w.x, x1: w.end });
        else {
            last.text += (gap > line.size * 0.14 && !/\s$/.test(last.text) ? " " : "") + w.str;
            last.x1 = Math.max(last.x1, w.end);
        }
    }
    for (const c of cells)
        c.text = c.text.replace(/\s+/g, " ").trim();
    return cells;
}
/** A PDF only stores bits of text and where they sit on the page. This puts them back into lines and table rows. */
export function layOut(pages) {
    const lines = pages.flatMap(linesOf), out = [];
    /** Any table's headings will do here, even without a date column. */
    const headingsIn = (l) => {
        const cells = cellsOf(l).map((c) => c.text);
        return readHeader(cells) ?? (cells.length > 2 && cells.some((c) => /^(?:weight|percent(?:age)?|points|value|details|description|requirements?|component|assessment|% of grade)$/i.test(c)) ? readHeadings(cells) : null);
    };
    for (let i = 0; i < lines.length; i++) {
        const heads = cellsOf(lines[i]), roles = headingsIn(lines[i]);
        out.push({ gapBefore: lines[i].gapBefore, cells: heads.map((c) => c.text), roles: null });
        if (!roles)
            continue;
        // A table. It runs until a line of ordinary text cuts across its columns, even onto the next page.
        const crossed = (c, size) => heads.filter((h) => h.x0 > c.x0 + 1 && h.x0 < c.x1 - size).length;
        // Crossing one column could just be a wide cell, unless it starts in the first column, which nothing in a table does.
        const isText = (l) => { const cells = cellsOf(l); return cells.some((c) => crossed(c, l.size) > (cells.length === 1 && c.x0 < heads[0].x1 && c.text.split(" ").length > 4 ? 0 : 1)); };
        /** Two cells that begin where the table's do. After "SPRING BREAK" right across the page, that means it goes on. */
        const fits = (l) => !isText(l) && cellsOf(l).filter((c) => known.some((x) => Math.abs(x - c.x0) < 1.5)).length > 1;
        const known = [];
        let end = i + 1;
        for (; end < lines.length && !headingsIn(lines[end]) && (!isText(lines[end]) || lines.slice(end + 1, end + 3).some(fits)); end++)
            known.push(...cellsOf(lines[end]).map((c) => c.x0));
        const body = lines.slice(i + 1, end), starts = body.flatMap((l) => cellsOf(l).map((c) => c.x0));
        const stops = [...new Set(starts.map(Math.round))].filter((x) => starts.filter((s) => Math.abs(s - x) < 1).length > 1);
        const edges = columnEdges(heads, starts);
        let above; // what the line before has in the first column
        for (const line of body) {
            const cells = cellsOf(line, stops), [first] = cells, isFirst = first.x0 < (edges[1] ?? Infinity);
            const wordWidth = (first.x1 - first.x0) * first.text.split(" ")[0].length / first.text.length;
            out.push({ gapBefore: line.gapBefore, cells: intoColumns(cells, edges), roles, isRest: cells.length === 1 && isFirst && !!above && above.x1 + wordWidth + line.size * 0.25 > edges[1] });
            above = isFirst ? first : undefined;
        }
        i = end - 1;
    }
    return joinWrapped(out).map((l, i) => (l.gapBefore && i ? "\n" : "") + l.cells.join("\t")).join("\n");
}
/** "1/22", "Fri Jan 22", "Week 2 (Jan 22)" */
const FULL_DATE = /^(?:(?:week|wk)\b\.?\s*(?:of|#?\d{1,2}(?!\/))?\s*[:,(–-]*\s*|[A-Za-z]{1,9}\.?,?\s+)?(?:\d{1,2}\/\d{1,2}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*\d|\d{1,2}[ -](?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))/i;
const JUST_WEEKDAY = /^(?:(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?|M|Tu?|W|Th|R|F|Sa|Su),?$/i;
/** On a line of its own between two numbered weeks, this is a row, not the rest of the one above. */
const BREAK = /^\W*(?:spring|winter)\s+(?:break|recess)\b/i;
const WEEK_NUMBER = /^(?:week|wk\.?|module|session|class|lecture)?\s*#?\d{1,2}\b(?!\s*[/–-]\s*\d)/i;
/** A table cell can wrap onto several lines. Put each table row back on one. */
function joinWrapped(lines) {
    const out = [];
    /** The cells that say which row it is: its date, or else its week. */
    const keys = ({ cells, roles }) => {
        const at = (role) => cells.filter((_, i) => roles[i].role === role);
        return at("date").length ? at("date") : at("day").length ? [...at("week"), ...at("day")] : at("week").length ? at("week") : cells.slice(0, 1);
    };
    /** Does this line start a new row? It does if it has a date, or else a week number. */
    const starts = (line, before, numbered, dayFirst) => {
        const key = keys(line), has = (role) => line.roles.some((c) => c.role === role);
        if (before && keys(before).some((k, i) => key[i] && /(?:[-–,&]|\b(?:to|and))$/.test(k)))
            return false; // "1/11 –" goes on
        if (has("date"))
            return key.some((k, i) => (JUST_WEEKDAY.test(k) ? dayFirst : FULL_DATE.test(k) && !(dayFirst && before && JUST_WEEKDAY.test(keys(before)[i] ?? "")))); // "Tue" over "1/12" is one date
        if (has("day"))
            return key.some((k) => FULL_DATE.test(k)) || (has("week") && !!key[0]) || key.filter((k) => /^\d{1,2}(?!\S)/.test(k)).length > 1;
        return numbered ? WEEK_NUMBER.test(key[0]) : !!key[0] && !(line.isRest && before);
    };
    /** In each table, does the date column start with a weekday on a line of its own? */
    const dayFirst = new Map();
    for (const l of lines)
        if (l.roles && !dayFirst.has(l.roles)) {
            const key = keys(l).find(Boolean);
            if (key)
                dayFirst.set(l.roles, JUST_WEEKDAY.test(key));
        }
    for (let i = 0; i < lines.length;) {
        let end = i + 1;
        while (end < lines.length && !lines[end].gapBefore && lines[end].roles === lines[i].roles)
            end++;
        const chunk = lines.slice(i, end);
        i = end;
        if (!chunk[0].roles) {
            out.push(...chunk);
            continue;
        }
        const numbered = chunk.some((l) => WEEK_NUMBER.test(keys(l)[0]));
        const isStart = chunk.map((l, n) => starts(l, chunk[n - 1], numbered, dayFirst.get(l.roles) ?? false));
        chunk.forEach((l, n) => {
            const at = l.cells.findIndex((c) => BREAK.test(c));
            if (numbered && at >= 0 && l.cells.filter(Boolean).length === 1 && isStart[n + 1] && chunk[n - 1]?.cells[at] && chunk[n + 1].cells[at])
                isStart[n] = true;
        });
        // Dates in a form it doesn't know. A row still starts wherever there's one.
        if (!isStart.some(Boolean))
            chunk.forEach((l, n) => { isStart[n] = !!keys(l)[0] && !/\([^)]*$/.test(n ? keys(chunk[n - 1])[0] : ""); });
        const single = chunk[0].gapBefore && isStart.filter(Boolean).length <= 1; // set apart by white space, so it's all one row
        let row = null;
        for (const [n, line] of chunk.entries()) {
            if (row && (single || !isStart[n]))
                row.cells = row.cells.map((c, n) => [c, line.cells[n]].filter(Boolean).join(" "));
            else
                out.push(row = { ...line });
        }
    }
    return out;
}
/** Where each column begins. A heading can be centred, so go by where the text under it keeps starting. */
function columnEdges(heads, starts) {
    return heads.map((h, i) => {
        if (!i)
            return -Infinity;
        const left = heads[i - 1].x1, near = starts.filter((x) => x > left && x < h.x0 + 1.5);
        const count = (x) => near.filter((s) => Math.abs(s - x) < 1.5).length;
        const best = [...near].sort((a, b) => count(b) - count(a) || b - a)[0];
        return best !== undefined && count(best) > 1 ? best - 1.5 : (left + h.x0) / 2;
    });
}
/** Put each cell in the column it mostly sits in, leaving the empty ones empty. */
function intoColumns(cells, edges) {
    const row = edges.map(() => "");
    let from = 0;
    for (const c of cells) {
        let best = from, most = -Infinity;
        for (let i = from; i < edges.length; i++) {
            const share = Math.min(c.x1, edges[i + 1] ?? Infinity) - Math.max(c.x0, edges[i]);
            if (share > most) {
                most = share;
                best = i;
            }
        }
        row[best] = row[best] ? `${row[best]} ${c.text}` : c.text;
        from = best;
    }
    return row;
}
export async function pdfText(bytes, onPage) {
    const pdf = await import("../vendor/pdf.js");
    pdf.GlobalWorkerOptions.workerSrc = new URL("../vendor/pdf.worker.js", import.meta.url).href;
    const task = pdf.getDocument({ data: bytes, disableFontFace: true, isEvalSupported: false, verbosity: 0 });
    try {
        const doc = await task.promise, pages = [];
        for (let n = 1; n <= doc.numPages; n++) {
            onPage?.(n, doc.numPages);
            const { items } = await (await doc.getPage(n)).getTextContent();
            pages.push(items.filter((i) => "str" in i));
        }
        return layOut(pages);
    }
    catch (e) {
        throw new Error(e.name === "PasswordException" ? "That PDF is locked with a password. Open it, then copy the text and paste it here." : "That PDF couldn't be read. Open it, then copy the text and paste it here.");
    }
    finally {
        void task.destroy();
    }
}
// ---------- Word ----------
/** Pull one file out of a zip, which is what a .docx really is. */
async function unzip(bytes, name) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), text = new TextDecoder();
    let end = bytes.length - 22;
    while (end >= 0 && view.getUint32(end, true) !== 0x06054b50)
        end--;
    if (end < 0)
        return null;
    let at = view.getUint32(end + 16, true);
    for (let n = view.getUint16(end + 10, true); n > 0; n--) {
        const method = view.getUint16(at + 10, true), size = view.getUint32(at + 20, true), nameLength = view.getUint16(at + 28, true);
        if (text.decode(bytes.subarray(at + 46, at + 46 + nameLength)) === name) {
            const head = view.getUint32(at + 42, true), start = head + 30 + view.getUint16(head + 26, true) + view.getUint16(head + 28, true);
            const data = bytes.slice(start, start + size);
            if (method === 0)
                return text.decode(data);
            return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
        }
        at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    }
    return null;
}
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", bull: "•", hellip: "…" };
const decode = (s) => s.replace(/&(#x?[\da-f]+|\w+);/gi, (all, e) => e[0] === "#" ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENTITIES[e.toLowerCase()] ?? all);
export async function docxText(bytes) {
    const xml = await unzip(bytes, "word/document.xml").catch(() => null);
    if (!xml)
        throw new Error("That isn't a Word document this can read. Save it as a PDF or .docx, or copy the text and paste it here.");
    const lines = [];
    let paragraph = "", cell = [], row = null, depth = 0, span = 1;
    for (const m of xml.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, "").matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<(\/?)w:(tbl|tr|tc|p|tab|br|numPr|gridSpan)(?=[\s/>])([^>]*)>/g)) {
        const [, words, closing, tag, attributes] = m;
        if (words !== undefined)
            paragraph += decode(words);
        else if (tag === "tab")
            paragraph += depth ? " " : "\t";
        else if (tag === "br")
            paragraph += depth ? "; " : "\n";
        else if (tag === "numPr" && !closing && !paragraph && !depth)
            paragraph = "• ";
        else if (tag === "gridSpan")
            span = +(/w:val="(\d+)"/.exec(attributes)?.[1] ?? 1);
        else if (tag === "tbl" && !closing) {
            if (!depth++)
                lines.push("");
        }
        else if (tag === "tbl") {
            if (!--depth)
                lines.push("");
        }
        else if (tag === "tr" && depth === 1) {
            if (!closing)
                row = [];
            else if (row) {
                lines.push(row.join("\t"));
                row = null;
            }
        }
        else if (tag === "tc" && depth === 1) {
            if (!closing) {
                cell = [];
                span = 1;
            }
            else
                row?.push(cell.join("; "), ...Array(span - 1).fill(""));
        }
        else if (tag === "p" && (closing || attributes.endsWith("/"))) {
            const text = paragraph.trimEnd();
            if (depth) {
                if (text.trim())
                    cell.push(text.trim());
            }
            else
                lines.push(text === "•" ? "" : text);
            paragraph = "";
        }
    }
    return lines.join("\n").replace(/\n{3,}/g, "\n\n").replace(/^\n+|\n+$/g, "");
}
// ---------- everything else ----------
export function htmlText(html) {
    return decode(html.replace(/<(script|style|head)\b[\s\S]*?<\/\1>/gi, "").replace(/[\r\n\t]+/g, " ").replace(/<\/t[dh]>\s*(?=<t[dh])/gi, "\t").replace(/<li\b[^>]*>/gi, "\n• ")
        .replace(/<br\s*\/?>|<\/(?:p|div|tr|h\d|li|table|ul|ol)>/gi, "\n").replace(/<[^>]+>/g, "")).replace(/ *\n */g, "\n").replace(/ {2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}
export function whatIs(bytes) {
    const starts = (...codes) => codes.every((c, i) => bytes[i] === c);
    if (starts(0x50, 0x4b, 3, 4))
        return "docx";
    if (starts(0xd0, 0xcf, 0x11, 0xe0))
        return "old word";
    if (starts(0x89, 0x50, 0x4e, 0x47) || starts(0xff, 0xd8) || starts(0x47, 0x49, 0x46) || String.fromCharCode(...bytes.slice(4, 8)) === "ftyp")
        return "picture";
    const top = new TextDecoder().decode(bytes.slice(0, 1024));
    if (top.includes("%PDF"))
        return "pdf";
    if (/^\ufeff?\s*BEGIN:VCALENDAR/i.test(top))
        return "calendar";
    return /<(?:!doctype|html|body|table|p|div)\b/i.test(top) ? "html" : "text";
}
/** The text of a file, or an error that says what to do instead. */
export async function fileText(bytes, onPage) {
    const kind = whatIs(bytes);
    if (kind === "old word")
        throw new Error("That's an older Word file (.doc). Open it and save it as .docx or PDF, or copy the text and paste it here.");
    if (kind === "picture")
        throw new Error("That's a picture. On most phones you can press and hold the text in a photo to copy it, then paste it here.");
    const text = kind === "pdf" ? await pdfText(bytes, onPage) : kind === "docx" ? await docxText(bytes) : new TextDecoder().decode(bytes);
    if (kind === "pdf" && text.replace(/\s/g, "").length < 40)
        throw new Error("That PDF is a scan, so it's pictures of pages with no text to read. Open it, select and copy the text if your phone or computer lets you, and paste it here.");
    return { kind, text: kind === "html" ? htmlText(text) : text };
}
