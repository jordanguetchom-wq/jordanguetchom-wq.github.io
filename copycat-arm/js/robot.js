import { REACH, ceilingAt, clamp, clampTarget, forward, inverse, nearestTurn } from "./kinematics.js";
import { JointDriver } from "./motion.js";
import { SIZE, blockAt, freeSpot, freshBlocks, gripAngle, stackTop, stepBlocks, surfaceBelow } from "./blocks.js";
/** Distance between the finger pads, ready to grab and fully shut. */
export const OPEN = 0.58, SHUT = 0.03;
const HOME = { x: 0, y: 1.25, z: 1.65 };
/** How far to each side a hand can turn the arm. It grows if a block rolls further round. */
const SWEEP = 1.08;
const at = (yaw, r, y = 0) => ({ x: r * Math.sin(yaw), y, z: r * Math.cos(yaw) });
const facing = (p) => Math.atan2(p.x, p.z);
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** Moves toward a value: fast when far, gentle at the end, never past `max` per second. */
const ease = (from, to, max, dt) => from + clamp((to - from) * (1 - Math.exp(-20 * dt)), -max * dt, max * dt);
/**
 * The whole robot, with no drawing and no browser in it, so the tests can play the game too.
 * You can drive it two ways: tap(), hover() and act() take orders, and follow() copies a hand.
 */
