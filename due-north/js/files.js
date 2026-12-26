// Gets plain text out of whatever file the professor posted: PDF, Word, a saved web page or a text file.
// Tables come out as rows with a tab between cells, which is what readText expects.
import { carriesOn } from "./cutText.js";
import { rulesFrom, turnRule } from "./drawnTables.js";
import { layOut, turnText } from "./pdfLayout.js";
// ---------- PDF ----------
/** The bits of text on each page, and the lines drawn on it. */
export async function pdfPages(doc, OPS, onPage) {
    const pages = [], rules = [];
    for (let n = 1; n <= doc.numPages; n++) {
        onPage?.(n, doc.numPages);
        const page = await doc.getPage(n), { items } = await page.getTextContent();
        pages.push(items.filter((i) => "str" in i).map((i) => turnText(i, page.rotate)));
        // The lines only help with tables, so carry on without them if something on the page can't be read.
        rules.push(await page.getOperatorList().then((drawing) => rulesFrom(drawing, OPS).map((r) => turnRule(r, page.rotate)), () => []));
        page.cleanup();
    }
    return [pages, rules];
}
export async function pdfText(bytes, onPage) {
    const pdf = await import("../vendor/pdf.js");
    pdf.GlobalWorkerOptions.workerSrc = new URL("../vendor/pdf.worker.js", import.meta.url).href;
    const task = pdf.getDocument({ data: bytes, disableFontFace: true, isEvalSupported: false, verbosity: 0 });
    try {
        return layOut(...await pdfPages(await task.promise, pdf.OPS, onPage));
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
        else if (tag === "br") {
            if (!depth)
                paragraph += "\n";
            else {
                if (paragraph.trim())
                    cell.push(paragraph.trim());
                paragraph = "";
            }
        }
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
                row?.push(cell.reduce((text, line, i) => text + (!i ? "" : carriesOn(cell[i - 1], line) ? " " : "; ") + line, ""), ...Array(span - 1).fill(""));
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
