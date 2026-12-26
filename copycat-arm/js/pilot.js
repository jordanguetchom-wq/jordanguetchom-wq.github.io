import { OneEuro } from "./filter.js";
import { gripOf, readHand } from "./handmap.js";
import { clamp } from "./kinematics.js";
// Milliseconds. The state has to hold for a few frames, so one misread frame does nothing.
const LOST_AFTER = 400, HOLD_AFTER = 600, FORGET_AFTER = 3000, CLOSING = 85, OPENING = 120, BEFORE = 200;
/** How far the hand travels from the middle to either end, in palm lengths. */
const ACROSS = 1.25, UPWARD = 1.1;
/** Turns a shaky stream of hands into steady orders for the robot. */
export class HandPilot {
    phase = "searching";
    /** The hand went away with a block in the gripper. It has to close again before it can drop it. */
    mustClose = false;
    closed = false;
    since = null;
    openFrames = 0;
    seen = -Infinity;
    size = 0;
    /** The middle of the stretch of picture we use. It slides along when the hand goes past its end. */
    middle = null;
    past = [];
    smooth = { aim: new OneEuro(2.2, 1.6), lift: new OneEuro(1.2, 0.8), turn: new OneEuro(0.8, 0.5) };
    /**
     * Call once per video frame, with null when there is no hand. `holding` says if the gripper has a block.
     * Returns null to carry on as before.
     */
    update(hand, width, height, now, holding) {
        const gone = now - this.seen;
        if (!hand) {
            if (this.phase === "tracking" && gone > LOST_AFTER)
                this.phase = "lost";
            if (this.phase === "lost" && gone > FORGET_AFTER) {
                this.phase = "searching";
                this.middle = null;
                this.openFrames = 0;
            }
            return null;
        }
        this.seen = now;
        const h = readHand(hand, width, height), grip = gripOf(h);
        // Back after a while? The hand may have opened out of sight, and that shouldn't drop the block.
        if (gone > HOLD_AFTER) {
            this.mustClose ||= this.closed;
            this.closed = false;
            this.since = null;
        }
        this.mustClose &&= holding;
        if (this.phase === "searching") {
            // Start on an open hand, so the arm never grabs something by surprise.
            this.openFrames = grip.closed === false ? this.openFrames + 1 : 0;
            if (this.openFrames < 3)
                return null;
        }
        this.phase = "tracking";
        // Slow average, because closing the hand makes it look smaller for a moment.
        this.size = this.size && gone < 1000 ? this.size + (h.palm - this.size) * 0.05 : h.palm;
        const slide = (at, middle, travel, length) => {
            const edge = 0.65 * this.size, reach = Math.min(travel * this.size, Math.max(20, length / 2 - edge));
            const m = clamp(clamp(middle, at - reach, at + reach), Math.min(length / 2, edge + reach), Math.max(length / 2, length - edge - reach));
            return { m, value: clamp((at - m) / reach, -1, 1) };
        };
        const x = slide(h.x, this.middle?.x ?? h.x, ACROSS, width), y = slide(h.y, this.middle?.y ?? h.y, UPWARD, height);
        this.middle = { x: x.m, y: y.m };
        const dt = clamp(gone / 1000, 0.001, 0.5), s = this.smooth;
        const aim = clamp(s.aim.next(x.value, dt), -1, 1), tilt = Math.sign(h.roll) * Math.max(0, Math.abs(h.roll) - 0.3);
        this.past.push({ time: now, aim });
        while (this.past.length > 1 && this.past[1].time <= now - BEFORE)
            this.past.shift();
        this.decide(grip.closed, now);
        return {
            aim, from: this.past[0].aim, lift: -s.lift.next(y.value, dt), turn: s.turn.next(clamp(tilt, -1.2, 1.2), dt),
            open: grip.open, closed: this.closed || this.mustClose,
        };
    }
    /** Changes between open and closed only when the hand has clearly been the other way for a moment. */
    decide(closed, now) {
        if (closed === null || closed === this.closed) {
            this.since = null;
            return;
        }
        this.since ??= now;
        if (now - this.since < (closed ? CLOSING : OPENING))
            return;
        this.closed = closed;
        this.since = null;
        if (closed)
            this.mustClose = false;
    }
    restart() {
        this.phase = "searching";
        this.closed = this.mustClose = false;
        this.since = null;
        this.openFrames = 0;
        this.seen = -Infinity;
        this.size = 0;
        this.middle = null;
        this.past = [];
        for (const f of Object.values(this.smooth))
            f.reset();
    }
}
