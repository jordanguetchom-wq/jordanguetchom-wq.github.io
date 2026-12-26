// Simple stacking physics: blocks fall, rest on whatever is under them, and tumble off
// when their centre of mass has nothing below it.
import { clamp, nearestTurn } from "./kinematics.js";
export const SIZE = 0.4;
const GRAVITY = 14;
const TUMBLE_TIME = 0.42;
/** Blocks stay in this part of the table, where the arm can always get them. */
const NEAR = 1.0, FAR = 2.0, SIDE = 1.65;
export const START = [
    [-1.5, 1.04, 0.35], [-0.82, 1.72, -0.2], [0.04, 1.32, 0.12], [0.86, 1.7, 0.5], [1.5, 0.98, -0.3],
];
export const COUNT = START.length;
export function freshBlocks() {
    return START.map(([x, z, yaw], id) => ({ id, x, y: SIZE / 2, z, yaw, vx: 0, vy: 0, vz: 0, held: false, tumble: null }));
}
/** The point (x, z) measured in the block's own turned frame. */
function local(b, x, z) {
    const dx = x - b.x, dz = z - b.z, c = Math.cos(b.yaw), s = Math.sin(b.yaw);
    return { u: dx * c - dz * s, v: dx * s + dz * c };
}
/** Highest surface under a footprint centred on (x, z), looking down from height `from`. On a tie, the closest one. */
export function surfaceBelow(blocks, x, z, from, skip, margin = SIZE * 0.48) {
    let top = 0, on = null, away = Infinity;
    for (const b of blocks) {
        if (b.id === skip || b.held)
            continue;
        const { u, v } = local(b, x, z), t = b.y + SIZE / 2, d = Math.hypot(u, v);
        if (Math.abs(u) > SIZE / 2 + margin || Math.abs(v) > SIZE / 2 + margin || t > from + 0.06)
            continue;
        if (t > top + 0.01 || (t > top - 0.01 && d < away)) {
            top = Math.max(top, t);
            on = b;
            away = d;
        }
    }
    return { top, on };
}
/** The block a gripper at (x, y, z) could close on, if there is one. */
export function blockAt(blocks, x, y, z, reach = 0.2) {
    let best = null, bestD = Infinity;
    for (const b of blocks) {
        const flat = Math.hypot(b.x - x, b.z - z), up = Math.abs(b.y - y);
        if (flat < reach && up < SIZE * 0.45 && flat + up < bestD) {
            best = b;
            bestD = flat + up;
        }
    }
    return best;
}
/** The block resting on `b`, if any. */
function rider(blocks, b) {
    return blocks.find((o) => {
        if (o.held || Math.abs(o.y - b.y - SIZE) > 0.05)
            return false;
        const { u, v } = local(b, o.x, o.z);
        return Math.abs(u) < SIZE * 0.98 && Math.abs(v) < SIZE * 0.98;
    }) ?? null;
}
/** The top of the stack that `b` is part of. */
export function stackTop(blocks, b) {
    for (let next = rider(blocks, b); next; next = rider(blocks, b))
        b = next;
    return b;
}
/** Which way to turn the gripper for a block: square to its faces, with room for the fingers. */
export function gripAngle(blocks, b) {
    const a = nearestTurn(0, b.yaw, Math.PI / 2), options = [a, a > 0 ? a - Math.PI / 2 : a + Math.PI / 2];
    const crowded = (turn) => {
        let n = 0;
        for (const side of [-1, 1]) {
            const x = b.x + side * 0.31 * Math.cos(turn), z = b.z - side * 0.31 * Math.sin(turn);
            for (const o of blocks) {
                if (o === b || o.held || Math.abs(o.y - b.y) > SIZE * 0.9)
                    continue;
                const { u, v } = local(o, x, z);
                if (Math.abs(u) < SIZE / 2 + 0.07 && Math.abs(v) < SIZE / 2 + 0.07)
                    n++;
            }
        }
        return n;
    };
    return crowded(options[1]) < crowded(options[0]) ? options[1] : options[0];
}
/** Nearest place on the table to (x, z) that the arm can reach and where a block fits without touching another. */
export function freeSpot(blocks, x, z) {
    const clear = (p) => blocks.every((b) => b.held || b.y > SIZE || Math.hypot(b.x - p.x, b.z - p.z) >= SIZE * 1.5);
    let best = inReach({ x, z }), away = Infinity;
    if (clear(best))
        return best;
    for (let r = NEAR; r <= FAR; r += 0.1)
        for (let yaw = -SIDE; yaw <= SIDE; yaw += 0.08) {
            const p = { x: r * Math.sin(yaw), z: r * Math.cos(yaw) }, d = Math.hypot(p.x - x, p.z - z);
            if (d < away && clear(p)) {
                best = p;
                away = d;
            }
        }
    return best;
}
/** The closest place to `p` that the arm can get to. */
function inReach(p) {
    const r = clamp(Math.hypot(p.x, p.z), NEAR, FAR), yaw = clamp(Math.atan2(p.x, p.z), -SIDE, SIDE);
    return { x: r * Math.sin(yaw), z: r * Math.cos(yaw) };
}
export function stepBlocks(blocks, dt) {
    // Lowest first, so a stack settles from the bottom up.
    for (const b of [...blocks].sort((p, q) => p.y - q.y)) {
        if (b.held)
            continue;
        if (b.tumble && (b.tumble.t += dt / TUMBLE_TIME) >= 1)
            b.tumble = null;
        const { top, on } = surfaceBelow(blocks, b.x, b.z, b.y - SIZE / 2, b.id);
        const rest = top + SIZE / 2;
        b.vy -= GRAVITY * dt;
        b.y += b.vy * dt;
        if (b.y <= rest) {
            b.y = rest;
            b.vy = 0;
            const { u, v } = on ? local(on, b.x, b.z) : { u: 0, v: 0 };
            if (on && Math.max(Math.abs(u), Math.abs(v)) > SIZE / 2) {
                // Centre of mass is past the edge: off it goes, the way it is already leaning.
                const dx = b.x - on.x, dz = b.z - on.z, d = Math.hypot(dx, dz), lean = local(b, b.x + dx, b.z + dz);
                b.vx = (dx / d) * 1.6;
                b.vz = (dz / d) * 1.6;
                b.tumble ??= Math.abs(lean.u) > Math.abs(lean.v)
                    ? { axis: "z", dir: -Math.sign(lean.u), t: 0 } : { axis: "x", dir: Math.sign(lean.v), t: 0 };
            }
            else {
                const drag = on ? 0 : Math.exp(-9 * dt), home = inReach(b), dx = home.x - b.x, dz = home.z - b.z, d = Math.hypot(dx, dz);
                b.vx *= drag;
                b.vz *= drag;
                // Rolled out of the arm's reach? Slide it back in.
                if (d > 1e-6) {
                    const pull = Math.min(1.4, d / dt);
                    b.vx = (dx / d) * pull;
                    b.vz = (dz / d) * pull;
                }
            }
        }
        b.x += b.vx * dt;
        b.z += b.vz * dt;
    }
    separate(blocks);
}
/** Blocks at the same height can't share space. One with a stack on it stays put. */
function separate(blocks) {
    for (let i = 0; i < blocks.length; i++)
        for (let j = i + 1; j < blocks.length; j++) {
            const a = blocks[i], b = blocks[j];
            if (a.held || b.held || Math.abs(a.y - b.y) > SIZE * 0.7)
                continue;
            // How far apart they need to be along the sides of `a`, given how `b` is turned.
            const t = b.yaw - a.yaw, need = (SIZE / 2) * (1 + Math.abs(Math.cos(t)) + Math.abs(Math.sin(t))) + 0.015;
            const { u, v } = local(a, b.x, b.z), gu = need - Math.abs(u), gv = need - Math.abs(v);
            if (gu <= 0 || gv <= 0)
                continue;
            // Push them apart along whichever side is closest to being clear.
            const pu = gu < gv ? Math.sign(u || 1) * gu : 0, pv = gu < gv ? 0 : Math.sign(v || 1) * gv;
            const c = Math.cos(a.yaw), sn = Math.sin(a.yaw), px = pu * c + pv * sn, pz = pv * c - pu * sn;
            const ma = rider(blocks, a) ? 0 : 1, mb = rider(blocks, b) ? 0 : 1, sum = ma + mb || Infinity;
            a.x -= (px * ma) / sum;
            a.z -= (pz * ma) / sum;
            b.x += (px * mb) / sum;
            b.z += (pz * mb) / sum;
        }
}
/** Height of the tallest settled stack, in blocks. */
export function towerHeight(blocks) {
    let best = 0;
    for (const b of blocks)
        if (!b.held && b.vy === 0 && !b.tumble)
            best = Math.max(best, Math.round((b.y - SIZE / 2) / SIZE) + 1);
    return best;
}