export class Robot {
    blocks = freshBlocks();
    held = null;
    gap = OPEN;
    driver = new JointDriver(inverse(HOME).joints);
    /** Where the grip point has been told to go, and which way the gripper should face. */
    goal = { ...HOME };
    goalTurn = 0;
    /** Where the grip point really is. The motors need time to get anywhere. */
    tip = { ...HOME };
    /** The stack a hand is pointing at. */
    target = null;
    path = { yaw: 0, r: HOME.z, y: HOME.y, turn: 0 };
    squeeze = false;
    spread = OPEN;
    closed = false;
    slip = { x: 0, y: 0, z: 0, yaw: 0 };
    task = null;
    next = null;
    wish = null;
    get idle() { return !this.task; }
    get turn() { return this.driver.angle.yaw + this.driver.angle.roll; }
    reset(drop = false) {
        this.blocks = freshBlocks();
        if (drop)
            this.blocks.forEach((b, i) => { b.y += 0.5 + i * 0.14; });
        this.held = this.task = this.next = this.wish = this.target = null;
        this.squeeze = false;
        this.goal = { ...HOME };
        this.goalTurn = 0;
    }
    // --- Taking orders ---------------------------------------------------------
    /** Will it have a block in its fingers once the current move is committed? */
    get loaded() {
        if (this.task?.kind === "pick")
            return this.task.stage !== "over";
        if (this.task?.kind === "place")
            return this.task.stage === "over";
        return !!this.held;
    }
    /** A tap on a block, or on a spot on the table. Empty: pick up. Full: put down there. */
    tap(block, spot) {
        const target = block ?? (spot && this.column(spot.x, spot.z, 0.42));
        if (!this.loaded) {
            if (target)
                this.pick(stackTop(this.blocks, target));
            else if (spot)
                this.hover(spot.x, spot.z);
        }
        else if (block && block === this.held)
            this.act();
        else if (target)
            this.place(target.x, target.z);
        else if (spot)
            this.place(spot.x, spot.z);
    }
    /** The one-button version: grab whatever is closest, or put the block down right here. */
    act() {
        if (this.loaded) {
            this.place(this.goal.x, this.goal.z);
            return;
        }
        const free = this.blocks.filter((b) => !b.held).sort((a, b) => flat(a, this.goal) - flat(b, this.goal));
        if (free[0])
            this.pick(stackTop(this.blocks, free[0]));
    }
    /** Follow a pointer over the table, staying above whatever is there. */
    hover(x, z) {
        if (this.task && this.task.stage !== "over") {
            this.wish = { x, z };
            return;
        }
        this.task = this.next = null;
        const col = this.column(x, z, 0.28), p = clampTarget({ x: col?.x ?? x, y: 1, z: col?.z ?? z });
        this.goalTurn = !col ? 0 : this.held ? nearestTurn(0, col.yaw, Math.PI / 2) : gripAngle(this.blocks, col);
        this.goal = { x: p.x, y: this.above(p.x, p.z), z: p.z };
    }
    /** Step aside and take a bow. */
    bow() {
        const yaw = facing(this.tip);
        this.request({ kind: "bow", stage: "over", yaw: yaw + (yaw > 0 ? -0.75 : 0.75), t: 0 });
    }
    pick(b) { this.request({ kind: "pick", stage: "over", block: b, turn: gripAngle(this.blocks, b) }); }
    place(x, z) {
        const col = this.column(x, z, 0.34), p = col ?? freeSpot(this.blocks, x, z);
        this.request({ kind: "place", stage: "over", x: p.x, z: p.z, turn: col ? nearestTurn(0, col.yaw, Math.PI / 2) : 0 });
    }
    request(t) {
        this.wish = null;
        if (!this.task || this.task.stage === "over") {
            this.task = t;
            this.next = null;
        }
        else
            this.next = t;
    }
    // --- Copying a hand --------------------------------------------------------
    /**
     * Turn to where the hand points, rise when it rises, spread the fingers as it does.
     * Close the hand to pick up, open it to put down. The hand never has to judge distance or
     * reach down to the table: working out how far and how low to go is the arm's job.
     */
    follow(c) {
        this.wish = null;
        const sweep = Math.max(SWEEP, ...this.blocks.map((b) => Math.abs(facing(b))));
        const yaw = c.aim * sweep, changed = c.closed !== this.closed;
        this.closed = c.closed;
        this.spread = 0.46 + 0.24 * c.open;
        if (changed && c.closed && !this.loaded) {
            const block = this.choose(c.from * sweep, c.lift);
            if (block)
                this.pick(block);
        }
        else if (changed && !c.closed && !this.dropPlan()) { // opened again on the way down? Then forget it
            if (this.loaded) {
                const spot = this.choose(c.from * sweep, c.lift) ?? at(c.from * sweep, this.reach(c.from * sweep));
                this.place(spot.x, spot.z);
            }
        }
        const target = this.target = this.choose(yaw, c.lift);
        if (this.task)
            return; // it finishes a move by itself, then comes back to the hand
        // Drift toward the stack it points at, and settle right above it.
        const far = target ? clamp((Math.abs(facing(target) - yaw) - 0.06) / 0.18, 0, 1) : 1, pull = 1 - far * far * (3 - 2 * far);
        const side = target ? yaw + (facing(target) - yaw) * pull : yaw;
        const r = target ? this.reach(yaw) * (1 - pull) + Math.hypot(target.x, target.z) * pull : this.reach(yaw);
        let top = SIZE;
        for (const b of this.blocks)
            if (!b.held && Math.abs(facing(b) - yaw) < 0.6)
                top = Math.max(top, b.y + SIZE / 2);
        const y = top + (this.held ? SIZE / 2 + 0.26 : 0.42) + c.lift * (c.lift > 0 ? 0.5 : 0.18);
        this.goal = clampTarget(at(side, r, y));
        const square = !target ? 0 : this.held ? nearestTurn(c.turn, target.yaw, Math.PI / 2) : gripAngle(this.blocks, target);
        this.goalTurn = c.turn + (square - c.turn) * pull;
    }
    /** The hand is gone for good: back to taking orders. */
    unfollow() { this.target = null; this.closed = false; this.spread = OPEN; }
    /** Empty the gripper: put the block down, or forget about the one it was going for. */
    settle() { if (!this.dropPlan() && this.loaded)
        this.act(); }
    /** Calls off a pick that hasn't touched its block yet. */
    dropPlan() {
        if (this.task?.kind !== "pick" || (this.task.stage !== "over" && this.task.stage !== "down"))
            return false;
        this.task = this.next = null;
        return true;
    }
    /** The stack in that direction. It favours the current one a little, so it doesn't flicker between two. */
    choose(yaw, lift) {
        let best = null, bestScore = this.loaded ? 0.27 : 0.5;
        for (const b of this.blocks) {
            if (b.held)
                continue;
            const top = stackTop(this.blocks, b);
            // Two stacks in the same direction? A raised hand means the one further back.
            const score = Math.abs(facing(b) - yaw) + 0.06 * Math.abs(Math.hypot(b.x, b.z) - (1.5 - 0.5 * lift)) - (top === this.target ? 0.05 : 0);
            if (score < bestScore) {
                best = top;
                bestScore = score;
            }
        }
        return best;
    }
    /** How far out to go in a direction: like the stacks around it, the closest ones counting most. */
    reach(yaw) {
        let sum = 0, weight = 0;
        for (const b of this.blocks)
            if (!b.held) {
                const w = 1 / ((facing(b) - yaw) ** 2 + 0.01);
                sum += w * Math.hypot(b.x, b.z);
                weight += w;
            }
        return weight ? sum / weight : HOME.z;
    }
    // --- Moving ----------------------------------------------------------------
    step(dt) {
        if (this.task)
            this.run(this.task, dt);
        // Slide a point toward the goal, turning around the base rather than cutting through it.
        const to = clampTarget(this.goal), p = this.path;
        const yaw = ease(p.yaw, facing(to), 4.2, dt), r = ease(p.r, Math.hypot(to.x, to.z), 5, dt);
        const ahead = at(yaw, r);
        const floor = Math.min(Math.max(this.floorAt(ahead.x, ahead.z), this.floorAt(this.tip.x, this.tip.z)), ceilingAt(r));
        // Anything taller in the way? Climb first, then cross.
        if (this.tip.y > floor - 0.05) {
            p.yaw = yaw;
            p.r = r;
        }
        p.y = ease(p.y, Math.max(to.y, floor), 5, dt);
        p.turn = ease(p.turn, this.goalTurn, 8, dt);
        this.driver.step(inverse(clampTarget(at(p.yaw, p.r, p.y)), p.turn).joints, dt);
        this.tip = forward(this.driver.angle).tip;
        this.fingers(dt);
        stepBlocks(this.blocks, dt);
    }
    fingers(dt) {
        const want = this.squeeze ? (this.held ? SIZE : SHUT) : this.task ? OPEN : this.spread;
        this.gap += clamp(want - this.gap, -2.4 * dt, 2.4 * dt);
        const tip = this.tip;
        if (this.squeeze && !this.held && Math.abs(this.gap - SIZE) < 0.03) {
            const b = blockAt(this.blocks, tip.x, tip.y, tip.z);
            if (b) {
                this.held = b;
                b.held = true;
                b.tumble = null;
                b.vx = b.vy = b.vz = 0;
                this.slip = { x: b.x - tip.x, y: b.y - tip.y, z: b.z - tip.z, yaw: nearestTurn(0, b.yaw - this.turn, Math.PI / 2) };
            }
        }
        const b = this.held;
        if (!b)
            return;
        // The pads push the block square and centred as they close on it.
        const s = this.slip, k = Math.exp(-14 * dt);
        s.x *= k;
        s.y *= k;
        s.z *= k;
        s.yaw *= k;
        b.x = tip.x + s.x;
        b.y = tip.y + s.y;
        b.z = tip.z + s.z;
        b.yaw = this.turn + s.yaw;
        if (!this.squeeze) {
            const { top } = surfaceBelow(this.blocks, b.x, b.z, b.y, b.id);
            b.y = Math.max(b.y, top + SIZE / 2);
            b.held = false;
            this.held = null;
        }
    }
    /** Lowest safe height for the grip point at (x, z), so nothing gets crushed. */
    floorAt(x, z) {
        if (this.held)
            return surfaceBelow(this.blocks, x, z, Infinity, this.held.id).top + SIZE / 2 + 0.005;
        const { top, on } = surfaceBelow(this.blocks, x, z, Infinity, null, 0.17);
        if (!on)
            return REACH.yMin;
        // Straight above a block with open fingers, there is room to come down around it.
        return flat(on, { x, z }) < 0.12 && this.gap > SIZE - 0.02 ? on.y : top + 0.14;
    }
    /** Cruising height over whatever is at (x, z). */
    above(x, z) {
        const { top } = surfaceBelow(this.blocks, x, z, Infinity, this.held?.id ?? null, this.held ? undefined : 0.17);
        return Math.min(top + (this.held ? SIZE / 2 + 0.28 : 0.45), ceilingAt(Math.hypot(x, z)));
    }
    /** The top of the stack closest to (x, z), if one is within `reach`. */
    column(x, z, reach) {
        let best = null, bestD = reach;
        for (const b of this.blocks) {
            const d = flat(b, { x, z });
            if (!b.held && d < bestD) {
                best = b;
                bestD = d;
            }
        }
        return best && stackTop(this.blocks, best);
    }
    /** One small state machine per kind of job. Each stage waits for the real arm, not the plan. */
    run(t, dt) {
        const tip = this.tip;
        // Two fingers are lined up again after half a turn.
        const lined = (p, turn) => flat(tip, p) < 0.025 && Math.abs(nearestTurn(0, this.turn - turn, Math.PI)) < 0.05;
        if (t.kind === "bow") {
            t.t += dt;
            this.goal = at(t.yaw, 1.45, 1.35 - 0.3 * Math.max(0, Math.sin((t.t - 0.5) * 7)));
            this.goalTurn = 0;
            if (t.t > 1.9)
                this.done();
            return;
        }
        if (t.kind === "pick") {
            if (t.stage === "over") {
                // Something may have landed on this block since it was asked for, so take whatever is on top now.
                const top = stackTop(this.blocks, t.block);
                if (top !== t.block) {
                    t.block = top;
                    t.turn = gripAngle(this.blocks, top);
                }
            }
            const b = t.block;
            if (t.stage === "over") {
                this.goal = { x: b.x, y: this.above(b.x, b.z), z: b.z };
                this.goalTurn = t.turn;
                this.squeeze = false;
                if (lined(b, t.turn) && Math.abs(this.gap - OPEN) < 0.05)
                    t.stage = "down";
            }
            else if (t.stage === "down") {
                this.goal = { x: b.x, y: b.y, z: b.z };
                if (Math.abs(tip.y - b.y) < 0.02) {
                    this.squeeze = true;
                    t.stage = "close";
                }
            }
            else if (t.stage === "close") {
                if (this.held) {
                    this.goal.y = this.above(b.x, b.z);
                    t.stage = "up";
                }
                else if (this.gap < SHUT + 0.01) {
                    this.squeeze = false;
                    this.done();
                }
            }
            else if (tip.y > this.goal.y - 0.08)
                this.done();
            return;
        }
        if (t.stage === "over") {
            this.goal = { x: t.x, y: this.above(t.x, t.z), z: t.z };
            this.goalTurn = t.turn;
            if (lined(t, t.turn))
                t.stage = "down";
        }
        else if (t.stage === "down") {
            this.goal.y = this.floorAt(t.x, t.z);
            if (Math.abs(tip.y - this.goal.y) < 0.012) {
                this.squeeze = false;
                t.stage = "open";
            }
        }
        else if (t.stage === "open") {
            if (this.gap > OPEN - 0.05) {
                this.goal.y = this.above(t.x, t.z);
                t.stage = "up";
            }
        }
        else if (tip.y > this.goal.y - 0.12)
            this.done();
    }
    done() {
        this.task = this.next;
        this.next = null;
        if (!this.task && this.wish) {
            const w = this.wish;
            this.wish = null;
            this.hover(w.x, w.z);
        }
    }
}
