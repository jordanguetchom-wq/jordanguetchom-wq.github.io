// Finds the tables on a PDF page from the lines drawn around them.
//
// A PDF doesn't know what a table is. It only says "draw a line from here to there". Where those lines
// cross they make boxes, and whatever sits inside a box is one cell of the table.
const times = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
/** A path is a flat list: a code, then its numbers. 0 moves the pen, 1 draws a line, 2 and 3 are curves, 4 goes back to the start. */
function shapesIn(path, m) {
    const shapes = [], sizes = [2, 2, 6, 4, 0];
    for (let i = 0; i < path.length;) {
        const code = path[i], size = sizes[code];
        if (size === undefined)
            break;
        const x = path[i + size - 1], y = path[i + size], point = [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]], shape = shapes.at(-1);
        if (code === 0 || !shape)
            shapes.push({ points: [point], isClosed: false, isCurved: false });
        else if (code === 4)
            shape.isClosed = true;
        else {
            shape.points.push(point);
            shape.isCurved ||= code > 1;
        }
        i += size + 1;
    }
    return shapes;
}
/** Every straight line on the page. Word draws the border of a cell as a very thin filled box, others as a real line. */
export function rulesFrom({ fnArray, argsArray }, OPS) {
    const rules = [], saved = [], THIN = 3;
    const fills = [OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke];
    const strokes = [OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke];
    let m = [1, 0, 0, 1, 0, 0]; // how far everything has been moved and stretched so far
    const line = ([x0, y0], [x1, y1]) => {
        const wide = Math.abs(x1 - x0), high = Math.abs(y1 - y0);
        if (high < 1 && wide > 1)
            rules.push({ isFlat: true, at: (y0 + y1) / 2, from: Math.min(x0, x1), to: Math.max(x0, x1) });
        else if (wide < 1 && high > 1)
            rules.push({ isFlat: false, at: (x0 + x1) / 2, from: Math.min(y0, y1), to: Math.max(y0, y1) });
    };
    fnArray.forEach((fn, i) => {
        const args = argsArray[i];
        if (fn === OPS.save)
            saved.push(m);
        else if (fn === OPS.restore || fn === OPS.paintFormXObjectEnd)
            m = saved.pop() ?? m;
        else if (fn === OPS.transform)
            m = times(m, args);
        else if (fn === OPS.paintFormXObjectBegin) {
            saved.push(m);
            if (args[0])
                m = times(m, args[0]);
        }
        else if (fn === OPS.constructPath) {
            const [paint, [path]] = args;
            if (!path || (!fills.includes(paint) && !strokes.includes(paint)))
                return; // it only crops
            for (const { points, isClosed, isCurved } of shapesIn(path, m)) {
                if (isCurved)
                    continue;
                const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
                if (Math.min(x1 - x0, y1 - y0) < THIN && points.length > 2) { // a box so thin that it looks like a line
                    if (x1 - x0 > y1 - y0)
                        line([x0, (y0 + y1) / 2], [x1, (y0 + y1) / 2]);
                    else
                        line([(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1]);
                }
                else if (strokes.includes(paint))
                    points.forEach((p, n) => { const next = points[n + 1] ?? (isClosed ? points[0] : null); if (next)
                        line(p, next); });
            }
        }
    });
    return rules;
}
/** Where a spot on the page ends up when the page is turned clockwise by 90, 180 or 270 degrees. */
export const turnPoint = (x, y, by) => (by === 90 ? [y, -x] : by === 180 ? [-x, -y] : by === 270 ? [-y, x] : [x, y]);
export function turnRule(r, by) {
    const ends = [r.from, r.to].map((e) => (r.isFlat ? turnPoint(e, r.at, by) : turnPoint(r.at, e, by))), isFlat = by % 180 ? !r.isFlat : r.isFlat, along = ends.map((e) => e[isFlat ? 0 : 1]);
    return { isFlat, at: ends[0][isFlat ? 1 : 0], from: Math.min(...along), to: Math.max(...along) };
}
// ---------- the tables ----------
const NEAR = 4;
const isNear = (a, b) => Math.abs(a - b) < NEAR;
/** Borders are often drawn one cell at a time. Join the pieces that carry on from each other. */
function joinPieces(rules) {
    const out = [];
    for (const r of [...rules].sort((a, b) => a.from - b.from)) {
        const before = out.find((o) => o.isFlat === r.isFlat && Math.abs(o.at - r.at) < 2 && r.from <= o.to + NEAR);
        if (before)
            before.to = Math.max(before.to, r.to);
        else
            out.push({ ...r });
    }
    return out.filter((r) => r.to - r.from > 2 * NEAR);
}
const touches = (a, b) => a.isFlat !== b.isFlat && a.at > b.from - NEAR && a.at < b.to + NEAR && b.at > a.from - NEAR && b.at < a.to + NEAR;
/** Lines that touch, directly or through others. */
function groups(rules) {
    const left = new Set(rules), out = [];
    for (const first of rules) {
        if (!left.delete(first))
            continue;
        const group = [first];
        for (const r of group)
            for (const other of left)
                if (touches(r, other)) {
                    left.delete(other);
                    group.push(other);
                }
        out.push(group);
    }
    return out;
}
/** Tables are often left open at the sides, or under the last row on a page. Draw the missing edge where two or more lines stop level. */
function closeEdges(rules) {
    const out = [...rules];
    for (const isFlat of [true, false]) {
        const lines = rules.filter((r) => r.isFlat === isFlat), across = rules.filter((r) => r.isFlat !== isFlat);
        for (const [end, edge] of [["from", Math.min(...lines.map((r) => r.from))], ["to", Math.max(...lines.map((r) => r.to))]]) {
            const level = lines.filter((r) => isNear(r[end], edge)).map((r) => r.at);
            if (level.length > 1 && !across.some((r) => isNear(r.at, edge)))
                out.push({ isFlat: !isFlat, at: edge, from: Math.min(...level), to: Math.max(...level) });
        }
    }
    return out;
}
/** Where the lines are, without counting a double line twice. */
const places = (rules) => rules.map((r) => r.at).sort((a, b) => a - b).filter((at, i, all) => !i || !isNear(at, all[i - 1]));
/** The tables on a page, from the top down. */
export function findTables(rules) {
    if (rules.length > 5000)
        return []; // that's a drawing, not a table
    return groups(joinPieces(rules)).map(closeEdges).flatMap((lines) => {
        const flat = lines.filter((r) => r.isFlat), upright = lines.filter((r) => !r.isFlat);
        const xs = places(upright), ys = places(flat).reverse();
        if (xs.length < 3 || ys.length < 2)
            return []; // one column is only a frame around some text
        const isLine = (among, at, from, to) => among.some((r) => isNear(r.at, at) && r.from < from + NEAR && r.to > to - NEAR);
        const wide = xs.length - 1, cells = ys.slice(1).map((_, r) => xs.slice(1).map((_, c) => r * wide + c));
        const merge = (a, b) => { if (a !== b)
            for (const row of cells)
                row.forEach((id, c) => { if (id === b)
                    row[c] = a; }); };
        cells.forEach((row, r) => row.forEach((_, c) => {
            if (c + 1 < wide && !isLine(upright, xs[c + 1], ys[r + 1], ys[r]))
                merge(row[c], row[c + 1]);
            if (r + 1 < cells.length && !isLine(flat, ys[r + 1], xs[c], xs[c + 1]))
                merge(row[c], cells[r + 1][c]);
        }));
        return [{ xs, ys, cells }];
    }).sort((a, b) => b.ys[0] - a.ys[0]);
}
