// Turns a PDF page back into lines and table rows.
//
// A PDF only stores bits of text and where each one sits on the page. If a table is drawn with lines, the boxes
// say which cell each bit belongs to (see drawnTables.ts). If it isn't, the white space between columns has to do.

import { readHeader, readHeadings, type Column } from "./columns.js";
import { carriesOn } from "./cutText.js";
import { findTables, turnPoint, type DrawnTable, type Rule } from "./drawnTables.js";

export interface PdfText { str: string; transform: number[]; width: number; height: number }

export function turnText(item: PdfText, by: number): PdfText {
  const [a, b, c, d, x, y] = item.transform;
  return { ...item, transform: [...turnPoint(a, b, by), ...turnPoint(c, d, by), ...turnPoint(x, y, by)] };
}

interface Word { str: string; x: number; end: number }
interface PageLine { y: number; size: number; words: Word[]; gapBefore: boolean }
interface Cell { text: string; x0: number; x1: number }
interface Line {
  gapBefore: boolean;
  cells: string[];
  /** The table's headings, if this line is in one. */
  roles: Column[] | null;
  /** Only the end of a name that didn't fit on the line above. */
  isRest?: boolean;
  /** In a table: the last bit of text in each column, how wide it is, and how wide its first word is. */
  last?: { text: string; width: number; word: number }[];
}

/** Sort the bits of text on a page into lines, and note where the white space between lines is wider than usual. */
function linesOf(page: PdfText[]): PageLine[] {
  const lines: PageLine[] = [];
  const items = page.filter((i) => i.str.trim() && Math.abs(i.transform[1]) < 0.01).map((i) => ({ str: i.str, x: i.transform[4], y: i.transform[5], end: i.transform[4] + i.width, size: Math.abs(i.transform[3]) || i.height || 10 }));
  for (const item of items.sort((a, b) => b.y - a.y || a.x - b.x)) {
    const line = lines.find((l) => Math.abs(l.y - item.y) < Math.max(l.size, item.size) * 0.45);
    if (!line) { lines.push({ y: item.y, size: item.size, words: [item], gapBefore: false }); continue; }
    line.words.push(item);
    if (item.size > line.size) { line.size = item.size; line.y = item.y; } // a raised "th" came first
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
function cellsOf(line: PageLine, stops: number[] = []): Cell[] {
  const cells: Cell[] = [];
  for (const w of line.words) {
    const last = cells.at(-1), gap = last ? w.x - last.x1 : Infinity;
    if (!last || gap > line.size || (gap > line.size * 0.2 && stops.some((x) => Math.abs(x - w.x) < 1.5))) cells.push({ text: w.str, x0: w.x, x1: w.end });
    else { last.text += (gap > line.size * 0.14 && !/\s$/.test(last.text) ? " " : "") + w.str; last.x1 = Math.max(last.x1, w.end); }
  }
  for (const c of cells) c.text = c.text.replace(/\s+/g, " ").trim();
  return cells;
}

/** The text of a document, with a tab between table cells. `rules` are the lines drawn on each page. */
export function layOut(pages: PdfText[][], rules: Rule[][] = []): string {
  const out: string[] = [];
  let loose: PageLine[] = [], before: Span[] | null = null;
  const addLoose = () => { if (loose.length) out.push(fromSpacing(loose)); loose = []; };
  withoutMargins(pages).forEach((page, n) => {
    const tables = findTables(rules[n] ?? []), inside = new Map(tables.map((t) => [t, [] as PdfText[]]));
    const lines = linesOf(tables.length ? page.filter((item) => !item.str.trim() || !inside.get(tables.find((t) => isInside(t, item))!)?.push(item)) : page);
    if (lines.length && loose.length && carriesOn(textOf(loose.at(-1)!), textOf(lines[0]))) lines[0].gapBefore = false; // a sentence that goes on over the page
    for (const table of tables) {
      if (!inside.get(table)!.length) continue;
      loose.push(...lines.splice(0, lines.findLastIndex((l) => l.y > table.ys[0]) + 1));
      addLoose();
      const { rows, columns } = fromLines(table, inside.get(table)!, before);
      out.push(rows.map((r) => r.join("\t")).join("\n"));
      before = columns;
    }
    loose.push(...lines);
  });
  addLoose();
  return out.join("\n\n");
}

/** Leave out what's printed at the top or bottom of every page, or it ends up in the middle of a table or a sentence. */
function withoutMargins(pages: PdfText[][]): PdfText[][] {
  const edges = pages.map((page) => { const lines = linesOf(page); return [...lines.slice(0, 2), ...lines.slice(2).slice(-2)].map((l) => ({ y: l.y, key: textOf(l).replace(/\d+/g, "#"), isKept: /\b(?:week|due)\b/i.test(textOf(l)) || !!readHeader(cellsOf(l).map((c) => c.text)) })); });
  return pages.map((page, n) => {
    const margins = edges[n].filter((e) => !e.isKept && edges.filter((other) => other.some((o) => o.key === e.key && Math.abs(o.y - e.y) < 3)).length > 2);
    return margins.length ? page.filter((item) => !margins.some((e) => Math.abs(item.transform[5] - e.y) < 2)) : page;
  });
}

// ---------- tables drawn with lines ----------

interface Span { x0: number; x1: number }

const middle = (item: PdfText) => item.transform[5] + Math.abs(item.transform[3]) * 0.3;
const isInside = ({ xs, ys }: DrawnTable, item: PdfText) => item.transform[4] > xs[0] - 2 && item.transform[4] < xs.at(-1)! && middle(item) < ys[0] && middle(item) > ys.at(-1)!;
const textOf = (line: PageLine) => cellsOf(line).map((c) => c.text).join(" ");
const isDate = (s: string) => FULL_DATE.test(s) && !/[-–]$/.test(s);
/** It says which row this is, so in a tall box it goes for every row beside it. */
const isKey = (s: string) => FULL_DATE.test(s) || WEEK_NUMBER.test(s) || JUST_WEEKDAY.test(s);
/** One per row, even in a table with no lines between its rows. */
const isValue = (s: string) => isDate(s) || /^\d{1,3}(?:\.\d+)?\s*(?:%|points?|pts)?$/i.test(s);

/** Put each bit of text in its box, and read the boxes off row by row. */
function fromLines(table: DrawnTable, items: PdfText[], before: Span[] | null): { rows: string[][]; columns: Span[] } {
  const { xs, ys, cells } = table, inBox = new Map<number, PdfText[]>();
  const boxes = new Map<number, { x0: number; x1: number; top: number; bottom: number }>();
  cells.forEach((row, r) => row.forEach((id, c) => {
    const b = boxes.get(id);
    boxes.set(id, { x0: Math.min(b?.x0 ?? Infinity, xs[c]), x1: Math.max(b?.x1 ?? 0, xs[c + 1]), top: b?.top ?? r, bottom: r });
  }));
  const place = (item: PdfText): void => {
    const x = item.transform[4], y = middle(item), c = Math.max(0, xs.findLastIndex((at) => at < x + 2)), r = ys.findLastIndex((at) => at > y);
    const id = cells[Math.min(r, cells.length - 1)][Math.min(c, xs.length - 2)], { x1 } = boxes.get(id)!;
    // Two cells' text can come as one bit. Cut it at the space nearest to the line between them.
    const over = item.width / item.str.length, cut = [...item.str.matchAll(/\s+/g)].map((m) => m.index).sort((a, b) => Math.abs(x + a * over - x1) - Math.abs(x + b * over - x1))[0];
    const isCut = x + item.width > x1 + 4 && x1 < xs.at(-1)! - 2 && cut > 0 && Math.abs(x + cut * over - x1) < 3 * over;
    inBox.set(id, [...(inBox.get(id) ?? []), isCut ? { ...item, str: item.str.slice(0, cut), width: cut * over } : item]);
    if (isCut) { const rest = item.str.slice(cut).trimStart(), at = item.str.length - rest.length; place({ ...item, str: rest, width: rest.length * over, transform: [...item.transform.slice(0, 4), Math.max(x + at * over, x1 + 1), item.transform[5]] }); }
  };
  items.forEach(place);
  const lines = new Map([...boxes.keys()].map((id) => [id, linesOf(inBox.get(id) ?? [])]));

  // The rows, as heights on the page. With no line between two dates, the second one still starts a row.
  const rows: { band: number; top: number; bottom: number }[] = [];
  cells.forEach((row, band) => {
    const ids = [...new Set(row)].filter((id) => boxes.get(id)!.top === band && boxes.get(id)!.bottom === band);
    const starts = ids.map((id) => {
      const mine = lines.get(id)!, values = mine.filter((l) => isValue(textOf(l)));
      if (values.length < 2 || (!values.some((l) => isDate(textOf(l))) && values.length < mine.length) || mine.some((l) => /[-–]$/.test(textOf(l)))) return [];
      const isBeside = (l: PageLine) => ids.some((other) => other !== id && lines.get(other)!.some((o, i, all) => Math.abs(o.y - l.y) < 3 && (!i || !isWrapped(all[i - 1], o, boxes.get(other)!))));
      return values.slice(1).some(isBeside) ? values.slice(1) : [];
    }).sort((a, b) => b.length - a.length)[0] ?? [];
    const cuts = [ys[band], ...starts.map((l) => l.y + l.size * 0.9), ys[band + 1]];
    cuts.slice(1).forEach((bottom, i) => rows.push({ band, top: cuts[i], bottom }));
  });

  const filled = rows.map((row) => cells[row.band].map((id, c) => {
    if (cells[row.band].indexOf(id) < c) return { text: "", box: boxes.get(id)! };
    const box = boxes.get(id)!, mine = lines.get(id)!, beside = rows.filter((r) => r.band >= box.top && r.band <= box.bottom), whole = cellText(mine, box);
    if (beside.length < 2) return { text: whole, box };
    const at = (r: { top: number; bottom: number }) => mine.filter((l) => l.y + l.size * 0.3 < r.top && l.y + l.size * 0.3 >= r.bottom);
    const isSplit = box.top === box.bottom ? mine.length > 1 || !isKey(whole) : mine.length > 1 && beside.every((r) => at(r).length) && !mine.some((l, i) => i && isWrapped(mine[i - 1], l, box));
    return { text: isSplit ? cellText(at(row), box) : isKey(whole) || box.top === 0 || row === beside[0] ? whole : "", box };
  }));

  // Its headings say what the columns are. A table carried over from the page before has the same ones.
  const headings = filled.slice(0, 3).filter((row) => readHeader(row.map((c) => c.text).filter(Boolean)));
  const head = headings.sort((a, b) => b.filter((c) => c.text).length - a.filter((c) => c.text).length)[0];
  const isSame = before && Math.abs(before[0].x0 - xs[0]) < 8 && Math.abs(before.at(-1)!.x1 - xs.at(-1)!) < 8;
  const columns: Span[] = head ? [...new Set(head.map((c) => c.box))] : isSame ? before : xs.slice(1).map((x1, i) => ({ x0: xs[i], x1 }));
  const overlap = (a: Span, b: Span) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const out = filled.map((row) => {
    const texts = columns.map(() => [] as string[]);
    for (const { text, box } of row) if (text) texts[columns.map((c, i) => [overlap(c, box), -i]).reduce((best, x) => (x[0] > best[0] + 1 ? x : best))[1] * -1].push(text);
    return texts.map((t) => t.join(" "));
  });
  return { rows: out.filter((r) => r.some(Boolean)), columns };
}

/** Did this line only end because the box was full? Then the next one carries on from it. */
function isWrapped(line: PageLine, next: PageLine, { x0, x1 }: Span): boolean {
  const a = textOf(line), b = textOf(next), [first] = next.words, start = b.split(" ")[0], says = carriesOn(a, b);
  if (says !== null) return says;
  if (JUST_WEEKDAY.test(a)) return true;
  const room = x1 - x0 - 12, letter = (first.end - first.x) / first.str.length;
  return line.words.at(-1)!.end - line.words[0].x + (start.length + 1) * letter > room - 6;
}

/** Everything in a box. Lines that only wrapped become one, and the others are kept apart. */
function cellText(lines: PageLine[], box: Span): string {
  return lines.reduce((text, line, i) => {
    if (!i) return textOf(line);
    const before = lines[i - 1], isBroken = !textOf(before).includes(" ") && /^[a-z]+$/.test(textOf(line)) && before.words.at(-1)!.end > box.x1 - 10 - line.size * 0.5; // "Wee" over "k", in a narrow column
    return text + (isBroken ? "" : !isWrapped(before, line, box) && !/[.;,]$/.test(text) ? "; " : " ") + textOf(line);
  }, "");
}

// ---------- tables made with white space ----------

function fromSpacing(lines: PageLine[]): string {
  const out: Line[] = [];
  /** Any table's headings will do here, even without a date column. */
  const headingsIn = (l: PageLine) => {
    const cells = cellsOf(l).map((c) => c.text);
    return readHeader(cells) ?? (cells.length > 2 && cells.some((c) => /^(?:weight|percent(?:age)?|points|value|details|description|requirements?|component|assessment|% of grade)$/i.test(c)) ? readHeadings(cells) : null);
  };
  for (let i = 0; i < lines.length; i++) {
    let heads = cellsOf(lines[i]), roles = headingsIn(lines[i]);
    if (!roles) { // "Week Material" can be two headings with hardly any space between them. The rows under it show where to cut.
      const below = lines.slice(i + 1, i + 9).flatMap((l) => cellsOf(l).map((c) => c.x0)), stops = below.filter((x) => below.filter((b) => Math.abs(b - x) < 1.5).length > 2);
      const cut = cellsOf(lines[i], stops), found = cut.length > heads.length ? readHeader(cut.map((c) => c.text)) : null;
      if (found) { heads = cut; roles = found; }
    }
    out.push({ gapBefore: lines[i].gapBefore, cells: heads.map((c) => c.text), roles: null });
    if (!roles) continue;
    // A table. It runs until a line of ordinary text cuts across its columns, even onto the next page.
    const crossed = (c: Cell, size: number) => heads.filter((h) => h.x0 > c.x0 + 1 && h.x0 < c.x1 - size).length;
    // Crossing one column could just be a wide cell, unless it starts in the first column, which nothing in a table does.
    const isText = (l: PageLine) => { const cells = cellsOf(l); return cells.some((c) => crossed(c, l.size) > (cells.length === 1 && c.x0 < heads[0].x1 && c.text.split(" ").length > 4 ? 0 : 1)); };
    /** Two cells that begin where the table's do. After "SPRING BREAK" right across the page, that means it goes on. */
    const fits = (l: PageLine) => !isText(l) && cellsOf(l).filter((c) => known.some((x) => Math.abs(x - c.x0) < 1.5)).length > 1;
    const known: number[] = [];
    let end = i + 1;
    for (; end < lines.length && !headingsIn(lines[end]) && (!isText(lines[end]) || lines.slice(end + 1, end + 3).some(fits)); end++) known.push(...cellsOf(lines[end]).map((c) => c.x0));
    const body = lines.slice(i + 1, end), starts = body.flatMap((l) => cellsOf(l).map((c) => c.x0));
    const stops = [...new Set(starts.map(Math.round))].filter((x) => starts.filter((s) => Math.abs(s - x) < 1).length > 1);
    const edges = columnEdges(heads, starts);
    let above: Cell | undefined; // what the line before has in the first column
    for (const line of body) {
      const cells = cellsOf(line, stops), [first] = cells, isFirst = first.x0 < (edges[1] ?? Infinity), texts = intoColumns(cells, edges);
      const firstWord = (c: Cell) => (c.x1 - c.x0) * c.text.split(" ")[0].length / c.text.length;
      const last = texts.map((text) => { const mine = cells.filter((c) => c.text && text.includes(c.text)); return { text, width: mine.length ? mine.at(-1)!.x1 - mine[0].x0 : 0, word: mine.length ? firstWord(mine[0]) : 0 }; });
      out.push({ gapBefore: line.gapBefore, cells: texts, roles, last, isRest: cells.length === 1 && isFirst && !!above && above.x1 + firstWord(first) + line.size * 0.25 > edges[1] });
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
function joinWrapped(lines: Line[]): Line[] {
  const out: Line[] = [];
  /** The cells that say which row it is: its date, or else its week. */
  const keys = ({ cells, roles }: Line) => {
    const at = (role: Column["role"]) => cells.filter((_, i) => roles![i].role === role);
    return at("date").length ? at("date") : at("day").length ? [...at("week"), ...at("day")] : at("week").length ? at("week") : cells.slice(0, 1);
  };
  /** Does this line start a new row? It does if it has a date, or else a week number. */
  const starts = (line: Line, before: Line | undefined, numbered: boolean, dayFirst: boolean) => {
    const key = keys(line), has = (role: Column["role"]) => line.roles!.some((c) => c.role === role);
    if (before && keys(before).some((k, i) => key[i] && /(?:[-–,&]|\b(?:to|and))$/.test(k))) return false; // "1/11 –" goes on
    if (has("date")) return key.some((k, i) => (JUST_WEEKDAY.test(k) ? dayFirst : FULL_DATE.test(k) && !(dayFirst && before && JUST_WEEKDAY.test(keys(before)[i] ?? "")))); // "Tue" over "1/12" is one date
    if (has("day")) return key.some((k) => FULL_DATE.test(k)) || (has("week") && !!key[0]) || key.filter((k) => /^\d{1,2}(?!\S)/.test(k)).length > 1;
    return numbered ? WEEK_NUMBER.test(key[0]) : !!key[0] && !(line.isRest && before);
  };
  /** In each table, does the date column start with a weekday on a line of its own? */
  const dayFirst = new Map<Column[], boolean>(), widest = new Map<Column[], number[]>();
  for (const l of lines) if (l.last) widest.set(l.roles!, l.last.map((c, i) => Math.max(c.width, widest.get(l.roles!)?.[i] ?? 0)));
  /** Put the next line of a cell after it. If its first word would still have fitted above, it's something else. */
  const join = (row: Line, line: Line, i: number) => {
    const above = row.last?.[i], next = line.last?.[i], isWord = !/^(?:date|week|day)$/.test(row.roles![i].role ?? "");
    const isApart = above?.text && next?.text && isWord && (carriesOn(above.text, next.text) ?? above.width + next.word + 3 > widest.get(row.roles!)![i]) === false;
    return [row.cells[i], line.cells[i]].filter(Boolean).join(isApart && !/[.;,]$/.test(row.cells[i]) ? "; " : " ");
  };
  for (const l of lines) if (l.roles && !dayFirst.has(l.roles)) { const key = keys(l).find(Boolean); if (key) dayFirst.set(l.roles, JUST_WEEKDAY.test(key)); }
  for (let i = 0; i < lines.length;) {
    let end = i + 1;
    while (end < lines.length && !lines[end].gapBefore && lines[end].roles === lines[i].roles) end++;
    const chunk = lines.slice(i, end);
    i = end;
    if (!chunk[0].roles) { out.push(...chunk); continue; }
    const numbered = chunk.some((l) => WEEK_NUMBER.test(keys(l)[0]));
    const isStart = chunk.map((l, n) => starts(l, chunk[n - 1], numbered, dayFirst.get(l.roles!) ?? false));
    chunk.forEach((l, n) => {
      const at = l.cells.findIndex((c) => BREAK.test(c));
      if (numbered && at >= 0 && l.cells.filter(Boolean).length === 1 && isStart[n + 1] && chunk[n - 1]?.cells[at] && chunk[n + 1].cells[at]) isStart[n] = true;
    });
    // Dates in a form it doesn't know. A row still starts wherever there's one.
    if (!isStart.some(Boolean)) chunk.forEach((l, n) => { isStart[n] = !!keys(l)[0] && !/\([^)]*$/.test(n ? keys(chunk[n - 1])[0] : ""); });
    const single = chunk[0].gapBefore && isStart.filter(Boolean).length <= 1; // set apart by white space, so it's all one row
    let row: Line | null = null;
    for (const [n, line] of chunk.entries()) {
      if (row && (single || !isStart[n])) { const now: Line = row; now.cells = now.cells.map((_, i) => join(now, line, i)); now.last = now.last?.map((c, i) => (line.last?.[i].text ? line.last[i] : c)); }
      else out.push(row = { ...line });
    }
  }
  return out;
}

/** Where each column begins. A heading can be centred, so go by where the text under it keeps starting. */
function columnEdges(heads: Cell[], starts: number[]): number[] {
  return heads.map((h, i) => {
    if (!i) return -Infinity;
    const left = heads[i - 1].x1, near = starts.filter((x) => x > left && x < h.x0 + 1.5);
    const count = (x: number) => near.filter((s) => Math.abs(s - x) < 1.5).length;
    const best = [...near].sort((a, b) => count(b) - count(a) || b - a)[0];
    return best !== undefined && count(best) > 1 ? best - 1.5 : (left + h.x0) / 2;
  });
}

/** Put each cell in the column it mostly sits in, leaving the empty ones empty. */
function intoColumns(cells: Cell[], edges: number[]): string[] {
  const row = edges.map(() => "");
  let from = 0;
  for (const c of cells) {
    let best = from, most = -Infinity;
    for (let i = from; i < edges.length; i++) {
      const share = Math.min(c.x1, edges[i + 1] ?? Infinity) - Math.max(c.x0, edges[i]);
      if (share > most) { most = share; best = i; }
    }
    row[best] = row[best] ? `${row[best]} ${c.text}` : c.text;
    from = best;
  }
  return row;
}
